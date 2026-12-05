class Actions {
    constructor(
        private readonly config: Actions.Config,
        private readonly world: World,
    ) {}

    // Hyprland's focus dispatcher: keyboard focus moves always drive the tape
    // (INPUT_MODE_HARD) and warp the pointer to the focused window
    private focusWindow(window: Window) {
        this.world.setPendingFocusMode("hard");
        window.focus();
    }

    private focusClient(client: ClientWrapper) {
        this.world.setPendingFocusMode("hard");
        client.focus();
    }

    // Hyprland SColumnData::idxForHeight: insertion index under the pointer -
    // the number of windows whose top edge is above the given y
    private static idxForHeight(column: Column, y: number) {
        let index = 0;
        for (const candidate of column.getWindows()) {
            if (candidate.client.kwinClient.frameGeometry.y < y) {
                index++;
            }
        }
        return index;
    }

    private wrapLeft(column: Column, grid: Grid) {
        // wrap_focus: the focus wrap for the edges of the tape
        return grid.getLeftColumn(column) ?? (this.config.wrapFocus ? grid.getLastColumn() : null);
    }

    private wrapRight(column: Column, grid: Grid) {
        return grid.getRightColumn(column) ?? (this.config.wrapFocus ? grid.getFirstColumn() : null);
    }

    // ----- mode dispatch ---------------------------------------------

    // focus l/r/u/d works in every mode: on a scrolling workspace it follows
    // the tape contract (wrap + findBestNeighbor), elsewhere (dwindle and
    // floating) it moves to the geometric neighbor in that direction, like
    // Hyprland's focus dispatcher
    public readonly focusLeft = (cm: ClientManager, dm: DesktopManager, client: ClientWrapper, desktop: Desktop) => this.focusInDirection(cm, desktop, client, "left");
    public readonly focusRight = (cm: ClientManager, dm: DesktopManager, client: ClientWrapper, desktop: Desktop) => this.focusInDirection(cm, desktop, client, "right");
    public readonly focusUp = (cm: ClientManager, dm: DesktopManager, client: ClientWrapper, desktop: Desktop) => {
        if (this.tapeFocusVertically(cm, desktop, client, true)) {
            return;
        }
        const neighbor = this.geometricNeighbor(cm, desktop, client, "up");
        if (neighbor !== null) {
            this.focusClient(neighbor);
        }
    };
    public readonly focusDown = (cm: ClientManager, dm: DesktopManager, client: ClientWrapper, desktop: Desktop) => {
        if (this.tapeFocusVertically(cm, desktop, client, false)) {
            return;
        }
        const neighbor = this.geometricNeighbor(cm, desktop, client, "down");
        if (neighbor !== null) {
            this.focusClient(neighbor);
        }
    };

    private focusInDirection(cm: ClientManager, desktop: Desktop, client: ClientWrapper, direction: "left" | "right") {
        if (desktop.mode === "scrolling") {
            const window = cm.findTiledWindow(client.kwinClient);
            if (window !== null) {
                const grid = window.column.grid;
                const targetColumn = direction === "left" ? this.wrapLeft(window.column, grid) : this.wrapRight(window.column, grid);
                if (targetColumn !== null) {
                    const target = grid.findBestNeighbor(window, targetColumn);
                    grid.desktop.tape.centerOrFitStrip(grid.tape.index(targetColumn));
                    grid.desktop.onLayoutChanged();
                    this.focusWindow(target);
                }
                return;
            }
        }
        const neighbor = this.geometricNeighbor(cm, desktop, client, direction);
        if (neighbor !== null) {
            this.focusClient(neighbor);
        }
    }

    // scrolling: within-column focus with wrap; returns true when handled
    private tapeFocusVertically(cm: ClientManager, desktop: Desktop, client: ClientWrapper, up: boolean) {
        if (desktop.mode !== "scrolling") {
            return false;
        }
        const window = cm.findTiledWindow(client.kwinClient);
        if (window === null) {
            return false;
        }
        const column = window.column;
        const neighbor = up ? column.getAboveWindow(window) : column.getBelowWindow(window);
        if (neighbor !== null) {
            this.focusWindow(neighbor);
        } else {
            this.focusWindow(up ? column.getLastWindow() : column.getFirstWindow());
        }
        return true;
    }

    // geometric neighbor among every layout window (dwindle leaves, the tape's
    // columns, floating windows): prefer perpendicular overlap, else minimal
    // center distance (Hyprland's focus/swap in direction)
    private geometricNeighbor(cm: ClientManager, desktop: Desktop, client: ClientWrapper, direction: "left" | "right" | "up" | "down") {
        const target = roundQtRect(client.kwinClient.frameGeometry);
        const targetCenterX = target.x + target.width / 2;
        const targetCenterY = target.y + target.height / 2;
        const horizontal = direction === "left" || direction === "right";

        let best: ClientWrapper | null = null;
        let bestScore = Infinity;
        for (const other of cm.getLayoutClients(desktop)) {
            if (other === client || other.kwinClient.minimized) {
                continue;
            }
            const rect = roundQtRect(other.kwinClient.frameGeometry);
            const centerX = rect.x + rect.width / 2;
            const centerY = rect.y + rect.height / 2;
            const dx = centerX - targetCenterX;
            const dy = centerY - targetCenterY;
            if (horizontal) {
                if ((direction === "right" && dx <= 0) || (direction === "left" && dx >= 0)) {
                    continue;
                }
                const overlap = Math.max(0, Math.min(target.y + target.height, rect.y + rect.height) - Math.max(target.y, rect.y));
                const score = Math.abs(dx) - (overlap / Math.max(1, target.height)) * 1000;
                if (score < bestScore) {
                    bestScore = score;
                    best = other;
                }
            } else {
                if ((direction === "down" && dy <= 0) || (direction === "up" && dy >= 0)) {
                    continue;
                }
                const overlap = Math.max(0, Math.min(target.x + target.width, rect.x + rect.width) - Math.max(target.x, rect.x));
                const score = Math.abs(dy) - (overlap / Math.max(1, target.width)) * 1000;
                if (score < bestScore) {
                    bestScore = score;
                    best = other;
                }
            }
        }
        return best;
    }

    // move (swap) in a direction: scrolling moves the window between columns,
    // dwindle swaps it with the tree neighbor, floating does nothing
    public readonly windowMoveLeft = (cm: ClientManager, dm: DesktopManager, client: ClientWrapper, desktop: Desktop) => {
        if (desktop.mode === "scrolling") {
            this.tapeMoveWindow(cm, desktop, client, true);
            return;
        }
        if (desktop.mode === "dwindle") {
            this.dwindleSwap(desktop, client, "left");
        }
    };

    public readonly windowMoveRight = (cm: ClientManager, dm: DesktopManager, client: ClientWrapper, desktop: Desktop) => {
        if (desktop.mode === "scrolling") {
            this.tapeMoveWindow(cm, desktop, client, false);
            return;
        }
        if (desktop.mode === "dwindle") {
            this.dwindleSwap(desktop, client, "right");
        }
    };

    public readonly windowMoveUp = (cm: ClientManager, dm: DesktopManager, client: ClientWrapper, desktop: Desktop) => {
        if (desktop.mode === "scrolling") {
            this.tapeMoveVertically(cm, desktop, client, true);
        } else if (desktop.mode === "dwindle") {
            this.dwindleSwap(desktop, client, "up");
        }
    };

    public readonly windowMoveDown = (cm: ClientManager, dm: DesktopManager, client: ClientWrapper, desktop: Desktop) => {
        if (desktop.mode === "scrolling") {
            this.tapeMoveVertically(cm, desktop, client, false);
        } else if (desktop.mode === "dwindle") {
            this.dwindleSwap(desktop, client, "down");
        }
    };

    // Hyprland moveTargetTo l/r: move the window to the neighboring column,
    // placed under the pointer; the edge alone is not moved (no dangling
    // single-window column), and a non-existing neighbor spawns a fresh column
    private tapeMoveWindow(cm: ClientManager, desktop: Desktop, client: ClientWrapper, left: boolean) {
        const window = cm.findTiledWindow(client.kwinClient);
        if (window === null) {
            return;
        }
        const column = window.column;
        const grid = column.grid;
        const targetColumn = left ? grid.getLeftColumn(column) : grid.getRightColumn(column);
        const atEdge = left ? grid.getFirstColumn() === column : grid.getLastColumn() === column;

        if (targetColumn === null && atEdge && column.getWindowCount() === 1) {
            return;
        }

        if (targetColumn === null) {
            const newColumn = new Column(grid, left ? null : grid.getLastColumn(), grid.config.columnWidth);
            window.moveToColumn(newColumn, true, FocusPassing.Type.None);
            grid.desktop.centerOrFitVisibleColumn(newColumn);
            return;
        }

        const insertIndex = Actions.idxForHeight(targetColumn, Workspace.cursorPos.y);
        window.moveToColumnAtIndex(targetColumn, insertIndex, FocusPassing.Type.None);
        grid.desktop.centerOrFitVisibleColumn(targetColumn);
    }

    private tapeMoveVertically(cm: ClientManager, desktop: Desktop, client: ClientWrapper, up: boolean) {
        const window = cm.findTiledWindow(client.kwinClient);
        if (window === null) {
            return;
        }
        if (up) {
            window.column.moveWindowUp(window);
        } else {
            window.column.moveWindowDown(window);
        }
    }

    private dwindleSwap(desktop: Desktop, client: ClientWrapper, direction: "left" | "right" | "up" | "down") {
        const other = desktop.dwindleTree.neighbor(client, direction);
        if (other === null || other === client) {
            return;
        }
        desktop.dwindleTree.swapTargets(client, other);
        desktop.onLayoutChanged();
    }

    // ----- cross-mode actions -----------------------------------------

    public readonly windowToggleFloating = (cm: ClientManager, dm: DesktopManager) => {
        if (Workspace.activeWindow === null) {
            return;
        }
        cm.toggleFloatingClient(Workspace.activeWindow);
    };

    // column width is mode-aware: the tape's column fraction in scrolling, the
    // focused pane's split ratio in dwindle
    public readonly columnWidthIncrease = (cm: ClientManager, dm: DesktopManager, client: ClientWrapper, desktop: Desktop) => {
        if (desktop.mode === "dwindle") {
            if (desktop.dwindleTree.adjustSplitRatio(client, this.config.columnWidthStep)) {
                desktop.onLayoutChanged();
            }
            return;
        }
        const window = cm.findTiledWindow(client.kwinClient);
        if (window !== null) {
            window.column.adjustWidthFraction(this.config.columnWidthStep, true);
        }
    };

    public readonly columnWidthDecrease = (cm: ClientManager, dm: DesktopManager, client: ClientWrapper, desktop: Desktop) => {
        if (desktop.mode === "dwindle") {
            if (desktop.dwindleTree.adjustSplitRatio(client, -this.config.columnWidthStep)) {
                desktop.onLayoutChanged();
            }
            return;
        }
        const window = cm.findTiledWindow(client.kwinClient);
        if (window !== null) {
            window.column.adjustWidthFraction(-this.config.columnWidthStep, true);
        }
    };

    // layoutmsg "togglesplit": flip the split orientation of the focused pane
    public readonly toggleSplit = (cm: ClientManager, dm: DesktopManager, client: ClientWrapper, desktop: Desktop) => {
        if (desktop.mode === "dwindle" && desktop.dwindleTree.toggleSplit(client)) {
            desktop.onLayoutChanged();
        }
    };

    // layoutmsg "swapsplit": swap the focused pane's children
    public readonly swapSplit = (cm: ClientManager, dm: DesktopManager, client: ClientWrapper, desktop: Desktop) => {
        if (desktop.mode === "dwindle" && desktop.dwindleTree.swapSplit(client)) {
            desktop.onLayoutChanged();
        }
    };

    // omarchy workspace layout cycle: dwindle -> floating -> scrolling
    public readonly cycleLayout = (cm: ClientManager, dm: DesktopManager) => {
        const desktop = dm.getCurrentDesktop();
        if (desktop !== undefined) {
            this.config.modes.cycle(cm, desktop, false);
        }
    };

    public readonly cycleLayoutBack = (cm: ClientManager, dm: DesktopManager) => {
        const desktop = dm.getCurrentDesktop();
        if (desktop !== undefined) {
            this.config.modes.cycle(cm, desktop, true);
        }
    };

    // tape-only actions: guard against the other workspace modes (their
    // bindings stay harmless there instead of mutating the stale tape)
    private scrollingDesktop(dm: DesktopManager) {
        const desktop = dm.getCurrentDesktop();
        if (desktop === undefined || desktop.mode !== "scrolling") {
            return null;
        }
        return desktop;
    }

    // ----- scrolling-only tape actions ---------------------------------

    // layoutmsg swapcol l/r (wrap_swapcol wraps the ends)
    public readonly columnSwapLeft = (cm: ClientManager, dm: DesktopManager, window: Window, column: Column, grid: Grid) => {
        let target = grid.getLeftColumn(column);
        if (target === null) {
            if (!this.config.wrapSwapcol) {
                return;
            }
            target = grid.getLastColumn();
        }
        if (target === null || target === column) {
            return;
        }
        grid.swapColumns(column, target);
    };

    public readonly columnSwapRight = (cm: ClientManager, dm: DesktopManager, window: Window, column: Column, grid: Grid) => {
        let target = grid.getRightColumn(column);
        if (target === null) {
            if (!this.config.wrapSwapcol) {
                return;
            }
            target = grid.getFirstColumn();
        }
        if (target === null || target === column) {
            return;
        }
        grid.swapColumns(column, target);
    };

    // layoutmsg colresize +conf / -conf: cycle the explicit column widths
    public readonly cyclePresetWidths = (cm: ClientManager, dm: DesktopManager, window: Window, column: Column, grid: Grid) => {
        const current = column.widthFraction;
        for (const width of this.config.explicitColumnWidths) {
            if (width > current) {
                column.setWidthFraction(width, true);
                return;
            }
        }
        column.setWidthFraction(this.config.explicitColumnWidths[0] ?? 0.49, true);
    };

    public readonly cyclePresetWidthsReverse = (cm: ClientManager, dm: DesktopManager, window: Window, column: Column, grid: Grid) => {
        const current = column.widthFraction;
        for (let i = this.config.explicitColumnWidths.length - 1; i >= 0; i--) {
            if (this.config.explicitColumnWidths[i] < current) {
                column.setWidthFraction(this.config.explicitColumnWidths[i], true);
                return;
            }
        }
        column.setWidthFraction(this.config.explicitColumnWidths[this.config.explicitColumnWidths.length - 1] ?? 0.49, true);
    };

    // layoutmsg colresize all <value>: set every column to the same width
    public readonly columnsWidthEqualize = (cm: ClientManager, dm: DesktopManager) => {
        const desktop = this.scrollingDesktop(dm);
        if (desktop === null) {
            return;
        }
        const width = 1 / Math.max(1, desktop.grid.getColumnCount());
        for (let i = 0; i < desktop.grid.getColumnCount(); i++) {
            desktop.grid.getColumnAtIndex(i)?.setWidthFraction(width, false);
        }
        desktop.grid.tape.setOffset(0);
        desktop.onLayoutChanged();
    };

    // layoutmsg "fit active": the focused column spans the full width, camera
    // at its start
    public readonly columnWidthMaximize = (cm: ClientManager, dm: DesktopManager, window: Window, column: Column, grid: Grid) => {
        const index = grid.tape.index(column);
        if (index < 0) {
            return;
        }
        column.setWidthFraction(1.0, false);
        let offset = 0;
        for (let i = 0; i < index; i++) {
            offset += grid.desktop.tilingArea.width * (grid.getColumnAtIndex(i)?.widthFraction ?? 0);
        }
        grid.tape.setOffset(offset);
        grid.desktop.onLayoutChanged();
    };

    // layoutmsg "fit expand": widen the focused column by the free space while
    // keeping the visible neighbors on screen
    public readonly fitExpand = (cm: ClientManager, dm: DesktopManager, window: Window, column: Column, grid: Grid) => {
        let used = 0;
        for (const other of Actions.allColumns(grid)) {
            if (other !== column && grid.tape.isStripVisible(grid.tape.index(other))) {
                used += other.widthFraction;
            }
        }
        const remaining = clamp(1 - used, 0, 1);
        column.setWidthFraction(remaining, false);
        grid.tape.setOffset(0);
        grid.desktop.centerOrFitVisibleColumn(column);
        grid.desktop.onLayoutChanged();
    };

    // layoutmsg "fit toend": from the focused column on, split the screen
    public readonly fitToEnd = (cm: ClientManager, dm: DesktopManager, window: Window, column: Column, grid: Grid) => {
        const index = grid.tape.index(column);
        const count = grid.getColumnCount();
        if (index < 0 || count === 0) {
            return;
        }
        const rest = count - index;
        let offset = 0;
        for (let i = 0; i < count; i++) {
            const sizeFraction = i < index ? (grid.getColumnAtIndex(i)?.widthFraction ?? 0.49) : 1 / rest;
            grid.getColumnAtIndex(i)?.setWidthFraction(sizeFraction, false);
            if (i < index) {
                offset += grid.desktop.tilingArea.width * sizeFraction;
            }
        }
        grid.tape.setOffset(offset);
        grid.desktop.onLayoutChanged();
    };

    // layoutmsg "fit tobeg"
    public readonly fitToBeg = (cm: ClientManager, dm: DesktopManager, window: Window, column: Column, grid: Grid) => {
        const index = grid.tape.index(column);
        if (index < 0) {
            return;
        }
        const countTo = index + 1;
        for (let i = 0; i < grid.getColumnCount(); i++) {
            grid.getColumnAtIndex(i)?.setWidthFraction(i <= index ? 1 / countTo : (grid.getColumnAtIndex(i)?.widthFraction ?? 0.49), false);
        }
        grid.tape.setOffset(0);
        grid.desktop.onLayoutChanged();
    };

    // layoutmsg "fit all"
    public readonly fitAll = (cm: ClientManager, dm: DesktopManager) => {
        const desktop = this.scrollingDesktop(dm);
        if (desktop === null) {
            return;
        }
        const count = desktop.grid.getColumnCount();
        if (count === 0) {
            return;
        }
        for (let i = 0; i < count; i++) {
            desktop.grid.getColumnAtIndex(i)?.setWidthFraction(1 / count, false);
        }
        desktop.grid.tape.setOffset(0);
        desktop.onLayoutChanged();
    };

    // layoutmsg "fit visible"
    public readonly fitVisible = (cm: ClientManager, dm: DesktopManager) => {
        const desktop = this.scrollingDesktop(dm);
        if (desktop === null) {
            return;
        }
        const visible: Column[] = [];
        for (const column of Actions.allColumns(desktop.grid)) {
            if (desktop.grid.tape.isStripVisible(desktop.grid.tape.index(column))) {
                visible.push(column);
            }
        }
        if (visible.length === 0) {
            return;
        }
        const firstIndex = desktop.grid.tape.index(visible[0]);
        let offset = 0;
        for (let i = 0; i < firstIndex; i++) {
            offset += desktop.tilingArea.width * (desktop.grid.getColumnAtIndex(i)?.widthFraction ?? 0);
        }
        for (const column of visible) {
            column.setWidthFraction(1 / visible.length, false);
        }
        desktop.grid.tape.setOffset(offset);
        desktop.onLayoutChanged();
    };

    // layoutmsg "center": center the focused column
    public readonly columnCenter = (cm: ClientManager, dm: DesktopManager, window: Window, column: Column, grid: Grid) => {
        grid.tape.centerStrip(grid.tape.index(column));
        grid.desktop.onLayoutChanged();
    };

    // layoutmsg "fit_into_view": fit the focused column into view
    public readonly fitIntoView = (cm: ClientManager, dm: DesktopManager, window: Window, column: Column, grid: Grid) => {
        grid.desktop.centerOrFitVisibleColumn(column);
    };

    // layoutmsg "expel": the last window of the focused column moves to its
    // own new column after the current one
    public readonly windowExpel = (cm: ClientManager, dm: DesktopManager, window: Window, column: Column, grid: Grid) => {
        if (column.getWindowCount() < 2) {
            return;
        }
        const target = column.getLastWindow();
        const newColumn = new Column(grid, column, grid.config.columnWidth);
        target.moveToColumn(newColumn, true, FocusPassing.Type.None);
        grid.desktop.centerOrFitVisibleColumn(newColumn);
    };

    // layoutmsg "promote": the focused window moves to its own new column
    // after the current one
    public readonly windowPromote = (cm: ClientManager, dm: DesktopManager, window: Window, column: Column, grid: Grid) => {
        const newColumn = new Column(grid, column, grid.config.columnWidth);
        window.moveToColumn(newColumn, true, FocusPassing.Type.None);
        grid.desktop.centerOrFitVisibleColumn(newColumn);
    };

    // layoutmsg "consume": the first window of the next column joins this one
    public readonly windowConsume = (cm: ClientManager, dm: DesktopManager, window: Window, column: Column, grid: Grid) => {
        const nextColumn = grid.getRightColumn(column);
        if (nextColumn === null) {
            return;
        }
        const target = nextColumn.getFirstWindow();
        target.moveToColumn(column, true, FocusPassing.Type.None);
        grid.desktop.centerOrFitVisibleColumn(column);
    };

    // layoutmsg "consume_or_expel prev/next"
    public readonly consumeOrExpel = (prev: boolean) => {
        return (cm: ClientManager, dm: DesktopManager, window: Window, column: Column, grid: Grid) => {
            if (column.getWindowCount() > 1) {
                const newColumn = prev
                    ? new Column(grid, grid.getLeftColumn(column) ?? null, grid.config.columnWidth)
                    : new Column(grid, column, grid.config.columnWidth);
                window.moveToColumn(newColumn, true, FocusPassing.Type.None);
                grid.desktop.centerOrFitVisibleColumn(newColumn);
            } else {
                const adjacent = prev ? grid.getLeftColumn(column) : grid.getRightColumn(column);
                if (adjacent === null) {
                    return;
                }
                window.moveToColumn(adjacent, true, FocusPassing.Type.None);
                grid.desktop.centerOrFitVisibleColumn(adjacent);
            }
        };
    };

    // layoutmsg "move -col/+col": jump one column, focusing its edge window
    // (+col focuses the first window, -col the last, like Hyprland)
    public readonly scrollLeftColumn = (cm: ClientManager, dm: DesktopManager) => {
        const desktop = this.scrollingDesktop(dm);
        if (desktop === null) {
            return;
        }
        const focusedColumn = desktop.grid.getLastFocusedColumn();
        if (focusedColumn === null) {
            return;
        }
        const target = desktop.grid.getLeftColumn(focusedColumn);
        if (target === null) {
            return;
        }
        desktop.tape.centerOrFitStrip(desktop.grid.tape.index(target));
        desktop.onLayoutChanged();
        this.focusWindow(target.getLastWindow());
    };

    public readonly scrollRightColumn = (cm: ClientManager, dm: DesktopManager) => {
        const desktop = this.scrollingDesktop(dm);
        if (desktop === null) {
            return;
        }
        const focusedColumn = desktop.grid.getLastFocusedColumn();
        if (focusedColumn === null) {
            return;
        }
        const target = desktop.grid.getRightColumn(focusedColumn);
        if (target === null) {
            return;
        }
        desktop.tape.centerOrFitStrip(desktop.grid.tape.index(target));
        desktop.onLayoutChanged();
        this.focusWindow(target.getFirstWindow());
    };

    // layoutmsg "move +/-px": shift the tape by a fixed amount
    public readonly scrollLeft = (cm: ClientManager, dm: DesktopManager) => {
        const desktop = this.scrollingDesktop(dm);
        if (desktop !== null) {
            desktop.adjustScroll(-this.config.scrollStep, false);
        }
    };

    public readonly scrollRight = (cm: ClientManager, dm: DesktopManager) => {
        const desktop = this.scrollingDesktop(dm);
        if (desktop !== null) {
            desktop.adjustScroll(this.config.scrollStep, false);
        }
    };

    // snapToGrid: snap the tape to the nearest column (fit/center per method)
    public readonly snapToGrid = (cm: ClientManager, dm: DesktopManager) => {
        const desktop = dm.getCurrentDesktop();
        if (desktop !== undefined) {
            desktop.snapToGrid();
        }
    };

    // layoutmsg "inhibit_scroll": freeze the tape for the current workspace
    public readonly inhibitScroll = (cm: ClientManager, dm: DesktopManager) => {
        const desktop = dm.getCurrentDesktop();
        if (desktop === undefined) {
            return;
        }
        desktop.inhibitScroll();
    };

    private static allColumns(grid: Grid) {
        const columns: Column[] = [];
        for (let i = 0; i < grid.getColumnCount(); i++) {
            const column = grid.getColumnAtIndex(i);
            if (column !== null) {
                columns.push(column);
            }
        }
        return columns;
    }
}

namespace Actions {
    export interface Config {
        wrapFocus: boolean;
        wrapSwapcol: boolean;
        explicitColumnWidths: number[];
        columnWidthStep: number;
        scrollStep: number;
        modes: ModesManager;
    }
}