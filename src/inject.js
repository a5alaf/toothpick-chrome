// Main-world script: the page's own objects are only reachable from here.
// Publishes {fen, orientation, variant} on request; never writes to the page.
(() => {
  const CHANNEL_REQ = 'toothpick:state:req';
  const CHANNEL_RES = 'toothpick:state:res';

  const readFen = () => {
    const a = window.lichess?.analysis;
    if (!a) return null;
    const node = a.node;
    if (typeof node?.fen === 'string') return node.fen;
    // Older/newer builds expose the position object instead of a node.
    const pos = a.fen || a.initialFen;
    if (typeof pos === 'string') return pos;
    if (typeof node?.position?.fen === 'string') return node.position.fen;
    return null;
  };

  // Before the analysis pane boots there is no position object, only the PGN
  // textarea on the page. Read the header FEN if the game started from one.
  const readFenFromPage = () => {
    const ta = document.querySelector('.analyse__pgn textarea, textarea.pgn');
    const pgn = ta?.value || '';
    const m = /\[FEN "([^"]+)"\]/.exec(pgn);
    return m ? m[1] : null;
  };

  const readOrientation = () => {
    const a = window.lichess?.analysis;
    if (!a) return null;
    if (typeof a.bottomColor === 'function') {
      try { return a.bottomColor(); } catch { /* fall through */ }
    }
    const board = document.querySelector('cg-board');
    if (!board) return null;
    // A rotated board is the only way `orientation` is exposed in the DOM.
    const wrap = board.closest('.cg-wrap');
    return wrap?.classList.contains('orientation-black') ? 'black' : 'white';
  };

  const readVariant = () => {
    const a = window.lichess?.analysis;
    const key = a?.variant?.key || a?.data?.game?.variant?.key || 'standard';
    return key;
  };

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data?.type !== CHANNEL_REQ) return;
    window.postMessage({
      type: CHANNEL_RES,
      id: e.data.id,
      fen: readFen() || readFenFromPage(),
      orientation: readOrientation(),
      variant: readVariant(),
      ready: Boolean(window.lichess?.analysis),
    }, location.origin);
  });

  // Tell the isolated world the bridge is live so it does not poll from zero.
  window.postMessage({ type: CHANNEL_RES, id: 0, boot: true }, location.origin);
})();
