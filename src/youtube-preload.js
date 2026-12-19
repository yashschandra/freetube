const { ipcRenderer } = require('electron');

let pageLoaded = false;
window.addEventListener('load', () => {
  pageLoaded = true;
}, { once: true });

function videoUrlFrom(href) {
  try {
    const url = new URL(href, location.href);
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

document.addEventListener('click', (event) => {
  const anchor = event.target?.closest?.('a[href]');
  if (!anchor) return;
  const videoUrl = videoUrlFrom(anchor.href);
  if (!videoUrl) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  ipcRenderer.send('youtube:open-video', videoUrl);
}, true);

document.addEventListener('yt-navigate-start', (event) => {
  const videoUrl = videoUrlFrom(event.detail?.url || location.href);
  if (!videoUrl) return;

  // YouTube emits this during initial page setup too; that is not a new selection.
  if (!pageLoaded && videoUrl === videoUrlFrom(location.href)) return;
  ipcRenderer.send('youtube:open-video', videoUrl);
}, true);
