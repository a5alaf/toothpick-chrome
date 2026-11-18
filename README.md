# toothpick

Stockfish evaluation bar and best-move arrow for your own Lichess analysis board.

A Chrome MV3 extension. Open `lichess.org/analysis`, and a vertical eval bar appears
beside the board with an arrow drawn over the engine's top choice. It reads the position
you are already looking at and renders a result. It does not place pieces, does not
send moves to a server, and is inactive on every page except `/analysis`.

**This is not a game-playing assistant.** Running an engine during a live game is
cheating on every online chess site and gets accounts closed. toothpick is built for
reviewing positions you are studying, and it refuses to run outside the analysis board
for that reason.

## Install

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. **Load unpacked** → select this folder.
4. Visit `https://lichess.org/analysis`.

Reload the extension from `chrome://extensions` after editing any file here — content
scripts are cached per install.

Requires Chrome 116 or newer (the extension uses `chrome.offscreen` and `world: "MAIN"`
content scripts).

## What you get

| Element | Meaning |
|---|---|
| Right-hand bar | White's winning chances, 50% = dead equal |
| Bar fill | Mapped from centipawns, clamped at ±12.00 |
| Number under bar | Eval in pawns from White's side; `M3` for mate in 3 |
| Blue arrow | Engine's best move in the current position |

Search is fixed at depth 18 with an 8 second cutoff. A cutoff still renders the best
line found so far, so a slow position degrades in accuracy rather than hanging.

## How it works

Lichess is a single-page app whose analysis state lives in `window.lichess.analysis`,
a private object rather than a public API.

```
page world                     isolated world          extension context
──────────                     ──────────────          ─────────────────
inject.js  ──postMessage──▶    content.js   ──sendMessage──▶  background.js
reads lichess.analysis         renders overlay             │  creates offscreen doc
posts {fen, orientation}                                   ▼
                                                      offscreen.js
                                                      Stockfish WASM worker
```

- `src/inject.js` runs in the page's own world, because `window.lichess` is not visible
  from a content script's isolated world. It only reads; it never writes to the page.
- `src/content.js` polls every 250 ms, skips repeat FENs, and discards results whose
  position has already been superseded.
- `src/background.js` creates an offscreen document to host the engine. A Web Worker
  started from a content script inherits the page origin and would be blocked by
  Lichess' CSP; the offscreen document runs in the extension origin and is not.
- `src/offscreen.js` owns one worker and one search at a time. Before loading a new
  position it stops the in-flight search and waits for its `bestmove`, so a stale
  result cannot be attributed to the new position.

## Known limits

1. **The page bridge is unofficial.** `window.lichess.analysis` is Lichess' internal
   state. If they rename it, the bridge breaks and the bar sits at `…`. Fix point:
   `src/inject.js`. A fallback reads a `[FEN "..."]` PGN header, which only helps for
   games that started from a custom position.
2. **Arrow geometry is board-box dependent.** Drawn in an `0 0 8 8` viewBox pinned to
   `cg-board`'s box, not the surrounding wrapper's. If Lichess changes its board
   markup the arrow drifts. Fix point: `positionLayers()` in `src/content.js`.
3. **Untested in a live browser.** The code is syntax-checked against Node, nothing
   more. First-load failures will most likely come from the bridge or the board box.
4. **Single-threaded.** Multithreaded WASM needs `SharedArrayBuffer`, which needs
   COOP/COEP headers on lichess.org — not something an extension can supply.
   Expect roughly depth 15-20 in about a second on modern hardware.
5. **Standard chess only.** Chess960 and other variants are switched off; the
   position handling assumes standard FEN.
6. **Analysis page only.** Navigate away and the overlay removes itself.

## Tuning

| Want | Change |
|---|---|
| Stronger / weaker | `DEPTH` in `src/content.js` |
| Faster response on slow machines | lower `DEPTH`; the 8000 ms cap in `src/offscreen.js` then rarely fires |
| Different arrow colour | `.tpa-arrow` in `src/overlay.css` |
| Bar smoothing clamp | the `±1200` centipawn clamp in `renderEval` |

## Development

No build step. Plain ES2022, no bundler, no dependencies beyond the vendored engine.

```bash
node --check src/*.js        # syntax check
```

Debug: `chrome://extensions` → toothpick → **Inspect views** → offscreen document, to
see engine UCI traffic. The content script's console is the page's own.

## License

Engine is Stockfish 10.0.2 via the `stockfish.js` npm package, **GPL-3.0**; the full
text is vendored at `vendor/Copying.txt`. Because it is bundled rather than linked,
distribution of this extension as a whole is bound by GPL-3.0 keep the license and
ship the source.
