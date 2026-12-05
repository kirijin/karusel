// Floating mode placement - a port of Omarchy's workspace-modes.lua
// (place/open position/cascade), which is itself the floating half of the
// dwindle -> floating -> scrolling workspace-mode cycle.
//
// A window floated from its tiled spot keeps that spot when it is fully in
// view and does not nearly fill the screen: it is drawn in by
// IN_PLACE_INSET and lowered by the titlebar height. Anything else (nearly
// fullscreen, partially off-screen, freshly opened) gets a comfortable
// centered size and steps down-right by CASCADE_STEP per window, cycling
// through CASCADE_SLOTS slots so windows opened in sequence never stack
// exactly on each other.

namespace FloatingMode {
    export interface R {
        x: number;
        y: number;
        width: number;
        height: number;
    }

    export const IN_PLACE_INSET = 10;
    export const CASCADE_STEP = 36;
    export const CASCADE_SLOTS = 4;
    export const TITLEBAR_HEIGHT = 30;
    export const LONE_SHARE = 0.8;

    // omarchy workspace-modes.lua place(): the mode's own size for a window
    // that had (nearly) the whole screen or was not fully in view
    export function openRect(area: R, cascade: number): R {
        const width = Math.min(1100, Math.floor(area.width * 0.64));
        const height = Math.min(760, Math.floor(area.height * 0.68));
        const step = (cascade % CASCADE_SLOTS) * CASCADE_STEP;
        return {
            x: Math.round(area.x + (area.width - width) / 2 + step),
            y: Math.round(area.y + (area.height - height) / 2 + step),
            width,
            height,
        };
    }

    // omarchy workspace-modes.lua place(): keep the tiled spot (inset, lowered
    // by the titlebar) or fall back to the centered cascade size
    export function placeFromTiled(area: R, spot: R, cascade: number): R {
        const inView = spot.x >= area.x && spot.x + spot.width <= area.x + area.width
            && spot.y >= area.y && spot.y + spot.height <= area.y + area.height;
        const fills = spot.width > area.width * LONE_SHARE && spot.height > area.height * LONE_SHARE;

        if (inView && !fills) {
            return {
                x: Math.round(spot.x + IN_PLACE_INSET),
                y: Math.round(spot.y + IN_PLACE_INSET + TITLEBAR_HEIGHT),
                width: Math.round(spot.width - IN_PLACE_INSET * 2),
                height: Math.round(spot.height - IN_PLACE_INSET * 2 - TITLEBAR_HEIGHT),
            };
        }

        return openRect(area, cascade);
    }
}