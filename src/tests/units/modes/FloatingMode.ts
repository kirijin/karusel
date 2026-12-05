// Floating mode placement: a port of Omarchy's workspace-modes.lua
// place()/open_position math.
function assertFloatRect(actual: any, expected: any, { message }: { message?: string } = {}) {
    Assert.equal(actual ? actual.x : undefined, expected.x, { message });
    Assert.equal(actual ? actual.y : undefined, expected.y, { message });
    Assert.equal(actual ? actual.width : undefined, expected.width, { message });
    Assert.equal(actual ? actual.height : undefined, expected.height, { message });
}

tests.register("FloatingMode", 1, () => {
    const area = { x: 0, y: 0, width: 800, height: 600 };

    // a fully visible, non-filling window keeps its spot: drawn in by
    // IN_PLACE_INSET and lowered by the titlebar height
    {
        const rect = FloatingMode.placeFromTiled(area, { x: 100, y: 100, width: 400, height: 300 }, 0);
        assertFloatRect(rect, { x: 110, y: 140, width: 380, height: 250 }, { message: "in-place float keeps the spot" });
    }

    // a window almost filling the screen gets the centered mode size instead
    {
        const rect = FloatingMode.placeFromTiled(area, { x: 0, y: 0, width: 700, height: 560 }, 0);
        Assert.equal(rect.width, Math.min(1100, Math.floor(800 * 0.64)), { message: "fills -> centered size" });
        Assert.equal(rect.height, Math.min(760, Math.floor(600 * 0.68)));
        Assert.equal(rect.x, Math.round((800 - rect.width) / 2));
        Assert.equal(rect.y, Math.round((600 - rect.height) / 2));
    }

    // a partially off-screen window gets the centered mode size
    {
        const rect = FloatingMode.placeFromTiled(area, { x: 700, y: 100, width: 400, height: 300 }, 0);
        Assert.equal(rect.width, Math.min(1100, Math.floor(800 * 0.64)), { message: "off-screen -> centered size" });
    }

    // cascade steps down-right, cycling through the slots
    {
        const rect0 = FloatingMode.openRect(area, 0);
        const rect1 = FloatingMode.openRect(area, 1);
        const rect3 = FloatingMode.openRect(area, 3);
        const rect4 = FloatingMode.openRect(area, 4);
        Assert.equal(rect1.x, rect0.x + FloatingMode.CASCADE_STEP);
        Assert.equal(rect1.y, rect0.y + FloatingMode.CASCADE_STEP);
        Assert.equal(rect3.x, rect0.x + 3 * FloatingMode.CASCADE_STEP);
        assertFloatRect(rect4, rect0, { message: "cascade cycles after four slots" });
    }

    // every cascade window stays inside the area horizontally; the down-only
    // cascade may overhang the bottom on short screens (Omarchy accepts this:
    // "The cascade starts at the centre and only goes down")
    {
        for (let cascade = 0; cascade < 8; cascade++) {
            const rect = FloatingMode.openRect(area, cascade);
            Assert.assert(rect.x >= 0 && rect.width > 0 && rect.x + rect.width <= 800, {
                message: `cascade ${cascade} inside the area horizontally`,
            });
            Assert.assert(rect.height > 0 && rect.y + rect.height <= 600 + FloatingMode.CASCADE_STEP, {
                message: `cascade ${cascade} overhangs by at most one step`,
            });
        }
    }
});