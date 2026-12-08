interface Config {
    // niri carousel options (hyprland-scrolling-derived names)
    columnWidth: number;
    focusFitMethod: number;
    followFocus: number;
    followMinVisible: number;
    wrapFocus: boolean;
    wrapSwapcol: boolean;
    explicitColumnWidths: string;
    fullscreenOnOneColumn: boolean;
    gapsIn: number;

    // KWin integration
    gestureScroll: boolean;
    gestureScrollInvert: boolean;
    gestureScrollStep: number;
    offScreenOpacity: number;
    untileOnDrag: boolean;
    tiledKeepBelow: boolean;
    skipSwitcher: boolean;
    reMaximize: boolean;
    windowRules: string;
    tiledDesktops: string;
}