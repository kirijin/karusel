interface LayoutConfig {
    // Hyprland scrolling defaults as configured by Omarchy
    gapsInnerHorizontal: number;
    gapsInnerVertical: number;
    columnWidth: number;
    focusFitMethod: number; // 0 center, 1 fit, 2 clamped center
    followMinVisible: number;
    fullscreenOnOneColumn: boolean;
    // KWin integration
    undecorate: boolean;
    offScreenOpacity: number;
    untileOnDrag: boolean;
    tiledKeepBelow: boolean;
    skipSwitcher: boolean;
    reMaximize: boolean;
}