// Offscreen document: hosts the Stockfish worker. Lives here rather than in the
// content script so the analysis page's CSP cannot block the worker or the wasm.
const ENGINE_JS = 'vendor/stockfish.wasm.js';

let worker = null;
let ready = null;             // resolves once uciok arrives
let current = null;           // the search being reported on
let settle = null;            // resolves when that search's bestmove arrives
let gen = 0;

const spawn = () => {
  if (worker) return;
  worker = new Worker(chrome.runtime.getURL(ENGINE_JS));

  ready = new Promise((resolve, reject) => {
    const hook = (e) => {
      const line = typeof e.data === 'string' ? e.data : e.data?.data ?? '';
      if (line !== 'uciok') return;
      worker.removeEventListener('message', hook);
      worker.postMessage('setoption name Hash value 32');
      worker.postMessage('setoption name Threads value 1');
      worker.postMessage('isready');
      resolve();
    };
    worker.addEventListener('message', hook);
    worker.postMessage('uci');
    setTimeout(() => reject(new Error('engine boot timeout')), 20000);
  });
  ready.catch((err) => console.error('[toothpick]', err));

  worker.addEventListener('message', onEngineLine);
};

// Stockfish reports from the side-to-move's point of view; White's is what the bar wants.
const toWhite = (fen, cp, mate) => {
  const sign = fen.split(' ')[1] === 'b' ? -1 : 1;
  return {
    cpWhite: typeof cp === 'number' ? cp * sign : undefined,
    mateIn: typeof mate === 'number' ? mate * sign : undefined,
  };
};

const parseInfo = (line) => {
  const cpM = /\bscore cp (-?\d+)/.exec(line);
  const mateM = /\bscore mate (-?\d+)/.exec(line);
  if (!cpM && !mateM) return null;
  const pvM = /\bpv (\S+)/.exec(line);
  return {
    cp: cpM ? Number(cpM[1]) : undefined,
    mate: mateM ? Number(mateM[1]) : undefined,
    bestUci: pvM ? pvM[1] : undefined,
  };
};

const onEngineLine = (e) => {
  if (!current) return;
  const line = typeof e.data === 'string' ? e.data : e.data?.data ?? '';

  if (line.startsWith('info ')) {
    const info = parseInfo(line);
    if (!info) return;
    current.cp = info.cp;
    current.mate = info.mate;
    if (info.bestUci) current.bestUci = info.bestUci;
    return;
  }

  if (line.startsWith('bestmove')) {
    const bm = line.split(/\s+/)[1];
    const bestUci = bm && bm !== '(none)' ? bm : current.bestUci;
    const { cpWhite, mateIn } = toWhite(current.fen, current.cp, current.mate);
    const done = current;
    current = null;
    done.resolve({ cpWhite, mateIn, bestUci });
    settle?.();
    settle = null;
  }
};

const evaluate = async ({ fen, depth }) => {
  spawn();
  await ready;

  // A stop still produces a bestmove; wait for it before loading the next
  // position, or the old result gets misread as this search's answer.
  if (settle) {
    const done = settle;
    worker.postMessage('stop');
    await done;
  }

  gen += 1;
  const myGen = gen;
  const finished = new Promise((r) => { settle = r; });

  current = { fen, resolve: (v) => { if (myGen === gen) resolve(v); }, cp: 0 };
  worker.postMessage('ucinewgame');
  worker.postMessage(`position fen ${fen}`);
  worker.postMessage(`go depth ${depth}`);
  // The search is cut off rather than left running; partial depth still answers.
  setTimeout(() => {
    if (current && myGen === gen) worker.postMessage('stop');
  }, 8000);

  await finished;
};

chrome.runtime.onMessage.addListener((msg, _sender, respond) => {
  if (msg?.type !== 'eval-internal') return;
  evaluate(msg)
    .then(respond)
    .catch((err) => respond({ error: 'no-engine', detail: String(err) }));
  return true;
});

spawn();
