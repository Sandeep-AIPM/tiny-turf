import Phaser from 'phaser';
import { SETTINGS } from './settings.js';
import GameScene from './GameScene.js';
import StartScene from './StartScene.js';
import { frameLog } from './frameLog.js';
import { sound } from './audio.js';
import { VIEW, computeView, installView } from './view.js';

// Starting the game. If anything throws while it starts, show the short message from index.html
// instead of a blank screen. (The loading screen in index.html is removed after the first frame.)
let game;
try {
  computeView(); // the screen's size first: the canvas fills all of it (see view.js)
  game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: VIEW.gw,
    height: VIEW.gh,
    backgroundColor: SETTINGS.phoneFix2.view.sandColor,
    scale: {
      // The canvas fills the whole screen (no side bars, no frame). One canvas pixel is one design
      // pixel, so its pixel count never grows with the phone's devicePixelRatio (about 1.9 canvas
      // pixels per CSS pixel on a 390 px wide phone, always under 2).
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.NO_CENTER,
    },
    physics: {
      default: 'arcade',
      arcade: { gravity: { x: 0, y: 0 }, fps: 120 },
    },
    input: { activePointers: 2 }, // two fingers at once never break the drag (the aim follows one pointer id)
    scene: [StartScene, GameScene],
  });
} catch (e) {
  if (window.pushError) window.pushError(e && e.message);
  if (window.showFatal) window.showFatal((e && e.message) || 'The game could not start.');
  throw e;
}

// handy for poking at it from the console while testing
window.__game = game;
frameLog.install(game);

// the loading screen goes away after the first drawn frame
game.events.once('poststep', () => {
  window.__booted = true;
  const boot = document.getElementById('boot');
  if (boot) {
    // the loading screen fades out over the home screen (no hard cut)
    const ms = SETTINGS.polish2.loading.fadeMs;
    boot.style.transitionDuration = `${ms}ms`;
    boot.classList.add('done');
    setTimeout(() => { boot.hidden = true; }, ms + 60);
  }
});

// After a long frame the engine would hand the game a big time step and everything would
// run fast to catch up. Cap the time step instead: a long frame makes the game briefly run
// a little slower, never faster. (The match timers use their own clock, which only counts
// these capped steps.)
game.events.once('prestep', () => {
  const step = game.loop.callback;
  const cap = SETTINGS.performance.maxFrameMs;
  game.loop.callback = (time, delta) => step(time, Math.min(delta, cap));
});
window.__settings = SETTINGS;

// ── touch and screen behaviour ──────────────────────────────────────────────────
// Dragging must never scroll, zoom or open a menu: block the browser's own touch gestures.
const stop = (e) => e.preventDefault();
document.addEventListener('touchmove', stop, { passive: false });
document.addEventListener('contextmenu', stop); // (the long-press menu)
document.addEventListener('selectstart', stop);
document.addEventListener('dblclick', stop); // (double-tap zoom)
for (const g of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(g, stop); // (iOS pinch)
let lastTouchEnd = 0;
document.addEventListener('touchend', (e) => { // (older iOS double-tap zoom)
  const now = Date.now();
  if (now - lastTouchEnd < 350) e.preventDefault();
  lastTouchEnd = now;
}, { passive: false });

// The visible area changes when the browser's address bar slides away, the phone turns or fullscreen
// starts or ends: the canvas is resized to fill the new screen (see view.js).
const refit = installView(game);
game.events.once('ready', refit);

// Landscape on a phone: index.html shows "Rotate your phone"; here input stops, and a match in
// progress is paused (the pause panel is waiting when you turn back).
const sideways = window.matchMedia('(orientation: landscape) and (pointer: coarse) and (max-height: 600px)');
const onTurn = () => {
  game.input.enabled = !sideways.matches;
  if (sideways.matches) {
    const gs = game.scene.getScene('Game');
    if (gs && game.scene.isActive('Game') && !gs.paused && gs.state !== 'over' && gs.pauseGame) gs.pauseGame();
  } else {
    refit();
  }
};
if (sideways.addEventListener) sideways.addEventListener('change', onTurn);
else if (sideways.addListener) sideways.addListener(onTurn);
onTurn();

// Sound: it starts at the first tap (audio.js listens for every touch). When the tab comes back from
// the background the AudioContext is woken again (and again at the next touch, which some phones require).
document.addEventListener('visibilitychange', () => { if (!document.hidden) sound.resume(); });

// the debug overlay (?debug=1): FPS, screen size, devicePixelRatio and the last 5 errors; off otherwise
if (new URLSearchParams(location.search).get('debug') === '1') {
  import('./debugOverlay.js').then((m) => m.installDebugOverlay(game));
}

// Colour-blind check (debug, off by default): ?cbsim=deutan | protan | tritan filters the whole canvas
// through a colour-vision-deficiency simulation, so the palette can be judged by eye.
{
  const MATRICES = {
    protan: '0.152286 1.052583 -0.204868 0 0  0.114503 0.786281 0.099216 0 0  -0.003882 -0.048116 1.051998 0 0  0 0 0 1 0',
    deutan: '0.367322 0.860646 -0.227968 0 0  0.280085 0.672501 0.047413 0 0  -0.011820 0.042940 0.968881 0 0  0 0 0 1 0',
    tritan: '1.255528 -0.076749 -0.178779 0 0  -0.078411 0.930809 0.147602 0 0  0.004733 0.691367 0.303900 0 0  0 0 0 1 0',
  };
  const mode = new URLSearchParams(location.search).get('cbsim');
  if (MATRICES[mode]) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.style.position = 'absolute';
    svg.innerHTML = `<filter id="cbsim" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${MATRICES[mode]}"/></filter>`;
    document.body.appendChild(svg);
    const st = document.createElement('style');
    st.textContent = '#game canvas { filter: url(#cbsim); }';
    document.head.appendChild(st);
  }
}
