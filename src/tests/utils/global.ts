let Qt: Qt;
let KWin: KWin;
let Workspace: Workspace;
let qmlBase: QmlObject;
let notificationInvalidTiledDesktops: Notification;
let notificationInvalidWindowRules: Notification;
let moveCursorToFocus: DBusCall;

let mockQmlTimerEnabled: boolean;
let screen: MockQmlRect;
let tilingArea: MockQmlRect;
let gapH: number;
let gapV: number;
let runLog: string[];

function init(config: Config) {
    mockQmlTimerEnabled = true;
    screen = new MockQmlRect(0, 0, 800, 600);
    // karusel has no outer margins (Hyprland's scrolling layout applies only
    // gaps_in inside the strip boxes)
    tilingArea = screen.clone();
    gapH = config.gapsIn;
    gapV = config.gapsIn;
    runLog = [];

    const qtMock = new MockQt();
    const workspaceMock = new MockWorkspace();

    Qt = qtMock;
    Workspace = workspaceMock;
    moveCursorToFocus = {
        __brand: "QmlObject",
        call: () => {
            Assert.assert(Workspace.activeWindow !== null, { message: "moveCursorToFocus should never be called if there's no focused window" });
            const frame = (Workspace.activeWindow! as MockKwinClient).getActualFrameGeometry();
            workspaceMock.cursorPos.x = Math.floor(frame.x + frame.width / 2);
            workspaceMock.cursorPos.y = Math.floor(frame.y + frame.height / 2);
        },
    };

    const world = new World(config);
    return { qtMock, workspaceMock, world };
}

function getGridBounds(clientLeft: MockKwinClient, clientRight: MockKwinClient) {
    const columnsWidth = rectRight(clientRight.getActualFrameGeometry()) - clientLeft.getActualFrameGeometry().x;
    const left = tilingArea.x + Math.floor((tilingArea.width - columnsWidth) / 2);
    const right = left + columnsWidth;
    return { left, right };
}

// expected height of window j (0-based) in a column of windowsInColumn windows;
// Hyprland's gap rules: no top inset for the first window, no bottom inset for
// the last
function getWindowHeight(windowsInColumn: number, windowIndex = 0) {
    const perWindow = Math.round(tilingArea.height / windowsInColumn);
    return perWindow - (windowIndex > 0 ? gapV : 0) - (windowIndex < windowsInColumn - 1 ? gapV : 0);
}

function getClientManager(world: World): ClientManager {
    // don't do this outside of tests
    let clientManager;
    world.do((cm, dm) => clientManager = cm);
    return clientManager!;
}

function activateRandomWindowOnDesktop(desktop: KwinDesktop) {
    const windows = Workspace.windows.filter(w => w.desktops.includes(desktop));
    if (windows.length > 0) {
        Workspace.activeWindow = randomItem(windows);
    }
}