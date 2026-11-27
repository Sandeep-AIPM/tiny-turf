import { SETTINGS } from './settings.js';

// Predict a shot without running the real physics: same friction, power curve,
// rim bounce and wall speed loss as the game uses. Bots use it to judge candidate
// shots. It ignores other slimes, which a bot cannot predict anyway.
// Returns the tiles the slime's centre would cross and where it would stop.
export function simulateShot(L, radius, start, angle, power, targets = []) {
  const P = SETTINGS.physics;
  const dt = 1 / 120;
  const sub = 3;
  const cols = L.cols;
  const rows = L.rows;
  const minX = L.gridX + radius;
  const maxX = L.gridX + L.gridW - radius;
  const minY = L.gridY + radius;
  const maxY = L.gridY + L.gridH - radius;

  const speed = P.maxLaunchSpeed * Math.pow(power, P.powerCurve);
  let x = start.x;
  let y = start.y;
  let vx = Math.cos(angle) * speed;
  let vy = Math.sin(angle) * speed;
  const damp = Math.pow(P.friction, dt);
  const seen = new Set();
  const hits = new Set(); // indices of `targets` (pickups) the path would touch

  const mark = (px, py) => {
    const col = Math.min(cols - 1, Math.max(0, Math.floor((px - L.gridX) / L.tile)));
    const row = Math.min(rows - 1, Math.max(0, Math.floor((py - L.gridY) / L.tile)));
    seen.add(row * cols + col);
    for (let i = 0; i < targets.length; i++) {
      if (!hits.has(i) && Math.hypot(px - targets[i].x, py - targets[i].y) <= targets[i].reach) hits.add(i);
    }
  };
  mark(x, y);

  for (let t = 0; t < 15; t += dt) {
    vx *= damp;
    vy *= damp;
    const nx = x + vx * dt;
    const ny = y + vy * dt;
    for (let s = 1; s <= sub; s++) mark(x + ((nx - x) * s) / sub, y + ((ny - y) * s) / sub);
    x = nx;
    y = ny;
    let hit = false;
    if (x < minX) { x = minX; vx = -vx; hit = true; }
    else if (x > maxX) { x = maxX; vx = -vx; hit = true; }
    if (y < minY) { y = minY; vy = -vy; hit = true; }
    else if (y > maxY) { y = maxY; vy = -vy; hit = true; }
    if (hit) { vx *= 1 - P.wallSpeedLoss; vy *= 1 - P.wallSpeedLoss; }
    if (Math.hypot(vx, vy) < P.stopSpeed) break;
  }
  return { tiles: [...seen], end: { x, y }, hits: [...hits] };
}
