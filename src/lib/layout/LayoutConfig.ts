interface LayoutConfig {
    // scrolling layout options
    gapsInnerHorizontal: number;
    gapsInnerVertical: number;
    columnWidth: number;
    focusFitMethod: number; // 0 center, 1 fit, 2 clamped center
    followMinVisible: number;
    fullscreenOnOneColumn: boolean;
    // KWin integration
    offScreenOpacity: number;
    untileOnDrag: boolean;
    tiledKeepBelow: boolean;
    skipSwitcher: boolean;
    reMaximize: boolean;
}