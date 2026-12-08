// Regression: soft focus (app-grabbed / cursor-less activation) must follow
// the focused column when it is below follow_min_visible on screen - the
// inverted bail-out left the camera parked on the previously focused column.
tests.register("karusel soft focus follows", 1, () => {
    const config = getDefaultConfig();
    const { workspaceMock, world } = init(config);

    const [client1, client2] = workspaceMock.createClientsWithWidths(700, 700);
    Assert.assert(workspaceMock.activeWindow === client2);

    function getDesktop() {
        let desktop: Desktop | undefined;
        world.do((cm, dm) => desktop = dm.getCurrentDesktop());
        return desktop!;
    }
    const desk = getDesktop();
    world.do(() => {}); // arrange + camera fit of the spawned column

    // after the spawn fit, column 0 (the previous window) is below
    // follow_min_visible on screen
    const column1 = getDesktop().grid.getColumnAtIndex(0)!;
    Assert.assert(desk.tape.visibleFraction(desk.grid.tape.index(column1)) < config.followMinVisible, { message: "the previous column sits below follow_min_visible" });
    const offsetBefore = desk.tape.offset;

    // activate the previous window without any karusel focus action: soft
    workspaceMock.activeWindow = client1;
    world.do(() => {});

    Assert.assert(desk.tape.isStripVisible(desk.grid.tape.index(column1), true), { message: "soft focus brings the focused column fully into view" });
    Assert.assert(desk.tape.offset !== offsetBefore, { message: "the camera actually moved" });
});
