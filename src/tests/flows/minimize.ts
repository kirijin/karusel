// Minimized windows leave the tape: the column closes (the space is freed),
// and on unminimize the window returns to its own column with its own width.
tests.register("karusel minimize frees the column", 1, () => {
    const config = getDefaultConfig();
    const { workspaceMock, world } = init(config);

    const [client1, client2] = workspaceMock.createClientsWithWidths(400, 500);
    Assert.assert(workspaceMock.activeWindow === client2);

    function getDesktop() {
        let desktop: Desktop | undefined;
        world.do((cm, dm) => desktop = dm.getCurrentDesktop());
        return desktop!;
    }
    function stateOf(client: MockKwinClient) {
        let name = "";
        world.do((cm, dm) => {
            const wrapper = cm.findClient(client);
            if (wrapper) {
                name = wrapper.stateManager.getState().constructor.name;
            }
        });
        return name;
    }

    const cm = getClientManager(world);
    const grid = cm.findTiledWindow(client1)!.column.grid;
    Assert.equal(grid.getColumnCount(), 2);

    const desk = getDesktop();
    world.do(() => {}); // arrange

    // minimize the focused window: its column closes, the tape frees the space
    client2.minimized = true;
    world.do(() => {});

    Assert.equal(grid.getColumnCount(), 1, { message: "minimized window frees its column" });
    Assert.assert(cm.findTiledWindow(client2) === null, { message: "the minimized window is out of the tape" });
    Assert.equal(stateOf(client2), "Floating", { message: "the minimized window floats (KWin default)" });

    // unminimize: back into its own column, own width preserved
    client2.minimized = false;
    world.do(() => {});

    Assert.equal(grid.getColumnCount(), 2, { message: "unminimize re-tiles the window" });
    const window2 = cm.findTiledWindow(client2)!;
    Assert.equal(client2.getActualFrameGeometry().width, 500, { message: "the column keeps the window's own width" });
    Assert.equal(stateOf(client2), "Tiled");
});

// Minimize with remaining overflow: KWin auto-focuses a neighbor whose column
// is ~50% visible (soft would bail) - the camera must still center it.
tests.register("karusel minimize centers the auto-focused window", 1, () => {
    const config = getDefaultConfig();
    const { workspaceMock, world } = init(config);

    const [c1, c2, c3] = workspaceMock.createClientsWithWidths(500, 500, 500);
    Assert.assert(workspaceMock.activeWindow === c3);
    const cm = getClientManager(world);

    function getDesktop() {
        let desktop: Desktop | undefined;
        world.do((a, b) => desktop = b.getCurrentDesktop());
        return desktop!;
    }
    const desk = getDesktop();
    world.do(() => {}); // arrange: the spawned column is centered, clamped at the tape end
    Assert.equal(Math.round(desk.tape.offset), 886, { message: "spawn: the focused column is centered on the screen" });

    // minimize the focused window: its column closes, KWin auto-focuses the neighbor
    c3.minimized = true;
    workspaceMock.activeWindow = c2; // the auto-focus
    world.do(() => {});

    // the auto-focused column is centered (clamped at the tape end), not left half-visible
    Assert.equal(Math.round(desk.tape.offset), 376, { message: "the auto-focused column is centered after the minimize" });
    Assert.assert(desk.tape.isStripVisible(desk.grid.tape.index(cm.findTiledWindow(c2)!.column), true),
        { message: "the auto-focused column is fully in view" });
});

tests.register("karusel close centers the auto-focused window", 1, () => {
    const config = getDefaultConfig();
    const { workspaceMock, world } = init(config);

    const [c1, c2, c3] = workspaceMock.createClientsWithWidths(500, 500, 500);
    Assert.assert(workspaceMock.activeWindow === c3);

    function getDesktop() {
        let desktop: Desktop | undefined;
        world.do((a, b) => desktop = b.getCurrentDesktop());
        return desktop!;
    }
    const desk = getDesktop();
    const cm = getClientManager(world);

    world.do(() => {}); // arrange: c3 centered at the tape end
    const stripStartC3 = desk.tape.stripStart(desk.tape.index(cm.findTiledWindow(c3)!.column));
    const widthC3 = cm.findTiledWindow(c3)!.column.widthFraction * desk.tape.usableWidth();
    Assert.equal(Math.round(desk.tape.offset), Math.round(stripStartC3 - (desk.tape.usableWidth() - widthC3) / 2), { message: "spawn: c3 centered at the tape end" });

    // close the focused window: KWin auto-focuses c2
    workspaceMock.removeWindow(c3);
    workspaceMock.activeWindow = c2;
    world.do(() => {});

    const window2 = cm.findTiledWindow(c2)!;
    const stripStart = desk.tape.stripStart(desk.tape.index(window2.column));
    const width2 = window2.column.widthFraction * desk.tape.usableWidth();
    const expected = Math.round(stripStart - (desk.tape.usableWidth() - width2) / 2);
    Assert.equal(Math.round(desk.tape.offset), expected, { message: "close: auto-focused neighbor c2 centered" });
    Assert.assert(desk.tape.isStripVisible(desk.grid.tape.index(window2.column), true),
        { message: "auto-focused column fully in view" });
});
