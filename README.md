# Scrollable Replacement

**Keep competing words in one bubble while you write. Decide later.**

Made for writers who think faster than they decide, by [Steven Villacís](https://bysteven.org).
Try it in your browser: https://bysteven.org/scrollable-replacement

```
The company will be called {{Selfless | Integral | Formless}}.
```

## How it works

| You do | It does |
|---|---|
| Type `{{` | Closes the braces and offers ready-made options |
| Write `{{one \| two \| three}}` | Shows a frosted bubble with one word |
| Scroll (or swipe) on the bubble | Cycles through the words |
| Click the bubble | Lock the word: this bubble, this note, or the entire vault |
| Double-click | Opens the bubble so you can edit it |

- Add `!` for a bubble that keeps its own choice on each note: `{{!Draft|Review|Final}}`.
- Save your own presets from the menu.
- Works on desktop and mobile.

> **Locking rewrites your notes.** "This note" and "Entire vault" replace every identical
> bubble with the chosen word. "Entire vault" acts straight away, so keep a backup.

## Install

Until it is listed in Community plugins: download `main.js`, `manifest.json` and `styles.css`
from the [latest release](https://github.com/steventhecomposer/scrollable-replacement/releases/latest)
into `YourVault/.obsidian/plugins/scrollable-replacement/`, then enable it in Obsidian.

## Privacy

Everything happens inside your vault. No network requests, no tracking.

## Build

```
npm install
npm run build
```

MIT licence. Free, for the world.
