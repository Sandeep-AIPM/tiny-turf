import { SETTINGS } from './settings.js';
import { simulateShot } from './ShotSim.js';
import { frameLog } from './frameLog.js';

// Standard normal random number (Box-Muller), clamped to +/-3 sigma.
function gaussian() {
  const u = 1 - Math.random();
  const v = Math.random();
  return Math.max(-3, Math.min(3, Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)));
}

const rand = (a, b) => a + Math.random() * (b - a);

// A bot plays by the same rules as the player: it picks ONE aim (angle + power,
// power capped at 100%) at some moment during the five-second planning phase.
// It "thinks" for a short random time before committing, and always has some
// aim error, even on Hard.
export default class Bot {
  constructor(slime, difficulty) {
    this.slime = slime;
    this.difficulty = difficulty;
    this.committed = false;
    this.commitAt = 0;
    this.debug = null; // { kind, target:{x,y}, score } for the debug overlay
  }

  get preset() {
    return SETTINGS.bots.presets[this.difficulty];
  }

  beginRound() {
    const p = this.preset;
    // never later than the end of planning, with a safety margin
    const latest = SETTINGS.rounds.planningSeconds - 0.4;
    this.commitAt = rand(Math.min(p.thinkMin, latest), Math.min(p.thinkMax, latest));
    this.committed = false;
    this.debug = null;
    this.slime.aim = null;
    this.job = null; // the shot being worked out, a little at a time (see think)
    this.result = null; // the finished choice, applied when the think time is up
  }

  // Called every frame during planning with seconds elapsed since planning began (or a
  // negative number while the hint is still playing: the bot may work out its shot but
  // does not commit yet). Working out the best shot means trying 180 launches, which is too
  // much for one frame on a phone (and several bots at once made the game stutter), so the
  // work is cut into small slices: each call works until `deadline` (performance.now()
  // ms) and always makes a little progress. The choice is made from the board as it is at
  // the start of planning (nothing changes during planning), then kept until the bot
  // commits at its think time, exactly as before.
  update(elapsed, ctx, deadline = Infinity) {
    if (this.committed) return;
    if (!this.result) {
      if (!this.job) this.job = this.decideSteps(ctx);
      frameLog.section(`bot ${this.slime.index} thinks`, () => {
        let step;
        do {
          step = this.job.next();
        } while (!step.done && performance.now() < deadline);
        if (step.done) this.result = step.value;
      });
    }
    if (this.result && elapsed >= this.commitAt) {
      this.committed = true;
      this.slime.aim = this.result;
    }
  }

  // Finish the thinking right now (used if planning ends before a slow phone got there).
  finishNow(ctx) {
    this.update(Infinity, ctx, Infinity);
  }

  *decideSteps({ L, paint, pickups = [] }) {
    const p = this.preset;
    const slime = this.slime;
    const start = { x: slime.body.center.x, y: slime.body.center.y };

    // power-up interest: the chance, each round, that this bot goes for a pickup on
    // purpose. If it rolls "no" it ignores them (it may still grab one by accident).
    const wantsPowerUp = pickups.length > 0 && Math.random() < p.powerUpInterest;

    let angle;
    let power;
    if (Math.random() < p.smartTarget) {
      ({ angle, power } = yield* this.pickBestShot(L, paint, start, wantsPowerUp ? pickups : []));
    } else if (wantsPowerUp) {
      ({ angle, power } = this.pickPowerUpShot(L, start, pickups));
    } else {
      ({ angle, power } = this.pickRandomTileShot(L, start));
    }

    // imperfect execution: aim error on the angle, and sloppier power for low powerControl
    angle += (gaussian() * p.aimErrorDeg * Math.PI) / 180;
    const powerNoise = 1 + gaussian() * (1 - p.powerControl) * 0.5;
    power = Math.min(1, Math.max(0.12, power * Math.max(0.5, Math.min(1.3, powerNoise))));

    return { angle, power };
  }

  // Smart: try many directions and powers, keep the one that flips the most value.
  // When `pickups` is given (the bot wants a power-up), shots that collect one get a
  // bonus, and a shot that collects at least one is preferred over any that does not.
  *pickBestShot(L, paint, start, pickups = []) {
    const B = SETTINGS.bots;
    const me = this.slime.index;
    let best = null; // best overall
    let bestWithPickup = null; // best among shots that collect a pickup
    const offset = Math.random() * ((Math.PI * 2) / B.candidateAngles);
    for (let a = 0; a < B.candidateAngles; a++) {
      const angle = offset + (a / B.candidateAngles) * Math.PI * 2;
      for (const power of B.candidatePowers) {
        const sim = simulateShot(L, this.slime.baseRadius, start, angle, power, pickups);
        let score = 0;
        for (const i of sim.tiles) {
          const o = paint.owner[i];
          if (o === me) continue;
          score += o < 0 ? B.tileValue.unowned : B.tileValue.enemy;
        }
        let topPickup = null;
        for (const h of sim.hits) {
          const v = B.powerUpValue[pickups[h].type] || 0;
          score += v;
          if (!topPickup || v > (B.powerUpValue[topPickup.type] || 0)) topPickup = pickups[h];
        }
        score += Math.random() * 0.01; // random tie-break
        const cand = { angle, power, score, end: sim.end, topPickup };
        if (!best || score > best.score) best = cand;
        if (sim.hits.length && (!bestWithPickup || score > bestWithPickup.score)) bestWithPickup = cand;
        yield; // a good place to pause: one launch tried
      }
    }
    const pick = bestWithPickup || best;
    if (pick.topPickup) {
      this.debug = { kind: `best shot + ${pick.topPickup.type}`, target: { x: pick.topPickup.x, y: pick.topPickup.y }, score: Math.round(pick.score) };
    } else {
      this.debug = { kind: 'best shot', target: pick.end, score: Math.round(pick.score) };
    }
    return pick;
  }

  // Not smart, but wants a power-up: aim straight at one (favouring the more valuable
  // kinds), with power chosen to roughly reach it.
  pickPowerUpShot(L, start, pickups) {
    const P = SETTINGS.physics;
    const B = SETTINGS.bots;
    let r = Math.random() * pickups.reduce((a, t) => a + (B.powerUpValue[t.type] || 1), 0);
    let target = pickups[pickups.length - 1];
    for (const t of pickups) {
      r -= B.powerUpValue[t.type] || 1;
      if (r <= 0) { target = t; break; }
    }
    const d = Math.hypot(target.x - start.x, target.y - start.y);
    const angle = Math.atan2(target.y - start.y, target.x - start.x);
    const v0 = d * -Math.log(P.friction) * 1.15; // a little extra so it carries through
    const power = Math.min(1, Math.max(0.2, Math.pow(v0 / P.maxLaunchSpeed, 1 / P.powerCurve)));
    this.debug = { kind: `power-up ${target.type}`, target: { x: target.x, y: target.y }, score: null };
    return { angle, power };
  }

  // Not smart: aim at a random tile, with power chosen to roughly reach it.
  pickRandomTileShot(L, start) {
    const P = SETTINGS.physics;
    let tx;
    let ty;
    let d;
    do {
      tx = L.gridX + (Math.floor(Math.random() * L.cols) + 0.5) * L.tile;
      ty = L.gridY + (Math.floor(Math.random() * L.rows) + 0.5) * L.tile;
      d = Math.hypot(tx - start.x, ty - start.y);
    } while (d < L.tile * 2);
    const angle = Math.atan2(ty - start.y, tx - start.x);
    // total sliding distance is about launchSpeed / -ln(friction)
    const v0 = d * -Math.log(P.friction);
    const power = Math.min(1, Math.max(0.2, Math.pow(v0 / P.maxLaunchSpeed, 1 / P.powerCurve)));
    this.debug = { kind: 'random tile', target: { x: tx, y: ty }, score: null };
    return { angle, power };
  }
}
