import Phaser from 'phaser';
import { SETTINGS } from './settings.js';
import { RENDER_SCALE, SPLAT_VARIANTS, SPLAT_SIZE } from './art.js';

// Quick splash pop when a tile flips: a random blobby splat in the player's colour
// pops out and fades into the flat tile, plus a few small droplets that fly out.
export default class Splash {
  constructor(scene, L) {
    this.scene = scene;
    this.L = L;
  }

  // A spray of droplets flying out around `angle` (spread = +/- radians), distances in px.
  // Used for the bucket ring and for the leading edges of the arrow's stripe.
  spray(cx, cy, color, count, angle, spread, dMin, dMax, sizeMul = 1, ms = 320) {
    const { scene, L } = this;
    const base = (SETTINGS.splash.dropletSizeTiles * L.tile * sizeMul) / (16 * RENDER_SCALE);
    for (let i = 0; i < count; i++) {
      const a = angle + Phaser.Math.FloatBetween(-spread, spread);
      const d = Phaser.Math.FloatBetween(dMin, dMax);
      const tx = Phaser.Math.Clamp(cx + Math.cos(a) * d, L.gridX + 3, L.gridX + L.gridW - 3);
      const ty = Phaser.Math.Clamp(cy + Math.sin(a) * d, L.gridY + 3, L.gridY + L.gridH - 3);
      const drop = scene.add
        .image(cx, cy, 'droplet')
        .setDepth(7)
        .setTint(color)
        .setScale(base * Phaser.Math.FloatBetween(0.8, 1.4));
      scene.tweens.add({
        targets: drop, x: tx, y: ty, scale: 0, duration: ms * Phaser.Math.FloatBetween(0.8, 1.2), ease: 'Quad.Out',
        onComplete: () => drop.destroy(),
      });
    }
  }

  pop(cx, cy, color, delayMs = 0) {
    if (delayMs > 0) {
      this.scene.time.delayedCall(delayMs, () => this.pop(cx, cy, color, 0));
      return;
    }
    const S = SETTINGS.splash;
    const { scene, L } = this;

    // splat
    const targetPx = S.sizeTiles * L.tile;
    const base = targetPx / (SPLAT_SIZE * RENDER_SCALE);
    const splat = scene.add
      .image(cx, cy, `splat-${Phaser.Math.Between(0, SPLAT_VARIANTS - 1)}`)
      .setDepth(4)
      .setTint(color)
      .setRotation(Math.random() * Math.PI * 2)
      .setScale(base * S.popStartScale);
    scene.tweens.add({
      targets: splat,
      scale: base * S.popPeakScale,
      duration: S.popMs,
      ease: 'Back.Out',
      onComplete: () => {
        scene.tweens.add({
          targets: splat,
          alpha: 0,
          scale: base * S.popPeakScale * 0.85,
          duration: S.fadeMs,
          ease: 'Quad.In',
          onComplete: () => splat.destroy(),
        });
      },
    });

    // droplets (kept inside the playable grid)
    const dropBase = (S.dropletSizeTiles * L.tile) / (16 * RENDER_SCALE);
    for (let i = 0; i < S.dropletCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Phaser.Math.FloatBetween(S.dropletDistanceMin, S.dropletDistanceMax) * L.tile;
      const tx = Phaser.Math.Clamp(cx + Math.cos(a) * d, L.gridX + 3, L.gridX + L.gridW - 3);
      const ty = Phaser.Math.Clamp(cy + Math.sin(a) * d, L.gridY + 3, L.gridY + L.gridH - 3);
      const drop = scene.add
        .image(cx, cy, 'droplet')
        .setDepth(4)
        .setTint(color)
        .setScale(dropBase * Phaser.Math.FloatBetween(0.7, 1.3));
      scene.tweens.add({
        targets: drop,
        x: tx,
        y: ty,
        scale: 0,
        duration: S.dropletMs,
        ease: 'Quad.Out',
        onComplete: () => drop.destroy(),
      });
    }
  }
}
