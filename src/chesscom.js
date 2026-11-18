// Chess.com adapter. There is no page-side position object here, so the board
// is read from the rendered pieces and a FEN is reconstructed. This costs us
// three FEN fields chess.com does not publish: castling rights are inferred
// from king/rook placement, en passant and the halfmove clock are dropped.
(() => {
  const PIECE = { k: 'k', q: 'q', r: 'r', b: 'b', n: 'n', p: 'p' };

  const findBoard = () =>
    document.querySelector('chess-board, wc-chess-board, #board-layout-chessboard, .board, #board');

  const readOrientation = (boardEl) => {
    if (!boardEl) return 'white';
    const el = boardEl.closest('.board.flipped, .flipped') || boardEl;
    return el.classList.contains('flipped') || el.classList.contains('orientation-black')
      ? 'black'
      : 'white';
  };

  // `.piece` carries two classes of interest: `wp`-style colour+role, and
  // `square-NM` where N is file+1 and M is the rank.
  const readPlacement = (root) => {
    const grid = Array.from({ length: 8 }, () => Array(8).fill(null));
    let count = 0;
    for (const piece of root.querySelectorAll('.piece')) {
      const sq = Array.from(piece.classList).find((c) => /^square-\d\d$/.test(c));
      if (!sq) continue;
      const digits = sq.slice(7);
      const file = Number(digits[0]) - 1;
      const rank = Number(digits[1]) - 1;
      if (file < 0 || file > 7 || rank < 0 || rank > 7) continue;

      const role = Array.from(piece.classList)
        .map((c) => PIECE[c.replace(/^[wb]/, '')])
        .find(Boolean);
      const color = Array.from(piece.classList).some((c) => c.startsWith('w')) ? 'w' : 'b';
      if (!role) continue;
      grid[7 - rank][file] = color === 'w' ? role.toUpperCase() : role;
      count += 1;
    }
    return count ? grid : null;
  };

  const placementToFen = (grid) => grid
    .map((row) => {
      let out = '';
      let empty = 0;
      for (const cell of row) {
        if (!cell) { empty += 1; continue; }
        if (empty) { out += empty; empty = 0; }
        out += cell;
      }
      return out + (empty || '');
    })
    .join('/');

  // Castling needs the king and rook both home and every square between them
  // empty. Losing a right only narrows the search tree; it never invents one.
  const castlingField = (grid) => {
    const home = grid[7];
    const at = (f) => home[f];
    let out = '';
    const kingHome = at(4) === 'K';
    if (kingHome && at(7) === 'R' && !at(5) && !at(6)) out += 'K';
    if (kingHome && at(0) === 'R' && !at(1) && !at(2) && !at(3)) out += 'Q';
    const blackHome = grid[0];
    const b = (f) => blackHome[f];
    const blackKingHome = b(4) === 'k';
    if (blackKingHome && b(7) === 'r' && !b(5) && !b(6)) out += 'k';
    if (blackKingHome && b(0) === 'r' && !b(1) && !b(2) && !b(3)) out += 'q';
    return out || '-';
  };

  // Chess.com does not publish the side to move. The move list does: count the
  // played plies and let parity decide. When there is no list, the caller's
  // toggle is the only signal, so the default is White.
  const readPlyParity = () => {
    const list = document.querySelector('.move-list, .vertical-move-list, .moves');
    if (!list) return null;
    const plies = list.querySelectorAll('.move .node, .node, .move');
    if (!plies.length) return null;
    return plies.length % 2 === 0 ? 'w' : 'b';
  };

  const readState = (sideToMoveOverride) => {
    const root = findBoard();
    if (!root) return null;
    const grid = readPlacement(root);
    if (!grid) return null;

    const placement = placementToFen(grid);
    const side = readPlyParity() || sideToMoveOverride || 'w';
    // `-` for en passant and `0 1` for the clocks: both are position-relevant
    // only for repetition and 50-move accounting, which the eval does not use.
    const fen = `${placement} ${side} ${castlingField(grid)} - 0 1`;

    return { fen, orientation: readOrientation(root), variant: 'standard' };
  };

  globalThis.toothpickChesscom = { readState, findBoard };
})();
