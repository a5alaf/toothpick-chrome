# toothpick

Stockfish evaluation bar and best-move arrow for your own Lichess and Chess.com analysis boards.

A Chrome MV3 extension. Open an analysis board, and a vertical eval bar appears beside the
board with an arrow drawn over the engine's top choice. It reads the position already on
screen and renders a result. It does not place pieces, sends nothing to a server, and never
activates on a game page.

**This is not a game-playing assistant.** Running an engine during a live game is cheating
on every online chess site and gets accounts closed. toothpick refuses to activate on game
paths for that reason, and that refusal is deliberate rather than unfinished.

## Install

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. **Load unpacked** → select this folder.
4. Visit `https://lichess.org/analysis` or a Chess.com analysis board.

Reload the extension from `chrome://extensions` after editing any file here — content
scripts are cached per install.

Requires Chrome 116 or newer (uses `chrome.offscreen` and `world: "MAIN"` content scripts).

## What you get

| Element | Meaning |
|---|---|
| Right-hand bar | White's winning chances, 50% = dead equal |
| Bar fill | Mapped from centipawns, clamped at ±12.00 |
| Number under bar | Eval in pawns from White's side; `M3` for mate in 3 |
| Blue arrow | Engine's best move in the current position |
| `⇄` button | Chess.com only — forces the side to move (see below) |

Search is fixed at depth 18 with an 8 second cutoff. A cutoff still renders the best line
found so far, so a slow position degrades in accuracy rather than hanging.

## Site support

The two sites expose position state very differently, so each has its own provider.

| | Lichess | Chess.com |
|---|---|---|
| Position source | `window.lichess.analysis` via page bridge | parsed from rendered `.piece` elements |
| FEN completeness | full | reconstructed; three fields lossy |
| Orientation | authoritative | from `flipped` class |
| Variants | detected, switched off | assumed standard |
| Live game paths | blocked | blocked |

**Chess.com is the weaker integration** and the differences below are not cosmetic.

- **No en passant square and no halfmove clock.** Neither is published in the DOM. Both
  are written as `-` and `0 1`. This does not affect a static evaluation, only repetition
  and 50-move accounting, which the bar does not use.
- **Castling rights are inferred** — king and rook on home squares with an empty path
  between. Inference can miss a right (rook developed and returned); it cannot invent one,
  so the worst case is a slightly narrower search.
- **Side to move is a guess.** Chess.com does not publish it. The adapter counts move-list
  plies and uses parity, defaulting to White when there is no list. When that parity is
  wrong the whole evaluation inverts. Use the `⇄` button to force the side; the button
  shows `w` or `b` for whichever side it is pinning.

## How it works

```
page world / DOM                 isolated world          extension context
───────────────                  ──────────────          ─────────────────
lichess: inject.js ─postMessage─▶ content.js ─sendMessage─▶ background.js
chess.com: .piece nodes ────────▶ (chesscom.js               │ creates offscreen doc
                                   adapter reads DOM)        ▼
                                                          offscreen.js
                                                          Stockfish WASM worker
```

- `src/inject.js` runs in Lichess' own world, because `window.lichess` is invisible from a
  content script's isolated world. It only reads; it never writes to the page.
- `src/chesscom.js` has no equivalent to read, so it walks the board's `.piece` nodes,
  rebuilds the placement string, infers castling, and returns the same state shape.
- `src/content.js` is the shared half: it polls every 250 ms, skips repeat FENs, picks the
  provider for the current host, enforces the game-path block, and renders.
- `src/background.js` creates an offscreen document to host the engine. A Web Worker
  started from a content script inherits the page origin and would be blocked by site CSP;
  the offscreen document runs in the extension origin and is not.
- `src/offscreen.js` owns one worker and one search at a time. Before loading a new
  position it stops the in-flight search and waits for its `bestmove`, so a stale result
  cannot be attributed to the new position.

## Known limits

1. **The Lichess bridge is unofficial.** `window.lichess.analysis` is that site's internal
   state. If it is renamed the bar sits at `…` and the fallback only recovers games that
   started from a custom position (a `[FEN "..."]` PGN header). Fix point: `src/inject.js`.
2. **The Chess.com reader is markup-dependent.** `.piece` classes (`wp`, `bn`, `square-34`),
   `.move .node` for the move list, and `flipped` for orientation are conventions, not
   APIs. Fix point: `src/chesscom.js`.
3. **Arrow geometry is board-box dependent.** Drawn in an `0 0 8 8` viewBox pinned to
   Lichess' `cg-board` box. Chess.com's board element has no `cg-wrap`, so the arrow is
   pinned to the board's parent and may sit a few pixels off. Fix point: `positionLayers()`
   in `src/content.js`.
4. **Untested in a live browser.** Everything is syntax-checked against Node, nothing more.
   Lichess is the more likely of the two to work first; Chess.com's reader is blind
   reconstruction and expects tuning on first run.
5. **Single-threaded.** Multithreaded WASM needs `SharedArrayBuffer`, which needs COOP/COEP
   headers on the host site — not something an extension can supply. Expect roughly depth
   15-20 in about a second on modern hardware.
6. **Game paths are blocked** (`/game`, `/play`, `/live`, `/tournament`, `/swiss`, including
   locale-prefixed forms). This is the point of the extension, not a missing feature.

## Tuning

| Want | Change |
|---|---|
| Stronger / weaker | `DEPTH` in `src/content.js` |
| Faster response on slow machines | lower `DEPTH`; the 8000 ms cap in `src/offscreen.js` then rarely fires |
| Different arrow colour | `.tpa-arrow` in `src/overlay.css` |
| Bar smoothing clamp | the `±1200` centipawn clamp in `renderEval` |
| Allow more paths | `IN_GAME_PATH` in `src/content.js` — read the warning above first |

## Development

No build step. Plain ES2022, no bundler, no dependencies beyond the vendored engine.

```bash
node --check src/*.js        # syntax check
```

Debug: `chrome://extensions` → toothpick → **Inspect views** → offscreen document, to see
engine UCI traffic. The content script's console is the page's own; on Chess.com that is
also where to inspect the adapter's reconstructed FEN.

## License

Engine is Stockfish 10.0.2 via the `stockfish.js` npm package, **GPL-3.0**; the full text is
vendored at `vendor/Copying.txt`. Because it is bundled rather than linked, distributing
this extension as a whole is bound by GPL-3.0 — keep the license and ship the source.
