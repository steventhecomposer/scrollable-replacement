# Scrollable Replacement

[![bySteven.org](https://img.shields.io/badge/bySteven.org-060606?style=flat-square&labelColor=060606&color=a78bfa)](https://bysteven.org)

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
| Scroll (or swipe) on the bubble | Cycles through the words, while editing and in Reading view |
| Click the bubble (on mobile, tap twice) | Lock the word: this bubble, this note, or the entire vault |
| Double-click | Opens the bubble so you can edit it |

- Add `!` for a bubble that keeps its own choice on each note: `{{!Draft|Review|Final}}`.
- Save your own presets from the menu.
- Works on desktop and mobile.

> **Locking rewrites your notes.** "This note" and "Entire vault" replace every identical
> bubble with the chosen word. "Entire vault" lists the notes
> and asks before it writes. Keep a backup.

## Install

Get it from its [Obsidian community page](https://community.obsidian.md/plugins/scrollable-replacement).

To install by hand: download `main.js`, `manifest.json` and `styles.css`
from the [latest release](https://github.com/steventhecomposer/scrollable-replacement/releases/latest)
into `YourVault/.obsidian/plugins/scrollable-replacement/`, then enable it in Obsidian.

## Privacy

Everything happens inside your vault. No network requests, no tracking.

## Build

```
npm install
npm run build
```

---

**A [bySteven.org](https://bysteven.org) project.** Free, for the world. MIT licence.
