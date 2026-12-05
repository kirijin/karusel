// Tape - a faithful port of Hyprland's scrolling-layout tape
// (ScrollTapeController + the scrolling config semantics in ScrollingAlgorithm),
// horizontal direction only ("right", the Omarchy default).
//
// Model:
//  - the tape is an ordered list of columns (strips), each with a width
//    fraction of the usable width (scrolling:column_width, Omarchy default 0.49)
//  - every window in a column has a target size, a fraction of the usable
//    height; the column is split vertically by these fractions
//  - the camera has an offset (px) along the primary axis; with direction
//    "right" window x = stripStart - offset
//  - offset is clamped to [0, ∞); when the whole tape fits in the viewport the
//    tape is centered (negative offset), when it overflows and the offset is
//    negative it resets to 0 (scrolling:focus_fit_method != 0)
interface TapeColumn {
    readonly widthFraction: number;
}

class Tape {
    public offset: number;

    constructor(
        private readonly config: Tape.Config,
        private readonly getColumn: (i: number) => TapeColumn | undefined,
        private readonly getColumnCount: () => number,
        private readonly getColumnTargetSizeCount: (i: number) => number,
        private readonly getTargetSize: (i: number, j: number) => number,
        private readonly getIndex?: (column: TapeColumn) => number,
    ) {
        this.offset = 0;
    }

    private scrollInhibited() {
        return this.config.isScrollInhibited?.() ?? false;
    }

    // position of a known column; relies on identity when a getIndex callback
    // was given, otherwise scans by reference
    public index(column: TapeColumn) {
        if (this.getIndex !== undefined) {
            return this.getIndex(column);
        }
        for (let i = 0; i < this.getColumnCount(); i++) {
            if (this.getColumn(i) === column) {
                return i;
            }
        }
        return -1;
    }

    public setOffset(offset: number) {
        // mirror CScrollTapeController::setOffset: while scrolling is inhibited
        // the offset is frozen (and inhibitScroll captures the frozen value)
        if (this.scrollInhibited()) {
            return;
        }
        this.offset = Math.max(0, offset);
    }

    public adjustOffset(delta: number) {
        this.setOffset(this.offset + delta);
    }

    public usableWidth() {
        return Math.max(1, this.config.usableWidth());
    }

    public usableHeight() {
        return Math.max(1, this.config.usableHeight());
    }

    public columnCount() {
        return this.getColumnCount();
    }

    public columnWidthFraction(i: number) {
        const column = this.getColumn(i);
        return column === undefined ? 1.0 : column.widthFraction;
    }

    // fullscreen_on_one_column: a lone column spans the whole usable width
    private singleColumnFullscreen() {
        return this.config.fullscreenOnOneColumn && this.columnCount() === 1;
    }

    public stripSize(i: number) {
        if (this.singleColumnFullscreen()) {
            return this.usableWidth();
        }
        return this.usableWidth() * this.columnWidthFraction(i);
    }

    // calculateStripStart: sum of previous strip sizes (no gaps in the tape
    // itself; inter-column spacing comes from per-window insets, see arrangeGap)
    public stripStart(i: number) {
        let current = 0;
        for (let k = 0; k < i; k++) {
            current += this.stripSize(k);
        }
        return current;
    }

    public maxExtent() {
        let total = 0;
        for (let k = 0; k < this.columnCount(); k++) {
            total += this.stripSize(k);
        }
        return total;
    }

    // calculateCameraOffset: content that fits the viewport is centered
    // (negative offset), an overflow resets a negative offset back to 0 unless
    // the fit method is center (which is allowed to go negative)
    public cameraOffset() {
        const maxExtent = this.maxExtent();
        const usablePrimary = this.usableWidth();

        if (maxExtent < usablePrimary) {
            this.offset = (maxExtent - usablePrimary) / 2.0;
        } else if (this.offset < 0 && this.config.focusFitMethod !== 0) {
            this.setOffset(0);
        }

        return this.offset;
    }

    // strip box in tape coordinates (x is relative to the tiling area)
    public stripBox(i: number) {
        const w = this.stripSize(i);
        const start = this.stripStart(i);
        return Qt.rect(start - this.cameraOffset(), 0, w, this.usableHeight());
    }

    // target box inside the strip, before visual gap insets
    public targetBox(i: number, j: number) {
        const strip = this.stripBox(i);
        let y = 0;
        for (let k = 0; k < j; k++) {
            y += this.targetSize(i, k) * this.usableHeight();
        }
        return Qt.rect(strip.x, y, strip.width, this.targetSize(i, j) * this.usableHeight());
    }

    public targetSize(i: number, j: number) {
        if (j >= this.getColumnTargetSizeCount(i)) {
            return 1;
        }
        return this.getTargetSize(i, j);
    }

    // centerStrip: offset = stripStart - (usable - stripSize)/2
    public centerStrip(i: number) {
        const start = this.stripStart(i);
        const size = this.stripSize(i);
        this.setOffset(start - (this.usableWidth() - size) / 2.0);
    }

    // fitStrip: minimal movement so the strip is fully in the viewport;
    // a strip wider than the viewport gets centered instead
    public fitStrip(i: number) {
        const start = this.stripStart(i);
        const size = this.stripSize(i);

        const lo = start - this.usableWidth() + size;
        const hi = start;

        if (lo > hi) {
            this.centerStrip(i);
            return;
        }

        this.setOffset(Math.min(Math.max(this.offset, lo), hi));
    }

    public clampedCenterStrip(i: number) {
        const start = this.stripStart(i);
        const size = this.stripSize(i);
        const limit = Math.max(0, this.maxExtent() - this.usableWidth());
        const center = start - (this.usableWidth() - size) / 2.0;
        this.offset = Math.min(Math.max(center, 0), limit);
    }

    // focus_fit_method: 0 = center, 1 = fit, 2 = clamped center (Omarchy default 1)
    public centerOrFitStrip(i: number) {
        if (this.config.focusFitMethod === 0) {
            this.centerStrip(i);
        } else if (this.config.focusFitMethod === 1) {
            this.fitStrip(i);
        } else {
            this.clampedCenterStrip(i);
        }
    }

    // true when the strip is at least partially in the viewport; full = fully
    public isStripVisible(i: number, full = false) {
        const start = this.stripStart(i);
        const end = start + this.stripSize(i);
        const viewStart = this.offset;
        const viewEnd = this.offset + this.usableWidth();

        if (!full) {
            return start < viewEnd && viewStart < end;
        }
        return start >= viewStart && end <= viewEnd;
    }

    // fraction of the strip's primary length visible in the viewport (0..1)
    public visibleFraction(i: number) {
        const start = this.stripStart(i);
        const end = start + this.stripSize(i);
        const viewStart = this.offset;
        const viewEnd = this.offset + this.usableWidth();
        const visible = Math.min(end, viewEnd) - Math.max(start, viewStart);
        if (visible <= 0) {
            return 0;
        }
        return visible / this.stripSize(i);
    }

    // first strip whose cumulative end passes the viewport center (minus 2px)
    public stripAtCenter() {
        const viewCenter = this.offset + this.usableWidth() / 2.0;
        let currentEnd = 0;
        for (let i = 0; i < this.columnCount(); i++) {
            currentEnd += this.stripSize(i);
            if (currentEnd >= viewCenter - 2.0) {
                return i;
            }
        }
        return this.columnCount() - 1;
    }

    // snapToGrid: the strip whose fit/center offset is nearest the projected
    // offset, ties broken by closeness of the strip center to the viewport
    // center. Returns the strip index, or -1 when there are no strips.
    public snapToProjectedOffset(projectedNormalizedOffset: number) {
        const count = this.columnCount();
        if (count === 0) {
            return -1;
        }

        const projectedOffset = projectedNormalizedOffset * this.usableWidth();

        const centerOffsetFor = (index: number) => {
            const start = this.stripStart(index);
            const size = this.stripSize(index);
            return start - (this.usableWidth() - size) / 2.0;
        };

        const fitOffsetFor = (index: number) => {
            const start = this.stripStart(index);
            const size = this.stripSize(index);
            const lo = start - this.usableWidth() + size;
            const hi = start;

            if (lo > hi) {
                return centerOffsetFor(index);
            }

            const center = centerOffsetFor(index);
            const edge = projectedOffset < center ? lo : hi;

            return Math.abs(projectedOffset - center) <= Math.abs(projectedOffset - edge) ? center : edge;
        };

        let bestOffset = 0;
        let bestDelta = Infinity;
        let bestCenterDelta = Infinity;
        let bestIndex = 0;
        let foundSnap = false;

        for (let i = 0; i < count; i++) {
            const offset = this.config.focusFitMethod === 1 ? fitOffsetFor(i) : centerOffsetFor(i);
            const delta = Math.abs(offset - projectedOffset);
            const start = this.stripStart(i);
            const size = this.stripSize(i);
            const centerDelta = Math.abs((start + size / 2.0) - (projectedOffset + this.usableWidth() / 2.0));

            const betterFit = delta < bestDelta;
            const betterTieBreak = delta === bestDelta && centerDelta < bestCenterDelta;

            if (!foundSnap || betterFit || betterTieBreak) {
                bestOffset = offset;
                bestDelta = delta;
                bestCenterDelta = centerDelta;
                bestIndex = i;
                foundSnap = true;
            }
        }

        this.setOffset(bestOffset);
        return bestIndex;
    }

    // normalized offset in units of the usable width (primary viewport size)
    public normalizedOffset() {
        return this.offset / this.usableWidth();
    }
}

namespace Tape {
    export interface Config {
        usableWidth(): number;
        usableHeight(): number;
        fullscreenOnOneColumn: boolean;
        focusFitMethod: number; // 0 center, 1 fit, 2 clamped center
        // true while scrolling is inhibited: every tape motion is frozen
        // (layoutmsg inhibit_scroll); camera centering still applies
        isScrollInhibited?: () => boolean;
    }
}