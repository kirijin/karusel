// Integration flow: karusel's tape behavior on a live (mocked) KWin world.
// Covers the Hyprland/Omarchy defaults: spawn into own columns, tape fit on
// focus, wrap focus, single-column fullscreen, colresize cycling, and the
// remove-last-column offset clamp.
tests.register("karusel tape integration", 1, () => {
    const config = getDefaultConfig();
    const { qtMock, workspaceMock, world } = init(config);
    Assert.equal(config.columnWidth, 0.49);
    Assert.equal(config.gapsIn, 5);
    Assert.assert(config.fullscreenOnOneColumn);
    Assert.assert(config.wrapFocus);
    Assert.equal(config.focusFitMethod, 1);

    function getGrid() {
        let grid: Grid | undefined;
        world.do((cm, dm) => grid = dm.getCurrentDesktop()?.grid);
        return grid!;
    }

    function getDesktop() {
        let desktop: Desktop | undefined;
        world.do((cm, dm) => desktop = dm.getCurrentDesktop());
        return desktop!;
    }

    const [client1, client2, client3] = workspaceMock.createClients(3);
    Assert.assert(workspaceMock.activeWindow === client3);

    // spawn: three windows -> three columns
    const grid = getGrid();
    Assert.equal(grid.getColumnCount(), 3, { message: "each new window gets its own column" });

    function columnOf(client: MockKwinClient) {
        const cm = getClientManager(world);
        const window = cm.findTiledWindow(client);
        if (window === null) {
            return null;
        }
        return window.column;
    }

    const column1 = columnOf(client1);
    const column2 = columnOf(client2);
    const column3 = columnOf(client3);
    Assert.assert(column1 !== null && column2 !== null && column3 !== null);

    // tiled windows keep their decorations (no noBorder stripping)
    Assert.assert(!client1.noBorder, { message: "tiled windows keep decorations" });

    // spawn order: client1 < client2 < client3 on the tape
    Assert.assert(column1!.isToTheLeftOf(column2!), { message: "columns keep spawn order" });
    Assert.assert(column2!.isToTheLeftOf(column3!));

    // Omarchy defaults: column_width 0.49 of the 778-wide tiling area
    // (800 clientArea minus the 8/8/11/11 margins), minus the 5px gaps-in
    // on both sides
    const desk = getDesktop();
    world.do(() => {}); // arrange
    const tilingWidth = desk.tilingArea.width;
    const frame1 = client1.getActualFrameGeometry();
    const frame2 = client2.getActualFrameGeometry();
    Assert.equal(frame1.width, Math.round(tilingWidth * 0.49) - 2 * config.gapsIn, { message: "column window width = fraction - 2*gapsIn" });
    Assert.equal(frame1.height, desk.tilingArea.height, { message: "single window fills the column height (no top/bottom gaps at the edges)" });
    Assert.equal(frame2.width, frame1.width);

    // focus right from the last column wraps to the first (wrap_focus) and the
    // tape fits the wrapped column into view (focus_fit_method = fit)
    qtMock.fireShortcut("karusel-focus-right");
    Assert.assert(workspaceMock.activeWindow === client1, { message: "focus wraps around the tape end" });
    Assert.assert(grid.tape.isStripVisible(grid.tape.index(column1!), true), { message: "focused column fully visible after wrap" });

    // focus right again moves through the tape, fitting each column
    qtMock.fireShortcut("karusel-focus-right");
    Assert.assert(workspaceMock.activeWindow === client2);
    Assert.assert(grid.tape.isStripVisible(grid.tape.index(column2!), true));

    // focus down/up within a column is not possible with single-window
    // columns; add a window into a focus action: colresize +conf cycles 0.49 ->
    // 0.5 (explicit_column_widths "0.333, 0.5, 0.667, 1.0")
    Assert.equal(column2!.widthFraction, 0.49);
    qtMock.fireShortcut("karusel-cycle-preset-widths");
    Assert.equal(column2!.widthFraction, 0.5, { message: "colresize +conf cycles the explicit widths" });
    qtMock.fireShortcut("karusel-cycle-preset-widths-reverse");
    Assert.equal(column2!.widthFraction, 0.333, { message: "colresize -conf picks the largest configured width below the current" });

    // closing the last column pulls the tape back and clamps it: after a hard
    // scroll to the end the tape may equal maxExtent - viewport; removing the
    // last column clamps it again
    qtMock.fireShortcut("karusel-scroll-right-column");
    workspaceMock.removeWindow(client3);
    Assert.equal(grid.getColumnCount(), 2);
    Assert.assert(desk.scrollX <= Math.max(grid.tape.maxExtent() - 800, 1), { message: "offset clamped after removing the last column" });

    // a lone window/column spans the whole screen (fullscreen_on_one_column)
    workspaceMock.removeWindow(client2);
    Assert.equal(grid.getColumnCount(), 1);
    world.do(() => {}); // arrange
    const loneFrame = client1.getActualFrameGeometry();
    Assert.equal(loneFrame.width, desk.tilingArea.width - 2 * config.gapsIn, { message: "single column spans the full width" });
});