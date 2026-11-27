// The how-to-play hand. A glove pulls back, a faint arrow grows out of the player's slime,
// a ghost slime shows where it would slide, and one line of text says what to do. It is
// only a picture: it never touches the board, the scores or the real slime, and it never
// takes touches (nothing here is interactive), so the player can start aiming at any time;
// the first touch fades it away.
import { SETTINGS } from './settings.js';
import { textStyle, applyHintShadow } from './view.js';
import { getFlag, setFlag } from './storage.js';
import { makeCanvasTexture } from './art.js';
import { FONT } from './ui.js';

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeIn = (t) => t * t;

// first match ever on this device, or "Replay" was pressed in the settings menu
export function shouldShowTutorial() {
  const T = SETTINGS.tutorial;
  return !getFlag(T.seenKey) || getFlag(T.replayKey);
}

export function markTutorialShown() {
  const T = SETTINGS.tutorial;
  setFlag(T.seenKey, true);
  setFlag(T.replayKey, false);
}

// A white glove with one pointing finger. Pale-blue soft outline, then a thin darker line,
// then white with a gentle shade. The fingertip is at (62, 12).
function drawHand(ctx) {
  const shapes = [
    (c) => c.roundRect(45, 6, 34, 134, 17), // pointing finger
    (c) => c.roundRect(30, 96, 106, 92, 32), // palm
    (c) => { c.moveTo(110, 100); c.arc(94, 102, 17, 0, Math.PI * 2); },
    (c) => { c.moveTo(130, 108); c.arc(114, 108, 16, 0, Math.PI * 2); },
    (c) => { c.moveTo(146, 120); c.arc(130, 120, 14, 0, Math.PI * 2); },
    (c) => c.ellipse(34, 142, 15, 30, 0.45, 0, Math.PI * 2), // thumb
    (c) => c.roundRect(42, 182, 92, 38, 13), // cuff
  ];
  const path = (fn) => { ctx.beginPath(); fn(ctx); };
  ctx.lineJoin = 'round';
  // soft pale-blue shadow outline, a little down and to the right
  ctx.save();
  ctx.translate(4, 7);
  ctx.strokeStyle = 'rgba(150,205,240,0.9)';
  ctx.fillStyle = 'rgba(150,205,240,0.9)';
  ctx.lineWidth = 17;
  shapes.forEach((fn) => { path(fn); ctx.stroke(); path(fn); ctx.fill(); });
  ctx.restore();
  // thin darker outline
  ctx.strokeStyle = '#5b86a8';
  ctx.lineWidth = 8;
  shapes.forEach((fn) => { path(fn); ctx.stroke(); });
  // white fill, shaded a little toward the bottom
  const g = ctx.createLinearGradient(0, 0, 0, 220);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(1, '#e3eef8');
  ctx.fillStyle = g;
  shapes.forEach((fn) => { path(fn); ctx.fill(); });
  // soft creases and a cuff line
  ctx.strokeStyle = 'rgba(120,160,195,0.55)';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(80, 104); ctx.lineTo(80, 128); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(100, 118); ctx.quadraticCurveTo(104, 132, 100, 142); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(48, 182); ctx.lineTo(130, 182); ctx.stroke();
  // shine on the finger
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(54, 24); ctx.lineTo(54, 70); ctx.stroke();
}

export default class Tutorial {
  constructor(scene) {
    this.scene = scene;
    this.T = SETTINGS.tutorial;
    this.active = false;
    this.fade = 0; // overall opacity factor (0..1), used to fade everything out when touched
    this.stopping = false;
    if (!scene.textures.exists('tut-hand')) makeCanvasTexture(scene, 'tut-hand', 170, 232, drawHand, 2);
  }

  start() {
    const sc = this.scene;
    const L = sc.L;
    const T = this.T;
    const slime = sc.slimes[sc.human];
    this.slime = slime;
    this.start0 = null; // set on the first frame, so the time spent building the match is not counted
    this.active = true;
    this.stopping = false;
    this.fade = 1;
    this.textShown = false;

    // geometry, all from the board layout: the arrow points from the player's slime toward
    // the middle of the board; the hand pulls the opposite way, starting in the lower half
    const cx = L.gridX + L.gridW / 2;
    const cy = L.gridY + L.gridH / 2;
    const dx = cx - slime.x;
    const dy = cy - slime.y;
    const d = Math.hypot(dx, dy) || 1;
    this.dir = { x: dx / d, y: dy / d };
    this.dragLen = Math.min(T.dragFractionOfBoardWidth * L.gridW, SETTINGS.aim.maxDragLength);
    this.p0 = { x: L.gridX + L.gridW * 0.62, y: L.gridY + L.gridH * 0.55 };
    this.p1 = { x: this.p0.x - this.dir.x * this.dragLen, y: this.p0.y - this.dir.y * this.dragLen };
    this.tile = L.tile;

    this.g = sc.add.graphics().setDepth(21);
    this.trail = sc.add.graphics().setDepth(19);
    this.ghost = sc.add.image(slime.x, slime.y, slime.img.texture.key).setDepth(18).setAlpha(0);
    this.ghost.setDisplaySize(slime.img.displayWidth, slime.img.displayHeight);
    this.face = sc.add.image(slime.x, slime.y, slime.faceKeys.neutral).setDepth(18.1).setAlpha(0);
    this.face.setDisplaySize(slime.img.displayWidth, slime.img.displayHeight);
    this.hand = sc.add.image(this.p0.x, this.p0.y, 'tut-hand').setDepth(22).setAlpha(0).setOrigin(62 / 170, 14 / 232);
    this.hand.setDisplaySize(170 * T.handScale, 232 * T.handScale);
    // (the same readable style as the hint it replaces: cream, thick dark outline, soft shadow)
    this.text = applyHintShadow(sc.add.text(SETTINGS.canvas.width / 2, L.outerY + L.outerH + 62, T.text, textStyle('hint').style).setOrigin(0.5).setDepth(21).setAlpha(0));
    this.painted = new Map(); // tile key -> when the ghost reached it (seconds into the launch)

    // the hint text takes the place of the usual "Pull back anywhere to aim" line
    sc.bottomText.setVisible(false);
    // the first touch ends the hint; listening never blocks the game's own input
    // (a tap on a button, such as the pause gear, is not an aiming touch and keeps the hint)
    this.onTouch = (pointer, over) => { if (!over || !over.length) this.stop(); };
    sc.input.on('pointerdown', this.onTouch);
  }

  // Fade out and clean up (0.15 s). Safe to call twice.
  stop() {
    if (!this.active || this.stopping) return;
    this.stopping = true;
    this.scene.input.off('pointerdown', this.onTouch);
    this.stopT0 = this.scene.gameMs;
  }

  destroy() {
    if (!this.active) return;
    this.active = false;
    const sc = this.scene;
    sc.input.off('pointerdown', this.onTouch);
    [this.g, this.trail, this.ghost, this.face, this.hand, this.text].forEach((o) => o && o.destroy());
    if (sc.bottomText && sc.bottomText.scene) {
      sc.bottomText.setVisible(true);
      sc.refreshStatus();
    }
  }

  // arrow polygon from the slime, like the game's own aim arrow but faint
  drawArrow(g, len, alpha) {
    if (len < 8) return;
    const s = this.slime;
    const { x: dx, y: dy } = this.dir;
    const nx = -dy;
    const ny = dx;
    const start = s.radius * 0.9;
    const headLen = Math.min(46, Math.max(24, len * 0.35));
    const shaftEnd = Math.max(start + 4, start + len - headLen);
    const tip = Math.max(start + 10, start + len);
    const P = (dd, ss) => ({ x: s.x + dx * dd + nx * ss, y: s.y + dy * dd + ny * ss });
    const pts = [P(start, -7), P(shaftEnd, -11), P(shaftEnd, -26), P(tip, 0), P(shaftEnd, 26), P(shaftEnd, 11), P(start, 7)];
    g.lineStyle(7, 0xffffff, alpha * 0.8);
    g.strokePoints(pts, true, true);
    g.fillStyle(s.color, alpha);
    g.fillPoints(pts, true);
  }

  update() {
    if (!this.active) return;
    const sc = this.scene;
    const T = this.T;
    const now = sc.gameMs;
    if (this.start0 == null) this.start0 = now;

    // the hint only lives in the first planning phase, and plays at most `maxLoops` times
    // (the match timer is held until it ends or the player touches the screen)
    if (sc.state !== 'planning' && !this.stopping) this.stop();
    const cycleSeconds = T.loopSeconds + T.pauseSeconds;
    if (!this.stopping && now - this.start0 >= Math.max(1, T.maxLoops) * cycleSeconds * 1000) this.stop();
    if (this.stopping) {
      this.fade = 1 - clamp01((now - this.stopT0) / (T.stopFadeSeconds * 1000));
      if (this.fade <= 0) { this.destroy(); return; }
    }

    const cycle = T.loopSeconds + T.pauseSeconds;
    const t = ((now - this.start0) / 1000) % cycle;
    const loops = Math.floor((now - this.start0) / 1000 / cycle);
    const a1 = T.fadeInSeconds;
    const a2 = a1 + T.dragSeconds;
    const a3 = a2 + T.ghostSeconds;
    const a4 = a3 + T.textSeconds;
    const F = this.fade;
    const g = this.g;
    g.clear();
    this.trail.clear();

    // 1) the hand fades in, 2) pulls back (the arrow grows, a thin pull line follows),
    // 3) lifts while a ghost slime launches along the arrow and slides back
    let hx = this.p0.x;
    let hy = this.p0.y;
    let handAlpha = 0;
    let pressed = 0;
    let arrowLen = 0;
    let arrowAlpha = 0.5;
    let ghostA = 0;
    let gx = this.slime.x;
    let gy = this.slime.y;
    let trailFade = 0;

    if (t < a1) {
      handAlpha = easeOut(t / a1);
    } else if (t < a2) {
      const k = easeInOut((t - a1) / T.dragSeconds);
      hx = this.p0.x + (this.p1.x - this.p0.x) * k;
      hy = this.p0.y + (this.p1.y - this.p0.y) * k;
      handAlpha = 1;
      pressed = 1;
      arrowLen = this.dragLen * k;
      // the thin pull line from where the finger went down
      g.lineStyle(4, 0x6b4313, 0.18 * F);
      g.lineBetween(this.p0.x, this.p0.y, hx, hy);
      g.lineStyle(3, 0xffffff, 0.6 * F);
      g.lineBetween(this.p0.x, this.p0.y, hx, hy);
      g.fillStyle(0xffffff, 0.8 * F);
      g.fillCircle(this.p0.x, this.p0.y, 8);
    } else if (t < a3) {
      const u = t - a2; // seconds since the finger lifted
      hx = this.p1.x;
      hy = this.p1.y;
      handAlpha = 1 - clamp01(u / 0.22);
      hy -= 16 * easeOut(clamp01(u / 0.22)); // the hand rises a little as it lets go
      arrowLen = this.dragLen;
      arrowAlpha = 0.5 * (1 - clamp01((u - 0.1) / 0.3));
      const fwd = 0.55; // seconds to slide out
      const back = 0.45; // seconds to slide back
      const far = T.ghostLaunchTiles * this.tile;
      let dist;
      if (u < fwd) dist = far * easeOut(u / fwd);
      else dist = far * (1 - easeInOut(clamp01((u - fwd) / back)));
      ghostA = 0.5 * (1 - clamp01((u - fwd - back * 0.6) / (T.ghostSeconds - fwd - back * 0.6 + 0.0001)));
      gx = this.slime.x + this.dir.x * dist;
      gy = this.slime.y + this.dir.y * dist;
      trailFade = 1 - clamp01((u - fwd) / (T.ghostSeconds - fwd));
      // a few faint tiles painted along the way
      const L = sc.L;
      const steps = Math.max(1, Math.floor(far / (this.tile * 0.5)));
      const reached = u < fwd ? far * easeOut(u / fwd) : far;
      for (let i = 0; i <= steps; i++) {
        const dd = (i / steps) * far;
        if (dd > reached) break;
        const px = this.slime.x + this.dir.x * dd;
        const py = this.slime.y + this.dir.y * dd;
        const col = Math.floor((px - L.gridX) / this.tile);
        const row = Math.floor((py - L.gridY) / this.tile);
        this.painted.set(`${col},${row}`, [col, row]);
      }
    } else {
      this.painted.clear();
    }

    // the tiles the ghost has painted
    if (trailFade > 0 && this.painted.size) {
      const L = sc.L;
      this.trail.fillStyle(this.slime.color, T.ghostTrailAlpha * trailFade * F);
      for (const [col, row] of this.painted.values()) {
        this.trail.fillRect(L.gridX + col * this.tile + 2, L.gridY + row * this.tile + 2, this.tile - 4, this.tile - 4);
      }
    }

    this.drawArrow(g, arrowLen, arrowAlpha * F);

    // ripple ring under the fingertip while it is down
    if (handAlpha > 0.05) {
      const ph = (now / 700) % 1;
      const rr = 14 + ph * 26;
      g.lineStyle(5, 0xffffff, (1 - ph) * 0.7 * handAlpha * F);
      g.strokeCircle(hx, hy, rr);
      g.lineStyle(3, 0x7fb8e0, (1 - ph) * 0.5 * handAlpha * F);
      g.strokeCircle(hx, hy, rr + 5);
    }

    this.hand.setPosition(hx, hy).setAlpha(handAlpha * T.handOpacity * F);
    this.hand.setScale(((170 * T.handScale) / this.hand.width) * (pressed ? 0.95 : 1), ((232 * T.handScale) / this.hand.height) * (pressed ? 0.95 : 1));
    this.ghost.setPosition(gx, gy).setAlpha(ghostA * F);
    this.face.setPosition(gx, gy).setAlpha(ghostA * F);

    // the line of text, below the board, appears once and then stays until the first touch
    if (!this.textShown && (loops > 0 || t >= a3)) this.textShown = true;
    const textA = this.textShown ? (loops > 0 ? 1 : easeOut(clamp01((t - a3) / T.textSeconds))) : 0;
    this.text.setAlpha(textA * F);
    void a4;
  }
}
