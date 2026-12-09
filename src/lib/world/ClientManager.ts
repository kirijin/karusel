class ClientManager {
    private readonly config: ClientManager.Config;
    private readonly clientMap: Map<KwinClient, ClientWrapper>;
    private lastFocusedClient: KwinClient | null;
    private readonly windowRuleEnforcer: WindowRuleEnforcer;

    constructor(
        config: ClientManager.Config,
        private readonly world: World,
        private readonly desktopManager: DesktopManager,
        private readonly pinManager: PinManager,
    ) {
        this.world = world;
        this.config = config;
        this.desktopManager = desktopManager;
        this.pinManager = pinManager;
        this.clientMap = new Map();
        this.lastFocusedClient = null;

        let parsedWindowRules: WindowRule[] = [];
        try {
            parsedWindowRules = JSON.parse(config.windowRules);
        } catch (error: any) {
            notificationInvalidWindowRules.sendEvent();
            log("failed to parse windowRules:", error);
        }
        this.windowRuleEnforcer = new WindowRuleEnforcer(parsedWindowRules);
    }

    public addClient(kwinClient: KwinClient) {
        console.assert(!this.hasClient(kwinClient));

        let constructState: (client: ClientWrapper) => ClientState.State;
        let desktop: Desktop | undefined;
        if (kwinClient.dock) {
            constructState = () => new ClientState.Docked(this.world, kwinClient);
        } else if (
            Clients.canTileEver(kwinClient) &&
            this.windowRuleEnforcer.shouldTile(kwinClient) &&
            (desktop = this.desktopManager.getDesktopForClient(kwinClient)) !== undefined
        ) {
            Clients.makeTileable(kwinClient);
            console.assert(Clients.canTileNow(kwinClient));
            constructState = (client) => new ClientState.Tiled(this.world, client, desktop!.grid);
        } else {
            constructState = (client: ClientWrapper) => new ClientState.Floating(this.world, client);
        }

        const client = new ClientWrapper(
            kwinClient,
            constructState,
            this.findTransientFor(kwinClient),
            this.windowRuleEnforcer.initClientSignalManager(this.world, kwinClient),
            () => this.onClientFocused(kwinClient),
        );
        this.clientMap.set(kwinClient, client);
    }

    public removeClient(kwinClient: KwinClient, passFocus: FocusPassing.Type) {
        console.assert(this.hasClient(kwinClient));
        const client = this.clientMap.get(kwinClient);
        if (client === undefined) {
            return;
        }
        if (kwinClient !== this.lastFocusedClient) {
            passFocus = FocusPassing.Type.None;
        }
        const state = client.stateManager.getState();
        if (state instanceof ClientState.Tiled) {
            // closing a tiled window: KWin auto-focuses another window next;
            // mark that activation hard so the camera centers it (niri)
            this.world.setPendingFocusMode("hard");
        }
        client.destroy(passFocus);
        this.clientMap.delete(kwinClient);
    }

    public willPassFocusOnRemove(kwinClient: KwinClient) {
        return kwinClient === this.lastFocusedClient && this.findTiledWindow(kwinClient) !== null;
    }

    private findTransientFor(kwinClient: KwinClient) {
        if (!kwinClient.transient || kwinClient.transientFor === null) {
            return null;
        }

        const transientFor = this.clientMap.get(kwinClient.transientFor);
        if (transientFor === undefined) {
            return null;
        }

        return transientFor;
    }

    public tileKwinClient(kwinClient: KwinClient, desktop: Desktop) {
        const client = this.clientMap.get(kwinClient);
        if (client === undefined) {
            return;
        }
        this.tileClient(client, desktop);
    }

    public tileClient(client: ClientWrapper, desktop: Desktop) {
        const state = client.stateManager.getState();
        if (state instanceof ClientState.Tiled) {
            return;
        }
        client.stateManager.setState(() => new ClientState.Tiled(this.world, client, desktop.grid), FocusPassing.Type.None);
    }

    public minimizeTiledClient(client: ClientWrapper) {
        // niri: minimize closes the column; karusel focuses the neighbor
        // itself (Immediate) and marks the activation hard so the camera
        // centers the newly focused window instead of relying on KWin's
        // focus chain (whose activation would arrive before the hard flag
        // is set and resolve as soft/uncentered)
        this.world.setPendingFocusMode("hard");
        client.stateManager.setState(() => new ClientState.Floating(this.world, client), FocusPassing.Type.Immediate);
    }

    public floatClient(client: ClientWrapper) {
        if (client.stateManager.getState() instanceof ClientState.Floating) {
            return;
        }
        client.stateManager.setState(() => new ClientState.Floating(this.world, client), FocusPassing.Type.None);
    }

    public floatKwinClient(kwinClient: KwinClient) {
        const client = this.clientMap.get(kwinClient);
        if (client === undefined) {
            return;
        }
        this.floatClient(client);
    }

    public pinClient(kwinClient: KwinClient) {
        const client = this.clientMap.get(kwinClient);
        if (client === undefined) {
            return;
        }
        if (client.getMaximizedMode() !== MaximizedMode.Unmaximized) {
            // the client is not really kwin-tiled, just maximized
            kwinClient.tile = null;
            return;
        }
        client.stateManager.setState(() => new ClientState.Pinned(this.world, this.pinManager, this.desktopManager, kwinClient), FocusPassing.Type.None);
        this.pinManager.addClient(kwinClient);
        for (const desktop of this.desktopManager.getDesktopsForClient(kwinClient)) {
            desktop.onPinsChanged();
        }
    }

    public unpinClient(kwinClient: KwinClient) {
        const client = this.clientMap.get(kwinClient);
        if (client === undefined) {
            return;
        }
        console.assert(client.stateManager.getState() instanceof ClientState.Pinned);
        client.stateManager.setState(() => new ClientState.Floating(this.world, client), FocusPassing.Type.None);
        this.pinManager.removeClient(kwinClient);
        for (const desktop of this.desktopManager.getDesktopsForClient(kwinClient)) {
            desktop.onPinsChanged();
        }
    }

    public toggleFloatingClient(kwinClient: KwinClient) {
        const client = this.clientMap.get(kwinClient);
        if (client === undefined) {
            return;
        }

        const clientState = client.stateManager.getState();
        if ((clientState instanceof ClientState.Floating || clientState instanceof ClientState.Pinned) && Clients.canTileEver(kwinClient)) {
            Clients.makeTileable(kwinClient);
            const desktop = this.desktopManager.getDesktopForClient(kwinClient);
            if (desktop === undefined) {
                return;
            }
            this.tileClient(client, desktop);
        } else if (clientState instanceof ClientState.Tiled) {
            client.stateManager.setState(() => new ClientState.Floating(this.world, client), FocusPassing.Type.None);
        }
    }

    public findClient(kwinClient: KwinClient) {
        return this.clientMap.get(kwinClient);
    }

    public hasClient(kwinClient: KwinClient) {
        return this.clientMap.has(kwinClient);
    }

    // Hyprland focusOnInput, input mode resolution:
    //  - a pending mode (set by a keybind action or the focus passer) wins
    //  - otherwise: follow_focus 0 -> no tape motion ever; cursor inside the
    //    window -> click (follow_focus 1) or soft (follow_focus 2); any other
    //    activation (app grabs focus) -> soft
    public onClientFocused(kwinClient: KwinClient) {
        this.lastFocusedClient = kwinClient;
        const window = this.findTiledWindow(kwinClient);
        if (window === null) {
            return;
        }

        const mode = this.resolveFocusInputMode(kwinClient);
        window.column.grid.desktop.focusInputMode = mode;
        window.onFocused();
    }

    private resolveFocusInputMode(kwinClient: KwinClient) {
        const pending = this.world.consumePendingFocusMode();
        if (pending !== null && pending !== "none") {
            return pending;
        }

        if (this.config.followFocus === 0) {
            return "none";
        }

        if (rectContainsPoint(roundQtRect(kwinClient.frameGeometry), Workspace.cursorPos)) {
            return this.config.followFocus === 1 ? "click" : "soft";
        }

        return "soft";
    }

    public findTiledWindow(kwinClient: KwinClient) {
        const client = this.clientMap.get(kwinClient);
        if (client === undefined) {
            return null;
        }

        return this.findTiledWindowOfClient(client);
    }

    private findTiledWindowOfClient(client: ClientWrapper): Window | null {
        const clientState = client.stateManager.getState();
        if (clientState instanceof ClientState.Tiled) {
            return clientState.window;
        } else if (client.transientFor !== null) {
            return this.findTiledWindowOfClient(client.transientFor);
        } else {
            return null;
        }
    }

    private removeAllClients() {
        for (const kwinClient of Array.from(this.clientMap.keys())) {
            this.removeClient(kwinClient, FocusPassing.Type.None);
        }
    }

    public destroy() {
        this.removeAllClients();
    }
}

namespace ClientManager {
    export interface Config {
        followFocus: number; // 0 no motion, 1 clicks move, 2 focus-follows-mouse
        windowRules: string;
    }
}