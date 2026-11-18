// Service worker: keeps one offscreen document alive to host the engine and
// relays eval requests from the content script to it.
const OFFSCREEN_URL = 'src/offscreen.html';

let creating = null;

const ensureOffscreen = async () => {
  const has = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)],
  });
  if (has.length) return;
  if (creating) { await creating; return; }
  creating = chrome.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons: ['WORKERS'],
    justification: 'Runs the Stockfish WASM worker so page CSP cannot block it.',
  }).finally(() => { creating = null; });
  await creating;
};

chrome.runtime.onMessage.addListener((msg, _sender, respond) => {
  if (msg?.type !== 'eval') return;

  (async () => {
    try {
      await ensureOffscreen();
      const res = await chrome.runtime.sendMessage({
        type: 'eval-internal',
        fen: msg.fen,
        depth: msg.depth ?? 18,
      });
      respond(res || { error: 'no-engine' });
    } catch (err) {
      respond({ error: 'relay-failed', detail: String(err) });
    }
  })();

  return true; // async respond
});
