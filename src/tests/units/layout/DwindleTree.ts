// Dwindle tree: geometry and tree operations, hand-computed against
// Hyprland's DwindleAlgorithm semantics (default_split_ratio 1.2,
// force_split 2, split_width_multiplier 1.0).
function assertOrder(actual: (number | null)[], expected: number[], message: string) {
    Assert.equal(actual.length, expected.length, { message });
    for (let i = 0; i < expected.length; i++) {
        Assert.equal(actual[i], expected[i], { message: message + ` [${i}]` });
    }
}

function assertRect(actual: any, expected: any, { message }: { message?: string } = {}) {
    Assert.equal(actual ? actual.x : undefined, expected.x, { message });
    Assert.equal(actual ? actual.y : undefined, expected.y, { message });
    Assert.equal(actual ? actual.width : undefined, expected.width, { message });
    Assert.equal(actual ? actual.height : undefined, expected.height, { message });
}

tests.register("DwindleTree", 1, () => {
    const area = { x: 0, y: 0, width: 800, height: 600 };

    function makeTree() {
        return new DwindleTree<number>();
    }

    // a single window takes the whole working area
    {
        const tree = makeTree();
        tree.add(1);
        tree.recalc(area);
        Assert.equal(tree.count(), 1);
        assertRect(tree.rectOf(1), area, { message: "lone window spans the area" });
        Assert.equal(Array.from(tree.order())[0], 1);
    }

    // two windows: wide pane splits side-by-side, existing window keeps the
    // bigger (ratio 1.2) share: FIRSTSIZE = w/2 * 1.2 = 480
    {
        const tree = makeTree();
        tree.add(1);
        tree.recalc(area);
        tree.add(2, 1);
        tree.recalc(area);
        assertRect(tree.rectOf(1), { x: 0, y: 0, width: 480, height: 600 }, { message: "child0 gets w/2 * 1.2" });
        assertRect(tree.rectOf(2), { x: 480, y: 0, width: 320, height: 600 });
        Assert.equal(Array.from(tree.order())[1], 2);
        Assert.equal(tree.getSplitRatio(2), 1.2);
    }

    // three windows chained after the last: the 320x600 pane is taller than
    // wide, so it splits top/bottom
    {
        const tree = makeTree();
        tree.add(1);
        tree.recalc(area);
        tree.add(2, 1);
        tree.recalc(area);
        tree.add(3, 2);
        tree.recalc(area);
        assertRect(tree.rectOf(1), { x: 0, y: 0, width: 480, height: 600 });
        assertRect(tree.rectOf(2), { x: 480, y: 0, width: 320, height: 360 }, { message: "top/bottom split, h/2 * 1.2" });
        assertRect(tree.rectOf(3), { x: 480, y: 360, width: 320, height: 240 });
        assertOrder(Array.from(tree.order()), [1, 2, 3], "DFS in-order leaves");
    }

    // remove: the sibling takes the pane's place
    {
        const tree = makeTree();
        tree.add(1);
        tree.recalc(area);
        tree.add(2, 1);
        tree.recalc(area);
        tree.add(3, 2);
        tree.recalc(area);
        tree.remove(3);
        tree.recalc(area);
        Assert.equal(tree.count(), 2);
        assertRect(tree.rectOf(2), { x: 480, y: 0, width: 320, height: 600 }, { message: "sibling fills the removed pane" });
        assertOrder(Array.from(tree.order()), [1, 2], "order after remove");
    }

    // togglesplit flips the pane orientation
    {
        const tree = makeTree();
        tree.add(1);
        tree.recalc(area);
        tree.add(2, 1);
        tree.recalc(area);
        tree.toggleSplit(2);
        assertRect(tree.rectOf(1), { x: 0, y: 0, width: 800, height: 360 }, { message: "vertical split after toggle" });
        assertRect(tree.rectOf(2), { x: 0, y: 360, width: 800, height: 240 });
    }

    // splitratio adjustment is clamped to [0.1, 1.9]
    {
        const tree = makeTree();
        tree.add(1);
        tree.recalc(area);
        tree.add(2, 1);
        tree.recalc(area);
        tree.adjustSplitRatio(2, +0.1);
        Assert.equal(tree.getSplitRatio(2), 1.3);
        assertRect(tree.rectOf(1), { x: 0, y: 0, width: 520, height: 600 });
        tree.adjustSplitRatio(1, +100);
        Assert.equal(tree.getSplitRatio(1), 1.9, { message: "ratio clamps high" });
        tree.adjustSplitRatio(1, -1000);
        Assert.equal(tree.getSplitRatio(1), 0.1, { message: "ratio clamps low" });
    }

    // resizeAdjust: dragging a second-child edge shrinks child0
    {
        const tree = makeTree();
        tree.add(1);
        tree.recalc(area);
        tree.add(2, 1);
        tree.recalc(area);
        Assert.assert(tree.resizeAdjust(2, +40, 0), { message: "horizontal drag adjusts the horizontal pane" });
        Assert.equal(tree.getSplitRatio(2), 1.2 - 40 * 2 / 800, { message: "ratio moved by delta*2/extent" });
        tree.recalc(area);
        assertRect(tree.rectOf(1), { x: 0, y: 0, width: 800 / 2 * (1.2 - 0.1), height: 600 });
    }

    // swapTargets exchanges windows
    {
        const tree = makeTree();
        tree.add(1);
        tree.recalc(area);
        tree.add(2, 1);
        tree.recalc(area);
        tree.swapTargets(1, 2);
        assertOrder(Array.from(tree.order()), [2, 1], "order after swap");
        tree.recalc(area);
        assertRect(tree.rectOf(2), { x: 0, y: 0, width: 480, height: 600 });
    }

    // geometric neighbor prefers perpendicular overlap
    {
        const tree = makeTree();
        tree.add(1);
        tree.recalc(area);
        tree.add(2, 1);
        tree.recalc(area);
        tree.add(3, 2);
        tree.recalc(area);
        Assert.equal(tree.neighbor(1, "right"), 2, { message: "right neighbor of 1 is 2" });
        Assert.equal(tree.neighbor(2, "left"), 1);
        Assert.equal(tree.neighbor(3, "up"), 2, { message: "3 sits below 2" });
        Assert.equal(tree.neighbor(1, "up"), 2, { message: "w2 is the top half, directly above w1's row" });
        Assert.equal(tree.neighbor(3, "down"), null, { message: "no neighbor below the last" });
        Assert.equal(tree.neighbor(1, "left"), null, { message: "no neighbor left of the first" });
    }

    // windowRectOf applies per-side outer insets at the area edges and
    // gaps_in elsewhere
    {
        const tree = makeTree();
        tree.add(1);
        tree.recalc(area);
        tree.add(2, 1);
        tree.recalc(area);
        const outer = { left: 10, right: 10, top: 10, bottom: 10 };
        assertRect(tree.windowRectOf(1, area, 5, outer), { x: 10, y: 10, width: 480 - 15, height: 600 - 20 }, { message: "edge+gaps" });
        assertRect(tree.windowRectOf(2, area, 5, outer), { x: 480 + 5, y: 10, width: 320 - 15, height: 600 - 20 }, { message: "window 2 gaps" });
    }
});