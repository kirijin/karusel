// Workspace mode cycling, mirroring Omarchy's
// omarchy-hyprland-workspace-layout-toggle: the active workspace cycles
// dwindle -> floating -> scrolling -> dwindle (Super+L; Super+Alt+L walks
// back). Modes are per workspace and survive within the session; every
// workspace starts in scrolling (karusel's default) on login.
class ModesManager {
    private static readonly order: Desktop.Mode[] = ["dwindle", "floating", "scrolling"];

    constructor(private readonly world: World) {}

    public cycle(cm: ClientManager, desktop: Desktop, back: boolean) {
        this.applyMode(cm, desktop, ModesManager.nextMode(desktop.mode, back));
    }

    public static nextMode(current: Desktop.Mode, back: boolean): Desktop.Mode {
        const index = ModesManager.order.indexOf(current);
        const delta = back ? -1 : 1;
        return ModesManager.order[(index + delta + ModesManager.order.length) % ModesManager.order.length];
    }

    public applyMode(cm: ClientManager, desktop: Desktop, next: Desktop.Mode) {
        if (next === desktop.mode) {
            return;
        }

        this.world.beginTransition();
        try {
            switch (next) {
            case "scrolling": {
                // every window gets its own column, in dwindle tree order
                // first, then the leftover mode-floated windows
                for (const client of [...desktop.dwindleTree.order(), ...desktop.floatingOwned]) {
                    cm.tileFromLayout(client, desktop);
                }
                desktop.floatingOwned.clear();
                break;
            }
            case "dwindle": {
                // chain: each window opens on the previously inserted one
                // (deterministic layout, Hyprland addTarget semantics)
                let opening: ClientWrapper | undefined;
                for (const client of [...desktop.getTapedClients(), ...desktop.floatingOwned]) {
                    cm.dwindleFromLayout(client, desktop, opening);
                    opening = client;
                }
                desktop.floatingOwned.clear();
                break;
            }
            case "floating": {
                // every tiled window comes loose where it was laid out
                for (const client of [...desktop.getTapedClients(), ...desktop.dwindleTree.order()]) {
                    cm.floatFromLayout(client, desktop);
                }
                break;
            }
            }
        } finally {
            this.world.endTransition();
        }

        desktop.mode = next;
        this.world.do(() => {}); // one arrange pass over the whole world

        // self-heal: a mid-switch conversion error may have left a layout
        // window in a state that does not match the new mode - move it over so
        // the workspace can never stay half-converted (user-floated windows
        // are left floating on purpose)
        if (next === "dwindle") {
            for (const client of cm.getLayoutClients(desktop)) {
                if (client.stateManager.getState() instanceof ClientState.Tiled) {
                    cm.dwindleFromLayout(client, desktop, undefined);
                }
            }
        } else if (next === "scrolling") {
            for (const client of cm.getLayoutClients(desktop)) {
                if (client.stateManager.getState() instanceof ClientState.Dwindled) {
                    cm.tileFromLayout(client, desktop);
                }
            }
        }
        this.world.do(() => {}); // arrange after healing

        // Hyprland recalculate(): entering a scrolling workspace fits the
        // focused window into view (the per-window tape fits were suppressed
        // during the switch)
        if (next === "scrolling") {
            let fitted = false;
            if (Workspace.activeWindow !== null) {
                const client = cm.findClient(Workspace.activeWindow);
                const window = client !== undefined ? cm.findTiledWindow(client.kwinClient) : null;
                if (window !== null) {
                    desktop.scrollToColumn(window.column, "hard");
                    fitted = true;
                }
            }
            if (!fitted) {
                const first = desktop.grid.getFirstColumn();
                if (first !== null) {
                    desktop.scrollToColumn(first, "hard");
                }
            }
        }
    }
}