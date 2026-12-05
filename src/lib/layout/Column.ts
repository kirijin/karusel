class Column {
    public grid: Grid;

    // fraction of the usable width (scrolling:column_width, Omarchy default
    // 0.49), clamped to Hyprland's [0.05, 1.0] bounds on every write
    public widthFraction: number;
    private readonly windows: LinkedList<Window>;
    // fraction of the usable height each window gets; Hyprland SColumnData
    // targetSizes semantics
    private readonly targetSizes: number[];
    private focusTaker: Window | null;
    private static readonly minColumnWidth = 0.05;
    private static readonly maxColumnWidth = 1.0;
    private static readonly minRowHeight = 0.1;

    constructor(grid: Grid, leftColumn: Column | null, widthFraction?: number) {
        this.widthFraction = clamp(widthFraction ?? grid.config.columnWidth, Column.minColumnWidth, Column.maxColumnWidth);
        this.windows = new LinkedList();
        this.targetSizes = [];
        this.focusTaker = null;
        this.grid = grid;
        this.grid.onColumnAdded(this, leftColumn);
    }

    public moveToGrid(targetGrid: Grid, leftColumn: Column | null) {
        if (targetGrid === this.grid) {
            this.grid.moveColumn(this, leftColumn);
        } else {
            this.grid.onColumnRemoved(this, this.isFocused() ? FocusPassing.Type.Immediate : FocusPassing.Type.None);
            this.grid = targetGrid;
            targetGrid.onColumnAdded(this, leftColumn);
            for (const window of this.windows.iterator()) {
                window.client.kwinClient.desktops = [targetGrid.desktop.kwinDesktop];
            }
        }
    }

    public isToTheLeftOf(other: Column) {
        return this.grid.tape.index(this) < this.grid.tape.index(other);
    }

    public isToTheRightOf(other: Column) {
        return this.grid.tape.index(this) > this.grid.tape.index(other);
    }

    public moveWindowUp(window: Window) {
        this.windows.moveBack(window);
        this.swapTargetSizes(this.getWindowIndex(window), this.getWindowIndex(window) - 1);
        this.grid.desktop.onLayoutChanged();
    }

    public moveWindowDown(window: Window) {
        this.windows.moveForward(window);
        this.swapTargetSizes(this.getWindowIndex(window), this.getWindowIndex(window) + 1);
        this.grid.desktop.onLayoutChanged();
    }

    private swapTargetSizes(i: number, j: number) {
        if (i < 0 || j < 0 || i >= this.targetSizes.length || j >= this.targetSizes.length) {
            return;
        }
        const tmp = this.targetSizes[i];
        this.targetSizes[i] = this.targetSizes[j];
        this.targetSizes[j] = tmp;
    }

    public getWindowCount() {
        return this.windows.length();
    }

    public isEmpty() {
        return this.getWindowCount() === 0;
    }

    public getFirstWindow(): Window {
        return this.windows.getFirst()!;
    }

    public getLastWindow(): Window {
        return this.windows.getLast()!;
    }

    public getAboveWindow(window: Window) {
        return this.windows.getPrev(window);
    }

    public getBelowWindow(window: Window) {
        return this.windows.getNext(window);
    }

    public *getWindows() {
        yield* this.windows.iterator();
    }

    // pixel width on screen: the tape strip size (fullscreen_on_one_column
    // makes a lone column span the usable width)
    public getWidth() {
        return this.grid.tape.stripSize(this.grid.tape.index(this));
    }

    public setWidthFraction(fraction: number, applyScroll: boolean) {
        const clamped = clamp(fraction, Column.minColumnWidth, Column.maxColumnWidth);
        if (clamped === this.widthFraction && applyScroll) {
            return;
        }
        this.widthFraction = clamped;
        this.grid.onColumnWidthChanged(this);
        if (applyScroll) {
            const index = this.grid.tape.index(this);
            this.grid.desktop.tape.centerOrFitStrip(index);
        }
        this.grid.desktop.onLayoutChanged();
    }

    public adjustWidthFraction(delta: number, applyScroll: boolean) {
        this.setWidthFraction(this.widthFraction + delta, applyScroll);
    }

    public updateWidth() {
        // karusel widths are fractions of the tiling area; nothing to re-derive
    }

    // x position of the left edge in tape coordinates
    public getLeft() {
        return this.grid.tape.stripStart(this.grid.tape.index(this));
    }

    // x position of the right edge in tape coordinates
    public getRight() {
        const index = this.grid.tape.index(this);
        return this.grid.tape.stripStart(index) + this.grid.tape.stripSize(index);
    }

    // Hyprland resizeTarget, horizontal part. Dragging the left (inner) edge
    // keeps the right edge stationary on screen, dragging the right (outer)
    // edge keeps the left edge fixed; both clamp to [0.05, 1.0].
    public onUserResizeWidth(startFraction: number, deltaPx: number, resizingLeftSide: boolean) {
        const usableWidth = Math.max(1, this.grid.desktop.tilingArea.width);
        const oldFraction = this.widthFraction;
        const requestedDelta = (resizingLeftSide ? -deltaPx : deltaPx) / usableWidth;

        let newFraction = clamp(startFraction + requestedDelta, Column.minColumnWidth, Column.maxColumnWidth);
        let actualDelta = newFraction - oldFraction;

        if (resizingLeftSide) {
            const onScreenStart = this.getLeft() - this.grid.desktop.scrollX;
            if (actualDelta * usableWidth > onScreenStart) {
                actualDelta = clamp(onScreenStart / usableWidth, oldFraction - Column.maxColumnWidth, Column.maxColumnWidth - oldFraction);
                newFraction = oldFraction + actualDelta;
                actualDelta = newFraction - oldFraction;
            }
        } else {
            const onScreenEnd = this.getRight() - this.grid.desktop.scrollX;
            if (onScreenEnd + actualDelta * usableWidth > usableWidth) {
                actualDelta = clamp((usableWidth - onScreenEnd) / usableWidth, oldFraction - Column.maxColumnWidth, Column.maxColumnWidth - oldFraction);
                newFraction = oldFraction + actualDelta;
                actualDelta = newFraction - oldFraction;
            }
        }

        if (actualDelta !== 0) {
            this.widthFraction = oldFraction + actualDelta;
            if (resizingLeftSide) {
                // keep the right edge stationary
                this.grid.desktop.adjustScroll(actualDelta * usableWidth, false);
            }
            this.grid.onColumnWidthChanged(this);
        }

        this.grid.desktop.onLayoutChanged();
    }

    // Hyprland resizeTarget, vertical part: height moves between the window
    // and its neighbor within the column, floor at MIN_ROW_HEIGHT
    public adjustWindowHeight(window: Window, deltaPx: number, top: boolean) {
        const otherWindow = top ? this.windows.getPrev(window) : this.windows.getNext(window);
        if (otherWindow === null) {
            return;
        }

        const usableHeight = Math.max(1, this.grid.desktop.tilingArea.height);
        const adjust = deltaPx / usableHeight;
        const windowIndex = this.getWindowIndex(window);
        const otherIndex = this.getWindowIndex(otherWindow);

        const windowSize = this.targetSizes[windowIndex];
        const otherSize = this.targetSizes[otherIndex];
        const clampedAdjust = clamp(
            adjust,
            -windowSize + Column.minRowHeight,
            otherSize - Column.minRowHeight,
        );

        if (clampedAdjust === 0) {
            return;
        }

        this.targetSizes[windowIndex] = windowSize + clampedAdjust;
        this.targetSizes[otherIndex] = otherSize - clampedAdjust;
        this.grid.desktop.onLayoutChanged();
    }

    public getTargetSize(window: Window) {
        return this.targetSizes[this.getWindowIndex(window)];
    }

    public getTargetSizeAtIndex(index: number) {
        return this.targetSizes[index] ?? 1;
    }

    public getWindowIndex(window: Window) {
        let index = 0;
        for (const candidate of this.windows.iterator()) {
            if (candidate === window) {
                return index;
            }
            index++;
        }
        return 0;
    }

    // Hyprland SColumnData::add/remove: an added window gets 1/(n+1), every
    // existing size scales by n/(n+1); removal renormalizes the rest to 1
    public addWindow(window: Window, index: number) {
        const n = this.windows.length();
        const newSize = 1 / (n + 1);

        for (let i = 0; i < n; i++) {
            this.targetSizes[i] *= n / (n + 1);
        }

        this.windowsInsertAtIndex(window, index);
        this.targetSizes.splice(index, 0, newSize);

        this.grid.desktop.onLayoutChanged();
    }

    public removeWindow(window: Window) {
        const index = this.getWindowIndex(window);
        this.windows.remove(window);
        this.targetSizes.splice(index, 1);

        if (this.targetSizes.length > 0) {
            let total = 0;
            for (const size of this.targetSizes) {
                total += size;
            }
            if (total > 0) {
                for (let i = 0; i < this.targetSizes.length; i++) {
                    this.targetSizes[i] /= total;
                }
            }
        }

        this.grid.desktop.onLayoutChanged();
    }

    private windowsInsertAtIndex(window: Window, index: number) {
        if (index <= 0) {
            this.windows.insertStart(window);
        } else {
            const prev = this.windows.getItemAtIndex(index - 1);
            if (prev === null) {
                this.windows.insertEnd(window);
            } else {
                this.windows.insertAfter(window, prev);
            }
        }
    }

    public resizeWindows() {
        // karusel: window heights are driven by targetSizes
    }

    public getFocusTaker() {
        if (this.focusTaker === null || !this.windows.contains(this.focusTaker)) {
            return null;
        }
        return this.focusTaker;
    }

    public getWindowToFocus() {
        // the column's last focused window, like Hyprland's lastFocusedTarget
        return this.getFocusTaker() ?? this.windows.getFirst()!;
    }

    public isFocused() {
        const lastFocusedWindow = this.grid.getLastFocusedWindow();
        if (lastFocusedWindow === null) {
            return false;
        }
        return lastFocusedWindow.column === this && lastFocusedWindow.isFocused();
    }

    public arrange(x: number, visibleRange: Range, forceOpaque: boolean) {
        if (this.grid.config.offScreenOpacity < 1.0 && !forceOpaque) {
            const opacity = Range.contains(visibleRange, this) ? 100 : this.grid.config.offScreenOpacity;
            for (const window of this.windows.iterator()) {
                window.client.kwinClient.opacity = opacity;
            }
        }

        // Hyprland's targetBoxWithGaps: windows are inset by gaps_in on the
        // left and right, and vertically between neighbors (no top inset for
        // the first window, no bottom inset for the last)
        const tape = this.grid.tape;
        const index = tape.index(this);
        const strip = tape.stripBox(index);
        const gap = this.grid.config.gapsInnerHorizontal;
        const windowCount = this.windows.length();

        let y = this.grid.desktop.tilingArea.y;
        let j = 0;
        for (const window of this.windows.iterator()) {
            const box = tape.targetBox(index, j);
            const top = Math.round(y + (j > 0 ? gap : 0));
            const height = Math.round(box.height - (j > 0 ? gap : 0) - (j < windowCount - 1 ? gap : 0));
            const left = Math.round(this.grid.desktop.tilingArea.x + strip.x + gap);
            const width = Math.round(strip.width - 2 * gap);
            window.arrange(left, top, width, height);
            y += Math.round(box.height);
            j++;
        }
    }

    public onWindowAdded(window: Window, bottom: boolean, index?: number) {
        if (index === undefined) {
            index = bottom ? this.windows.length() : 0;
        }
        this.addWindow(window, index);

        if (window.isFocused()) {
            this.onWindowFocused(window);
        }
    }

    public onWindowRemoved(window: Window, passFocus: FocusPassing.Type) {
        const lastWindow = this.windows.length() === 1;
        const windowToFocus = this.getAboveWindow(window) ?? this.getBelowWindow(window);

        this.removeWindow(window);

        if (window === this.focusTaker) {
            this.focusTaker = windowToFocus;
        }

        if (lastWindow) {
            console.assert(this.isEmpty());
            this.destroy(passFocus);
        } else {
            if (windowToFocus !== null) {
                switch (passFocus) {
                case FocusPassing.Type.Immediate:
                    windowToFocus.focus();
                    break;
                case FocusPassing.Type.OnUnfocus:
                    this.grid.focusPasser.request(windowToFocus.client.kwinClient);
                    break;
                }
            }
        }
    }

    public onWindowFocused(window: Window) {
        this.grid.onColumnFocused(this, window);
        this.focusTaker = window;
    }

    public restoreToTiled(focusedWindow: Window) {
        const lastFocusedWindow = this.getFocusTaker();
        if (lastFocusedWindow !== null && lastFocusedWindow !== focusedWindow) {
            lastFocusedWindow.restoreToTiled();
        }
    }

    private destroy(passFocus: FocusPassing.Type) {
        this.grid.onColumnRemoved(this, passFocus);
    }
}