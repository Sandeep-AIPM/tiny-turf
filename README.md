# Tiny Turf

**A portrait-first slime territory-painting game. Aim, launch and cover the most turf. Play in the browser, solo or in local co-op.**

[![Play now](https://img.shields.io/badge/%F0%9F%8E%AE%20Play%20now-sandeep--aipm.github.io%2Ftiny--turf-2fc768?style=for-the-badge)](https://sandeep-aipm.github.io/tiny-turf/)

<p align="center">
  <img src="screenshots/home.png" alt="Tiny Turf home screen: the logo, a big green slime and a sunny desert" width="260">
  &nbsp;&nbsp;
  <img src="screenshots/match.png" alt="A four-player match in progress: coloured paint trails, power-ups and the score bar" width="260">
</p>

## Play now

**https://sandeep-aipm.github.io/tiny-turf/**

It runs in any modern phone or desktop browser. Nothing to install. Best on a phone, held upright.

## Features

- **Slingshot aiming.** Drag back anywhere, let go, and your slime slides out leaving a trail of paint.
- **Simultaneous 5-second turns.** Everyone aims at the same time, the aims are revealed, then everyone launches together.
- **Power-ups.** Shield, speed, arrow, grow and the paint bucket change a round in a heartbeat.
- **2 to 4 players with bots.** Easy, Medium and Hard bots fill the empty places. Three rounds, or five for chaos.
- **Eight colour-blind-friendly slimes.** Each colour also has its own accessory (bow, crystals, sprout, flame, bunny ears, sunglasses, top hat, acorn cap), so colours never rely on hue alone.
- **Local co-op over the same Wi-Fi.** One device hosts, friends join with a room code or link. Devices talk directly to each other (WebRTC, peer to peer).

## How to play

1. During the 5-second planning phase, drag back to set your direction and power. You can re-aim until the timer ends.
2. When time is up, every slime launches at once. Paint every tile you slide over, and bump rivals off their lines.
3. After the last round, the slime that painted the biggest share of the board wins.

## Run locally

```bash
npm install
npm run dev
```

Then open http://localhost:5173. Add `?debug=1` to the address for a small FPS and network overlay. To try a production build: `npm run build` and `npm run preview`.

## Tech

- [Phaser 4](https://phaser.io/) for rendering, input and physics, written as plain JavaScript (ES modules).
- [Vite](https://vitejs.dev/) for the dev server and the build.
- WebRTC through [PeerJS](https://peerjs.com/) for local co-op (the free PeerJS cloud only introduces the devices; the game itself runs on the host and talks peer to peer).
- **All art is generated in code, and so is almost all of the sound.** The characters, board, menus and effects are drawn with canvas; the music and sound effects are synthesised with the Web Audio API. The only exceptions are two short recorded slingshot-pull samples (`src/assets/sfx`) and the app icons and link-preview card, which were rendered from the game itself.
- Deployed to GitHub Pages by a GitHub Actions workflow on every push to `main`.

### How it was built

Tiny Turf was made as a design-and-iterate experiment with [Claude Code](https://claude.com/claude-code): a written brief for each pass (game feel, art, a start screen, a setup screen, local co-op, polish), implemented, played, measured on a phone-sized screen, and refined. The game design, the briefs and every decision were mine; Claude Code wrote and tested the code.

## Credits

- Slime character reference by **Jasmine Phong** (littletealady, Behance), used for inspiration only.
- Start-screen layout inspirations (**Piggy Cluster Hunt**, **Cut the Rope 2**, **Forest Home**) were used for structure and feel only.
- All art in the game is drawn in code. **The reference images are not included in this repository.**

## More

- [Product story](docs/README.md) (coming soon)

## License

[MIT](LICENSE)
