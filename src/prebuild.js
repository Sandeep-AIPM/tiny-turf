// Builds the match's heavy textures AHEAD of time, while the start screen is showing, one
// small step per frame, so pressing Play and starting a match never stalls. Everything it
// makes is also made on demand by the match itself if it is not ready yet (every maker checks
// first whether its texture already exists), so tapping Play early is always safe.
import { SETTINGS } from './settings.js';
import { computeBoardLayout, slimeRadiusPx, prebuildFloor, createSplashTextures } from './art.js';
import { arenaTextureSteps } from './Arena.js';
import { buildSlimeTextures } from './Slime.js';
import { createPowerUpTextures } from './powerUpArt.js';
import { createFxTextures } from './Effects.js';
import { buildChunkyLine } from './chunky.js';
import { PillButton, roleColors, createIconTexture, createRoundButtonTextures } from './ui.js';
import { ensureFaceBadges } from './PlayerPicker.js';
import { prebuildPauseArt } from './PauseMenu.js';

// The texture key of a result banner for a given title.
export const titleKey = (title) => `result-title-${title.replace(/[^A-Za-z]/g, '')}`;

// Everything the result screen needs that is slow to draw: the face badges, the buttons, and
// the banner lettering for each way a match can end (one step each).
export function* resultArtSteps(scene, players = 4) {
  ensureFaceBadges(scene);
  PillButton.prebuild(scene, 330, 96, roleColors('green'));
  createRoundButtonTextures(scene, 'gm-home', SETTINGS.artPass.buttons.homeSize, roleColors('teal'));
  createIconTexture(scene, 'gm-icon-home', 'home', 0xffffff);
  yield;
  const titles = ['YOU WIN!', "IT'S A DRAW!", ...SETTINGS.colors.playerNames.slice(1, players).map((n) => `${n} WINS!`)];
  for (const t of titles) {
    if (scene.textures.exists(titleKey(t))) continue;
    buildChunkyLine(scene, titleKey(t), t, {
      fontPx: 60, fill: [0xfff1c9, 0xffd97a], outline: SETTINGS.artPass.logo.extrudeColor, innerOutline: 0x8b5a2b, outlineRatio: 0.1,
    });
    yield;
  }
}

export function* matchPrebuild(scene) {
  const L = computeBoardLayout();
  const tex = scene.textures;
  yield* arenaTextureSteps(scene);
  if (!tex.exists('smooth-floor') || !tex.exists('blocky-grain')) { prebuildFloor(scene, L); yield; }
  // the four slimes' bodies and faces, one per step
  for (let i = 0; i < 4; i++) {
    buildSlimeTextures(scene, i, SETTINGS.colors.players[i], slimeRadiusPx(L));
    yield;
  }
  if (!tex.exists('splat-0')) { createSplashTextures(scene); yield; }
  if (!tex.exists('pu-grow')) { createPowerUpTextures(scene); yield; }
  if (!tex.exists('sparkle')) { createFxTextures(scene); yield; }
  prebuildPauseArt(scene);
  yield;
  yield* resultArtSteps(scene, 4);
}
