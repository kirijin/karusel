// B2 regression: the caption-following window rule must re-tile into the
// workspace's CURRENT layout mode. The default rules include jetbrains
// "Unstash Changes" (tile) vs splash (float), so a caption switch is a real
// path on any jetbrains IDE session.
tests.register("karusel caption rule tiles into the current mode", 1, () => {
    const config = getDefaultConfig();
    const { qtMock, workspaceMock, world } = init(config);

    // a jetbrains window that starts as an IDE splash (floating rule) - the
    // caption-following rule enforcer is created at map time from the class
    const client = new MockKwinClient(new MockQmlRect(100, 100, 100, 100));
    client.resourceClass = "jetbrains-idea";
    client.caption = "splash"; // floating rule
    workspaceMock.createWindows(client);

    // the workspace goes dwindle; the window converts into the tree
    qtMock.fireShortcut("karusel-cycle-layout");
    let desktop: Desktop | undefined;
    world.do((cm, dm) => desktop = dm.getCurrentDesktop());
    Assert.equal(desktop!.mode, "dwindle");

    // caption changes to the tiling rule
    client.caption = "Unstash Changes - myproject";
    client.captionChanged.fire();
    world.do(() => {});

    const cm = getClientManager(world);
    const state = cm.findClient(client)!.stateManager.getState();
    Assert.assert(state instanceof ClientState.Dwindled, { message: "re-tile keeps the window in the dwindle tree" });
    Assert.equal(desktop!.dwindleTree.count(), 1, { message: "the window stays a single tree leaf" });
});