# Freetube

A small Electron shell that opens YouTube directly and plays each selected video in a disposable session.

## Run locally

Install dependencies once with `npm install`, then launch the app from any folder with:

```sh
./run.sh
```

The launcher loads nvm, activates Node.js 22, and starts the Electron app. Startup errors are printed in the terminal. Freetube requires a local desktop session; Docker is not supported.

## Behavior

- The app uses one window with Back, Forward, and Reload buttons above YouTube. It has no app search field; use YouTube's search box.
- Selecting a video from search or from a playing video switches the page in that window and creates a fresh in-memory session for the video.
- Back and Forward move through search and video selections. Returning to a video creates a new session for it.
- Video cookies and cache are not saved to disk and are cleared when the app process exits. Each video view is closed when switching away from it.
- Video sessions start without the search session's cookies, signed-in account, or browser history.
- YouTube still receives normal network requests and can observe the connection (including its IP address). This app does not hide activity from Google or YouTube.

## Project layout

- `src/main.js` — the single Electron window, replaceable YouTube views, sessions, navigation, and IPC.
- `src/preload.js`, `src/index.html`, `src/renderer.js`, `src/styles.css` — small navigation toolbar, without a search field.
- `src/youtube-preload.js` — routes video selections from YouTube into fresh private sessions in the single app window.
