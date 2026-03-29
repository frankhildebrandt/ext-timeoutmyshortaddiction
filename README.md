# Doomscroll Protection

A cross-browser browser extension for Chrome and Firefox that limits YouTube Shorts and interrupts homepage doomscrolling.

## Features

- Daily Shorts budget in minutes
- Homepage doomscroll detection based on recent scroll/search activity
- Full YouTube lockout for a configurable duration once the homepage streak limit is reached
- One of 100 motivational lock messages during a timed block
- Local browser storage for settings and usage
- Daily reset at `05:00` local time
- Whitelist for exempt YouTube creators
- DND mode to hide Shorts immediately unless whitelisted
- Popup with current usage snapshot
- Options page to manage limits and whitelist entries

## Development

```bash
make deps
make build
```

Build output is written to `dist/chrome` and `dist/firefox`.

## Local browser install / run

```bash
make install-chrome
make install-firefox
```

`make install-chrome` starts Chrome with the unpacked extension loaded from `dist/chrome` using a temporary profile.

`make install-firefox` uses `web-ext run` to start Firefox and load the unpacked extension from `dist/firefox` temporarily.

## Packaging

```bash
make package
```

This creates ZIP artifacts in `dist/` for both browsers.
