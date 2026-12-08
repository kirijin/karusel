// Integration flow: karusel's tape behavior on a live (mocked) KWin world.
// Covers the Hyprland/Omarchy defaults: spawn into own columns, tape fit on
// focus, wrap focus, single-column fullscreen, colresize cycling, and the
// remove-last-column offset clamp.
tests.register("karusel tape integration", 1, () => {
    const config = getDefaultConfig();
    const { qtMock, workspaceMock, world } = init(config);
    Assert.equal(config.columnWidth, 0.49);
    Assert.equal(config.gapsIn, 5);
    Assert.assert(!config.fullscreenOnOneColumn, { message: "fullscreen_on_one_column is off: no horizontal maximize" });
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

    const [client1, client2, client3] = workspaceMock.createClientsWithFrames(
        new MockQmlRect(10, 10, 100, 300),
        new MockQmlRect(10, 10, 350, 300),
        new MockQmlRect(10, 10, 100, 300),
    );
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

    // scrolling never enforces a horizontal size: a column takes the window's
    // own width, minus the 5px gaps-in on both sides
    const desk = getDesktop();
    world.do(() => {}); // arrange
    const frame1 = client1.getActualFrameGeometry();
    const frame2 = client2.getActualFrameGeometry();
    Assert.equal(frame1.width, 100 - 2 * config.gapsIn, { message: "column keeps the window's own width" });
    Assert.equal(frame1.height, desk.tilingArea.height, { message: "single window fills the column height (no top/bottom gaps at the edges)" });
    Assert.equal(frame2.width, 350 - 2 * config.gapsIn);

    // focus right from the last column wraps to the first (wrap_focus) and the
    // tape fits the wrapped column into view (focus_fit_method = fit)
    qtMock.fireShortcut("karusel-focus-right");
    Assert.assert(workspaceMock.activeWindow === client1, { message: "focus wraps around the tape end" });
    Assert.assert(grid.tape.isStripVisible(grid.tape.index(column1!), true), { message: "focused column fully visible after wrap" });

    // focus right again moves through the tape, fitting each column
    qtMock.fireShortcut("karusel-focus-right");
    Assert.assert(workspaceMock.activeWindow === client2);
    Assert.assert(grid.tape.isStripVisible(grid.tape.index(column2!), true));

    // colresize +conf cycles the explicit widths (0.333, 0.5, 0.667, 1.0):
    // client2's own fraction (350px of the tiling area) sits between 0.333
    // and 0.5, so +conf picks 0.5 and -conf drops to 0.333
    Assert.equal(column2!.widthFraction, 350 / desk.tilingArea.width);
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
    Assert.assert(desk.scrollX <= Math.max(grid.tape.maxExtent() - desk.tilingArea.width, 1), { message: "offset clamped after removing the last column" });

    // a lone column keeps the window's own width too (fullscreen_on_one_column
    // is off: scrolling never maximizes a window horizontally)
    workspaceMock.removeWindow(client2);
    Assert.equal(grid.getColumnCount(), 1);
    world.do(() => {}); // arrange
    const loneFrame = client1.getActualFrameGeometry();
    Assert.equal(loneFrame.width, 100 - 2 * config.gapsIn, { message: "single column keeps the window's own width" });

    // horizontal resize: KWin delivers a drag as many small geometry changes;
    // the column must end up exactly at the dragged width and the width must
    // persist across later arranges
    const widthBeforeDrag = client1.getActualFrameGeometry().width;
    workspaceMock.resizeWindow(
        client1, true, false, false,
        new MockQmlSize(10, 0),
        new MockQmlSize(15, 0),
        new MockQmlSize(20, 0),
        new MockQmlSize(15, 0),
    );
    world.do(() => {});
    Assert.equal(client1.getActualFrameGeometry().width, widthBeforeDrag + 60, { message: "drag resize sets the dragged width" });
    world.do(() => {});
    Assert.equal(client1.getActualFrameGeometry().width, widthBeforeDrag + 60, { message: "the resized width persists" });

    // a window wider than the screen keeps its own width at spawn (no
    // force-fit to the viewport; the tape scrolls) - niri semantics
    const [oversize] = workspaceMock.createClientsWithFrames(new MockQmlRect(10, 10, 3000, 300));
    world.do(() => {});
    Assert.equal(oversize.getActualFrameGeometry().width, 3000 - 2 * config.gapsIn, { message: "oversize window keeps its own width (no force-fit)" });
});