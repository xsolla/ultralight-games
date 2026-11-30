// ============================================================================
// results.js — best results: storage and the ranking rule. It draws nothing (hud.js and title.js do) and
// does not know how a run ended: it is handed a result and answers which place it took.
//
// Per difficulty (CONFIG.DIFFICULTY.ORDER): runs played and the best CONFIG.RESULTS.KEPT runs
// { score, dist, rings, mult, stage, date }, higher score first; a tie does not displace the older run.
// The last difficulty chosen on the title screen is kept here too.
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

  // A finished run on `level`. Returns its place among the best (0 is first) or -1.
  record(level, row) {
    const d = Results.data.levels[level];
    if (!d) return -1;
    d.played++;
    const entry = Object.assign({ date: Date.now() }, row);
    let i = 0;
    while (i < d.best.length && d.best[i].score >= entry.score) i++;
    let place = -1;
    if (i < CONFIG.RESULTS.KEPT && entry.score > 0) {
      d.best.splice(i, 0, entry);
      d.best.length = Math.min(d.best.length, CONFIG.RESULTS.KEPT);
      place = i;
    }
    Results.write();
    return place;
  },

  best(level) { const d = Results.data.levels[level]; return d && d.best[0] || null; },

  setLast(level) { Results.data.last = level; Results.write(); },

  // Whatever came out of storage is brought to a safe shape: anyone could have edited it
  sanitise(raw) {
    const D = CONFIG.DIFFICULTY, num = (v, min) => (typeof v === 'number' && isFinite(v) && v >= min) ? Math.floor(v) : null;
    const src = raw && typeof raw === 'object' ? raw : {}, levels = src.levels && typeof src.levels === 'object' ? src.levels : {};
    const out = { last: D.ORDER.includes(src.last) ? src.last : D.DEFAULT, levels: {} };
    for (const level of D.ORDER) {
      const d = levels[level] && typeof levels[level] === 'object' ? levels[level] : {};
      const best = (Array.isArray(d.best) ? d.best : [])
        .map(r => r && { score: num(r.score, 1), dist: num(r.dist, 0), rings: num(r.rings, 0) || 0, mult: num(r.mult, 1) || 1, stage: num(r.stage, 1) || 1, date: num(r.date, 0) || 0 })
        .filter(r => r && r.score !== null && r.dist !== null)
        .sort((a, b) => b.score - a.score)
        .slice(0, CONFIG.RESULTS.KEPT);
      out.levels[level] = { played: Math.max(num(d.played, 0) || 0, best.length), best };
    }
    return out;
  },
};
