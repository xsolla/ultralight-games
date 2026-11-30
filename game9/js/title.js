// ============================================================================
// title.js — the title screen: the name, a segmented difficulty control, Play, and the best result on the
// chosen difficulty. It is a DOM layer over the live scene: the canyon keeps flying behind it on autopilot
// (Game mode 'title').
//
// The difficulty is one control with three cells rather than three buttons, because the cells are
// mutually exclusive choices and Play is the action. The last choice is remembered (results.js).
//
//   Title.init() / show() / hide()
// ============================================================================

const Title = {
  el: null, level: null, cells: {},

  TEXT: {
    helpMouse: 'Move the pointer to steer  ·  When the boost gauge is full, hold the mouse button or Space  ·  P to pause',
    helpTouch: 'Drag to steer  ·  When the boost gauge is full, hold BOOST',
    noBest: 'No runs yet on this difficulty',
  },

  init() {
    const D = CONFIG.DIFFICULTY, box = document.getElementById('title-levels');
    Title.el = document.getElementById('title');
    for (const level of D.ORDER) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'level level-' + level; b.textContent = D[level].label;
      b.setAttribute('role', 'radio');
      b.addEventListener('click', () => Title.select(level));
      box.appendChild(b);
      Title.cells[level] = b;
    }
    document.getElementById('title-play').addEventListener('click', () => Game.start(Title.level));
    Title.select(Results.data.last || D.DEFAULT, true);
  },

  select(level, quiet) {
    Title.level = level;
    for (const [id, b] of Object.entries(Title.cells)) { b.classList.toggle('on', id === level); b.setAttribute('aria-checked', id === level); }
    document.getElementById('title-level-note').textContent = CONFIG.DIFFICULTY[level].note;
    if (!quiet) Results.setLast(level);
    Title.refresh();
  },

  refresh() {
    const best = Results.best(Title.level), el = document.getElementById('title-best');
    el.innerHTML = best
      ? `<span>Best</span><b>${Util.fmt(best.score)}</b><span>${Util.fmt(best.dist)} m</span>`
      : `<span>${Title.TEXT.noBest}</span>`;
    document.getElementById('title-help').textContent = Input.touch ? Title.TEXT.helpTouch : Title.TEXT.helpMouse;
  },

  show() { Title.refresh(); Title.el.classList.add('show'); },
  hide() { Title.el.classList.remove('show'); },
  shown: () => Title.el.classList.contains('show'),
};
