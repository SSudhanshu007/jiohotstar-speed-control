# Speed Control for JioHotstar

A small Chrome extension that adds playback speed control to the JioHotstar web player, which has no speed option of its own.

## Features

- Speeds from 0.25× to 4×
- On-screen `− 1.5× +` control at the top of the video, shown when you move the mouse
- Keyboard shortcuts: `]` faster, `[` slower, `\` switch between 1× and your last speed
- Toolbar popup with presets, a slider for fine steps, and a switch to hide the on-screen control
- The chosen speed is remembered and reapplied if the player resets it

## Install

1. Download or clone this repository.
2. Open `chrome://extensions` in Chrome and turn on **Developer mode**.
3. Click **Load unpacked** and select the `jiohotstar-speed` folder (the one containing `manifest.json`).
4. Open JioHotstar, play something, and press `]`.

## Notes

- Works on `hotstar.com` and `jiohotstar.com`. The only permission it asks for is `storage`, to remember your speed.
- Live streams can only be sped up until they reach the live edge.
- This is an unofficial project and is not affiliated with JioHotstar.
