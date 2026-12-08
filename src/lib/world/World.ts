class World {
    private readonly desktopManager: DesktopManager;
    private readonly clientManager: ClientManager;
    private readonly pinManager: PinManager;
    private readonly workspaceSignalManager: SignalManager;
    private readonly shortcutActions: ShortcutAction[];
    private readonly screenResizedDelayer: Delayer;
    private readonly doListeners: (() => void)[] = [];
    // a focus move requested by a keybind action or the focus passer; consumed
    // by the next activation (Hyprland's INPUT_MODE_HARD)
    private pendingFocusMode: Desktop.InputMode | null;
    // mode switches move windows between layout states; suppress the
    // per-window tape fitting during a transition (one arrange at the end)
    private transition = false;
    private transitionDepth = 0;

    constructor(config: Config) {
        this.pendingFocusMode = null;
        const focusPasser = new FocusPassing.Passer(() => {
            this.pendingFocusMode = "hard";
        });
        this.workspaceSignalManager = initWorkspaceSignalHandlers(this, focusPasser);

        const explicitColumnWidths = World.parseColumnWidths(config.explicitColumnWidths);

        this.shortcutActions = registerKeyBindings(this, {
            wrapFocus: config.wrapFocus,
            wrapSwapcol: config.wrapSwapcol,
            explicitColumnWidths: explicitColumnWidths,
            columnWidthStep: 0.05,
            scrollStep: 150,
            modes: new ModesManager(this),
        });

        this.screenResizedDelayer = new Delayer(1000, () => {
            // this delay ensures that docks are taken into account by `Workspace.clientArea`
            for (const desktop of this.desktopManager.getAllDesktops()) {
                desktop.onLayoutChanged();
            }
            this.update();
        });

        this.pinManager = new PinManager();

        const gapsIn = config.gapsIn;
        const layoutConfig = {
            gapsInnerHorizontal: gapsIn,
            gapsInnerVertical: gapsIn,
            columnWidth: config.columnWidth,
            focusFitMethod: config.focusFitMethod,
            followMinVisible: config.followMinVisible,
            fullscreenOnOneColumn: config.fullscreenOnOneColumn,
            offScreenOpacity: config.offScreenOpacity / 100.0,
            untileOnDrag: config.untileOnDrag,
            tiledKeepBelow: config.tiledKeepBelow,
            skipSwitcher: config.skipSwitcher,
            reMaximize: config.reMaximize,
        };

        // Hyprland's scrolling layout applies no outer gaps (only gaps_in
        // inside the strip boxes), so the tiling area has no margins
        this.desktopManager = new DesktopManager(
            this.pinManager,
            {
                // user spec: 8px top/bottom, 16px left/right window-to-edge.
                // Horizontal margins are 16 - gapsIn because every column
                // window is inset by gapsIn on both sides (Column.arrange)
                marginTop: 8,
                marginBottom: 8,
                marginLeft: 11,
                marginRight: 11,
                gestureScroll: config.gestureScroll,
                gestureScrollInvert: config.gestureScrollInvert,
                gestureScrollStep: config.gestureScrollStep,
            },
            layoutConfig,
            focusPasser,
            new DesktopFilter(config.tiledDesktops),
        );
        this.clientManager = new ClientManager({
            followFocus: config.followFocus,
            windowRules: config.windowRules,
        }, this, this.desktopManager, this.pinManager);
        this.addExistingClients();
        this.update();
    }

    // Hyprland parseColumnWidths: comma-separated fractions
    private static parseColumnWidths(raw: string) {
        const widths: number[] = [];
        for (const part of raw.split(",")) {
            const value = Number.parseFloat(part.trim());
            if (Number.isFinite(value)) {
                widths.push(clamp(value, 0.05, 1.0));
            }
        }
        if (widths.length === 0) {
            widths.push(0.5);
        }
        return widths;
    }

    private addExistingClients() {
        for (const kwinClient of Workspace.windows) {
            this.clientManager.addClient(kwinClient);
        }
    }

    private update() {
        const currentDesktop = this.desktopManager.getCurrentDesktop();
        if (currentDesktop !== undefined) {
            currentDesktop.arrange();
        }
    }

    public do(f: (clientManager: ClientManager, desktopManager: DesktopManager) => void) {
        this.fireDoListeners();
        f(this.clientManager, this.desktopManager);
        this.update();
    }

    public doIfTiled(
        kwinClient: KwinClient,
        f: (clientManager: ClientManager, desktopManager: DesktopManager, window: Window, column: Column, grid: Grid) => void,
    ) {
        this.fireDoListeners();
        const window = this.clientManager.findTiledWindow(kwinClient);
        if (window === null) {
            return;
        }
        const column = window.column;
        const grid = column.grid;
        f(this.clientManager, this.desktopManager, window, column, grid);
        this.update();
    }

    public doIfTiledFocused(
        f: (clientManager: ClientManager, desktopManager: DesktopManager, window: Window, column: Column, grid: Grid) => void,
    ) {
        if (Workspace.activeWindow === null) {
            return;
        }
        this.doIfTiled(Workspace.activeWindow, f);
    }

    private fireDoListeners() {
        for (const doListener of this.doListeners) {
            doListener();
        }
    }

    public registerDoListener(doListener: () => void) {
        this.doListeners.push(doListener);
    }

    // focus-mode plumbing: actions mark their focus moves hard so the tape
    // follows even when the activated window sits fully on screen
    public setPendingFocusMode(mode: Desktop.InputMode) {
        this.pendingFocusMode = mode;
    }

    public consumePendingFocusMode() {
        const mode = this.pendingFocusMode;
        this.pendingFocusMode = null;
        return mode;
    }

    // mode-transition plumbing: per-window layout actions are suppressed while
    // a workspace switches between dwindle/floating/scrolling; the transition
    // itself issues a single arrange at the end
    public beginTransition() {
        this.transitionDepth++;
        this.transition = true;
    }

    public endTransition() {
        this.transitionDepth--;
        if (this.transitionDepth <= 0) {
            this.transitionDepth = 0;
            this.transition = false;
        }
    }

    public get isTransitioning() {
        return this.transition;
    }

    // execute on the focused client regardless of its layout state (dwindle
    // and floating windows are not tape windows)
    public doIfFocused(
        f: (clientManager: ClientManager, desktopManager: DesktopManager, client: ClientWrapper, desktop: Desktop) => void,
    ) {
        if (Workspace.activeWindow === null) {
            return;
        }
        const client = this.clientManager.findClient(Workspace.activeWindow);
        if (client === undefined) {
            return;
        }
        const desktop = this.desktopManager.getDesktopForClient(client.kwinClient);
        if (desktop === undefined) {
            return;
        }
        this.fireDoListeners();
        f(this.clientManager, this.desktopManager, client, desktop);
        this.update();
    }

    public gestureScroll(amount: number) {
        this.do((clientManager, desktopManager) => {
            const currentDesktop = desktopManager.getCurrentDesktop();
            if (currentDesktop !== undefined) {
                currentDesktop.gestureScroll(amount);
            }
        });
    }

    public gestureScrollFinish() {
        this.do((clientManager, desktopManager) => {
            const currentDesktop = desktopManager.getCurrentDesktop();
            if (currentDesktop !== undefined) {
                currentDesktop.gestureScrollFinish();
            }
        });
    }

    public destroy() {
        this.workspaceSignalManager.destroy();
        for (const shortcutAction of this.shortcutActions) {
            shortcutAction.destroy();
        }
        this.clientManager.destroy();
        this.desktopManager.destroy();
    }

    public onScreenResized() {
        this.screenResizedDelayer.run();
    }
}