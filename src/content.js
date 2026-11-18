// Content script (isolated world): owns the overlay, relays to the engine.
// Two providers: Lichess supplies its own position state via a page-world
// bridge; Chess.com is read from the DOM by the chesscom.js adapter.
(() => {
  const hostName = location.hostname;
  const isLichess = hostName.endsWith('lichess.org');
  const isChesscom = hostName.endsWith('chess.com');

  const REQ = 'toothpick:state:req';
  const RES = 'toothpick:state:res';
  const POLL_MS = 250;
  const DEPTH = 18;

  // Analysis only. A live game is a different page on both sites, and helping
  // play one is not what this extension is for; the URL check keeps it honest
  // even if the board markup is identical.
  const IN_GAME_PATH = /^\/(?:game|play|live|tournament|swiss)(?:\/|$)|^\/[a-z]{2,}\/game(?:\/|$)/i;
  const isAnalysisPage = () => {
    const p = location.pathname;
    if (p.includes('/analysis')) return true;
    if (IN_GAME_PATH.test(p)) return false;
    return true; // neither a known game path nor a known analysis path
  };

  if (isChesscom && IN_GAME_PATH.test(location.pathname)) return;
  if (!isLichess && !isChesscom) return;

  let reqId = 0;
  const pending = new Map();
  let lastFen = null;
  let sideOverride = null;   // Chess.com only: user-toggled side to move
  let rootEl, bar, arrowSvg, label, host, boardEl;

  const askLichess = () => new Promise((resolve) => {
    const id = ++reqId;
    const timer = setTimeout(() => { pending.delete(id); resolve(null); }, 1000);
    pending.set(id, (d) => { clearTimeout(timer); resolve(d); });
    window.postMessage({ type: REQ, id }, location.origin);
  });

  window.addEventListener('message', (e) => {
    if (e.source !== window) return;
    const d = e.data;
    if (d?.type !== RES || d.boot) return;
    const cb = pending.get(d.id);
    if (cb) { pending.delete(d.id); cb(d); }
  });

  const askChesscom = () =>
    globalThis.toothpickChesscom?.readState(sideOverride) || null;

  const askState = () => (isLichess ? askLichess() : Promise.resolve(askChesscom()));

  // ---- overlay -------------------------------------------------------------

  const findBoardEl = () => (isLichess
    ? document.querySelector('cg-board')
    : globalThis.toothpickChesscom?.findBoard());

  const mount = () => {
    const board = findBoardEl();
    if (!board) return false;
    const wrap = board.closest('cg-wrap') || board.parentElement;
    if (!wrap) return false;
    host = wrap;
    boardEl = board;
    if (wrap.querySelector('.toothpick')) { positionLayers(); return true; }

    rootEl = document.createElement('div');
    rootEl.className = 'toothpick';
    rootEl.innerHTML = `
      <div class="tpb-track"><div class="tpb-fill"></div></div>
      <div class="tpb-label">…</div>`;
    if (isChesscom) {
      const toggle = document.createElement('button');
      toggle.className = 'tpb-swap';
      toggle.type = 'button';
      toggle.title = 'Flip side to move';
      toggle.textContent = '⇄';
      toggle.addEventListener('click', () => {
        sideOverride = (sideOverride === 'w' || sideOverride === null) ? 'b' : 'w';
        lastFen = null;
        toggle.textContent = sideOverride === 'b' ? 'b' : 'w';
      });
      rootEl.appendChild(toggle);
    }
    wrap.appendChild(rootEl);
    bar = rootEl.querySelector('.tpb-fill');
    label = rootEl.querySelector('.tpb-label');

    arrowSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    arrowSvg.setAttribute('class', 'tpa');
    arrowSvg.setAttribute('viewBox', '0 0 8 8');
    wrap.appendChild(arrowSvg);
    positionLayers();
    return true;
  };

  // cg-wrap adds coordinate margins around cg-board, so both layers are pinned
  // to the board's real box instead of the wrapper's.
  const positionLayers = () => {
    if (!arrowSvg || !host || !boardEl) return;
    const w = host.getBoundingClientRect();
    const b = boardEl.getBoundingClientRect();
    arrowSvg.style.left = `${b.left - w.left}px`;
    arrowSvg.style.top = `${b.top - w.top}px`;
    arrowSvg.style.width = `${b.width}px`;
    arrowSvg.style.height = `${b.height}px`;
    if (rootEl) {
      rootEl.style.top = `${b.top - w.top}px`;
      rootEl.style.left = `${b.right - w.left + 8}px`;
      rootEl.style.height = `${b.height}px`;
    }
  };

  // ---- rendering -----------------------------------------------------------

  const uciToPoint = (sq, orientation) => {
    const file = sq.charCodeAt(0) - 97;
    const rank = Number(sq[1]) - 1;
    return orientation === 'black'
      ? { x: 7 - file + 0.5, y: rank + 0.5 }
      : { x: file + 0.5, y: 7 - rank + 0.5 };
  };

  const drawArrow = (uci, orientation) => {
    if (!arrowSvg) return;
    arrowSvg.textContent = '';
    if (!uci || uci.length < 4) return;
    const a = uciToPoint(uci.slice(0, 2), orientation);
    const b = uciToPoint(uci.slice(2, 4), orientation);
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (!len) return;
    const ux = dx / len, uy = dy / len;
    const px = -uy, py = ux;
    const headLen = 0.5, headW = 0.3, shaftW = 0.1;
    const tip = { x: b.x - ux * 0.14, y: b.y - uy * 0.14 };
    const base = { x: tip.x - ux * headLen, y: tip.y - uy * headLen };
    const tail = { x: a.x + ux * 0.12, y: a.y + uy * 0.12 };

    const pts = [
      [tip.x, tip.y],
      [base.x + px * headW, base.y + py * headW],
      [base.x + px * shaftW, base.y + py * shaftW],
      [tail.x + px * shaftW, tail.y + py * shaftW],
      [tail.x - px * shaftW, tail.y - py * shaftW],
      [base.x - px * shaftW, base.y - py * shaftW],
      [base.x - px * headW, base.y - py * headW],
    ];

    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    poly.setAttribute('points', pts.map(([x, y]) => `${x.toFixed(3)},${y.toFixed(3)}`).join(' '));
    poly.setAttribute('class', 'tpa-arrow');
    arrowSvg.appendChild(poly);
  };

  const renderEval = (cpWhite, mateIn) => {
    if (!bar || !label) return;
    let share, text;
    if (typeof mateIn === 'number') {
      share = mateIn > 0 ? 1 : 0;
      text = `M${Math.abs(mateIn)}`;
      label.classList.add('tpb-mate');
    } else {
      label.classList.remove('tpb-mate');
      const cp = Math.max(-1200, Math.min(1200, cpWhite));
      share = 1 / (1 + Math.pow(10, -cp / 400));
      const pawns = cpWhite / 100;
      text = (pawns > 0 ? '+' : '') + pawns.toFixed(2);
    }
    bar.style.height = `${(share * 100).toFixed(1)}%`;
    label.textContent = text;
  };

  // ---- loop ----------------------------------------------------------------

  let seq = 0;

  const tick = async () => {
    if (!isAnalysisPage()) {
      if (rootEl?.isConnected) {
        arrowSvg?.remove();
        rootEl.remove();
        rootEl = arrowSvg = bar = label = null;
        lastFen = null;
      }
      return;
    }
    if (!mount()) return;
    const state = await askState();
    if (!state || !state.fen) return;

    if (!isChesscom && state.variant && state.variant !== 'standard' && state.variant !== 'fromPosition') {
      if (label) label.textContent = 'variant: off';
      return;
    }
    if (state.fen === lastFen) return;
    lastFen = state.fen;

    const orientation = state.orientation || 'white';
    const mySeq = ++seq;

    chrome.runtime.sendMessage({ type: 'eval', fen: state.fen, depth: DEPTH }, (res) => {
      if (mySeq !== seq) return; // newer position superseded this search
      if (!res || res.error) {
        if (label) label.textContent = res?.error === 'no-engine' ? 'engine loading…' : '…';
        return;
      }
      renderEval(res.cpWhite ?? 0, res.mateIn);
      drawArrow(res.bestUci, orientation);
    });
  };

  window.addEventListener('resize', positionLayers);
  new ResizeObserver(positionLayers).observe(document.body);
  setInterval(tick, POLL_MS);
  tick();
})();
