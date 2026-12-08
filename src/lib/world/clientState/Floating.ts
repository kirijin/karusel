namespace ClientState {
    export class Floating implements State {
        private readonly client: ClientWrapper;
        private readonly signalManager: SignalManager;

        constructor(world: World, client: ClientWrapper) {
            this.client = client;
            this.signalManager = Floating.initSignalManager(world, client.kwinClient);
        }

        public destroy(passFocus: FocusPassing.Type) {
            this.signalManager.destroy();
        }

        private static initSignalManager(world: World, kwinClient: KwinClient) {
            const manager = new SignalManager();

            manager.connect(kwinClient.tileChanged, () => {
                // on X11, this fires after `frameGeometryChanged`
                if (kwinClient.tile !== null) {
                    world.do((clientManager, desktopManager) => {
                        clientManager.pinClient(kwinClient);
                    });
                }
            });

            manager.connect(kwinClient.minimizedChanged, () => {
                if (!kwinClient.minimized) {
                    world.do((clientManager, desktopManager) => {
                        const desktop = desktopManager.getDesktopForClient(kwinClient);
                        if (desktop !== undefined && Clients.canTileNow(kwinClient)) {
                            clientManager.tileKwinClient(kwinClient, desktop);
                        }
                    });
                }
            });

            manager.connect(kwinClient.frameGeometryChanged, () => {
                // on Wayland, this fires after `tileChanged`
                if (kwinClient.tile !== null) {
                    world.do((clientManager, desktopManager) => {
                        clientManager.pinClient(kwinClient);
                    });
                }
            });

            return manager;
        }
    }
}
