import QtQuick 6.0
import org.kde.kwin 3.0
import org.kde.notification 1.0
import "../code/main.js" as Karusel

Item {
    id: qmlBase

    property var karuselInstance

    Component.onCompleted: {
        qmlBase.karuselInstance = Karusel.init();
    }

    Component.onDestruction: {
        qmlBase.karuselInstance.destroy();
    }

    Notification {
        id: notificationInvalidTiledDesktops
        componentName: "plasma_workspace"
        eventId: "notification"
        title: "Karusel"
        text: "Your Tiled Desktops regex is malformed, please review your Karusel configuration"
        flags: Notification.Persistent
        urgency: Notification.HighUrgency
    }

    Notification {
        id: notificationInvalidWindowRules
        componentName: "plasma_workspace"
        eventId: "notification"
        title: "Karusel"
        text: "Your Window Rules JSON is malformed, please review your Karusel configuration"
        flags: Notification.Persistent
        urgency: Notification.HighUrgency
    }

    SwipeGestureHandler {
        direction: SwipeGestureHandler.Direction.Left
        fingerCount: 3
        onActivated: qmlBase.karuselInstance.gestureScrollFinish()
        onCancelled: qmlBase.karuselInstance.gestureScrollFinish()
        onProgressChanged: qmlBase.karuselInstance.gestureScroll(-progress)
    }

    SwipeGestureHandler {
        direction: SwipeGestureHandler.Direction.Right
        fingerCount: 3
        onActivated: qmlBase.karuselInstance.gestureScrollFinish()
        onCancelled: qmlBase.karuselInstance.gestureScrollFinish()
        onProgressChanged: qmlBase.karuselInstance.gestureScroll(progress)
    }

    DBusCall {
        id: moveCursorToFocus

        service: "org.kde.kglobalaccel"
        path: "/component/kwin"
        method: "invokeShortcut"
        arguments: ["MoveMouseToFocus"]
    }
}