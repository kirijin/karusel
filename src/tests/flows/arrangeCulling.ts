// Arrange only writes columns that intersect the viewport. Offscreen columns
// catch up on the scroll event that exposes them.
tests.register("karusel culls offscreen columns", 1, () => {
    const config = getDefaultConfig();
    const { workspaceMock, world } = init(config);

    // five 600px columns: the tape overflows by far, only the focused end is
    // visible after spawn
    const clients = workspaceMock.createClientsWithWidths(600, 600, 600, 600, 600);
    const cm = getClientManager(world);

    function getDesktop() {
        let desktop: Desktop | undefined;
        world.do((cm, dm) => desktop = dm.getCurrentDesktop());
        return desktop!;
    }
    const desk = getDesktop();
    world.do(() => {}); // initial arrange

    function arrangeAndCount() {
        for (const client of clients) {
            client.frameGeometrySetCount = 0;
        }
        desk.onLayoutChanged();
        world.do(() => {});
        return clients.map(client => {
            const column = cm.findTiledWindow(client)!.column;
            return {
                client,
                writes: client.frameGeometrySetCount,
                visible: desk.tape.isStripVisible(desk.tape.index(column)),
            };
        });
    }

    const centered = arrangeAndCount();
    Assert.assert(centered.some(c => c.writes === 0), { message: "offscreen columns are not arranged" });
    for (const c of centered) {
        Assert.equal(c.writes > 0, c.visible, { message: "only visible columns are written" });
    }

    // scrolling to the start arranges the first column on that same event;
    // the previously visible far end must be moved offscreen, not left behind
    for (const client of clients) {
        client.frameGeometrySetCount = 0;
    }
    desk.setScroll(0, true);
    desk.onLayoutChanged();
    world.do(() => {});
    Assert.assert(clients[0].frameGeometrySetCount > 0, { message: "newly visible column is arranged on scroll" });
    const lastClient = clients[clients.length - 1];
    Assert.assert(lastClient.frameGeometrySetCount > 0, { message: "column leaving the viewport is moved" });
    const lastFrame = lastClient.getFrameGeometryCopy();
    Assert.assert(lastFrame.x >= desk.tilingArea.x + desk.tilingArea.width, {
        message: "column leaving the viewport is fully offscreen",
    });
});
