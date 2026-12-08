class Grid {
    public readonly desktop: Desktop;
    public readonly config: LayoutConfig;
    public readonly focusPasser: FocusPassing.Passer;
    public readonly tape: Tape;
    private columns: LinkedList<Column>;
    private lastFocusedColumn: Column | null;
    private userResize: boolean; // is any part of the grid being resized by the user
    private readonly userResizeFinishedDelayer: Delayer;

    constructor(desktop: Desktop, config: LayoutConfig, focusPasser: FocusPassing.Passer) {
        this.desktop = desktop;
        this.config = config;
        this.focusPasser = focusPasser;
        this.columns = new LinkedList();
        this.lastFocusedColumn = null;
        this.userResize = false;
        this.tape = new Tape(
            {
                usableWidth: () => Math.max(1, this.desktop.tilingArea.width),
                usableHeight: () => Math.max(1, this.desktop.tilingArea.height),
                focusFitMethod: config.focusFitMethod,
                isScrollInhibited: () => this.desktop.isScrollInhibited,
            },
            (i) => this.getColumnAtIndex(i) ?? undefined,
            () => this.getColumnCount(),
            (i) => this.getColumnAtIndex(i)?.getWindowCount() ?? 0,
            (i, j) => this.getColumnAtIndex(i)?.getTargetSizeAtIndex(j) ?? 1,
            (column) => {
                let index = 0;
                for (const candidate of this.columns.iterator()) {
                    if (candidate === column) {
                        return index;
                    }
                    index++;
                }
                return -1;
            },
        );
        this.userResizeFinishedDelayer = new Delayer(50, () => {
            // this delay prevents windows' contents from freezing after resizing
            this.desktop.onLayoutChanged();
            // the resized column recenters on the screen after the drag
            // (clamped, so the camera never shows past the tape ends)
            const focused = this.getLastFocusedColumn();
            if (focused !== null) {
                const index = this.tape.index(focused);
                if (index >= 0) {
                    this.tape.clampedCenterStrip(index);
                }
            }
            this.desktop.arrange();
        });
    }

    // Hyprland swapcol: swap two columns, wrapping around when configured
    public swapColumns(a: Column, b: Column) {
        if (a === b) {
            return;
        }
        const items: Column[] = [];
        for (const column of this.columns.iterator()) {
            items.push(column);
        }
        const indexA = items.indexOf(a);
        const indexB = items.indexOf(b);
        items[indexA] = b;
        items[indexB] = a;
        const rebuilt = new LinkedList<Column>();
        for (const column of items) {
            rebuilt.insertEnd(column);
        }
        this.columns = rebuilt;
        this.desktop.onLayoutChanged();
        this.desktop.centerOrFitVisibleColumn(a);
    }

    public moveColumn(column: Column, leftColumn: Column | null) {
        if (column === leftColumn) {
            return;
        }
        this.columns.move(column, leftColumn);
        this.desktop.onLayoutChanged();
        this.desktop.autoAdjustScroll();
    }

    public moveColumnLeft(column: Column) {
        this.columns.moveBack(column);
        this.desktop.onLayoutChanged();
        this.desktop.autoAdjustScroll();
    }

    public moveColumnRight(column: Column) {
        const rightColumn = this.columns.getNext(column);
        if (rightColumn === null) {
            return;
        }
        this.moveColumnLeft(rightColumn);
    }

    public isUserResizing() {
        return this.userResize;
    }

    public getLeftColumn(column: Column) {
        return this.columns.getPrev(column);
    }

    public getRightColumn(column: Column) {
        return this.columns.getNext(column);
    }

    public getFirstColumn() {
        return this.columns.getFirst();
    }

    public getLastColumn() {
        return this.columns.getLast();
    }

    public getColumnAtIndex(i: number) {
        return this.columns.getItemAtIndex(i);
    }

    public getColumnCount() {
        return this.columns.length();
    }

    public getLastFocusedColumn() {
        if (this.lastFocusedColumn === null || this.lastFocusedColumn.grid !== this) {
            return null;
        }
        return this.lastFocusedColumn;
    }

    public getLastFocusedWindow() {
        const lastFocusedColumn = this.getLastFocusedColumn();
        if (lastFocusedColumn === null) {
            return null;
        }
        return lastFocusedColumn.getFocusTaker();
    }

    public getLeftmostVisibleColumn(visibleRange: Range) {
        for (const column of this.columns.iterator()) {
            if (Range.contains(visibleRange, column)) {
                return column;
            }
        }
        return null;
    }

    public getRightmostVisibleColumn(visibleRange: Range) {
        let last = null;
        for (const column of this.columns.iterator()) {
            if (Range.contains(visibleRange, column)) {
                last = column;
            } else if (last !== null) {
                break;
            }
        }
        return last;
    }

    public *getVisibleColumns(visibleRange: Range) {
        for (const column of this.columns.iterator()) {
            if (Range.contains(visibleRange, column)) {
                yield column;
            }
        }
    }

    public arrange(visibleRange: Range) {
        for (const column of this.columns.iterator()) {
            column.arrange(visibleRange, this.userResize);
        }

        const focusedWindow = this.getLastFocusedWindow();
        if (focusedWindow !== null) {
            focusedWindow.client.ensureTransientsVisible(this.desktop.clientArea);
        }
    }

    public onColumnAdded(column: Column, leftColumn: Column | null) {
        if (leftColumn === null) {
            this.columns.insertStart(column);
        } else {
            this.columns.insertAfter(column, leftColumn);
        }
        this.desktop.onLayoutChanged();
        // no auto scroll here: Hyprland's newTarget fits the new column
        // explicitly after the window lands in it
    }

    // Hyprland removeTarget: when the closing column is the last one and has
    // at most one window, pull the tape back by the column's width; after the
    // removal clamp the offset so the tape cannot dangle past the last column
    public onColumnRemoved(column: Column, passFocus: FocusPassing.Type) {
        const wasLastColumn = this.getRightColumn(column) === null;
        const hadSingleWindow = column.getWindowCount() <= 1;
        const removedWidthFraction = column.widthFraction;

        const isLastColumn = this.columns.length() === 1;
        const rightColumn = this.getRightColumn(column);
        const columnToFocus = isLastColumn ? null : this.getLeftColumn(column) ?? rightColumn;
        if (column === this.lastFocusedColumn) {
            this.lastFocusedColumn = columnToFocus;
        }

        // count the windows while the column still exists
        this.columns.remove(column);

        if (wasLastColumn && hadSingleWindow) {
            this.desktop.adjustScroll(-this.desktop.tilingArea.width * removedWidthFraction, true);
        }

        const maxOffset = Math.max(this.gridMaxExtent() - this.desktop.tilingArea.width, 1);
        this.desktop.setScroll(Math.min(Math.max(this.desktop.scrollX, 0), maxOffset), true);

        this.desktop.onLayoutChanged();
        this.desktop.autoAdjustScroll();
        if (columnToFocus !== null) {
            switch (passFocus) {
            case FocusPassing.Type.Immediate:
                columnToFocus.getWindowToFocus().focus();
                break;
            case FocusPassing.Type.OnUnfocus:
                this.focusPasser.request(columnToFocus.getWindowToFocus().client.kwinClient);
                break;
            }
        }
    }

    private gridMaxExtent() {
        let total = 0;
        for (const column of this.columns.iterator()) {
            total += column.getWidth();
        }
        return total;
    }

    public onColumnWidthChanged(column: Column) {
        this.desktop.onLayoutChanged();
        if (!this.userResize) {
            this.desktop.autoAdjustScroll();
        }
    }

    public onColumnFocused(column: Column, window: Window) {
        const lastFocusedColumn = this.getLastFocusedColumn();
        if (lastFocusedColumn !== null) {
            lastFocusedColumn.restoreToTiled(window);
        }
        this.lastFocusedColumn = column;
        // tape movement per the focus input mode set on the desktop (hard from
        // binds, click from clicks, soft with the min-visible gate otherwise)
        this.desktop.scrollToColumn(column, this.desktop.focusInputMode);
    }

    public onScreenSizeChanged() {
        // widths are fractions of the tiling area, so pixel geometry updates
        // automatically on the next arrange
        this.desktop.onLayoutChanged();
    }

    public onUserResizeStarted() {
        this.userResize = true;
    }

    public onUserResizeFinished() {
        this.userResize = false;
        this.userResizeFinishedDelayer.run();
    }

    public evacuateTail(targetGrid: Grid, startColumn: Column) {
        for (const column of this.columns.iteratorFrom(startColumn)) {
            column.moveToGrid(targetGrid, targetGrid.getLastColumn());
        }
    }

    public evacuate(targetGrid: Grid) {
        for (const column of this.columns.iterator()) {
            column.moveToGrid(targetGrid, targetGrid.getLastColumn());
        }
    }

    // Hyprland findBestNeighbor: pick the window of the target column whose
    // box overlaps the current window's vertical span; prefer the column's
    // last focused window, else the topmost overlap, else the first window
    public findBestNeighbor(window: Window, targetColumn: Column) {
        const currentGeometry = window.client.kwinClient.frameGeometry;
        const currentTop = currentGeometry.y;
        const currentBottom = currentGeometry.y + currentGeometry.height;

        const overlapping: Window[] = [];
        for (const candidate of targetColumn.getWindows()) {
            const geometry = candidate.client.kwinClient.frameGeometry;
            const candidateTop = geometry.y;
            const candidateBottom = geometry.y + geometry.height;
            if (candidateTop < currentBottom && candidateBottom > currentTop) {
                overlapping.push(candidate);
            }
        }

        if (overlapping.length > 0) {
            const lastFocused = targetColumn.getFocusTaker();
            if (lastFocused !== null && overlapping.includes(lastFocused)) {
                return lastFocused;
            }
            return overlapping[0];
        }

        return targetColumn.getFirstWindow();
    }

    public destroy() {
        this.userResizeFinishedDelayer.destroy();
    }
}