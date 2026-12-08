// Dwindle tree - a faithful port of Hyprland's DwindleAlgorithm geometry and
// tree operations (Dec 2026 rewrite), with Omarchy's dwindle defaults:
// preserve_split (true), force_split (2: new window always second), and
// default_split_ratio (1.2).
//
// Model: leaves hold windows, panes hold exactly two children; a pane splits
// left/right (splitTop == false) or top/bottom (splitTop == true), and its
// first child takes (extent / 2) * splitRatio of the pane (with the Omarchy
// force_split=2 spawn order, child0 is the pre-existing window, so it keeps
// the bigger share). splitRatio is clamped to [0.1, 1.9].
//
// The tree is generic over the window identity T (karusel uses ClientWrapper)
// and geometry works on QmlRects supplied by the caller.

interface TreeNode<T> {
    isPane: boolean;
    parent: TreeNode<T> | null;
    // pane fields
    children: TreeNode<T>[] | null;
    splitTop: boolean;
    splitRatio: number;
    // leaf fields
    target: T | null;
    box: DwindleBox | null;
}

class DwindleTree<T> {
    private root: TreeNode<T> | null = null;
    private readonly leaves = new Map<T, TreeNode<T>>();
    private readonly boxes = new Map<T, DwindleBox>();

    // Hyprland dwindle defaults (and Omarchy's force_split)
    private readonly defaultSplitRatio: number;
    private readonly forceSplit: number;
    private readonly splitWidthMultiplier: number;

    constructor(opts: { defaultSplitRatio?: number, forceSplit?: number, splitWidthMultiplier?: number } = {}) {
        this.defaultSplitRatio = opts.defaultSplitRatio ?? 1.2;
        this.forceSplit = opts.forceSplit ?? 2;
        this.splitWidthMultiplier = opts.splitWidthMultiplier ?? 1.0;
    }

    public isEmpty() {
        return this.root === null;
    }

    public count() {
        return this.leaves.size;
    }

    public has(target: T) {
        return this.leaves.has(target);
    }

    public leafOf(target: T) {
        return this.leaves.get(target) ?? null;
    }

    public firstLeaf(): T | null {
        if (!this.root) {
            return null;
        }
        let node = this.root;
        while (node.isPane) {
            node = node.children![0];
        }
        return node.target;
    }

    public lastLeaf(): T | null {
        if (!this.root) {
            return null;
        }
        let node = this.root;
        while (node.isPane) {
            node = node.children![1];
        }
        return node.target;
    }

    // DFS in-order leaves (child0 subtree first)
    public *order(): IterableIterator<T> {
        yield* this.visit(this.root);
    }

    private *visit(node: TreeNode<T> | null): IterableIterator<T> {
        if (!node) {
            return;
        }
        if (!node.isPane) {
            yield node.target!;
            return;
        }
        yield* this.visit(node.children![0]);
        yield* this.visit(node.children![1]);
    }

    // Hyprland addTarget: a new window splits the pane of the window it opens
    // on (or the first window if none); with force_split=2 (Omarchy) it is
    // always the second child. Orientation: a wide pane splits side-by-side.
    public add(target: T, openingOn?: T, areaBox?: DwindleBox) {
        if (this.leaves.has(target)) {
            return this.leafOf(target)!;
        }

        const leaf: TreeNode<T> = { isPane: false, parent: null, children: null, splitTop: false, splitRatio: 1, target, box: null };
        this.leaves.set(target, leaf);

        if (this.root === null) {
            this.root = leaf;
            return leaf;
        }

        let opening = openingOn !== undefined ? this.leaves.get(openingOn) ?? null : null;
        if (opening === null || opening.target === target) {
            opening = this.firstLeafNode();
        }
        if (opening === null) {
            this.root = leaf;
            return leaf;
        }

        // the pane takes the opening leaf's spot; before the first layout pass
        // there are no boxes yet (mode switch), then the area box stands in
        const openingBox = opening.box ?? areaBox ?? null;
        const pane: TreeNode<T> = {
            isPane: true, parent: null, children: [], splitTop: false, splitRatio: this.defaultSplitRatio, target: null, box: openingBox ? Object.assign({}, openingBox) : null,
        };

        // Hyprland: SIDEBYSIDE = box.w > box.h * split_width_multiplier; with
        // no geometry yet the screen is assumed wide, so the first splits go
        // side by side
        const sideBySide = openingBox === null ? true : openingBox.width > openingBox.height * this.splitWidthMultiplier;
        pane.splitTop = !sideBySide;

        if (this.forceSplit === 1) {
            pane.children = [leaf, opening];
        } else {
            // force_split 0 places the new window on the cursor's side of the
            // pane; 2 always puts it second (Omarchy)
            pane.children = [opening, leaf];
        }

        // replace the opening leaf with the new pane in its parent
        if (opening.parent !== null) {
            if (opening.parent.children![0] === opening) {
                opening.parent.children![0] = pane;
            } else {
                opening.parent.children![1] = pane;
            }
        } else {
            this.root = pane;
        }
        pane.parent = opening.parent;
        opening.parent = pane;
        leaf.parent = pane;

        return leaf;
    }

    // Hyprland removeTarget: the sibling of the removed leaf takes its place
    public remove(target: T) {
        const leaf = this.leaves.get(target);
        if (leaf === undefined) {
            return;
        }

        if (this.root === leaf) {
            this.root = null;
        } else {
            const pane = leaf.parent!;
            const sibling = pane.children![0] === leaf ? pane.children![1] : pane.children![0];
            // the sibling absorbs the pane's slot
            if (pane.parent !== null) {
                if (pane.parent.children![0] === pane) {
                    pane.parent.children![0] = sibling;
                } else {
                    pane.parent.children![1] = sibling;
                }
            } else {
                this.root = sibling;
            }
            sibling.parent = pane.parent;
        }

        this.leaves.delete(target);
        this.boxes.delete(target);
    }

    // Hyprland toggleSplit: flip the split orientation of the pane holding x
    public toggleSplit(target: T) {
        const leaf = this.leaves.get(target);
        if (leaf === undefined || !leaf.parent) {
            return false;
        }
        leaf.parent.splitTop = !leaf.parent.splitTop;
        this.recalc(this.root!.box!);
        return true;
    }

    // Hyprland swapSplit: swap the children of the pane holding x
    public swapSplit(target: T) {
        const leaf = this.leaves.get(target);
        if (leaf === undefined || !leaf.parent) {
            return false;
        }
        const pane = leaf.parent;
        const tmp = pane.children![0];
        pane.children![0] = pane.children![1];
        pane.children![1] = tmp;
        this.recalc(this.root!.box!);
        return true;
    }

    // Hyprland swapTargets: exchange two windows in place
    public swapTargets(a: T, b: T) {
        const nodeA = this.leaves.get(a);
        const nodeB = this.leaves.get(b);
        if (!nodeA || !nodeB) {
            return;
        }
        nodeA.target = b;
        nodeB.target = a;
        this.leaves.set(a, nodeB);
        this.leaves.set(b, nodeA);
        nodeA.isPane = false;
        nodeB.isPane = false;
        this.recalc(this.root!.box!);
    }

    // Hyprland layoutmsg splitratio: adjust the pane holding the window
    public adjustSplitRatio(target: T, delta: number) {
        const leaf = this.leaves.get(target);
        if (leaf === undefined || !leaf.parent) {
            return false;
        }
        leaf.parent.splitRatio = clamp(leaf.parent.splitRatio + delta, 0.1, 1.9);
        this.recalc(this.rootBox());
        return true;
    }

    // Hyprland resizeTarget (non smart_resizing path): moving a window's edge
    // adjusts the split ratio of the closest pane along that axis (child0
    // takes (extent/2)*ratio, so growing child0 raises the ratio)
    public resizeAdjust(target: T, deltaW: number, deltaH: number) {
        const leaf = this.leaves.get(target);
        if (leaf === undefined || leaf.parent === null) {
            return false;
        }
        let node: TreeNode<T> | null = leaf.parent;
        while (node !== null && node.box !== null) {
            const extent = node.splitTop ? node.box.height : node.box.width;
            if (extent > 0) {
                const delta = node.splitTop ? deltaH : deltaW;
                if (delta !== 0) {
                    const isFirst = node.children![0] === leaf;
                    node.splitRatio = clamp(node.splitRatio + (isFirst ? 1 : -1) * delta * 2 / extent, 0.1, 1.9);
                    return true;
                }
            }
            node = node.parent;
        }
        return false;
    }

    private rootBox() {
        return this.root !== null && this.root.box !== null ? this.root.box : { x: 0, y: 0, width: 0, height: 0 };
    }

    public getSplitRatio(target: T) {
        const leaf = this.leaves.get(target);
        return leaf && leaf.parent ? leaf.parent.splitRatio : null;
    }

    // recalcSizePosRecursive: FIRSTSIZE = extent/2 * splitRatio for child0
    public recalc(rootBox: DwindleBox) {
        if (this.root === null) {
            return;
        }
        this.root.box = rootBox;
        this.recalcNode(this.root);
        this.boxes.clear();
        for (const [target, leaf] of this.leaves) {
            if (leaf.box) {
                this.boxes.set(target, leaf.box);
            }
        }
    }

    private recalcNode(node: TreeNode<T>) {
        if (!node.isPane) {
            return;
        }
        const box = node.box!;
        const firstSize = (node.splitTop ? box.height : box.width) / 2.0 * node.splitRatio;
        const child0 = node.children![0];
        const child1 = node.children![1];
        if (node.splitTop) {
            child0.box = { x: box.x, y: box.y, width: box.width, height: firstSize };
            child1.box = { x: box.x, y: box.y + firstSize, width: box.width, height: box.height - firstSize };
        } else {
            child0.box = { x: box.x, y: box.y, width: firstSize, height: box.height };
            child1.box = { x: box.x + firstSize, y: box.y, width: box.width - firstSize, height: box.height };
        }
        this.recalcNode(child0);
        this.recalcNode(child1);
    }

    public rectOf(target: T) {
        return this.boxes.get(target) ?? null;
    }

    // Hyprland getClosestNode: square distance to the rect
    public closestTo(x: number, y: number) {
        let best: T | null = null;
        let bestDist = -1;
        for (const [target, rect] of this.boxes) {
            const dx = Math.max(rect.x - x, 0, x - (rect.x + rect.width));
            const dy = Math.max(rect.y - y, 0, y - (rect.y + rect.height));
            const dist = dx * dx + dy * dy;
            if (best === null || dist < bestDist) {
                best = target;
                bestDist = dist;
            }
        }
        return best;
    }

    // geometric neighbor in a direction: prefer windows overlapping the
    // current one along the perpendicular axis, else the minimal center
    // distance (Hyprland's focus/swap in direction)
    public neighbor(target: T, direction: "left" | "right" | "up" | "down") {
        const rect = this.boxes.get(target);
        if (rect === undefined) {
            return null;
        }
        const centerX = rect.x + rect.width / 2;
        const centerY = rect.y + rect.height / 2;

        let best: T | null = null;
        let bestScore = Infinity;
        for (const [candidate, r] of this.boxes) {
            if (candidate === target) {
                continue;
            }
            const cCenterX = r.x + r.width / 2;
            const cCenterY = r.y + r.height / 2;
            const dx = cCenterX - centerX;
            const dy = cCenterY - centerY;
            const horizontal = direction === "left" || direction === "right";
            if (horizontal) {
                if (direction === "right" && dx <= 0) {
                    continue;
                }
                if (direction === "left" && dx >= 0) {
                    continue;
                }
                const overlap = Math.max(0, Math.min(rect.y + rect.height, r.y + r.height) - Math.max(rect.y, r.y));
                const axisOverlap = overlap / Math.max(1, rect.height);
                const score = Math.abs(dx) - axisOverlap * 1000;
                if (score < bestScore) {
                    bestScore = score;
                    best = candidate;
                }
            } else {
                if (direction === "down" && dy <= 0) {
                    continue;
                }
                if (direction === "up" && dy >= 0) {
                    continue;
                }
                const overlap = Math.max(0, Math.min(rect.x + rect.width, r.x + r.width) - Math.max(rect.x, r.x));
                const axisOverlap = overlap / Math.max(1, rect.width);
                const score = Math.abs(dy) - axisOverlap * 1000;
                if (score < bestScore) {
                    bestScore = score;
                    best = candidate;
                }
            }
        }
        return best;
    }

    // Per-window insets: the tiling-area margins carry the outer spacing, so
    // only the horizontal screen edges get an extra outer inset (matching the
    // tape, where every column window is inset by gapsIn on both sides);
    // vertical edges get none (the margins are the full 8px there)
    public windowRectOf(target: T, area: DwindleBox, gapsIn: number, outer: { left: number, right: number, top: number, bottom: number }) {
        const box = this.boxes.get(target);
        if (box === undefined) {
            return null;
        }
        const left = box.x === area.x ? outer.left : gapsIn;
        const right = box.x + box.width === area.x + area.width ? outer.right : gapsIn;
        const top = box.y === area.y ? outer.top : gapsIn;
        const bottom = box.y + box.height === area.y + area.height ? outer.bottom : gapsIn;
        return {
            x: Math.round(box.x + left),
            y: Math.round(box.y + top),
            width: Math.round(box.width - left - right),
            height: Math.round(box.height - top - bottom),
        };
    }

    private firstLeafNode(): TreeNode<T> | null {
        if (!this.root) {
            return null;
        }
        let node = this.root;
        while (node.isPane) {
            node = node.children![0];
        }
        return node;
    }
}

interface DwindleBox {
    x: number;
    y: number;
    width: number;
    height: number;
}