// Hyprland keeps minimized windows tiled: the window stays in its column
// while hidden and returns to the same slot on unminimize; the tape does not
// move.
tests.register("karusel minimize keeps the column", 1, () => {
    const config = getDefaultConfig();
    const { qtMock, workspaceMock, world } = init(config);

    const [client1, client2] = workspaceMock.createClients(2);
    Assert.assert(workspaceMock.activeWindow === client2);

    const cm = getClientManager(world);
    const window2 = cm.findTiledWindow(client2)!;
    const column2 = window2.column;
    const grid = column2.grid;
    const desktop = grid.desktop;
    const column2Index = grid.tape.index(column2);
    const offsetBefore = desktop.scrollX;

    // minimize the focused window
    client2.minimized = true;
    world.do(() => {}); // arrange must skip the minimized window, not drop it

    Assert.equal(grid.getColumnCount(), 2, { message: "minimized window stays in the tape" });
    Assert.equal(grid.tape.index(cm.findTiledWindow(client2)!.column), column2Index, { message: "column position unchanged" });
    Assert.equal(desktop.scrollX, offsetBefore, { message: "minimize does not move the tape" });

    // unminimize: same column, same position
    client2.minimized = false;
    world.do(() => {});
    Assert.equal(cm.findTiledWindow(client2)!.column, column2, { message: "unminimize returns to the same column" });
    Assert.equal(grid.getColumnCount(), 2);
    Assert.equal(cm.findTiledWindow(client1)!.column.getWindowCount(), 1);
    Assert.equal(column2.getWindowCount(), 1);
});