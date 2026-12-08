class Desktop {
    public readonly grid: Grid;
    // per-workspace layout mode, cycling like Omarchy's
    // omarchy-hyprland-workspace-layout-toggle: dwindle -> floating ->
    // scrolling -> dwindle
    public mode: Desktop.Mode;
    public readonly dwindleTree: DwindleTree<ClientWrapper>;
    // windows the floating mode floated (Omarchy's omarchy-mode-floated tag);
    // only these are re-tiled when the mode ends
    public readonly floatingOwned = new Set<ClientWrapper>();
    public floatingCascade = 0;
    private gestureScrollXInitial: number | null;
    private dirty: boolean;
    private dirtyScroll: boolean;
    private dirtyPins: boolean;
    public clientArea: QmlRect;
    public tilingArea: QmlRect;
    // how the current focus change should drive the tape; mirrors Hyprland's
    // eInputMode (INPUT_MODE_SOFT/CLICK/HARD)
    public focusInputMode: Desktop.InputMode;

    constructor(
        public readonly kwinDesktop: KwinDesktop,
        private readonly pinManager: PinManager,
        private readonly desktopConfig: Desktop.Config,
        private readonly getScreen: () => Output,
        private readonly layoutConfig: LayoutConfig,
        focusPasser: FocusPassing.Passer,
    ) {
        this.gestureScrollXInitial = null;
        this.dirty = true;
        this.dirtyScroll = true;
        this.dirtyPins = true;
        this.focusInputMode = "none";
        this.mode = "scrolling";
        this.dwindleTree = new DwindleTree<ClientWrapper>();
        this.clientArea = Desktop.getClientArea(this.getScreen(), kwinDesktop);
        this.tilingArea = Desktop.getTilingArea(this.clientArea, kwinDesktop, pinManager, desktopConfig);
        this.grid = new Grid(this, layoutConfig, focusPasser);
    }

    // the tape is owned by the grid (it reads the column list directly)
    public get tape() {
        return this.grid.tape;
    }

    public updateArea() {
        const newClientArea = Desktop.getClientArea(this.getScreen(), this.kwinDesktop);
        if (rectEquals(newClientArea, this.clientArea) && !this.dirtyPins) {
            return;
        }
        this.clientArea = newClientArea;
        this.tilingArea = Desktop.getTilingArea(newClientArea, this.kwinDesktop, this.pinManager, this.desktopConfig);
        this.dirty = true;
        this.dirtyScroll = true;
        this.dirtyPins = false;
        this.grid.onScreenSizeChanged();
        this.autoAdjustScroll();
    }

    private static getClientArea(screen: Output, kwinDesktop: KwinDesktop) {
        return Workspace.clientArea(ClientAreaOption.PlacementArea, screen, kwinDesktop);
    }

    private static getTilingArea(clientArea: QmlRect, kwinDesktop: KwinDesktop, pinManager: PinManager, config: Desktop.Config) {
        const availableSpace = pinManager.getAvailableSpace(kwinDesktop, clientArea);
        const top = availableSpace.top + config.marginTop;
        const bottom = availableSpace.bottom - config.marginBottom;
        const left = availableSpace.left + config.marginLeft;
        const right = availableSpace.right - config.marginRight;
        return Qt.rect(
            left,
            top,
            right - left,
            bottom - top,
        );
    }

    // Hyprland focusOnInput: how a focus change moves the tape
    //  - soft:    require follow_min_visible of the column to be on screen
    //  - click:   move unless the column is fully visible
    //  - hard:    always move (binds, spawn)
    //  - none:    move only if the column is not visible at all (housekeeping
    //             after layout changes)
    public scrollToColumn(column: Column, mode: Desktop.InputMode) {
        const index = this.tape.index(column);
        if (index < 0 || this.scrollInhibited) {
            return;
        }

        if (mode === "soft") {
            const minVisible = clamp(this.layoutConfig.followMinVisible, 0, 1);
            if (minVisible > 0 && this.tape.visibleFraction(index) >= minVisible) {
                // the column is already sufficiently visible - leave the tape
                // alone; below follow_min_visible the tape follows focus
                return;
            }
        }

        if (this.tape.isStripVisible(index, true) && mode !== "hard" && mode !== "none") {
            return;
        }
        if (mode === "none" && this.tape.isStripVisible(index, false)) {
            return;
        }

        const offsetBefore = Math.round(this.tape.offset);
        this.tape.centerOrFitStrip(index);
        console.warn("KaruselTrace: scroll mode=" + mode + " index=" + index + " offset " + offsetBefore + " -> " + Math.round(this.tape.offset));
        this.onLayoutChanged();
    }

    public centerOrFitVisibleColumn(column: Column) {
        const index = this.tape.index(column);
        if (index < 0 || this.scrollInhibited) {
            return;
        }
        this.tape.centerOrFitStrip(index);
        this.onLayoutChanged();
    }

    public autoAdjustScroll() {
        const focusedColumn = this.grid.getLastFocusedColumn();
        if (focusedColumn === null || focusedColumn.grid !== this.grid) {
            return;
        }

        this.scrollToColumn(focusedColumn, "none");
    }

    private getVisibleRange(scrollX: number) {
        return Range.create(scrollX, this.tilingArea.width);
    }

    public getCurrentVisibleRange() {
        // camera policy first: content that fits is centered (Hyprland's
        // calculateCameraOffset), an overflowing negative offset resets to 0
        this.tape.cameraOffset();
        return this.getVisibleRange(this.scrollX);
    }

    public get scrollX() {
        return this.grid.tape.offset;
    }

    private clampScrollX(x: number) {
        // Hyprland clamps the offset to [0, ∞); upper bounds fall out of the
        // fit/center clamps
        return Math.max(x, 0);
    }

    public setScroll(x: number, force: boolean) {
        if (this.scrollInhibited) {
            return;
        }
        const oldScrollX = this.scrollX;
        this.tape.setOffset(force ? x : this.clampScrollX(x));
        if (this.scrollX !== oldScrollX) {
            this.onLayoutChanged();
        }
        this.dirtyScroll = false;
    }

    public adjustScroll(dx: number, force: boolean) {
        this.setScroll(this.scrollX + dx, force);
    }

    // touchpad gesture: the tape moves with the finger (Hyprland's moveTape).
    // The tape may scroll away from the focused window; focus does not follow.
    // The gesture progress reported by the QML handler is cumulative, so the
    // position is computed from the gesture's start each time.
    public gestureScroll(amount: number) {
        if (!this.desktopConfig.gestureScroll || this.scrollInhibited) {
            return;
        }
        if (this.gestureScrollXInitial === null) {
            this.gestureScrollXInitial = this.scrollX;
        }
        if (this.desktopConfig.gestureScrollInvert) {
            amount = -amount;
        }
        this.setScroll(this.gestureScrollXInitial + this.desktopConfig.gestureScrollStep * amount, false);
    }

    private clampTapeOffset() {
        const maxExtent = this.tape.maxExtent();
        const clampTo = Math.max(maxExtent - this.tilingArea.width, 1);
        if (this.tape.offset > clampTo) {
            this.tape.setOffset(clampTo);
            this.onLayoutChanged();
        }
    }

    // gesture finished: clamp the tape so it cannot dangle past the last
    // column (Hyprland removeTarget's offset clamp)
    public gestureScrollFinish() {
        this.clampTapeOffset();
        this.gestureScrollXInitial = null;
    }

    // snapToGrid: nearest column offset by the fit method, ties broken by the
    // column center's distance to the viewport center. Returns the column, or
    // null when there are no columns.
    public snapToGrid() {
        const index = this.tape.snapToProjectedOffset(this.tape.normalizedOffset());
        this.onLayoutChanged();
        if (index < 0) {
            return null;
        }
        return this.grid.getColumnAtIndex(index);
    }

    // layoutmsg "inhibit_scroll": freeze the tape of the current workspace
    private scrollInhibited = false;

    public get isScrollInhibited() {
        return this.scrollInhibited;
    }

    public inhibitScroll() {
        this.scrollInhibited = true;
    }

    public uninhibitScroll() {
        this.scrollInhibited = false;
    }

    public arrange() {
        this.updateArea();
        if (!this.dirty) {
            return;
        }
        if (this.mode === "scrolling") {
            this.grid.arrange(this.getCurrentVisibleRange());
        } else if (this.mode === "dwindle") {
            this.arrangeDwindle();
        }
        // floating mode: windows are placed by their floating states
        this.dirty = false;
    }

    private arrangeDwindle() {
        const gapsIn = this.grid.config.gapsInnerHorizontal;
        this.dwindleTree.recalc(roundQtRect(this.tilingArea));
        for (const client of this.dwindleTree.order()) {
            const rect = this.dwindleTree.windowRectOf(client, roundQtRect(this.tilingArea), gapsIn, { left: gapsIn, right: gapsIn, top: 0, bottom: 0 });
            if (rect === null) {
                continue;
            }
            const state = client.stateManager.getState();
            if (state instanceof ClientState.Dwindled) {
                state.arrange(rect);
            }
        }
        const focused = this.grid.getLastFocusedWindow();
        if (focused !== null) {
            focused.client.ensureTransientsVisible(this.clientArea);
        }
    }

    // tiled windows of the tape in layout order (columns left to right, top to
    // bottom), used when switching the workspace mode
    public getTapedClients() {
        const clients: ClientWrapper[] = [];
        for (let i = 0; i < this.grid.getColumnCount(); i++) {
            const column = this.grid.getColumnAtIndex(i);
            if (column === null) {
                continue;
            }
            for (const window of column.getWindows()) {
                clients.push(window.client);
            }
        }
        return clients;
    }

    public forceArrange() {
        this.dirty = true;
    }

    public onLayoutChanged() {
        this.dirty = true;
        this.dirtyScroll = true;
    }

    public onPinsChanged() {
        this.dirty = true;
        this.dirtyScroll = true;
        this.dirtyPins = true;
    }

    public destroy() {
        this.grid.destroy();
    }
}

namespace Desktop {
    export interface Config {
        marginTop: number;
        marginBottom: number;
        marginLeft: number;
        marginRight: number;
        gestureScroll: boolean;
        gestureScrollInvert: boolean;
        gestureScrollStep: number;
    }

    export type InputMode = "hard" | "click" | "soft" | "none";
    export type Mode = "scrolling" | "dwindle" | "floating";
}