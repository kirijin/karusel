namespace ClientState {
    export class Tiled implements State {
        public readonly window: Window;
        private readonly signalManager: SignalManager;
        private static readonly maxExternalFrameGeometryChangedIntervalMs = 1000;

        constructor(world: World, client: ClientWrapper, grid: Grid) {
            Tiled.prepareClientForTiling(client, grid.config);

            // Hyprland newTarget: a window joining the tape gets its own
            // column to the right of the focused one (or at the end of the
            // tape), then the tape fits the new column into view; the column
            // takes the window's own width (user contract: scrolling never
            // enforces a horizontal size)
            const column = new Column(grid, grid.getLastFocusedColumn() ?? grid.getLastColumn(), Tiled.initialColumnWidth(client, grid));
            const window = new Window(client, column);

            this.window = window;
            this.signalManager = Tiled.initSignalManager(world, window);

            grid.desktop.scrollToColumn(column, "hard");
        }

        public destroy(passFocus: FocusPassing.Type) {
            this.signalManager.destroy();

            const window = this.window;
            const grid = window.column.grid;
            const client = window.client;
            window.destroy(passFocus);

            Tiled.restoreClientAfterTiling(client, grid.desktop.clientArea);
        }

        private static initSignalManager(world: World, window: Window) {
            const client = window.client;
            const kwinClient = client.kwinClient;
            const manager = new SignalManager();

            manager.connect(kwinClient.desktopsChanged, () => {
                world.do((clientManager, desktopManager) => {
                    const desktop = desktopManager.getDesktopForClient(kwinClient);
                    if (desktop === undefined) {
                        // windows on multiple desktops are not supported
                        clientManager.floatClient(client);
                        return;
                    }
                    Tiled.moveWindowToGrid(window, desktop.grid);
                });
            });

            manager.connect(kwinClient.activitiesChanged, () => {
                world.do((clientManager, desktopManager) => {
                    const desktop = desktopManager.getDesktopForClient(kwinClient);
                    if (desktop === undefined) {
                        // windows on multiple activities are not supported
                        clientManager.floatClient(client);
                        return;
                    }
                    Tiled.moveWindowToGrid(window, desktop.grid);
                });
            });

            manager.connect(kwinClient.minimizedChanged, () => {
                world.do((clientManager) => {
                    if (kwinClient.minimized) {
                        // minimized windows leave the tape: the column closes
                        // and the window returns to its own column on unminimize.
                        // KWin auto-focuses another window; that activation is
                        // marked hard so the camera centers it instead of
                        // leaving it wherever it was
                        clientManager.floatClient(client);
                        world.setPendingFocusMode("hard");
                    }
                });
            });

            manager.connect(kwinClient.maximizedAboutToChange, (maximizedMode: MaximizedMode) => {
                world.do(() => {
                    window.onMaximizedChanged(maximizedMode);
                });
            });

            let moving = false;
            let resizing = false;
            manager.connect(kwinClient.interactiveMoveResizeStarted, () => {
                if (kwinClient.move) {
                    moving = true;
                    return;
                }

                if (kwinClient.resize) {
                    resizing = true;
                    window.column.grid.onUserResizeStarted();
                }
            });

            manager.connect(kwinClient.interactiveMoveResizeFinished, () => {
                if (moving) {
                    moving = false;
                    world.do(() => {
                        // Hyprland newTarget's drag-drop branch: a tiled window
                        // dropped with the mouse lands in the column under the
                        // cursor - or next to it in the edge zones, or in a
                        // fresh column at the end of the tape
                        Tiled.dropTiledWindow(window);
                    });
                }
                if (resizing) {
                    resizing = false;
                    window.column.grid.onUserResizeFinished();
                }
            });

            const externalFrameGeometryChangedRateLimiter = new RateLimiter(4, Tiled.maxExternalFrameGeometryChangedIntervalMs);
            manager.connect(kwinClient.frameGeometryChanged, (oldGeometry: QmlRect) => {
                // on Wayland, this fires after `tileChanged`
                if (kwinClient.tile !== null) {
                    world.do((clientManager, desktopManager) => {
                        clientManager.pinClient(kwinClient);
                    });
                    return;
                }

                const newGeometry = roundQtRect(client.kwinClient.frameGeometry);
                if (rectEquals(oldGeometry, newGeometry)) {
                    // no real changes, nothing to do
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
                        if (!resizing) {
                            // belt and braces: KWin may deliver geometry
                            // changes before the started handler captured the
                            // drag - the resize path is stateless, so just
                            // enter it here
                            resizing = true;
                            window.column.grid.onUserResizeStarted();
                        }
                        if (newGeometry.width !== oldGeometry.width) {
                            window.column.onUserResizeWidth(newGeometry.width);
                        }
                        if (newGeometry.x !== oldGeometry.x) {
                            // left-edge drag: the strip grows rightward from
                            // its start, so pan the camera with the dragged
                            // edge - it stays under the cursor instead of
                            // snapping back to the strip's anchored start
                            const tape = window.column.grid.tape;
                            const desktop = window.column.grid.desktop;
                            const stripStart = tape.stripStart(tape.index(window.column));
                            tape.setOffset(stripStart - (newGeometry.x - desktop.tilingArea.x - window.column.grid.config.gapsInnerHorizontal));
                        }
                        if (newGeometry.height !== oldGeometry.height) {
                            window.column.adjustWindowHeight(
                                window,
                                newGeometry.height - oldGeometry.height,
                                newGeometry.y !== oldGeometry.y,
                            );
                        }
                    });
                } else if (
                    !window.column.grid.isUserResizing() &&
                    !client.isManipulatingGeometry(newGeometry) &&
                    client.getMaximizedMode() === MaximizedMode.Unmaximized &&
                    !Clients.isFullScreenGeometry(kwinClient) // not using `kwinClient.fullScreen` because it may not be set yet at this point
                ) {
                    if (externalFrameGeometryChangedRateLimiter.acquire()) {
                        world.do(() => window.onFrameGeometryChanged());
                    }
                }
            });

            manager.connect(kwinClient.fullScreenChanged, () => {
                world.do((clientManager, desktopManager) => {
                    // some clients only turn out to be untileable after exiting full-screen mode
                    if (!Clients.canTileEver(kwinClient)) {
                        clientManager.floatClient(client);
                        return;
                    }

                    window.onFullScreenChanged(kwinClient.fullScreen);
                });
            });

            manager.connect(kwinClient.tileChanged, () => {
                // on X11, this fires after `frameGeometryChanged`
                if (kwinClient.tile !== null) {
                    world.do((clientManager, desktopManager) => {
                        clientManager.pinClient(kwinClient);
                    });
                }
            });

            return manager;
        }

        private static dropTiledWindow(window: Window) {
            const grid = window.column.grid;
            const dropPos = Workspace.cursorPos;

            let droppingOn: Window | null = null;
            for (let i = 0; i < grid.getColumnCount(); i++) {
                const column = grid.getColumnAtIndex(i);
                if (column === null) {
                    continue;
                }
                for (const candidate of column.getWindows()) {
                    if (rectContainsPoint(roundQtRect(candidate.client.kwinClient.frameGeometry), dropPos)) {
                        droppingOn = candidate;
                    }
                }
            }

            if (droppingOn === null || droppingOn === window) {
                // dropped on the desktop or back onto itself: a fresh column at
                // the end of the tape
                const newColumn = new Column(grid, grid.getLastColumn(), Tiled.initialColumnWidth(window.client, grid));
                window.moveToColumn(newColumn, true, FocusPassing.Type.None);
                grid.desktop.centerOrFitVisibleColumn(newColumn);
                return;
            }

            const droppingColumn = droppingOn.column;
            const box = roundQtRect(droppingOn.client.kwinClient.frameGeometry);
            const threshold = box.width * 0.3;
            const withinRangeLeft = dropPos.x <= box.x + threshold;
            const withinRange = withinRangeLeft || dropPos.x >= box.x + box.width - threshold;

            if (!withinRange) {
                // into the column, above or below the hovered window per the
                // pointer's vertical position
                const index = droppingColumn.getWindowIndex(droppingOn);
                const cursorAboveMiddle = box.y + box.height / 2 > dropPos.y;
                const insertIndex = cursorAboveMiddle ? index : index + 1;
                window.moveToColumnAtIndex(droppingColumn, insertIndex, FocusPassing.Type.None);
                grid.desktop.centerOrFitVisibleColumn(droppingColumn);
            } else if (withinRangeLeft) {
                // new column to the left of the hovered one
                const newColumn = new Column(grid, grid.getLeftColumn(droppingColumn) ?? null, Tiled.initialColumnWidth(window.client, grid));
                window.moveToColumn(newColumn, true, FocusPassing.Type.None);
                grid.desktop.centerOrFitVisibleColumn(newColumn);
            } else {
                // new column to the right of the hovered one
                const newColumn = new Column(grid, droppingColumn, Tiled.initialColumnWidth(window.client, grid));
                window.moveToColumn(newColumn, true, FocusPassing.Type.None);
                grid.desktop.centerOrFitVisibleColumn(newColumn);
            }
        }

        private static moveWindowToGrid(window: Window, grid: Grid) {
            if (grid === window.column.grid) {
                // window already on the given grid
                return;
            }

            const newColumn = new Column(grid, grid.getLastFocusedColumn() ?? grid.getLastColumn(), Tiled.initialColumnWidth(window.client, grid));
            const passFocus = window.isFocused() ? FocusPassing.Type.OnUnfocus : FocusPassing.Type.None;
            window.moveToColumn(newColumn, true, passFocus);
        }

        // scrolling never enforces a horizontal size: a new column takes the
        // window's own width (apps like terminals size themselves, and windows
        // wider than the screen keep it - the tape scrolls), clamped to
        // Column's [0.05, maxColumnWidth]; columnWidth is only the fallback
        private static initialColumnWidth(client: ClientWrapper, grid: Grid): number {
            const area = grid.desktop.tilingArea.width;
            // frame -> strip: the strip is the frame width plus the two gaps
            // the arrange insets, so the placed window reproduces the width
            // verbatim (spawn, re-tile, unminimize - no shrink per cycle)
            const width = client.kwinClient.frameGeometry.width.round() + 2 * grid.config.gapsInnerHorizontal;
            if (width <= 0 || area <= 0) {
                return grid.config.columnWidth;
            }
            return Column.clampWidthFraction(width / area, grid);
        }

        private static prepareClientForTiling(client: ClientWrapper, clientConfig: LayoutConfig) {
            client.kwinClient.keepAbove = false;

            if (client.kwinClient.tile !== null) {
                client.setMaximize(false, true); // disable quick tile mode
            }
            client.setMaximize(false, false);
        }

        private static restoreClientAfterTiling(client: ClientWrapper, screenSize: QmlRect) {
            client.setFullScreen(false);
            if (client.kwinClient.tile === null) {
                client.setMaximize(false, false);
            }
            client.ensureVisible(screenSize);
        }
    }

}