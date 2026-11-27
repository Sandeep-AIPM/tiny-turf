// Shared UI pieces, all drawn in code: glossy round buttons, glossy pills, and small icons.
import Phaser from 'phaser';
import { makeCanvasTexture } from './art.js';
import { sound } from './audio.js';
import { SETTINGS } from './settings.js';

// The button family: four colour roles (green: main actions, orange: settings and gear, teal:
// Home / Back / Replay, red: Close). See artPass.buttons in the settings.
export const roleColors = (role) => SETTINGS.artPass.buttons[role];

// Older phone browsers lack CanvasRenderingContext2D.roundRect; provide a simple version.
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function roundRect(x, y, w, h, r) {
    const rr = Math.max(0, Math.min(typeof r === 'number' ? r : 0, w / 2, h / 2));
    this.moveTo(x + rr, y);
    this.arcTo(x + w, y, x + w, y + h, rr);
    this.arcTo(x + w, y + h, x, y + h, rr);
    this.arcTo(x, y + h, x, y, rr);
    this.arcTo(x, y, x + w, y, rr);
    this.closePath();
  };
}

const rgb = (hex) => ({ r: (hex >> 16) & 255, g: (hex >> 8) & 255, b: hex & 255 });
export const cssHex = (hex, a = 1) => {
  const c = rgb(hex);
  return `rgba(${c.r},${c.g},${c.b},${a})`;
};
export const mixHex = (hex, target, t) => {
  const a = rgb(hex);
  const b = rgb(target);
  return (Math.round(a.r + (b.r - a.r) * t) << 16) | (Math.round(a.g + (b.g - a.g) * t) << 8) | Math.round(a.b + (b.b - a.b) * t);
};

export const FONT = '"Trebuchet MS", "Arial Rounded MT Bold", "Segoe UI", Verdana, sans-serif';

const SCALE = 2; // button textures are drawn at 2x so they stay crisp

// ── glossy round button: a dark base underneath, a rim, and a glossy dome on top ───
// Two textures: `${key}-base` (base + rim, stays put) and `${key}-dome` (the pressable
// top). Size is the diameter in game px. Returns the sizes used.
export function createRoundButtonTextures(scene, key, size, c) {
  const thick = size * SETTINGS.artPass.buttons.baseRatio; // how thick the base looks underneath
  const W = size + 8;
  const H = size + thick + 8;
  const cx = W / 2;
  const cy = size / 2 + 4;
  const r = size / 2;
  if (scene.textures.exists(`${key}-base`)) return { W, H, cx, cy }; // already made (they never change)
  makeCanvasTexture(scene, `${key}-base`, W, H, (ctx) => {
    // soft ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + thick + r * 0.1, r * 0.96, r * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    // thick dark base
    ctx.fillStyle = cssHex(c.base);
    ctx.beginPath();
    ctx.arc(cx, cy + thick, r, 0, Math.PI * 2);
    ctx.fill();
    // the side of the base, joining it to the rim
    ctx.fillRect(cx - r, cy, r * 2, thick);
    ctx.fillStyle = cssHex(c.base);
    ctx.fillRect(cx - r, cy, r * 2, thick);
    // rim
    const g = ctx.createLinearGradient(0, cy - r, 0, cy + r);
    g.addColorStop(0, cssHex(mixHex(c.rim, 0xffffff, 0.25)));
    g.addColorStop(1, cssHex(c.rim));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }, SCALE);
  makeCanvasTexture(scene, `${key}-dome`, W, H, (ctx) => {
    const dr = r * 0.82;
    // dome body
    const g = ctx.createLinearGradient(0, cy - dr, 0, cy + dr);
    g.addColorStop(0, cssHex(c.top));
    g.addColorStop(0.5, cssHex(c.main));
    g.addColorStop(1, cssHex(mixHex(c.main, 0x000000, 0.05)));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, dr, 0, Math.PI * 2);
    ctx.fill();
    // soft inner glow
    const glow = ctx.createRadialGradient(cx, cy + dr * 0.3, 0, cx, cy + dr * 0.3, dr);
    glow.addColorStop(0, 'rgba(255,255,255,0.34)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, dr, 0, Math.PI * 2);
    ctx.fill();
    // glossy highlight arc across the top-left
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = dr * 0.13;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, dr * 0.8, Math.PI * 1.06, Math.PI * 1.55);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(cx - dr * 0.55, cy - dr * 0.58, dr * 0.05, 0, Math.PI * 2);
    ctx.fill();
  }, SCALE);
  return { W, H, cx, cy };
}

// ── glossy pill (rounded bar) for the settings choices ─────────────────────────
export function createPillTexture(scene, key, w, h, c) {
  const thick = h * SETTINGS.artPass.buttons.baseRatio;
  const W = w + 6;
  const H = h + thick + 6;
  const baseColor = c.base ?? mixHex(c.rim, 0x000000, 0.32);
  if (scene.textures.exists(key)) return { W, H }; // already made
  makeCanvasTexture(scene, key, W, H, (ctx) => {
    const x = 3;
    const y = 3;
    const pill = (yy, hh, fill) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(x, yy, w, hh, hh / 2);
      ctx.fill();
    };
    ctx.fillStyle = 'rgba(40,20,5,0.22)'; // soft contact shadow under the base
    ctx.beginPath();
    ctx.roundRect(x + 2, y + thick + 4, w - 4, h, h / 2);
    ctx.fill();
    pill(y + thick, h, cssHex(baseColor)); // thick darker base underneath
    pill(y, h, cssHex(c.rim)); // rim
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, cssHex(c.top));
    g.addColorStop(1, cssHex(c.main));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(x + 3, y + 3, w - 6, h - 8, (h - 8) / 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.roundRect(x + h * 0.3, y + 6, w - h * 0.6, h * 0.22, h * 0.11);
    ctx.fill();
  }, SCALE);
  return { W, H };
}

// ── icons (white or any colour, with a faint drop shadow) ──────────────────────
const ICON = 100;
// The icon scale that makes the Home house about `homeButton.iconRatio` (55%) of the button's
// height (the house is 19 of the 24 grid units wide; the icon box is half the button).
export const homeIconScale = () => (SETTINGS.polishPass.homeButton.iconRatio * (24 / 19)) / 0.5;
export function createIconTexture(scene, key, kind, color, shadow = true) {
  if (scene.textures.exists(key)) return;
  makeCanvasTexture(scene, key, ICON, ICON, (ctx) => {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const fill = cssHex(color);
    const paint = (offY) => {
      ctx.save();
      ctx.translate(0, offY);
      drawIcon(ctx, kind, offY ? 'rgba(0,0,0,0.28)' : fill);
      ctx.restore();
    };
    if (shadow) paint(4);
    paint(0);
  }, SCALE);
}

function drawIcon(ctx, kind, fill) {
  ctx.fillStyle = fill;
  ctx.strokeStyle = fill;
  switch (kind) {
    case 'play': {
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(36, 24);
      ctx.lineTo(36, 76);
      ctx.lineTo(78, 50);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'gear': {
      // a plain gear: a round body with eight square-ish teeth and a round hole in the middle
      const teeth = 8;
      const body = 29;
      const toothW = 19;
      const toothLen = 15;
      const build = () => {
        ctx.beginPath();
        ctx.arc(50, 50, body, 0, Math.PI * 2);
        for (let i = 0; i < teeth; i++) {
          const a = (i / teeth) * Math.PI * 2;
          ctx.save();
          ctx.translate(50, 50);
          ctx.rotate(a);
          ctx.roundRect(body - 5, -toothW / 2, toothLen + 5, toothW, 4);
          ctx.restore();
        }
      };
      const shadowPass = fill.startsWith('rgba(0,0,0');
      if (!shadowPass) {
        // a thin brown outline so the gear reads clearly on the orange button
        build();
        ctx.lineWidth = 8;
        ctx.strokeStyle = 'rgba(125,65,10,0.85)';
        ctx.stroke();
      }
      build();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(50, 50, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      if (!shadowPass) {
        ctx.strokeStyle = 'rgba(125,65,10,0.85)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(50, 50, 12, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case 'x': {
      ctx.lineWidth = 15;
      ctx.beginPath();
      ctx.moveTo(30, 30);
      ctx.lineTo(70, 70);
      ctx.moveTo(70, 30);
      ctx.lineTo(30, 70);
      ctx.stroke();
      break;
    }
    case 'home': {
      // The Home icon: ONE closed white silhouette on a 24x24 grid (a pitched roof with a small
      // chimney on the right, walls, and a rounded door that is cut out of the front), with
      // rounded joins, a soft darker-teal inner shadow at the lower right, and a single thin
      // dark-teal outline. No other strokes. (The drop-shadow pass draws nothing.)
      if (fill.startsWith('rgba(0,0,0')) break;
      const H = SETTINGS.polishPass.homeButton;
      const k = ICON / 24;
      const J = 0.5; // corner rounding of the silhouette, in grid units
      const D = 2; // the door's top corner radius
      // [x, y, corner radius]
      const pts = [
        [12, 3, J], [16, 6.6, J], [16, 4.5, J * 0.6], [18.5, 4.5, J * 0.6], [18.5, 8.8, J * 0.6], [21.5, 11.5, J], [18.5, 11.5, J * 0.6],
        [18.5, 21, J], [14, 21, 0], [14, 15, D], [10, 15, D], [10, 21, 0], [5.5, 21, J], [5.5, 11.5, J * 0.6], [2.5, 11.5, J],
      ];
      const path = () => {
        const n = pts.length;
        ctx.beginPath();
        // start at the midpoint of the last edge so every corner can be rounded with arcTo
        const mid = (a, b) => [(a[0] + b[0]) / 2 * k, (a[1] + b[1]) / 2 * k];
        const m0 = mid(pts[n - 1], pts[0]);
        ctx.moveTo(m0[0], m0[1]);
        for (let i = 0; i < n; i++) {
          const p = pts[i];
          const q = pts[(i + 1) % n];
          const m = mid(p, q);
          if (p[2] > 0) ctx.arcTo(p[0] * k, p[1] * k, m[0], m[1], p[2] * k);
          else ctx.lineTo(p[0] * k, p[1] * k);
          if (p[2] > 0) ctx.lineTo(m[0], m[1]);
        }
        ctx.closePath();
      };
      path();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      // soft inner shadow, only inside the white shape (darker teal toward the lower right)
      ctx.save();
      path();
      ctx.clip();
      const g = ctx.createLinearGradient(30, 15, 80, 100);
      g.addColorStop(0, 'rgba(14,111,102,0)');
      g.addColorStop(0.5, 'rgba(14,111,102,0)');
      g.addColorStop(1, `rgba(14,111,102,${H.innerShadow})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 100, 100);
      ctx.restore();
      // the one thin outline
      path();
      ctx.lineJoin = 'round';
      ctx.lineWidth = 0.85 * k;
      ctx.strokeStyle = '#0e6f66';
      ctx.stroke();
      break;
    }
    case 'full': {
      // fullscreen: four corner brackets
      ctx.lineWidth = 9;
      for (const [cx, cy, dx, dy] of [[26, 26, 1, 1], [74, 26, -1, 1], [26, 74, 1, -1], [74, 74, -1, -1]]) {
        ctx.beginPath();
        ctx.moveTo(cx, cy + dy * 18);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx + dx * 18, cy);
        ctx.stroke();
      }
      break;
    }
    case 'bot': {
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.roundRect(24, 34, 52, 42, 14);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(50, 34);
      ctx.lineTo(50, 20);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(50, 17, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(39, 54, 6, 0, Math.PI * 2);
      ctx.arc(61, 54, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(40, 64, 20, 4, 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      break;
    }
    case 'drop': {
      ctx.beginPath();
      ctx.moveTo(50, 14);
      ctx.bezierCurveTo(78, 46, 82, 58, 82, 62);
      ctx.bezierCurveTo(82, 80, 68, 90, 50, 90);
      ctx.bezierCurveTo(32, 90, 18, 80, 18, 62);
      ctx.bezierCurveTo(18, 58, 22, 46, 50, 14);
      ctx.closePath();
      ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.ellipse(38, 62, 5, 9, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      break;
    }
    case 'eye': {
      ctx.beginPath();
      ctx.moveTo(10, 50);
      ctx.quadraticCurveTo(50, 8, 90, 50);
      ctx.quadraticCurveTo(50, 92, 10, 50);
      ctx.closePath();
      ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(50, 50, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.beginPath();
      ctx.arc(50, 50, 9, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'music': {
      // two joined eighth notes
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.ellipse(36, 74, 14, 10, -0.35, 0, Math.PI * 2);
      ctx.ellipse(70, 66, 14, 10, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(47, 70);
      ctx.lineTo(47, 28);
      ctx.lineTo(81, 20);
      ctx.lineTo(81, 62);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(47, 28);
      ctx.lineTo(81, 20);
      ctx.lineTo(81, 34);
      ctx.lineTo(47, 42);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'sound': {
      // a speaker with waves
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(14, 38);
      ctx.lineTo(32, 38);
      ctx.lineTo(54, 18);
      ctx.lineTo(54, 82);
      ctx.lineTo(32, 62);
      ctx.lineTo(14, 62);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(54, 50, 16, -0.9, 0.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(54, 50, 30, -0.9, 0.9);
      ctx.stroke();
      break;
    }
    case 'back': {
      // a chunky left arrow
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(24, 50);
      ctx.lineTo(54, 22);
      ctx.lineTo(54, 38);
      ctx.lineTo(80, 38);
      ctx.lineTo(80, 62);
      ctx.lineTo(54, 62);
      ctx.lineTo(54, 78);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'sliders': {
      // three sliders (volume)
      ctx.lineWidth = 8;
      [[28, 34], [50, 66], [72, 44]].forEach(([y, kx]) => {
        ctx.beginPath(); ctx.moveTo(18, y); ctx.lineTo(82, y); ctx.stroke();
        ctx.beginPath(); ctx.arc(kx, y, 11, 0, Math.PI * 2); ctx.fill();
      });
      break;
    }
    case 'help': {
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(50, 50, 40, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.font = 'bold 66px "Trebuchet MS", Verdana, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 50, 54);
      ctx.globalCompositeOperation = 'source-over';
      break;
    }
    default:
      break;
  }
}

// ── a pressable glossy round button made from the textures above ───────────────
// A group of: base, dome, icon. `press()` sinks and squashes the dome and icon,
// `release()` springs them back. The whole thing lives in `root` so it can be moved,
// scaled (for a pulse) and faded as one.
export class RoundButton {
  constructor(scene, x, y, key, size, iconKey, opts = {}) {
    this.scene = scene;
    this.size = size;
    this.sinkPx = opts.sinkPx ?? 6;
    this.pressScale = opts.pressScale ?? 1; // <1: the whole button also shrinks while pressed
    const t = createRoundButtonTextures(scene, key, size, opts.colors);
    this.root = scene.add.container(x, y).setDepth(opts.depth ?? 22);
    // offsets so the visual centre of the button sits at (0, 0)
    const dy = -(t.cy - t.H / 2) - (size * SETTINGS.artPass.buttons.baseRatio) / 2;
    this.base = scene.add.image(0, dy, `${key}-base`).setScale(1 / SCALE);
    this.pressGroup = scene.add.container(0, 0);
    this.dome = scene.add.image(0, dy, `${key}-dome`).setScale(1 / SCALE);
    this.icon = scene.add.image(0, dy - size * 0.01, iconKey).setScale(((size * 0.5) / ICON) * (opts.iconScale ?? 1));
    this.pressGroup.add([this.dome, this.icon]);
    this.root.add([this.base, this.pressGroup]);
    this.dy = dy;

    // touch area: at least minHitPx on the phone, scaled to the game's pixels
    const scale = (opts.pxPerCssPx ?? 1);
    const hit = Math.max(size / 2 + 8, ((opts.minHitPx ?? 64) * scale) / 2);
    this.hitRadius = hit;
    this.zone = scene.add
      .zone(x, y, hit * 2, hit * 2)
      .setDepth((opts.depth ?? 22) + 1)
      .setInteractive(new Phaser.Geom.Circle(hit, hit, hit), Phaser.Geom.Circle.Contains);
    this.zone.input.cursor = 'pointer';
    this.zone.on('pointerdown', () => this.press());
    this.zone.on('pointerout', () => this.release());
    this.zone.on('pointerup', () => {
      const wasDown = this.down;
      this.release();
      if (wasDown && opts.onClick) opts.onClick();
    });
    this.down = false;
  }

  setDepth(d) {
    this.root.setDepth(d);
    this.zone.setDepth(d + 1);
    return this;
  }

  press() {
    this.down = true;
    sound.click();
    this.scene.tweens.killTweensOf(this.pressGroup);
    this.scene.tweens.add({ targets: this.pressGroup, y: this.sinkPx, scaleX: 1.04, scaleY: 0.94, duration: 70, ease: 'Quad.Out' });
    this.dome.setTint(0xe2e2e2); // a touch darker while pressed
    if (this.pressScale !== 1) {
      this.scene.tweens.killTweensOf(this.root);
      this.scene.tweens.add({ targets: this.root, scale: this.pressScale, duration: 70, ease: 'Quad.Out' });
    }
  }

  release() {
    if (!this.down) return;
    this.down = false;
    this.scene.tweens.killTweensOf(this.pressGroup);
    this.scene.tweens.add({ targets: this.pressGroup, y: 0, scaleX: 1, scaleY: 1, duration: 220, ease: 'Back.Out' });
    this.dome.clearTint();
    if (this.pressScale !== 1) {
      this.scene.tweens.killTweensOf(this.root);
      this.scene.tweens.add({ targets: this.root, scale: 1, duration: 220, ease: 'Back.Out' });
    }
    // a soft ring pulse on release
    const ring = this.scene.add.circle(this.root.x, this.root.y, this.size / 2, 0xffffff, 0).setStrokeStyle(4, 0xffffff, 0.55).setDepth(this.root.depth - 0.01);
    this.scene.tweens.add({ targets: ring, scale: 1.4, alpha: 0, duration: 300, ease: 'Quad.Out', onComplete: () => ring.destroy() });
  }

  destroy() {
    this.root.destroy();
    this.zone.destroy();
  }
}

// ── a pressable glossy pill button with a label (Resume, Play Again, ...) ──────────
// The same family as the round buttons: a glossy dome on a thick darker base, white chunky
// text with a soft darker shadow, sinks on press and springs back, with a ring pulse.
// opts: { colors, depth, fontSize, onClick, minHitPx, pxPerCssPx }
export class PillButton {
  static key(w, h, colors) {
    return `pill-${Math.round(w)}x${Math.round(h)}-${colors.main.toString(16)}`;
  }

  // make the texture ahead of time (so the button appears without any stall)
  static prebuild(scene, w, h, colors) {
    return createPillTexture(scene, PillButton.key(w, h, colors), w, h, colors);
  }

  constructor(scene, x, y, w, h, label, opts = {}) {
    this.scene = scene;
    const key = PillButton.key(w, h, opts.colors);
    const tex = createPillTexture(scene, key, w, h, opts.colors);
    const depth = opts.depth ?? 22;
    this.root = scene.add.container(x, y).setDepth(depth);
    this.group = scene.add.container(0, 0);
    const dy = -SETTINGS.artPass.buttons.baseRatio * h * 0.5;
    this.img = scene.add.image(0, dy, key).setDisplaySize(tex.W, tex.H);
    this.text = scene.add.text(0, dy - h * 0.04, label, {
      fontFamily: FONT, fontStyle: 'bold', fontSize: `${opts.fontSize ?? Math.round(h * 0.46)}px`, color: '#ffffff',
    }).setOrigin(0.5);
    this.text.setShadow(0, 3, cssHex(mixHex(opts.colors.base ?? opts.colors.rim, 0x000000, 0.2), 0.75), 3);
    this.group.add([this.img, this.text]);
    this.root.add(this.group);
    // the touch area: never smaller than minHitPx on a phone
    const scale = opts.pxPerCssPx ?? 1;
    const hitH = Math.max(h + 14, (opts.minHitPx ?? SETTINGS.artPass.buttons.minTapPx) * scale);
    this.zone = scene.add.zone(x, y, w + 16, hitH).setDepth(depth + 1).setInteractive();
    this.zone.input.cursor = 'pointer';
    this.h = h;
    this.w = w;
    this.down = false;
    this.zone.on('pointerdown', () => {
      this.down = true;
      sound.click();
      scene.tweens.killTweensOf(this.group);
      scene.tweens.add({ targets: this.group, y: SETTINGS.artPass.buttons.pressSinkPx, scaleX: 1.02, scaleY: 0.95, duration: 70, ease: 'Quad.Out' });
      this.img.setTint(0xe6e6e6);
    });
    const up = () => {
      scene.tweens.killTweensOf(this.group);
      scene.tweens.add({ targets: this.group, y: 0, scaleX: 1, scaleY: 1, duration: 220, ease: 'Back.Out' });
      this.img.clearTint();
      const ring = scene.add.rectangle(this.root.x, this.root.y, w, h, 0xffffff, 0).setStrokeStyle(4, 0xffffff, 0.5).setDepth(depth - 0.01);
      scene.tweens.add({ targets: ring, scaleX: 1.12, scaleY: 1.3, alpha: 0, duration: 300, ease: 'Quad.Out', onComplete: () => ring.destroy() });
    };
    this.zone.on('pointerout', () => { if (this.down) { this.down = false; up(); } });
    this.zone.on('pointerup', () => {
      if (!this.down) return;
      this.down = false;
      up();
      if (opts.onClick) opts.onClick();
    });
  }

  destroy() {
    this.root.destroy();
    this.zone.destroy();
  }
}
