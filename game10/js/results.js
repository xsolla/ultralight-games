// ============================================================================
// results.js — best results: storage only. It draws nothing (title.js does).
//
// Per difficulty (CONFIG.DIFFICULTY.ORDER): the deepest cave reached. The last difficulty chosen on the
// title screen is kept here too.
//
// One localStorage key (CONFIG.RESULTS.KEY; the portal's games share an origin), and every access is in a
// try: in private mode the table lives until the page closes and nothing throws.
// ============================================================================

const Results = {
  data: { last: null, levels: {} },
  persists: true,

  init() {
    let raw = null, parsed = null;
    try { raw = localStorage.getItem(CONFIG.RESULTS.KEY); } catch (e) { Results.persists = false; }
    try { parsed = raw ? JSON.parse(raw) : null; } catch (e) { parsed = null; }      // corrupted: start clean
    Results.data = Results.sanitise(parsed);
  },

  write() {
    if (!Results.persists) return;
    try { localStorage.setItem(CONFIG.RESULTS.KEY, JSON.stringify(Results.data)); } catch (e) { Results.persists = false; }
  },

  // The player has reached cave number `cave` on `level`. Returns true if that is a new record.
  reach(level, cave) {
    const d = Results.data.levels[level];
    if (!d || cave <= d.best) return false;
    d.best = cave;
    Results.write();
    return true;
  },

  best(level) { const d = Results.data.levels[level]; return d ? d.best : 0; },

  setLast(level) { Results.data.last = level; Results.write(); },

  // Whatever came out of storage is brought to a safe shape: anyone could have edited it
  sanitise(raw) {
    const D = CONFIG.DIFFICULTY, src = raw && typeof raw === 'object' ? raw : {};
    const levels = src.levels && typeof src.levels === 'object' ? src.levels : {};
    const out = { last: D.ORDER.includes(src.last) ? src.last : D.DEFAULT, levels: {} };
    for (const level of D.ORDER) {
      const best = levels[level] && levels[level].best;
      out.levels[level] = { best: typeof best === 'number' && isFinite(best) && best > 0 ? Math.floor(best) : 0 };
    }
    return out;
  },
};
