// Left-edge resize regression: the dragged edge must stay under the cursor.
// The tape is start-anchored (stripStart is cumulative), so growing a column
// leftward requires the camera to pan with the drag - without that the
// finish-arrange re-anchors the strip and the left edge snaps back to the
// column's old start while the growth appears on the right side.
tests.register("karusel left-edge resize follows the cursor", 1, () => {
    const config = getDefaultConfig();
    const { workspaceMock, world } = init(config);

    // wide columns so the tape overflows the viewport
    const [client1, client2] = workspaceMock.createClientsWithWidths(600, 600);
    Assert.assert(workspaceMock.activeWindow === client2);
    const cm = getClientManager(world);

    function getDesktop() {
        let desktop: Desktop | undefined;
        world.do((cm, dm) => desktop = dm.getCurrentDesktop());
        return desktop!;
    }
    world.do(() => {}); // arrange + spawn fit
    const desk = getDesktop();

    const frameBefore = client2.getFrameGeometryCopy();
    Assert.assert(desk.tape.isStripVisible(desk.grid.tape.index(cm.findTiledWindow(client2)!.column), true),
        { message: "precondition: the focused column is fully in view" });

    const offsetBeforeDrag = desk.tape.offset;

    // manual drag sequence so the LIVE camera position is observable mid-drag
    client2.resize = true;
    client2.interactiveMoveResizeStarted.fire();
    const mid = client2.getFrameGeometryCopy();
    mid.x -= 60;
    mid.width += 60;
    client2.frameGeometry = mid;
    world.do(() => {});

    const midOffset = desk.tape.offset;
    Assert.assert(midOffset > offsetBeforeDrag, { message: "the camera pans live with the dragged left edge" });
    client2.resize = false;
    client2.interactiveMoveResizeFinished.fire();
    world.do(() => {});

    const frameAfter = client2.getActualFrameGeometry();
    Assert.equal(frameAfter.width, frameBefore.width + 60, { message: "left-edge drag grows the window" });
    Assert.equal(frameAfter.x, frameBefore.x - 60, { message: "the dragged edge stays where the cursor left it (no snap-back)" });

    // the camera panned with the drag: the column remains fully visible
    Assert.assert(desk.tape.isStripVisible(desk.grid.tape.index(cm.findTiledWindow(client2)!.column), true),
        { message: "the resized column stays fully in view" });
});
