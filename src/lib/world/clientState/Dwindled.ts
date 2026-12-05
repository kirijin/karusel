namespace ClientState {
    // A window in the dwindle layout: it lives in the desktop's DwindleTree,
    // is undecorated like every tiled window, and skips arranging while
    // minimized/maximized/fullscreen.
    export class Dwindled implements State {
        private readonly client: ClientWrapper;
        private readonly desktop: Desktop;
        private readonly defaultState: Dwindled.WindowState;
        private readonly signalManager: SignalManager;
        private focusedState: Window.State;
        private skipArrange: boolean;
        private static readonly maxExternalFrameGeometryChangedIntervalMs = 1000;
        private static readonly gapsOut = 10; // omarchy general:gaps_out

        constructor(world: World, client: ClientWrapper, desktop: Desktop, openingOn?: ClientWrapper) {
            this.client = client;
            this.desktop = desktop;
            this.defaultState = { skipSwitcher: client.kwinClient.skipSwitcher, noBorder: client.kwinClient.noBorder };
            Dwindled.prepareClientForTiling(client, desktop.grid.config);

            this.focusedState = {
                fullScreen: client.kwinClient.fullScreen,
                maximizedMode: client.getMaximizedMode() ?? MaximizedMode.Unmaximized,
            };
            this.skipArrange = client.kwinClient.fullScreen || this.focusedState.maximizedMode !== MaximizedMode.Unmaximized;

            // Hyprland addTarget: split the pane of the window the new window opens
            // on (focused or under the cursor)
            desktop.dwindleTree.add(client, openingOn, Dwindled.areaBox(desktop));
            // layout immediately so the next insert (mode switches chain in)
            // sees real boxes
            desktop.dwindleTree.recalc(Dwindled.areaBox(desktop));

            this.signalManager = Dwindled.initSignalManager(world, client, desktop);
            desktop.onLayoutChanged();
        }

        public destroy(passFocus: FocusPassing.Type) {
            this.signalManager.destroy();

            const kwinClient = this.client.kwinClient;
            this.desktop.dwindleTree.remove(this.client);

            if (this.client.isFocused() && passFocus !== FocusPassing.Type.None) {
                const neighbor = this.desktop.dwindleTree.firstLeaf();
                if (neighbor !== null && neighbor !== this.client) {
                    switch (passFocus) {
                    case FocusPassing.Type.Immediate:
                        neighbor.focus();
                        break;
                    case FocusPassing.Type.OnUnfocus:
                        this.desktop.grid.focusPasser.request(neighbor.kwinClient);
                        break;
                    }
                }
            }

            this.desktop.onLayoutChanged();
            Dwindled.restoreClientAfterTiling(this.client, this.desktop.grid.config, this.defaultState, this.desktop.clientArea);
        }

        // called by Desktop.arrange with the tree-computed window rect; the
        // rect already includes the gaps in/out insets
        public arrange(rect: { x: number, y: number, width: number, height: number }) {
            if (this.skipArrange) {
                return;
            }
            if (this.client.kwinClient.minimized) {
                // Hyprland keeps minimized windows tiled: same slot, hidden
                return;
            }

            let maximized = false;
            if (this.desktop.grid.config.reMaximize && this.client.isFocused()) {
                if (this.focusedState.maximizedMode !== MaximizedMode.Unmaximized) {
                    this.client.setMaximize(
                        this.focusedState.maximizedMode === MaximizedMode.Horizontally || this.focusedState.maximizedMode === MaximizedMode.Maximized,
                        this.focusedState.maximizedMode === MaximizedMode.Vertically || this.focusedState.maximizedMode === MaximizedMode.Maximized,
                    );
                    maximized = true;
                }
                if (this.focusedState.fullScreen) {
                    this.client.setFullScreen(true);
                    maximized = true;
                }
            }
            if (!maximized) {
                this.client.place(rect.x, rect.y, rect.width, rect.height);
            }
        }

        private static initSignalManager(world: World, client: ClientWrapper, desktop: Desktop) {
            const kwinClient = client.kwinClient;
            const manager = new SignalManager();

            manager.connect(kwinClient.desktopsChanged, () => {
                world.do((clientManager, desktopManager) => {
                    const target = desktopManager.getDesktopForClient(kwinClient);
                    if (target === undefined || target === desktop) {
                        if (target === undefined) {
                            clientManager.floatClient(client);
                        }
                        return;
                    }
                    Dwindled.moveWindowToDesktop(client, desktop, target);
                });
            });

            manager.connect(kwinClient.activitiesChanged, () => {
                world.do((clientManager, desktopManager) => {
                    const target = desktopManager.getDesktopForClient(kwinClient);
                    if (target === undefined || target === desktop) {
                        if (target === undefined) {
                            clientManager.floatClient(client);
                        }
                        return;
                    }
                    Dwindled.moveWindowToDesktop(client, desktop, target);
                });
            });

            manager.connect(kwinClient.minimizedChanged, () => {
                world.do(() => {
                    desktop.onLayoutChanged();
                });
            });

            manager.connect(kwinClient.maximizedAboutToChange, (maximizedMode: MaximizedMode) => {
                world.do(() => {
                    const state = client.stateManager.getState();
                    if (!(state instanceof ClientState.Dwindled)) {
                        return;
                    }
                    state.onMaximizedChanged(maximizedMode);
                });
            });

            let moving = false;
            let resizing = false;
            manager.connect(kwinClient.interactiveMoveResizeStarted, () => {
                if (kwinClient.move) {
                    if (desktop.grid.config.untileOnDrag) {
                        world.do((clientManager, desktopManager) => {
                            clientManager.floatClient(client);
                        });
                    } else {
                        moving = true;
                    }
                    return;
                }
                if (kwinClient.resize) {
                    resizing = true;
                }
            });

            manager.connect(kwinClient.interactiveMoveResizeFinished, () => {
                if (moving) {
                    moving = false;
                    world.do(() => {
                        // Hyprland movedTarget: the dragged window is re-added
                        // at the focal point (window under the cursor)
                        Dwindled.dropWindow(client, desktop, world);
                    });
                }
                if (resizing) {
                    resizing = false;
                }
            });

            const externalFrameGeometryChangedRateLimiter = new RateLimiter(4, Dwindled.maxExternalFrameGeometryChangedIntervalMs);
            manager.connect(kwinClient.frameGeometryChanged, (oldGeometry: QmlRect) => {
                if (kwinClient.tile !== null) {
                    world.do((clientManager, desktopManager) => {
                        clientManager.pinClient(kwinClient);
                    });
                    return;
                }

                const newGeometry = roundQtRect(kwinClient.frameGeometry);
                if (rectEquals(oldGeometry, newGeometry)) {
                    return;
                }

                const oldCenterX = oldGeometry.x + oldGeometry.width / 2;
                const oldCenterY = oldGeometry.y + oldGeometry.height / 2;
                const newCenterX = newGeometry.x + newGeometry.width / 2;
                const newCenterY = newGeometry.y + newGeometry.height / 2;
                const dx = Math.round(newCenterX - oldCenterX);
                const dy = Math.round(newCenterY - oldCenterY);
                if (dx !== 0 || dy !== 0) {
                    client.moveTransients(dx, dy);
                }

                if (kwinClient.resize) {
                    world.do(() => {
                        const state = client.stateManager.getState();
                        if (state instanceof ClientState.Dwindled) {
                            state.onUserResize(newGeometry.width - oldGeometry.width, newGeometry.height - oldGeometry.height);
                        }
                    });
                } else if (
                    !client.isManipulatingGeometry(newGeometry) &&
                    client.getMaximizedMode() === MaximizedMode.Unmaximized &&
                    !Clients.isFullScreenGeometry(kwinClient)
                ) {
                    if (externalFrameGeometryChangedRateLimiter.acquire()) {
                        world.do(() => {
                            desktop.onLayoutChanged();
                        });
                    }
                }
            });

            manager.connect(kwinClient.fullScreenChanged, () => {
                world.do((clientManager, desktopManager) => {
                    if (!Clients.canTileEver(kwinClient)) {
                        clientManager.floatClient(client);
                        return;
                    }
                    const state = client.stateManager.getState();
                    if (state instanceof ClientState.Dwindled) {
                        state.onFullScreenChanged(kwinClient.fullScreen);
                    }
                });
            });

            manager.connect(kwinClient.tileChanged, () => {
                if (kwinClient.tile !== null) {
                    world.do((clientManager, desktopManager) => {
                        clientManager.pinClient(kwinClient);
                    });
                }
            });

            return manager;
        }

        private static moveWindowToDesktop(client: ClientWrapper, oldDesktop: Desktop, newDesktop: Desktop) {
            oldDesktop.dwindleTree.remove(client);
            newDesktop.dwindleTree.add(client, newDesktop.dwindleTree.firstLeaf() ?? undefined, Dwindled.areaBox(newDesktop));
            newDesktop.dwindleTree.recalc(Dwindled.areaBox(newDesktop));
            oldDesktop.onLayoutChanged();
            newDesktop.onLayoutChanged();
        }

        private static dropWindow(client: ClientWrapper, desktop: Desktop, world: World) {
            const cursor = Workspace.cursorPos;
            let openingOn: ClientWrapper | null | undefined;
            let closest: ClientWrapper | null = null;
            let closestDist = -1;
            for (const window of desktop.dwindleTree.order()) {
                const rect = roundQtRect(window.kwinClient.frameGeometry);
                if (rectContainsPoint(rect, cursor)) {
                    openingOn = window;
                }
                const cx = Math.max(rect.x - cursor.x, 0, cursor.x - (rect.x + rect.width));
                const cy = Math.max(rect.y - cursor.y, 0, cursor.y - (rect.y + rect.height));
                const dist = cx * cx + cy * cy;
                if (closest === null || dist < closestDist) {
                    closest = window;
                    closestDist = dist;
                }
            }
            // drop over a window's middle: open on it; over the edges or the
            // desktop: open on the closest window (Hyprland's focal point)
            const target = openingOn ?? closest ?? undefined;
            desktop.dwindleTree.remove(client);
            desktop.dwindleTree.add(client, target);
            desktop.dwindleTree.recalc(Dwindled.areaBox(desktop));
            desktop.onLayoutChanged();
        }

        public onMaximizedChanged(maximizedMode: MaximizedMode) {
            const maximized = maximizedMode !== MaximizedMode.Unmaximized;
            this.skipArrange = maximized;
            if (this.desktop.grid.config.tiledKeepBelow) {
                this.client.kwinClient.keepBelow = !maximized;
            }
            if (this.client.isFocused()) {
                this.focusedState.maximizedMode = maximizedMode;
            }
            this.desktop.onLayoutChanged();
        }

        public onFullScreenChanged(fullScreen: boolean) {
            this.skipArrange = fullScreen;
            if (this.desktop.grid.config.tiledKeepBelow) {
                this.client.kwinClient.keepBelow = !fullScreen;
            }
            if (this.client.isFocused()) {
                this.focusedState.fullScreen = fullScreen;
            }
            this.desktop.onLayoutChanged();
        }

        public onUserFocus() {
            this.desktop.onLayoutChanged();
        }

        // Hyprland resizeTarget (non smart_resizing path): dragging a window's
        // edge adjusts the split ratio of the closest pane along that axis
        public onUserResize(deltaW: number, deltaH: number) {
            const tree = this.desktop.dwindleTree;
            const adjusted = tree.resizeAdjust(this.client, deltaW, deltaH);
            if (adjusted) {
                tree.recalc(roundQtRect(this.desktop.tilingArea));
                this.desktop.onLayoutChanged();
            }
        }

        private static areaBox(desktop: Desktop) {
            const area = desktop.tilingArea;
            return { x: area.x, y: area.y, width: area.width, height: area.height };
        }

        private static prepareClientForTiling(client: ClientWrapper, config: LayoutConfig) {
            if (config.skipSwitcher) {
                client.kwinClient.skipSwitcher = true;
            }
            if (config.undecorate) {
                client.kwinClient.noBorder = true;
            }
            if (config.tiledKeepBelow) {
                client.kwinClient.keepBelow = true;
            }
            client.kwinClient.keepAbove = false;
            if (client.kwinClient.tile !== null) {
                client.setMaximize(false, true);
            }
            client.setMaximize(false, false);
        }

        private static restoreClientAfterTiling(client: ClientWrapper, config: LayoutConfig, defaultState: Dwindled.WindowState, screenSize: QmlRect) {
            if (config.skipSwitcher) {
                client.kwinClient.skipSwitcher = defaultState.skipSwitcher;
            }
            if (config.undecorate) {
                client.kwinClient.noBorder = defaultState.noBorder;
            }
            if (config.tiledKeepBelow) {
                client.kwinClient.keepBelow = false;
            }
            client.setFullScreen(false);
            if (client.kwinClient.tile === null) {
                client.setMaximize(false, false);
            }
            client.ensureVisible(screenSize);
        }
    }

    namespace Dwindled {
        export interface WindowState {
            skipSwitcher: boolean;
            noBorder: boolean;
        }
    }
}