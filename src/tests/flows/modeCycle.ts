// Workspace layout mode cycling: scrolling -> dwindle -> floating ->
// scrolling (Omarchy's omarchy-hyprland-workspace-layout-toggle contract,
// karusel's cycle-layout action), with every window moving between
// layouts and back.
tests.register("karusel mode cycle", 1, () => {
    const config = getDefaultConfig();
    const { qtMock, workspaceMock, world } = init(config);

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

    const [client1, client2, client3] = workspaceMock.createClients(3);
    let desktop = getDesktop();
    Assert.equal(desktop.mode, "scrolling");
    Assert.equal(desktop.grid.getColumnCount(), 3);

    // dwindle
    qtMock.fireShortcut("karusel-cycle-layout");
    desktop = getDesktop();
    Assert.equal(desktop.mode, "dwindle", { message: "cycle: scrolling -> dwindle" });
    Assert.equal(desktop.dwindleTree.count(), 3, { message: "all three windows enter the tree" });
    Assert.equal(stateOf(client1), "Dwindled");
    Assert.equal(stateOf(client2), "Dwindled");
    world.do(() => {}); // arrange
    // hand-computed Hyprland geometry: w1 480x600 (ratio 1.2), w2 top half of
    // the 320-wide column, w3 its bottom half; gaps 10 at edges, 5 inside
    const frame1 = client1.getActualFrameGeometry();
    const frame2 = client2.getActualFrameGeometry();
    const frame3 = client3.getActualFrameGeometry();
    Assert.equal(frame1.width, 480 - 10 - 5, { message: "dwindle gaps_out at the left edge, gaps_in inside" });
    Assert.equal(frame1.height, 600 - 20);
    Assert.equal(frame2.width, 320 - 5 - 10);
    Assert.equal(frame2.height, 360 - 10 - 5);
    Assert.equal(frame3.width, 320 - 5 - 10);
    Assert.equal(frame3.height, 240 - 5 - 10);

    // focus up in dwindle: geometric neighbor (w2 is the top half)
    Assert.assert(workspaceMock.activeWindow === client3);
    qtMock.fireShortcut("karusel-focus-up");
    Assert.assert(workspaceMock.activeWindow === client2, { message: "geometric focus up in dwindle" });

    // swap: moving client1 right swaps it with client2 (its right neighbor)
    qtMock.fireShortcut("karusel-focus-left");
    Assert.assert(workspaceMock.activeWindow === client1, { message: "geometric focus left in dwindle" });
    qtMock.fireShortcut("karusel-window-move-right");
    world.do(() => {});
    let order: ClientWrapper[] = [];
    world.do((cm, dm) => {
        order = Array.from(desktop.dwindleTree.order());
    });
    Assert.assert(order[0].kwinClient === client2 && order[1].kwinClient === client1, { message: "dwindle swap reorders the windows" });

    // togglesplit flips the focused pane's orientation
    qtMock.fireShortcut("karusel-toggle-split");
    world.do(() => {});
    Assert.equal(stateOf(client1), "Dwindled", { message: "togglesplit keeps the layout" });

    // floating
    qtMock.fireShortcut("karusel-cycle-layout");
    desktop = getDesktop();
    Assert.equal(desktop.mode, "floating", { message: "cycle: dwindle -> floating" });
    Assert.equal(stateOf(client1), "Floating");
    Assert.equal(desktop.floatingOwned.size, 3, { message: "mode owns the floated windows" });
    world.do(() => {});
    for (const client of [client1, client2, client3]) {
        const frame = client.getActualFrameGeometry();
        Assert.assert(frame.x >= 0 && frame.y >= 0 && rectRight(frame) <= 800 && rectBottom(frame) <= 600, {
            message: "floated window stays inside the area",
        });
    }

    // a new window on a floating workspace floats at once (open rule)
    const [client4] = workspaceMock.createClients(1);
    desktop = getDesktop();
    Assert.equal(stateOf(client4), "Floating", { message: "new window floats on a floating workspace" });
    Assert.equal(desktop.floatingOwned.size, 4);

    // leave floating: every mode window is tiled again into the tape
    qtMock.fireShortcut("karusel-cycle-layout");
    desktop = getDesktop();
    Assert.equal(desktop.mode, "scrolling", { message: "cycle: floating -> scrolling" });
    Assert.equal(desktop.floatingOwned.size, 0, { message: "mode ownership cleared" });
    Assert.equal(desktop.grid.getColumnCount(), 4, { message: "every window back in its own column" });
    Assert.equal(stateOf(client1), "Tiled");
    Assert.equal(stateOf(client4), "Tiled");

    // back = reverse order: scrolling -> floating
    qtMock.fireShortcut("karusel-cycle-layout-back");
    desktop = getDesktop();
    Assert.equal(desktop.mode, "floating", { message: "back from scrolling lands on floating" });
});