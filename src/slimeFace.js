import { SETTINGS } from './settings.js';
// Slime faces, drawn in code as SEPARATE parts (eyes, mouth, cheeks) so they can change
// with the situation. The same drawing is used for the game slimes and for the slimes on
// the start screen, so they always match. Faces are purely visual.
//
// Expressions: neutral | blink | happy | surprised | dizzy | smug | sad

export const EXPRESSIONS = ['neutral', 'blink', 'happy', 'surprised', 'dizzy', 'smug', 'sad'];

const rgb = (hex) => ({ r: (hex >> 16) & 255, g: (hex >> 8) & 255, b: hex & 255 });
function mixHex(hex, target, t) {
  const a = rgb(hex);
  const b = rgb(target);
  return `rgb(${Math.round(a.r + (b.r - a.r) * t)},${Math.round(a.g + (b.g - a.g) * t)},${Math.round(a.b + (b.b - a.b) * t)})`;
}

// face = { expr, lookX, lookY (-1..1, where the pupils look), cheeks (bool) }
export function drawFace(ctx, cx, cy, R, color, face = {}) {
  const expr = face.expr || 'neutral';
  const lookX = face.lookX || 0;
  const lookY = face.lookY || 0;
  const dark = mixHex(color, 0x000000, 0.5);
  const pupilColor = mixHex(color, 0x000000, 0.75);
  const white = mixHex(color, 0xffffff, 0.85);
  const mouthInside = '#5b1d2a';
  const ey = cy + R * 0.08;
  const ex = [cx - R * 0.36, cx + R * 0.36];
  const eyeR = R * 0.27;

  // one eye. lid = how much of the eye the upper lid covers (0..1); droop slants the lid
  // (positive = outer end lower); closed = just a happy-blink arc
  const eye = (x, side, o = {}) => {
    const r = eyeR * (o.size || 1);
    if (o.closed) {
      ctx.strokeStyle = dark;
      ctx.lineWidth = R * 0.06;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - r * 0.8, ey);
      ctx.quadraticCurveTo(x, ey + r * 0.55, x + r * 0.8, ey);
      ctx.stroke();
      return;
    }
    const lid = o.lid || 0;
    const slope = side * (o.droop || 0);
    ctx.save();
    if (lid > 0) {
      const yl = ey - r + 2 * r * lid;
      ctx.beginPath();
      ctx.moveTo(x - r * 1.4, yl - slope * r * 1.4);
      ctx.lineTo(x + r * 1.4, yl + slope * r * 1.4);
      ctx.lineTo(x + r * 1.4, ey + r * 1.6);
      ctx.lineTo(x - r * 1.4, ey + r * 1.6);
      ctx.closePath();
      ctx.clip();
    }
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.arc(x, ey, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = white;
    ctx.beginPath();
    ctx.arc(x, ey, r * 0.7, 0, Math.PI * 2);
    ctx.fill();
    if (o.spiral) {
      ctx.strokeStyle = pupilColor;
      ctx.lineWidth = R * 0.045;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const turns = 2.6;
      for (let t = 0; t <= turns * Math.PI * 2; t += 0.15) {
        const rr = (r * 0.62 * t) / (turns * Math.PI * 2);
        const px = x + Math.cos(t * side) * rr;
        const py = ey + Math.sin(t * side) * rr;
        if (t === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    } else {
      const pr = r * (o.pupil || 0.37);
      const px = x + lookX * r * 0.28;
      const py = ey + R * 0.01 + lookY * r * 0.28;
      ctx.fillStyle = pupilColor;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
      // two highlights in each eye: a big one (upper left) and a small one (lower right)
      const hl = SETTINGS.artPass.slimeLook.eyeHighlights;
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath();
      ctx.arc(px - pr * 0.35, py - pr * 0.35, pr * hl[0] * 1.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px + pr * 0.38, py + pr * 0.42, pr * hl[1], 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    if (lid > 0) {
      const yl = ey - r + 2 * r * lid;
      ctx.strokeStyle = dark;
      ctx.lineWidth = R * 0.07;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - r * 0.95, yl - slope * r * 0.95);
      ctx.lineTo(x + r * 0.95, yl + slope * r * 0.95);
      ctx.stroke();
    }
  };

  const my = cy + R * 0.5; // mouth height
  const stroke = (w) => {
    ctx.strokeStyle = dark;
    ctx.lineWidth = R * w;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  };

  // cheeks (behind the eyes and mouth)
  if (face.cheeks) {
    for (const side of [-1, 1]) {
      const x = cx + side * R * 0.66;
      const y = cy + R * 0.34;
      const g = ctx.createRadialGradient(x, y, 0, x, y, R * 0.2);
      g.addColorStop(0, `rgba(255,100,130,${SETTINGS.artPass.slimeLook.cheekAlpha})`);
      g.addColorStop(1, 'rgba(255,100,130,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y, R * 0.2, R * 0.13, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  switch (expr) {
    case 'blink':
      eye(ex[0], -1, { closed: true });
      eye(ex[1], 1, { closed: true });
      stroke(0.05);
      ctx.beginPath();
      ctx.moveTo(cx - R * 0.16, my);
      ctx.quadraticCurveTo(cx, my + R * 0.13, cx + R * 0.16, my);
      ctx.stroke();
      break;

    case 'happy': {
      eye(ex[0], -1, { lid: 0.34 });
      eye(ex[1], 1, { lid: 0.34 });
      // big open smile with a little tongue
      const w = R * 0.27;
      const d = R * 0.22;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx - w, my - R * 0.03);
      ctx.quadraticCurveTo(cx, my + d * 2.1, cx + w, my - R * 0.03);
      ctx.closePath();
      ctx.fillStyle = mouthInside;
      ctx.fill();
      ctx.clip();
      ctx.fillStyle = '#ff8aa0';
      ctx.beginPath();
      ctx.ellipse(cx, my + d * 1.15, w * 0.55, d * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      stroke(0.05);
      ctx.beginPath();
      ctx.moveTo(cx - w, my - R * 0.03);
      ctx.quadraticCurveTo(cx, my + d * 2.1, cx + w, my - R * 0.03);
      ctx.stroke();
      break;
    }

    case 'surprised':
      eye(ex[0], -1, { size: 1.12, pupil: 0.22 });
      eye(ex[1], 1, { size: 1.12, pupil: 0.22 });
      ctx.fillStyle = mouthInside;
      ctx.beginPath();
      ctx.ellipse(cx, my + R * 0.06, R * 0.1, R * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
      stroke(0.04);
      ctx.beginPath();
      ctx.ellipse(cx, my + R * 0.06, R * 0.1, R * 0.14, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;

    case 'dizzy':
      eye(ex[0], -1, { spiral: true });
      eye(ex[1], 1, { spiral: true });
      stroke(0.05);
      ctx.beginPath();
      for (let i = 0; i <= 16; i++) {
        const t = i / 16;
        const x = cx - R * 0.22 + t * R * 0.44;
        const y = my + R * 0.05 + Math.sin(t * Math.PI * 3) * R * 0.045;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      break;

    case 'smug':
      eye(ex[0], -1, { lid: 0.5, droop: 0.0 });
      eye(ex[1], 1, { lid: 0.5, droop: 0.0 });
      stroke(0.055);
      ctx.beginPath();
      ctx.moveTo(cx - R * 0.14, my + R * 0.05);
      ctx.quadraticCurveTo(cx + R * 0.06, my + R * 0.16, cx + R * 0.26, my - R * 0.06);
      ctx.stroke();
      break;

    case 'sad':
      eye(ex[0], -1, { lid: 0.46, droop: 0.36, pupil: 0.33 });
      eye(ex[1], 1, { lid: 0.46, droop: 0.36, pupil: 0.33 });
      stroke(0.05);
      ctx.beginPath();
      ctx.moveTo(cx - R * 0.14, my + R * 0.1);
      ctx.quadraticCurveTo(cx, my - R * 0.04, cx + R * 0.14, my + R * 0.1);
      ctx.stroke();
      break;

    case 'neutral':
    default: {
      // a friendly resting face: wide open round eyes (eyelids fully open, the whole white
      // showing, two highlights in each) and a small relaxed smile
      const open = Math.min(1, Math.max(0, SETTINGS.polishPass.neutralFace.eyeOpenness));
      eye(ex[0], -1, { size: 1.06, pupil: 0.4, lid: Math.max(0, 1 - open) * 0.6 });
      eye(ex[1], 1, { size: 1.06, pupil: 0.4, lid: Math.max(0, 1 - open) * 0.6 });
      stroke(0.05);
      ctx.beginPath();
      ctx.moveTo(cx - R * 0.17, my - R * 0.01);
      ctx.quadraticCurveTo(cx, my + R * 0.15, cx + R * 0.17, my - R * 0.01);
      ctx.stroke();
      break;
    }
  }
}
