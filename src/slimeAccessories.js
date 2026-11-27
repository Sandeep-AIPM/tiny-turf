// Small accessories for the slimes, like the character sheet in the slimes reference:
// ice crystals, sprouting leaves, a top hat and a flame crest. Drawn in code, in our
// own style, into the slime's own sprite (so they move, bob and squash with it).
//
// Each one is drawn in one of two phases:
//   'behind' - before the body, so the body covers its base and it looks planted in it
//   'front'  - after the body, for things that sit on top (the hat)

export const ACCESSORY_PHASE = {
  crystals: 'behind', leaves: 'behind', flame: 'behind', sprout: 'behind', horns: 'behind', ears: 'behind',
  bunny: 'behind', bow: 'front', sunglasses: 'front', acorn: 'front',
  tophat: 'front', none: 'none',
};

const rgbOf = (hex) => ({ r: (hex >> 16) & 255, g: (hex >> 8) & 255, b: hex & 255 });
function tint(hex, target, t) {
  const a = rgbOf(hex);
  const b = rgbOf(target);
  return `rgb(${Math.round(a.r + (b.r - a.r) * t)},${Math.round(a.g + (b.g - a.g) * t)},${Math.round(a.b + (b.b - a.b) * t)})`;
}

function grad(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  return g;
}

function crystalShard(ctx, x, y, h, w, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  const pts = [[0, -h], [w * 0.5, -h * 0.64], [w * 0.5, 0], [-w * 0.5, 0], [-w * 0.5, -h * 0.64]];
  const path = (p) => {
    ctx.beginPath();
    p.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.closePath();
  };
  path(pts);
  ctx.fillStyle = grad(ctx, 0, -h, 0, 0, [[0, '#bff0ff'], [1, '#4fb8e6']]);
  ctx.fill();
  // lit left facet
  path([[0, -h], [-w * 0.5, -h * 0.64], [-w * 0.5, 0], [-w * 0.1, 0], [-w * 0.1, -h * 0.62]]);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fill();
  // shaded right facet
  path([[0, -h], [w * 0.5, -h * 0.64], [w * 0.5, 0], [w * 0.18, 0], [w * 0.18, -h * 0.62]]);
  ctx.fillStyle = 'rgba(30,110,170,0.38)';
  ctx.fill();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = 'rgba(40,130,190,0.7)';
  path(pts);
  ctx.stroke();
  ctx.restore();
}

function leaf(ctx, x, y, len, wid, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(wid, -len * 0.5, 0, -len);
  ctx.quadraticCurveTo(-wid, -len * 0.5, 0, 0);
  ctx.fillStyle = grad(ctx, -wid, 0, wid, -len, [[0, '#4aa84e'], [1, '#a6ec7a']]);
  ctx.fill();
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = 'rgba(30,110,50,0.55)';
  ctx.beginPath();
  ctx.moveTo(0, -len * 0.08);
  ctx.lineTo(0, -len * 0.86);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.ellipse(-wid * 0.3, -len * 0.55, wid * 0.16, len * 0.2, 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function flame(ctx, x, y, h, w, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  const outer = () => {
    ctx.beginPath();
    ctx.moveTo(-w, 0);
    ctx.bezierCurveTo(-w, -h * 0.42, -w * 0.28, -h * 0.58, 0, -h);
    ctx.bezierCurveTo(w * 0.28, -h * 0.58, w, -h * 0.42, w, 0);
    ctx.closePath();
  };
  outer();
  ctx.fillStyle = grad(ctx, 0, 0, 0, -h, [[0, '#ff8a1f'], [0.55, '#ffc13d'], [1, '#fff0a0']]);
  ctx.fill();
  ctx.save();
  ctx.translate(0, -h * 0.04);
  ctx.scale(0.5, 0.62);
  outer();
  ctx.fillStyle = 'rgba(255,248,205,0.9)';
  ctx.fill();
  ctx.restore();
  ctx.restore();
}

function tophat(ctx, x, y, R) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.2);
  const w = R * 0.62;
  const h = R * 0.62;
  const roundRect = (rx, ry, rw, rh, r) => {
    ctx.beginPath();
    ctx.moveTo(rx + r, ry);
    ctx.arcTo(rx + rw, ry, rx + rw, ry + rh, r);
    ctx.arcTo(rx + rw, ry + rh, rx, ry + rh, r);
    ctx.arcTo(rx, ry + rh, rx, ry, r);
    ctx.arcTo(rx, ry, rx + rw, ry, r);
    ctx.closePath();
  };
  // soft contact shadow on the slime
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.ellipse(0, R * 0.05, R * 0.5, R * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  // crown
  roundRect(-w / 2, -h, w, h, R * 0.07);
  ctx.fillStyle = grad(ctx, -w / 2, 0, w / 2, 0, [[0, '#59607a'], [0.45, '#3a4056'], [1, '#222637']]);
  ctx.fill();
  // gold band
  ctx.fillStyle = grad(ctx, 0, -h * 0.3, 0, -h * 0.04, [[0, '#ffe08a'], [1, '#e0a52a']]);
  ctx.fillRect(-w / 2, -h * 0.3, w, h * 0.26);
  // top face
  ctx.fillStyle = '#6b7390';
  ctx.beginPath();
  ctx.ellipse(0, -h, w / 2, R * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();
  // brim
  ctx.fillStyle = grad(ctx, 0, -R * 0.1, 0, R * 0.12, [[0, '#4b526b'], [1, '#222637']]);
  ctx.beginPath();
  ctx.ellipse(0, 0, R * 0.52, R * 0.13, 0, 0, Math.PI * 2);
  ctx.fill();
  // sheen
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  roundRect(-w / 2 + R * 0.06, -h + R * 0.06, R * 0.07, h * 0.5, R * 0.03);
  ctx.fill();
  ctx.restore();
}

// a little leaf sprout: a curved stem with two small leaves
function sprout(ctx, x, y, R) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#3f9a4a';
  ctx.lineWidth = R * 0.075;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x - R * 0.06, y - R * 0.28, x + R * 0.04, y - R * 0.46);
  ctx.stroke();
  leaf(ctx, x + R * 0.04, y - R * 0.44, R * 0.46, R * 0.17, -0.95);
  leaf(ctx, x + R * 0.04, y - R * 0.44, R * 0.5, R * 0.18, 0.85);
  ctx.restore();
}

// two small cone horns, bone-coloured with a darker base
function horns(ctx, cx, cy, R) {
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(cx + side * R * 0.52, cy - R * 0.72);
    ctx.rotate(side * 0.42);
    const w = R * 0.15;
    const h = R * 0.5;
    ctx.beginPath();
    ctx.moveTo(-w, 0);
    ctx.quadraticCurveTo(-w * 0.7, -h * 0.55, side * w * 0.2, -h);
    ctx.quadraticCurveTo(w * 0.8, -h * 0.5, w, 0);
    ctx.closePath();
    ctx.fillStyle = grad(ctx, 0, 0, 0, -h, [[0, '#d9b97a'], [0.5, '#f5e4bd'], [1, '#fff6dc']]);
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(120,80,30,0.45)';
    ctx.stroke();
    ctx.restore();
  }
}

// tiny round ears in the slime's own colour, with a lighter inner ear
function ears(ctx, cx, cy, R, color) {
  for (const side of [-1, 1]) {
    const x = cx + side * R * 0.66;
    const y = cy - R * 0.66;
    const r = R * 0.24;
    ctx.fillStyle = grad(ctx, 0, y - r, 0, y + r, [[0, tint(color, 0xffffff, 0.35)], [1, tint(color, 0x000000, 0.18)]]);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,200,220,0.75)';
    ctx.beginPath();
    ctx.arc(x, y + r * 0.08, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
}

// a big bold bow: two rounded wings, a knot and two little tails, hot pink with a lighter shine
function bow(ctx, cx, cy, R) {
  ctx.save();
  ctx.translate(cx - R * 0.02, cy - R * 0.9);
  ctx.rotate(-0.12);
  const wing = (side) => {
    ctx.save();
    ctx.scale(side, 1);
    ctx.beginPath();
    ctx.moveTo(R * 0.06, 0);
    ctx.bezierCurveTo(R * 0.3, -R * 0.42, R * 0.78, -R * 0.5, R * 0.86, -R * 0.1);
    ctx.bezierCurveTo(R * 0.9, R * 0.26, R * 0.5, R * 0.34, R * 0.06, R * 0.06);
    ctx.closePath();
    ctx.fillStyle = grad(ctx, 0, -R * 0.45, 0, R * 0.3, [[0, '#ff6fa6'], [1, '#d92d6c']]);
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.lineWidth = R * 0.05;
    ctx.strokeStyle = '#a81d52';
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.ellipse(R * 0.42, -R * 0.2, R * 0.2, R * 0.07, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  // little tails
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.rotate(side * 0.35);
    ctx.fillStyle = '#c4245f';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(side * R * 0.16, R * 0.44);
    ctx.lineTo(side * R * 0.02, R * 0.38);
    ctx.lineTo(-side * R * 0.08, R * 0.46);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  wing(-1);
  wing(1);
  // the knot
  ctx.fillStyle = grad(ctx, 0, -R * 0.14, 0, R * 0.14, [[0, '#ff7fb0'], [1, '#c4245f']]);
  ctx.beginPath();
  ctx.ellipse(0, 0, R * 0.16, R * 0.17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = R * 0.04;
  ctx.strokeStyle = '#a81d52';
  ctx.stroke();
  ctx.restore();
}

// tall bunny ears in the slime's own colour, with a pink inner ear (big, so they read at a glance)
function bunny(ctx, cx, cy, R, color) {
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(cx + side * R * 0.38, cy - R * 0.72);
    ctx.rotate(side * 0.2);
    const w = R * 0.24;
    const h = R * 0.86;
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.5, w, h * 0.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = grad(ctx, 0, -h, 0, 0, [[0, tint(color, 0xffffff, 0.3)], [1, tint(color, 0x000000, 0.14)]]);
    ctx.fill();
    ctx.lineWidth = R * 0.035;
    ctx.strokeStyle = tint(color, 0x000000, 0.35);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.48, w * 0.5, h * 0.38, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,170,205,0.85)';
    ctx.fill();
    ctx.restore();
  }
}

// sunglasses: two dark glossy lenses in a thin frame, worn across the top of the eyes (the eyes stay fully
// visible below them), with a small shine on each lens. Bold and simple, so it reads at score-chip size.
function sunglasses(ctx, cx, cy, R) {
  ctx.save();
  ctx.translate(cx, cy - R * 0.44);
  ctx.rotate(-0.04);
  const lw = R * 0.6; // one lens: width
  const lh = R * 0.36; // and height
  const gap = R * 0.14; // between the lenses (the bridge)
  const lens = (x) => {
    const l = x - lw / 2;
    const r = R * 0.1;
    ctx.beginPath();
    ctx.moveTo(l + r * 0.6, -lh / 2);
    ctx.lineTo(l + lw - r * 0.6, -lh / 2);
    ctx.quadraticCurveTo(l + lw, -lh / 2, l + lw, -lh / 2 + r * 1.4);
    ctx.lineTo(l + lw - lw * 0.06, lh / 2 - r * 1.6);
    ctx.quadraticCurveTo(l + lw - lw * 0.12, lh / 2 + r * 0.4, l + lw - lw * 0.32, lh / 2);
    ctx.lineTo(l + lw * 0.32, lh / 2);
    ctx.quadraticCurveTo(l + lw * 0.12, lh / 2 + r * 0.4, l + lw * 0.06, lh / 2 - r * 1.6);
    ctx.lineTo(l, -lh / 2 + r * 1.4);
    ctx.quadraticCurveTo(l, -lh / 2, l + r * 0.6, -lh / 2);
    ctx.closePath();
  };
  const xs = [-(lw + gap) / 2, (lw + gap) / 2];
  // a soft contact shadow on the slime
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.save();
  ctx.translate(0, R * 0.06);
  xs.forEach((x) => { lens(x); ctx.fill(); });
  ctx.restore();
  // the bridge and the two lenses
  ctx.strokeStyle = '#141018';
  ctx.lineWidth = R * 0.075;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(xs[0] + lw / 2 - R * 0.04, -lh * 0.22);
  ctx.quadraticCurveTo(0, -lh * 0.5, xs[1] - lw / 2 + R * 0.04, -lh * 0.22);
  ctx.stroke();
  xs.forEach((x) => {
    lens(x);
    ctx.fillStyle = grad(ctx, 0, -lh / 2, 0, lh / 2, [[0, '#4b4a63'], [0.35, '#1f1d2c'], [1, '#0c0b14']]);
    ctx.fill();
    // a thin frame
    ctx.lineJoin = 'round';
    ctx.lineWidth = R * 0.055;
    ctx.strokeStyle = '#1a1620';
    ctx.stroke();
    ctx.lineWidth = R * 0.02;
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    lens(x);
    ctx.stroke();
    // the shine: a slanted soft bar and a small dot
    ctx.fillStyle = 'rgba(255,255,255,0.62)';
    ctx.beginPath();
    ctx.ellipse(x - lw * 0.17, -lh * 0.16, lw * 0.14, lh * 0.075, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.arc(x + lw * 0.05, -lh * 0.12, lh * 0.055, 0, Math.PI * 2);
    ctx.fill();
  });
  // the arms, running to the sides of the head
  ctx.strokeStyle = '#141018';
  ctx.lineWidth = R * 0.06;
  ctx.beginPath();
  ctx.moveTo(xs[0] - lw / 2 + R * 0.02, -lh * 0.3);
  ctx.lineTo(xs[0] - lw / 2 - R * 0.14, -lh * 0.12);
  ctx.moveTo(xs[1] + lw / 2 - R * 0.02, -lh * 0.3);
  ctx.lineTo(xs[1] + lw / 2 + R * 0.14, -lh * 0.12);
  ctx.stroke();
  ctx.restore();
}

// an acorn cap: a domed, cross-hatched tan cap with a little stem, worn like a hat
function acorn(ctx, cx, cy, R) {
  ctx.save();
  ctx.translate(cx, cy - R * 0.78);
  ctx.rotate(-0.08);
  const w = R * 0.66;
  const h = R * 0.5;
  const dome = () => {
    ctx.beginPath();
    ctx.moveTo(-w, 0);
    ctx.bezierCurveTo(-w, -h * 1.25, w, -h * 1.25, w, 0);
    ctx.quadraticCurveTo(0, R * 0.14, -w, 0);
    ctx.closePath();
  };
  // stem
  ctx.fillStyle = '#6b4a2a';
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(-R * 0.05, -h * 1.12 - R * 0.17, R * 0.1, R * 0.22, R * 0.04) : ctx.rect(-R * 0.05, -h * 1.12 - R * 0.17, R * 0.1, R * 0.22);
  ctx.fill();
  dome();
  ctx.fillStyle = grad(ctx, 0, -h, 0, R * 0.1, [[0, '#e0b377'], [1, '#a9743c']]);
  ctx.fill();
  ctx.save();
  dome();
  ctx.clip();
  ctx.strokeStyle = 'rgba(90,52,20,0.55)';
  ctx.lineWidth = R * 0.04;
  for (let k = -5; k <= 5; k++) {
    ctx.beginPath();
    ctx.moveTo(k * R * 0.16 - R * 0.3, -h * 1.3);
    ctx.lineTo(k * R * 0.16 + R * 0.3, R * 0.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(k * R * 0.16 + R * 0.3, -h * 1.3);
    ctx.lineTo(k * R * 0.16 - R * 0.3, R * 0.1);
    ctx.stroke();
  }
  ctx.restore();
  dome();
  ctx.lineJoin = 'round';
  ctx.lineWidth = R * 0.05;
  ctx.strokeStyle = '#5a3414';
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.beginPath();
  ctx.ellipse(-w * 0.4, -h * 0.62, w * 0.2, h * 0.1, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// (cx, cy) is the slime's centre and R its radius in the texture; `color` is the slime's
// colour; `k` scales the accessory (about the top of the slime).
export function drawAccessory(ctx, name, phase, cx, cy, R, color = 0xffffff, k = 1) {
  if (ACCESSORY_PHASE[name] !== phase) return;
  ctx.save();
  ctx.translate(cx, cy - R * 0.85);
  ctx.scale(k, k);
  ctx.translate(-cx, -(cy - R * 0.85));
  drawAccessoryShape(ctx, name, cx, cy, R, color);
  ctx.restore();
}

function drawAccessoryShape(ctx, name, cx, cy, R, color) {
  if (name === 'sprout') {
    sprout(ctx, cx + R * 0.3, cy - R * 0.84, R);
  } else if (name === 'horns') {
    horns(ctx, cx, cy, R);
  } else if (name === 'ears') {
    ears(ctx, cx, cy, R, color);
  } else if (name === 'crystals') {
    crystalShard(ctx, cx - R * 0.55, cy - R * 0.74, R * 0.66, R * 0.36, -0.45);
    crystalShard(ctx, cx - R * 0.14, cy - R * 0.88, R * 0.44, R * 0.26, 0.16);
    crystalShard(ctx, cx - R * 0.78, cy - R * 0.5, R * 0.3, R * 0.2, -0.95);
  } else if (name === 'leaves') {
    leaf(ctx, cx + R * 0.34, cy - R * 0.8, R * 0.8, R * 0.3, 0.55);
    leaf(ctx, cx + R * 0.2, cy - R * 0.84, R * 0.62, R * 0.24, -0.2);
  } else if (name === 'flame') {
    flame(ctx, cx - R * 0.42, cy - R * 0.78, R * 0.5, R * 0.2, -0.4);
    flame(ctx, cx + R * 0.42, cy - R * 0.78, R * 0.5, R * 0.2, 0.4);
    flame(ctx, cx, cy - R * 0.86, R * 0.74, R * 0.26, 0);
  } else if (name === 'tophat') {
    tophat(ctx, cx - R * 0.06, cy - R * 0.84, R);
  } else if (name === 'bow') {
    bow(ctx, cx, cy, R);
  } else if (name === 'bunny') {
    bunny(ctx, cx, cy, R, color);
  } else if (name === 'sunglasses') {
    sunglasses(ctx, cx, cy, R);
  } else if (name === 'acorn') {
    acorn(ctx, cx, cy, R);
  }
}
