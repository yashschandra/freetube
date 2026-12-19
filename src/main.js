const { app, BrowserWindow, WebContentsView, ipcMain, Menu, MenuItem, session } = require('electron');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const TOOLBAR_HEIGHT = 56;
const SEARCH_PARTITION = 'youtube-search';
let mainWindow;
let mainView;
let videoView;
let activeView;
const routeHistory = [{ type: 'main' }];
let routeIndex = 0;

function normalizeVideoUrl(value) {
  try {
    const url = new URL(value);
    if (url.hostname === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0];
      return id ? `https://www.youtube.com/watch?v=${encodeURIComponent(id)}` : null;
    }
    if (!['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname)) return null;
    if (url.pathname === '/watch' && url.searchParams.has('v')) {
      return `https://www.youtube.com/watch?v=${encodeURIComponent(url.searchParams.get('v'))}`;
    }
    const shorts = url.pathname.match(/^\/shorts\/([^/]+)/);
    return shorts ? `https://www.youtube.com/shorts/${encodeURIComponent(shorts[1])}` : null;
  } catch {
    return null;
  }
}

function createShell() {
  const window = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 760,
    minHeight: 520,
    title: 'Freetube',
    backgroundColor: '#08090c',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  window.loadFile(path.join(__dirname, 'index.html'));
  window.on('resize', setActiveViewBounds);
  return window;
}

function setActiveViewBounds() {
  if (!mainWindow || mainWindow.isDestroyed() || !activeView || activeView.webContents.isDestroyed()) return;
  const [width, height] = mainWindow.getContentSize();
  activeView.setBounds({
    x: 0,
    y: TOOLBAR_HEIGHT,
    width,
    height: Math.max(0, height - TOOLBAR_HEIGHT)
  });
}

function attachView(view) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (activeView && activeView !== view) mainWindow.contentView.removeChildView(activeView);
  activeView = view;
  mainWindow.contentView.addChildView(view);
  setActiveViewBounds();
}

function destroyVideoView() {
  if (!videoView) return;
  if (mainWindow && !mainWindow.isDestroyed() && activeView === videoView) {
    mainWindow.contentView.removeChildView(videoView);
    activeView = null;
  }
  if (!videoView.webContents.isDestroyed()) {
    videoView.webContents.stop();
    videoView.webContents.close({ waitForBeforeUnload: false });
  }
  videoView = null;
}

function createYoutubeView(webSession) {
  const view = new WebContentsView({
    webPreferences: {
      session: webSession,
      preload: path.join(__dirname, 'youtube-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  let initialNavigation = true;
  view.webContents.once('did-finish-load', () => {
    initialNavigation = false;
  });
  view.webContents.setWindowOpenHandler(({ url }) => {
    const videoUrl = normalizeVideoUrl(url);
    if (videoUrl) navigateToVideo(videoUrl);
    return { action: 'deny' };
  });
  view.webContents.on('will-navigate', (event, target) => {
    let parsed;
    try { parsed = new URL(target); } catch { event.preventDefault(); return; }
    if (!['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'].includes(parsed.hostname)) {
      event.preventDefault();
      return;
    }

    const videoUrl = normalizeVideoUrl(target);
    if (videoUrl && !initialNavigation) {
      event.preventDefault();
      navigateToVideo(videoUrl);
    }
  });
  return view;
}

function currentVideoUrl() {
  if (!videoView || videoView.webContents.isDestroyed()) return null;
  return normalizeVideoUrl(videoView.webContents.getURL());
}

function navigateToVideo(url) {
  const safeUrl = normalizeVideoUrl(url);
  if (!safeUrl) return;

  if (routeHistory[routeIndex]?.type === 'video') {
    const currentUrl = currentVideoUrl();
    if (currentUrl) routeHistory[routeIndex] = { type: 'video', url: currentUrl };
  }
  routeHistory.splice(routeIndex + 1);
  routeHistory.push({ type: 'video', url: safeUrl });
  routeIndex = routeHistory.length - 1;
  showRoute(routeHistory[routeIndex]);
}

function showRoute(route) {
  if (route.type === 'main') {
    destroyVideoView();
    if (mainView && !mainView.webContents.isDestroyed()) attachView(mainView);
    return;
  }

  destroyVideoView();
  const nextView = createYoutubeView(session.fromPartition(`video-${randomUUID()}`), route.url);
  videoView = nextView;
  attachView(nextView);
  nextView.webContents.loadURL(route.url);
}

function navigate(direction) {
  if (direction === 'reload') {
    activeView?.webContents.reload();
    return;
  }

  if (direction === 'back' && routeIndex > 0) {
    routeIndex -= 1;
    showRoute(routeHistory[routeIndex]);
    return;
  }
  if (direction === 'forward' && routeIndex < routeHistory.length - 1) {
    routeIndex += 1;
    showRoute(routeHistory[routeIndex]);
    return;
  }

  if (routeHistory[routeIndex]?.type === 'main' && mainView && !mainView.webContents.isDestroyed()) {
    const history = mainView.webContents.navigationHistory;
    if (direction === 'back' && history.canGoBack()) history.goBack();
    if (direction === 'forward' && history.canGoForward()) history.goForward();
  }
}

function installApplicationMenu() {
  const menu = new Menu();
  if (process.platform === 'darwin') menu.append(new MenuItem({ role: 'appMenu' }));
  menu.append(new MenuItem({
    label: 'Navigate',
    submenu: Menu.buildFromTemplate([
      { label: 'Back', accelerator: 'Alt+Left', click: () => navigate('back') },
      { label: 'Forward', accelerator: 'Alt+Right', click: () => navigate('forward') },
      { type: 'separator' },
      { label: 'Reload', accelerator: 'CommandOrControl+R', click: () => navigate('reload') }
    ])
  }));
  menu.append(new MenuItem({
    label: 'Developer',
    submenu: Menu.buildFromTemplate([
      {
        label: 'Inspect YouTube',
        accelerator: process.platform === 'darwin' ? 'Command+Alt+I' : 'Control+Shift+I',
        click: () => {
          if (activeView && !activeView.webContents.isDestroyed()) {
            activeView.webContents.openDevTools({ mode: 'detach' });
          }
        }
      }
    ])
  }));
  Menu.setApplicationMenu(menu);
}

function createMainWindow() {
  mainWindow = createShell();
  mainWindow.on('closed', () => {
    destroyVideoView();
    if (mainView && !mainView.webContents.isDestroyed()) {
      mainView.webContents.close({ waitForBeforeUnload: false });
    }
    mainWindow = null;
    mainView = null;
    activeView = null;
    routeHistory.splice(0, routeHistory.length, { type: 'main' });
    routeIndex = 0;
  });

  mainView = createYoutubeView(session.fromPartition(SEARCH_PARTITION), 'https://www.youtube.com');
  attachView(mainView);
  mainView.webContents.loadURL('https://www.youtube.com');
}

ipcMain.on('navigation:action', (event, direction) => {
  if (event.sender === mainWindow?.webContents && ['back', 'forward', 'reload'].includes(direction)) {
    navigate(direction);
  }
});

ipcMain.on('youtube:open-video', (event, url) => {
  if (event.sender !== activeView?.webContents) return;
  navigateToVideo(url);
});

app.whenReady().then(() => {
  installApplicationMenu();
  createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
