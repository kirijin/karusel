// B1 regression: entering scrolling after a mode cycle must fit the focused
// window into view (Hyprland's hard recalculate on layout switch). Without
// the fix the tape keeps its old offset and the fresh columns hang off-view.
tests.register("karusel mode transition fits focused window", 1, () => {
    const config = getDefaultConfig();
    const { qtMock, workspaceMock, world } = init(config);

    // wide columns so the tape actually overflows the viewport (columns take
    // the window's own width now)
    const [client1, client2, client3] = workspaceMock.createClientsWithWidths(600, 600, 600);
    let desktop: Desktop | undefined;
    world.do((cm, dm) => desktop = dm.getCurrentDesktop());

    // move focus to the last column, then scroll the tape far past it
    qtMock.fireShortcut("karusel-scroll-right-column");
    qtMock.fireShortcut("karusel-scroll-right-column");
    for (let i = 0; i < 6; i++) {
        qtMock.fireShortcut("karusel-scroll-right");
    }
    const offsetBefore = desktop!.scrollX;
    Assert.assert(offsetBefore > 1200, { message: "the tape sits past the last column" });
    const column3 = getClientManager(world).findTiledWindow(client3)!;
    Assert.assert(!desktop!.tape.isStripVisible(desktop!.grid.tape.index(column3.column), true));

    // away and back: scrolling -> dwindle -> floating -> scrolling
    qtMock.fireShortcut("karusel-cycle-layout");
    qtMock.fireShortcut("karusel-cycle-layout");
    qtMock.fireShortcut("karusel-cycle-layout");
    world.do(() => {});
    desktop = desktop!;
    Assert.equal(desktop.mode, "scrolling");

    const cm = getClientManager(world);
    const active = cm.findTiledWindow(workspaceMock.activeWindow!);
    Assert.assert(active !== null, { message: "the focused window is tiled again" });
    Assert.assert(
        desktop.tape.isStripVisible(desktop.grid.tape.index(active!.column), true),
        { message: "the focused column is fitted into view after the cycle" },
    );
    Assert.assert(workspaceMock.activeWindow === client3, { message: "focus survived the cycle" });
});