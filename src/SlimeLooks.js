// Connects game EVENTS to slime expressions. The game (GameScene) only announces what
// happened; this file decides how a slime looks about it. Nothing here can change how
// the game plays: it only calls the visual methods on each Slime.
//
//   slime:bump   { a, b, strength }   two slimes collided (strength = closing speed, px/s)
//   slime:paint  { index }            a slime just painted something
//   match:start                       everyone goes back to a neutral face
//   match:end    { winners, losers }  winners look smug, losers sad
import { SETTINGS } from './settings.js';

export default class SlimeLooks {
  constructor(scene) {
    this.scene = scene;
    const ev = scene.events;
    this.onBump = ({ a, b, strength, nx = 0, ny = 1 }) => {
      const now = scene.time.now;
      const hard = strength >= SETTINGS.slimeLooks.dizzyThreshold;
      scene.slimes[a]?.bumped(now, hard);
      scene.slimes[b]?.bumped(now, hard);
      // squash against whatever hit them (visual only), harder for a harder hit
      const k = Math.min(1, strength / 700);
      scene.slimes[a]?.hit(-nx, -ny, k);
      scene.slimes[b]?.hit(nx, ny, k);
    };
    this.onWall = ({ index, nx, ny }) => {
      const s = scene.slimes[index];
      if (s) s.hit(nx, ny, Math.min(1, s.speed() / 800));
    };
    ev.on('slime:wall', this.onWall);
    this.onPaint = ({ index }) => scene.slimes[index]?.painted(scene.time.now);
    this.onStart = () => scene.slimes.forEach((s) => s.setFinal(null));
    this.onEnd = ({ winners, losers }) => {
      scene.slimes.forEach((s) => {
        if (winners.includes(s.index)) s.setFinal('smug');
        else if (losers.includes(s.index)) s.setFinal('sad');
      });
    };
    ev.on('slime:bump', this.onBump);
    ev.on('slime:paint', this.onPaint);
    ev.on('match:start', this.onStart);
    ev.on('match:end', this.onEnd);
    ev.once('shutdown', () => this.destroy());
  }

  destroy() {
    const ev = this.scene.events;
    ev.off('slime:bump', this.onBump);
    ev.off('slime:wall', this.onWall);
    ev.off('slime:paint', this.onPaint);
    ev.off('match:start', this.onStart);
    ev.off('match:end', this.onEnd);
  }
}
