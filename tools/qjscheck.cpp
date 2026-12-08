// qjscheck.cpp — parse + evaluate a JS file with the REAL Qt 6 QJSEngine.
//
// Why this exists: KWin loads script bundles with QJSEngine, whose grammar
// is ES2015 plus a few later additions (?? and ?. work since Qt 6.4; object
// spread `{...x}` does NOT). tsc with a modern target emits object spread
// as-is, so a bundle can pass Node-based unit tests and still fail to load
// in KWin with "Unexpected token". This checks the shipped bundle with the
// exact engine class KWin uses. Build: g++ with pkg-config Qt6Qml/Qt6Core.
//
// Exit codes: 0 parsed + evaluated cleanly; 1 syntax/eval error (message on
// stderr with line number); 2 usage/file error. If the file sets a global
// __result string, it is echoed (used by tools/runtime-probe.js).
#include <QCoreApplication>
#include <QJSEngine>
#include <QFile>
#include <QString>
#include <cstdio>

int main(int argc, char **argv) {
    QCoreApplication app(argc, argv);
    if (argc < 2) {
        std::fprintf(stderr, "usage: qjscheck file.js\n");
        return 2;
    }
    QFile file(QString::fromLocal8Bit(argv[1]));
    if (!file.open(QIODevice::ReadOnly)) {
        std::fprintf(stderr, "cannot open %s\n", argv[1]);
        return 2;
    }
    QJSEngine engine;
    const QString source = QString::fromUtf8(file.readAll());
    const QJSValue result = engine.evaluate(source, QString::fromLocal8Bit(argv[1]));
    if (result.isError()) {
        std::fprintf(stderr, "QJS-ERROR: %s | line: %d\n",
                     result.toString().toUtf8().constData(),
                     result.property("lineNumber").toInt());
    } else {
        std::printf("PARSE-OK: %d bytes\n", (int) source.size());
    }
    const QString probe = engine.globalObject().property("__result").toString();
    if (probe != QLatin1String("undefined")) {
        std::printf("PROBE: %s\n", probe.toUtf8().constData());
    }
    return result.isError() ? 1 : 0;
}