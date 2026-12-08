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
