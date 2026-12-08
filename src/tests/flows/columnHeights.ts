// Windows share a column by target-size fractions; moving a window up/down
// swaps its height with the neighbor (Hyprland SColumnData up/down + the
// vertical resize that produces unequal heights).
tests.register("karusel column heights", 1, () => {
    const config = getDefaultConfig();
    const { qtMock, workspaceMock, world } = init(config);

    const [client1, client2] = workspaceMock.createClients(2);
    Assert.assert(workspaceMock.activeWindow === client2);

    function getDesktop() {
        let desktop: Desktop | undefined;
        world.do((cm, dm) => desktop = dm.getCurrentDesktop());
        return desktop!;
    }

    // move client2 into client1's column with the pointer at client1's center
    const frame1 = client1.getActualFrameGeometry();
    workspaceMock.cursorPos = new MockQmlPoint(
        Math.round(frame1.x + frame1.width / 2),
        Math.round(frame1.y + frame1.height / 2),
    );
    qtMock.fireShortcut("karusel-window-move-left");

    const cm = getClientManager(world);
    const window1 = cm.findTiledWindow(client1)!;
    const window2 = cm.findTiledWindow(client2)!;
    const column = window1.column;
    Assert.equal(column, window2.column, { message: "both windows share the column" });
    Assert.equal(column.getWindowCount(), 2);
    Assert.equal(column.getFirstWindow(), window1, { message: "pointer below the middle inserts below" });
    Assert.equal(column.getTargetSize(window1), 0.5, { message: "two windows split the column equally" });
    Assert.equal(column.getTargetSize(window2), 0.5);

    // grow client1's height by dragging its bottom edge: the neighbor shrinks
    const usableHeight = getDesktop().tilingArea.height;
    workspaceMock.resizeWindow(client1, true, false, false, new MockQmlSize(0, 100));
    world.do(() => {});
    const height1 = client1.getActualFrameGeometry().height;
    const height2 = client2.getActualFrameGeometry().height;
    Assert.equal(height1, Math.round(usableHeight * (0.5 + 100 / usableHeight)) - 5, { message: "top window grew by the drag" });
    Assert.equal(height2, Math.round(usableHeight * (0.5 - 100 / usableHeight)) - 5, { message: "bottom window shrank by the drag" });

    // move client2 up: the window order changes, the per-slot sizes stay
    // (Hyprland swaps only targetDatas), so client2 inherits the top slot's
    // size and client1 the bottom slot's
    qtMock.fireShortcut("karusel-window-move-up");
    world.do(() => {});
    Assert.equal(column.getFirstWindow(), window2, { message: "window moved to the top of the column" });
    Assert.equal(client2.getActualFrameGeometry().height, height1, { message: "it inherits the top slot's size" });
    Assert.equal(client1.getActualFrameGeometry().height, height2, { message: "the other slot keeps its size" });
});