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
    }
}