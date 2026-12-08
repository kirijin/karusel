// Camera policy (niri): the focused column is centered on the screen,
// clamped at the tape ends (the camera never shows past the first or last
// column). Under the old fit policy the camera only ensured the column was
// fully visible and stayed parked - this test fails under fit.
tests.register("karusel camera centers the focused column", 1, () => {
    const config = getDefaultConfig();
    const { qtMock, workspaceMock, world } = init(config);

    const [client1, client2, client3] = workspaceMock.createClientsWithWidths(300, 300, 300);
    Assert.assert(workspaceMock.activeWindow === client3);

    function getDesktop() {
        let desktop: Desktop | undefined;
        world.do((cm, dm) => desktop = dm.getCurrentDesktop());
        return desktop!;
    }
    const desk = getDesktop();
    world.do(() => {}); // arrange: the spawned column is centered, clamped at the end

    // focus walks left twice: the camera re-centers on each focused column,
    // clamped at the tape start for the first one
    qtMock.fireShortcut("karusel-focus-left");
    world.do(() => {});
    const column1 = desk.grid.getColumnAtIndex(1)!;
    Assert.equal(desk.tape.offset, 310 - (778 - 310) / 2, { message: "the middle column is centered" });

    qtMock.fireShortcut("karusel-focus-left");
    world.do(() => {});
    Assert.equal(desk.tape.offset, -(778 - 310) / 2, { message: "the first column is centered: the desktop shows around it" });
    Assert.assert(desk.tape.isStripVisible(desk.grid.tape.index(desk.grid.getColumnAtIndex(0)!), true),
        { message: "the focused column is fully in view" });

    // and back right: re-centers again
    qtMock.fireShortcut("karusel-focus-right");
    world.do(() => {});
    Assert.equal(desk.tape.offset, 310 - (778 - 310) / 2, { message: "re-centering is dynamic in both directions" });
});
