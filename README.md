# Starwyrm: Cosmic Arena

A glossy 2D cosmic arcade arena game built for **YouTube Playables** (`ytgame` SDK) with 100% original procedural visuals, segmented glowing cosmic worms, Web Audio soundtrack & SFX, and multi-device controls.

## Features
- **Fluid Segmented Cosmic Worm:** Eat energy motes, streaking comets, asteroids, moons, and Nebula Cores to grow longer and heavier.
- **Boost & Predator Biting:** Hold Boost to thread tight lanes and **slice smaller rivals in half** to claim their dropped bounty orbs while avoiding larger rivals and the cosmic arena rim.
- **Telegraphed Cosmic Hazards:** Proximity Space Mines, lane-sweeping Solar Flares, and gravity-pulling Black Hole Vortices with **Near-Miss** bonuses.
- **Bounty Crown Chase:** The arena leader wears the Golden Cosmic Crown (`1.5x` score multiplier) — steal it to trigger a high-value bonus!
- **Full Controls & Accessibility:** Keyboard (`WASD` / `Arrows` + `Space` Boost, **fully rebindable in Settings**), Mouse steering, Gamepad (Left Stick + A/RT), and Landscape Mobile Touch Joystick + Boost button.
- **YouTube Playables Certified Architecture:** Integrates `https://www.youtube.com/game_api/v1` (`firstFrameReady`, `gameReady`, `onPause`, `onResume`, `onAudioEnabledChange`, `saveData`, `loadData`, `sendScore`), zero external asset calls, ultra-lightweight build (< 0.1 MB).

## Commands
```bash
npm install
npm run dev      # Local development server
npm run build    # TypeScript check + production build
npm run package  # Audit external URLs & package youtube-playable-release.zip
```
