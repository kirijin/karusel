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
            // Hyprland: a window opening on a floating workspace floats from
            // its first frame (the window rule floats it with a size and
            // position); on a dwindle workspace it splits the focused pane
            if (desktop.mode === "floating") {
                constructState = (client) => {
                    const state = new ClientState.Floating(this.world, client, false);
                    desktop!.floatingOwned.add(client);
                    // omarchy open_position: centered, stepped from the last
                    const rect = FloatingMode.openRect(
                        { x: desktop!.clientArea.x, y: desktop!.clientArea.y, width: desktop!.clientArea.width, height: desktop!.clientArea.height },
                        desktop!.floatingCascade,
                    );
                    desktop!.floatingCascade++;
                    client.place(rect.x, rect.y, rect.width, rect.height);
                    return state;
                };
            } else if (desktop.mode === "dwindle") {
                const openingOn = this.findDwindleOpenTarget(desktop, kwinClient);
                constructState = (client) => new ClientState.Dwindled(this.world, client, desktop!, openingOn);
            } else {
                constructState = (client) => new ClientState.Tiled(this.world, client, desktop!.grid);
            }
        } else {
            constructState = (client: ClientWrapper) => new ClientState.Floating(this.world, client, false);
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

    public minimizeClient(kwinClient: KwinClient) {
        const client = this.clientMap.get(kwinClient);
        if (client === undefined) {
            return;
        }
        if (client.stateManager.getState() instanceof ClientState.Tiled) {
            // Hyprland keeps minimized windows tiled: the window stays in its
            // column, hidden; unminimizing returns it to the same slot
            client.kwinClient.minimized = true;
        }
    }

    public tileClientIntoMode(client: ClientWrapper, desktop: Desktop) {
        const state = client.stateManager.getState();
        if (state instanceof ClientState.Tiled || state instanceof ClientState.Dwindled) {
            return;
        }
        // tile into the workspace's current layout mode
        if (desktop.mode === "dwindle") {
            client.stateManager.setState(() => new ClientState.Dwindled(this.world, client, desktop, desktop.dwindleTree.firstLeaf() ?? undefined), FocusPassing.Type.None);
        } else {
            client.stateManager.setState(() => new ClientState.Tiled(this.world, client, desktop.grid), FocusPassing.Type.None);
        }
        desktop.floatingOwned.delete(client);
    }

    public tileKwinClientIntoMode(kwinClient: KwinClient, desktop: Desktop) {
        const client = this.clientMap.get(kwinClient);
        if (client === undefined) {
            return;
        }
        this.tileClientIntoMode(client, desktop);
    }

    public floatClient(client: ClientWrapper) {
        if (client.stateManager.getState() instanceof ClientState.Floating) {
            return;
        }
        client.stateManager.setState(() => new ClientState.Floating(this.world, client, true), FocusPassing.Type.None);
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
        client.stateManager.setState(() => new ClientState.Floating(this.world, client, false), FocusPassing.Type.None);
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
            this.tileClientIntoMode(client, desktop);
        } else if (clientState instanceof ClientState.Tiled || clientState instanceof ClientState.Dwindled) {
            client.stateManager.setState(() => new ClientState.Floating(this.world, client, true), FocusPassing.Type.None);
        }
    }

    public findClient(kwinClient: KwinClient) {
        return this.clientMap.get(kwinClient);
    }

    // transition helpers: move a window between layout states (mode switch)

    public tileFromLayout(client: ClientWrapper, desktop: Desktop) {
        client.stateManager.setState(() => new ClientState.Tiled(this.world, client, desktop.grid), FocusPassing.Type.None);
        desktop.floatingOwned.delete(client);
    }

    public dwindleFromLayout(client: ClientWrapper, desktop: Desktop, openingOn: ClientWrapper | undefined) {
        client.stateManager.setState(() => new ClientState.Dwindled(this.world, client, desktop, openingOn), FocusPassing.Type.None);
        desktop.floatingOwned.delete(client);
    }

    public floatFromLayout(client: ClientWrapper, desktop: Desktop) {
        const spot = roundQtRect(client.kwinClient.frameGeometry);
        client.stateManager.setState(() => new ClientState.Floating(this.world, client, false), FocusPassing.Type.None);
        const rect = FloatingMode.placeFromTiled(
            { x: desktop.clientArea.x, y: desktop.clientArea.y, width: desktop.clientArea.width, height: desktop.clientArea.height },
            spot,
            desktop.floatingCascade,
        );
        desktop.floatingCascade++;
        desktop.floatingOwned.add(client);
        client.place(rect.x, rect.y, rect.width, rect.height);
    }

    // tiled/dwindle/floating windows of a desktop, for focus navigation and
    // mode transitions
    public getLayoutClients(desktop: Desktop) {
        const clients: ClientWrapper[] = [];
        for (const client of this.clientMap.values()) {
            const kwinClient = client.kwinClient;
            if (kwinClient.desktops.length > 0 && !kwinClient.desktops.includes(desktop.kwinDesktop)) {
                continue;
            }
            const state = client.stateManager.getState();
            if (state instanceof ClientState.Tiled || state instanceof ClientState.Dwindled || state instanceof ClientState.Floating || state instanceof ClientState.Pinned) {
                clients.push(client);
            }
        }
        return clients;
    }

    // Hyprland dwindle addTarget: a new window opens on the window under the
    // cursor, or on the focused window of the workspace
    private findDwindleOpenTarget(desktop: Desktop, kwinClient: KwinClient) {
        const cursor = Workspace.cursorPos;
        let underCursor: ClientWrapper | undefined;
        for (const wrapper of this.dwindleClients(desktop)) {
            if (wrapper.kwinClient === kwinClient) {
                continue;
            }
            if (rectContainsPoint(roundQtRect(wrapper.kwinClient.frameGeometry), cursor)) {
                underCursor = wrapper;
            }
        }
        if (underCursor !== undefined) {
            return underCursor;
        }
        if (Workspace.activeWindow !== null && Workspace.activeWindow !== kwinClient) {
            const focused = this.clientMap.get(Workspace.activeWindow);
            if (focused !== undefined && desktop.dwindleTree.has(focused)) {
                return focused;
            }
        }
        return undefined;
    }

    private dwindleClients(desktop: Desktop) {
        const clients: ClientWrapper[] = [];
        for (const wrapper of this.clientMap.values()) {
            if (desktop.dwindleTree.has(wrapper)) {
                clients.push(wrapper);
            }
        }
        return clients;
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
        console.warn("KaruselTrace: focus mode=" + mode + " col=" + window.column.grid.tape.index(window.column) + " frameW=" + kwinClient.frameGeometry.width.round());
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