// The phone debug overlay, only loaded when the page address has ?debug=1 (off by default).
// Shows the frame rate, the screen and canvas sizes, devicePixelRatio, which mode is on, and the
// last 5 errors. It never takes touches, so the game plays normally underneath.
import Phaser from 'phaser';
import { SETTINGS } from './settings.js';

export function installDebugOverlay(game) {
  const el = document.createElement('pre');
  el.style.cssText = [
    'position:fixed', 'left:6px', 'top:6px', 'z-index:100', 'margin:0', 'padding:6px 8px', 'max-width:92vw',
    'font:11px/1.35 ui-monospace,Menlo,Consolas,monospace', 'color:#fff', 'background:rgba(0,0,0,0.62)',
    'border-radius:6px', 'pointer-events:none', 'white-space:pre-wrap', 'word-break:break-word',
  ].join(';');
  document.body.appendChild(el);

  // frame rate over the last second, and the worst frame
  let frames = 0;
  let worst = 0;
  let last = performance.now();
  let fps = 0;
  let worstShown = 0;
  game.events.on('poststep', () => {
    const now = performance.now();
    worst = Math.max(worst, now - last);
    last = now;
    frames++;
  });

  // co-op: role, ping, snapshots and bytes per second, connected peers
  const coopLine = () => {
    const s = window.__coop && window.__coop.session;
    if (!s) return 'co-op: not in a room';
    const n = s.net;
    const st = n.stats;
    return `co-op: ${s.role} room ${s.code}  ping ${s.isHost ? '-' : n.ping + ' ms'}  snaps/s ${st.snapsPerSec}  rx ${st.rxBps} B/s  tx ${st.txBps} B/s  peers ${n.conns.size}${n.isHost === false ? '' : ''}`;
  };
  const draw = () => {
    const c = game.canvas;
    const r = c ? c.getBoundingClientRect() : { width: 0 };
    const errs = (window.__errors || []).slice(-5);
    const gs = game.scene.getScene('Game');
    const where = gs && game.scene.isActive('Game') ? `match ${gs.playerCount} players, ${gs.state}` : 'menus';
    el.textContent = [
      `FPS ${fps}  (worst frame ${worstShown} ms)`,
      `screen ${innerWidth}x${innerHeight}  dpr ${devicePixelRatio}`,
      `canvas ${c ? `${c.width}x${c.height}` : '-'} shown ${Math.round(r.width)} css px wide (${r.width ? (c.width / r.width).toFixed(2) : '-'} px per css px)`,
      `renderer ${game.renderer && game.renderer.type === Phaser.WEBGL ? 'WebGL' : 'Canvas'}  lowfx ${SETTINGS.lowfx ? 'on' : 'off'}`,
      `now: ${where}`,
      coopLine(),
      errs.length ? `errors (last ${errs.length}):\n- ${errs.join('\n- ')}` : 'errors: none',
    ].join('\n');
  };
  setInterval(() => {
    fps = frames;
    worstShown = Math.round(worst);
    frames = 0;
    worst = 0;
    draw();
  }, 1000);
  draw();
}
