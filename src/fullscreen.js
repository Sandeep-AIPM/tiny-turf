// Fullscreen, asked for politely: if the browser says no (or cannot do it, as on iPhone Safari),
// nothing happens and no message is shown. The layout refits by itself when the size changes
// (see view.js, which listens for fullscreenchange, resize and orientation changes).
export const isFullscreen = () => !!(document.fullscreenElement || document.webkitFullscreenElement);

export function requestFullscreen() {
  try {
    if (isFullscreen()) return;
    const el = document.documentElement;
    let p;
    if (el.requestFullscreen) p = el.requestFullscreen({ navigationUI: 'hide' });
    else if (el.webkitRequestFullscreen) p = el.webkitRequestFullscreen();
    if (p && p.catch) p.catch(() => {});
  } catch (e) { /* denied or unsupported: just carry on */ }
}

export function exitFullscreen() {
  try {
    if (!isFullscreen()) return;
    let p;
    if (document.exitFullscreen) p = document.exitFullscreen();
    else if (document.webkitExitFullscreen) p = document.webkitExitFullscreen();
    if (p && p.catch) p.catch(() => {});
  } catch (e) { /* ignore */ }
}
