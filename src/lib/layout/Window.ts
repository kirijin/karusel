class Window {
    public column: Column;
    public readonly client: ClientWrapper;
    public readonly focusedState: Window.State;
    private skipArrange: boolean;

    constructor(client: ClientWrapper, column: Column) {
        this.client = client;

        let maximizedMode = this.client.getMaximizedMode();
        if (maximizedMode === undefined) {
            maximizedMode = MaximizedMode.Unmaximized; // defaulting to unmaximized, as this is set in Tiled.prepareClientForTiling
        }
        this.focusedState = {
            fullScreen: this.client.kwinClient.fullScreen,
            maximizedMode: maximizedMode,
        };

        this.skipArrange = this.client.kwinClient.fullScreen || maximizedMode !== MaximizedMode.Unmaximized;
        this.column = column;
        column.onWindowAdded(this, true);
    }

    public moveToColumn(targetColumn: Column, bottom: boolean, passFocus: FocusPassing.Type) {
        if (targetColumn === this.column) {
            return;
        }
        this.column.onWindowRemoved(this, passFocus);
        this.column = targetColumn;
        targetColumn.onWindowAdded(this, bottom);
    }

    // Hyprland DnD: move into a column at a given position (pointer drop)
    public moveToColumnAtIndex(targetColumn: Column, index: number, passFocus: FocusPassing.Type) {
        if (targetColumn === this.column) {
            return;
        }
        this.column.onWindowRemoved(this, passFocus);
        this.column = targetColumn;
        targetColumn.onWindowAdded(this, false, index);
    }

    public arrange(x: number, y: number, width: number, height: number) {
        if (this.skipArrange) {
            // window is maximized, fullscreen, or being manually resized, prevent fighting with the user
            return;
        }
        if (this.client.kwinClient.minimized) {
            // Hyprland keeps minimized windows tiled: the window stays in its
            // column, hidden, and returns to the same slot on unminimize
            return;
        }

        this.client.place(x, y, width, height);
    }

    public focus() {
        this.client.focus();
        const kwinClient = this.client.kwinClient;
        if (!this.isFocused()) {
            // in some situations focus assignment just doesn't work, let's do it later
            this.column.grid.focusPasser.request(kwinClient);
        }
    }

    public isFocused() {
        return this.client.isFocused();
    }

    public onFocused() {
        this.column.onWindowFocused(this);
    }

    public raise() {
        this.client.raise();
    }

    public restoreToTiled() {
        if (this.isFocused()) {
            return;
        }
        this.client.setFullScreen(false);
        this.client.setMaximize(false, false);
        this.column.markArrangeDirty();
    }

    public onMaximizedChanged(maximizedMode: MaximizedMode) {
        const maximized = maximizedMode !== MaximizedMode.Unmaximized;
        this.skipArrange = maximized;
        if (this.isFocused()) {
            this.focusedState.maximizedMode = maximizedMode;
        }
        this.column.markArrangeDirty();
        this.column.grid.desktop.onLayoutChanged();
    }

    public onFullScreenChanged(fullScreen: boolean) {
        this.skipArrange = fullScreen;
        if (this.isFocused()) {
            this.focusedState.fullScreen = fullScreen;
        }
        this.column.markArrangeDirty();
        this.column.grid.desktop.onLayoutChanged();
    }

    public onFrameGeometryChanged() {
        // a tiled window resized by the app is put back by the next arrange
        // (Hyprland does the same: tiled geometry is layout-owned)
        this.column.markArrangeDirty();
        this.column.grid.desktop.onLayoutChanged();
    }

    public destroy(passFocus: FocusPassing.Type) {
        this.column.onWindowRemoved(this, passFocus);
    }
}

namespace Window {
    export interface State {
        fullScreen: boolean;
        maximizedMode: MaximizedMode;
    }
}
