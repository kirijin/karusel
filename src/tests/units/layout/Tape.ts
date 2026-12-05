// Unit tests for the tape controller: a direct port of Hyprland's
// ScrollTapeController + camera policies, verified against hand-computed
// numbers derived from the Hyprland source.
tests.register("Tape", 1, () => {
    interface Opts {
        fsonc?: boolean;
        fitMethod?: number;
        widths?: number[];
        usableWidth?: number;
        isScrollInhibited?: () => boolean;
    }

    function makeTape(opts: Opts = {}) {
        const widths = opts.widths ?? [0.49, 0.49];
        const usableWidth = opts.usableWidth ?? 800;
        const sizes: number[][] = widths.map(() => [1]);
        return {
            tape: new Tape(
                {
                    usableWidth: () => usableWidth,
                    usableHeight: () => 600,
                    fullscreenOnOneColumn: opts.fsonc ?? true,
                    focusFitMethod: opts.fitMethod ?? 1,
                    isScrollInhibited: opts.isScrollInhibited,
                },
                (i) => ({ widthFraction: widths[i] }),
                () => widths.length,
                (i) => sizes[i].length,
                (i, j) => sizes[i][j],
            ),
            widths,
        };
    }

    // strip geometry
    {
        const { tape } = makeTape();
        Assert.equal(tape.stripSize(0), 392, { message: "strip size = fraction * usable" });
        Assert.equal(tape.stripSize(1), 392);
        Assert.equal(tape.stripStart(0), 0);
        Assert.equal(tape.stripStart(1), 392);
        Assert.equal(tape.maxExtent(), 784);
    }

    // fullscreen_on_one_column: a lone column spans the usable width
    {
        const { tape } = makeTape({ widths: [0.49] });
        Assert.equal(tape.stripSize(0), 800, { message: "single column spans the screen" });
        Assert.equal(tape.maxExtent(), 800);
    }

    // setOffset clamps to [0, ∞)
    {
        const { tape } = makeTape();
        tape.setOffset(-100);
        Assert.equal(tape.offset, 0, { message: "negative offset clamps to 0" });
        tape.setOffset(1000);
        Assert.equal(tape.offset, 1000);
    }

    // camera policy: content that fits is centered (negative offset), an
    // overflow resets a negative offset to 0 (fit method != center)
    {
        const { tape } = makeTape();
        // 784 < 800: centered
        Assert.equal(tape.cameraOffset(), -8, { message: "fitting content centered at (maxExtent-usable)/2" });
        // overflow + negative offset -> reset to 0
        const { tape: tape3 } = makeTape({ widths: [0.49, 0.49, 0.49] });
        tape3.offset = -100;
        tape3.cameraOffset();
        Assert.equal(tape3.offset, 0, { message: "overflowing negative offset resets to 0" });
        // center fit method keeps the negative offset
        const { tape: tapeCenter } = makeTape({ widths: [0.49, 0.49, 0.49], fitMethod: 0 });
        tapeCenter.offset = -100;
        tapeCenter.cameraOffset();
        Assert.equal(tapeCenter.offset, -100, { message: "center fit method keeps negative offsets" });
    }

    // fitStrip: minimal movement so the strip is fully in the viewport
    {
        const { tape } = makeTape({ widths: [0.49, 0.49, 0.49, 0.49] });
        // strips at 0, 392, 784, 1176; usable 800
        tape.setOffset(600);
        // fit strip 3 (start 1176, size 392): lo = 1176-800+392 = 768, hi = 1176
        tape.fitStrip(3);
        Assert.equal(tape.offset, 768, { message: "fit clamps to strip fully in view" });
        // fit strip 0 (start 0, size 392): lo = -408, hi = 0 -> clamp to 0
        tape.fitStrip(0);
        Assert.equal(tape.offset, 0, { message: "fit clamps to the strip start" });
    }

    // fitStrip with a strip wider than the viewport centers it
    {
        const { tape } = makeTape({ widths: [1.0, 1.0], usableWidth: 600 });
        tape.setOffset(300);
        tape.fitStrip(1); // lo = 600-600+600=600 > hi=600? lo=600, hi=600 -> equal, no center
        Assert.equal(tape.offset, 600);
        const { tape: tape2 } = makeTape({ widths: [1.5, 1.5], usableWidth: 600 });
        tape2.setOffset(100);
        tape2.fitStrip(1); // lo = 900-600+900 = 1200 > hi = 900 -> centered
        Assert.equal(tape2.offset, 900 - (600 - 900) / 2, { message: "oversized strip centered" });
    }

    // centerStrip
    {
        const { tape } = makeTape({ widths: [0.49, 0.49, 0.49] });
        tape.centerStrip(1); // start 392, size 392 -> 392 - (800-392)/2 = 188
        Assert.equal(tape.offset, 188, { message: "centerStrip math" });
    }

    // clampedCenterStrip: same center, clamped to [0, maxExtent - usable]
    {
        const { tape } = makeTape({ widths: [0.49, 0.49, 0.49] });
        tape.clampedCenterStrip(1); // center 188, maxExtent 1176, limit 376
        Assert.equal(tape.offset, 188);
        tape.clampedCenterStrip(2); // start 784, size 392 -> center 580 -> clamp 376
        Assert.equal(tape.offset, 376, { message: "clamped center caps at the tape end" });
        // empty tape clamps to 0
        const empty = makeTape({ widths: [] });
        Assert.equal(empty.tape.maxExtent(), 0);
    }

    // visibility
    {
        const { tape } = makeTape({ widths: [0.49, 0.49, 0.49] });
        // strips [0,392] [392,784] [784,1176]; view at offset 392: [392,1192]
        tape.setOffset(392);
        Assert.assert(!tape.isStripVisible(0), { message: "first strip offscreen" });
        Assert.assert(tape.isStripVisible(1), { message: "second strip visible" });
        Assert.assert(tape.isStripVisible(1, true), { message: "second strip fully visible" });
        Assert.assert(tape.isStripVisible(2, true), { message: "last strip fully visible" });
        Assert.equal(tape.visibleFraction(2), 1, { message: "fully visible strip has fraction 1" });
        // view at offset 800: [800,1600]; strip 2 [784,1176] clipped at 376/392
        tape.setOffset(800);
        Assert.equal(Math.round(tape.visibleFraction(2) * 1000), 959, { message: "clipped strip visible fraction" });
    }

    // stripAtCenter (first strip whose end passes the viewport center - 2)
    {
        const { tape } = makeTape({ widths: [0.49, 0.49, 0.49] });
        tape.setOffset(0);
        Assert.equal(tape.stripAtCenter(), 1); // view center 400: strip 1 ends at 784
        tape.setOffset(600);
        Assert.equal(tape.stripAtCenter(), 2); // view center 1000: strip 2 ends at 1176
    }

    // snapToProjectedOffset: nearest column by fit/center offset, ties by
    // center proximity
    {
        const { tape } = makeTape({ widths: [0.49, 0.49, 0.49, 0.49] });
        // snap offsets (fit): col0: 0..(lo=-408,hi=0) -> fit candidate 0
        // col1: start 392: lo=-16, hi=392; col2: start 784: lo=376, hi=784;
        // col3: start 1176: lo=768, hi=1176
        const index = tape.snapToProjectedOffset(0.6); // projected 480
        Assert.equal(index, 1, { message: "snap picks the nearest column by fit offset" });
        Assert.equal(tape.offset, 392, { message: "snap offset is the fit offset of the chosen column" });
    }

    // snapToGrid on an empty tape
    {
        const { tape } = makeTape({ widths: [] });
        Assert.equal(tape.snapToProjectedOffset(0.5), -1, { message: "empty tape has nothing to snap to" });
    }

    // normalizeOffset
    {
        const { tape } = makeTape();
        tape.setOffset(400);
        Assert.equal(tape.normalizedOffset(), 0.5);
    }

    // inhibit_scroll: the tape freezes; every offset mutation is blocked,
    // camera centering still applies (it writes the offset directly)
    {
        let inhibited = false;
        const { tape } = makeTape({ isScrollInhibited: () => inhibited });
        tape.setOffset(200);
        inhibited = true;
        tape.setOffset(0);
        Assert.equal(tape.offset, 200, { message: "setOffset frozen while inhibited" });
        tape.adjustOffset(-100);
        Assert.equal(tape.offset, 200, { message: "adjustOffset frozen while inhibited" });
        tape.centerStrip(0);
        Assert.equal(tape.offset, 200, { message: "centerStrip frozen while inhibited" });
        tape.fitStrip(0);
        Assert.equal(tape.offset, 200, { message: "fitStrip frozen while inhibited" });
        tape.snapToProjectedOffset(1.0);
        Assert.equal(tape.offset, 200, { message: "snap frozen while inhibited" });
        inhibited = false;
        tape.fitStrip(0);
        Assert.equal(tape.offset, 0, { message: "offset moves again after uninhibit" });
    }
});