ROOT := $(CURDIR)
DIST := $(ROOT)/dist
TMP := $(ROOT)/.tmp
CHROME_APP := /Applications/Google Chrome.app
FIREFOX_APP := /Applications/Firefox.app
WEB_EXT := $(ROOT)/node_modules/.bin/web-ext
EXTENSION_NAME := youtube-shorts-guardian

.PHONY: help deps clean build build-chrome build-firefox package package-chrome package-firefox install install-chrome install-firefox run-chrome run-firefox

help:
	@printf '%s\n' \
	  'Targets:' \
	  '  make deps             - install local dev dependencies' \
	  '  make build            - build Chrome and Firefox variants' \
	  '  make build-chrome     - build Chrome unpacked extension into dist/chrome' \
	  '  make build-firefox    - build Firefox unpacked extension into dist/firefox' \
	  '  make package          - create zip packages for both browsers' \
	  '  make package-chrome   - create dist/$(EXTENSION_NAME)-chrome.zip' \
	  '  make package-firefox  - create dist/$(EXTENSION_NAME)-firefox.zip' \
	  '  make install-chrome   - launch Chrome with the unpacked extension loaded' \
	  '  make install-firefox  - launch Firefox with a temporary extension install' \
	  '  make clean            - remove generated artifacts'

deps:
	npm install

clean:
	rm -rf "$(DIST)" "$(TMP)" web-ext-artifacts

build: build-chrome build-firefox

build-chrome:
	node scripts/build.mjs chrome

build-firefox:
	node scripts/build.mjs firefox

package: package-chrome package-firefox

package-chrome: build-chrome
	cd "$(DIST)/chrome" && zip -qr "../$(EXTENSION_NAME)-chrome.zip" .

package-firefox: build-firefox
	cd "$(DIST)/firefox" && zip -qr "../$(EXTENSION_NAME)-firefox.zip" .

install: install-chrome

install-chrome: build-chrome
	mkdir -p $(TMP)/chrome-profile
	open -na "$(CHROME_APP)" --args --user-data-dir="$(TMP)/chrome-profile" --load-extension="$(DIST)/chrome" https://www.youtube.com

run-chrome: install-chrome

install-firefox: deps build-firefox
	"$(WEB_EXT)" run -s "$(DIST)/firefox" --firefox "$(FIREFOX_APP)/Contents/MacOS/firefox" --start-url https://www.youtube.com

run-firefox: install-firefox
