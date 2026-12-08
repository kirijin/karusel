function clamp(value: number, min: number, max: number) {
    if (value < min) {
        return min;
    }
    if (value > max) {
        return max;
    }
    return value;
}

function rectEquals(a: QmlRect, b: QmlRect) {
    return a.x === b.x &&
        a.y === b.y &&
        a.width === b.width &&
        a.height === b.height;
}

function rectRight(rect: QmlRect) {
    return rect.x + rect.width;
}

function rectBottom(rect: QmlRect) {
    return rect.y + rect.height;
}

function rectContainsPoint(rect: QmlRect, point: QmlPoint) {
    return rect.x <= point.x &&
        rectRight(rect) >= point.x &&
        rect.y <= point.y &&
        rectBottom(rect) >= point.y;
}

function roundQtRect(rect: QmlRect) {
    return Qt.rect(
        rect.x.round(),
        rect.y.round(),
        rect.width.round(),
        rect.height.round(),
    );
}

