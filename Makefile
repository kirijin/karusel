VERSION = $(shell grep '"Version":' ./package/metadata.json | grep -o '[0-9\.]*')

.PHONY: *

build: lint test
	pnpm exec tsc -p ./src/main --outFile ./package/contents/code/main.js
	mkdir -p ./package/contents/config ./package/contents/ui
	./run-ts.sh ./src/generators/config > ./package/contents/config/main.xml
	./run-ts.sh ./src/generators/configUi > ./package/contents/ui/config.ui

npm-install:
	pnpm install --ignore-scripts

lint: npm-install
	pnpm exec eslint ./src

lint-fix: npm-install
	pnpm exec eslint ./src --fix

test:
	./run-ts.sh ./src/tests "${PATTERN}"

# The shipped bundle must load in KWin's JS engine (Qt 6 QJSEngine: no
# object spread). Node-based tests cannot catch engine-level syntax, so
# this parses the bundle + runtime-probe with the real engine, inside a
# distrobox that has qt6-qtdeclarative-devel (QJS_BOX, default "dev").
QJS_BOX ?= dev

qjs-check: build
	@distrobox enter "$(QJS_BOX)" -- bash -c 'set -e; cd "$$HOME/src/karusel"; g++ -O1 -o tools/.qjscheck tools/qjscheck.cpp $$(pkg-config --cflags --libs Qt6Qml Qt6Core) -fPIC; ./tools/.qjscheck package/contents/code/main.js; ./tools/.qjscheck tools/runtime-probe.js'

install: build
	kpackagetool6 --type=KWin/Script --install=./package || kpackagetool6 --type=KWin/Script --upgrade=./package

uninstall:
	kpackagetool6 --type=KWin/Script --remove=karusel

package: build qjs-check
	tar -czf ./karusel_${subst .,_,${VERSION}}.tar.gz ./package --transform s/package/karusel/

docs-key-bindings-bbcode:
	@./run-ts.sh ./src/generators/docs/keyBindingsBbcode

docs-key-bindings-markdown:
	@./run-ts.sh ./src/generators/docs/keyBindingsMarkdown

docs-key-bindings-fmt:
	@./run-ts.sh ./src/generators/docs/keyBindingsFmt
