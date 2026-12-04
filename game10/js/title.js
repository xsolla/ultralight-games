// ============================================================================
// title.js — the title screen: the name, a segmented difficulty control, the "Play with voice" switch,
// Play and the best result on the chosen difficulty. It is a DOM layer over the live scene: the cave stays
// behind it and plays its melody to itself (Game mode 'title').
//
// The difficulty is one control with three cells rather than three buttons, because the cells are
// mutually exclusive choices and Play is the action. The last choice is remembered (results.js).
//
// "Play with voice" is a switch. Switching it on asks for the microphone (mic.js); while the microphone is
// listened to, the switch shows what it hears, so the player can try it before a run. The line under it
// says where things stand: listening, refused, no microphone. The choice is remembered; after a reload the
// microphone is asked for again only when Play is pressed.
//
//   Title.init() / show() / hide()
//   Title.drawVoice()          the switch follows the microphone's state (mic.js calls it)
//   Title.update()             the switch shows what the microphone hears
// ============================================================================

const Title = {
  el: null, level: null, cells: {},
  voice: null,       // the switch
  loud: 0, heard: false,     // what it last showed of the microphone

  TEXT: {
    help: 'Tap the cave to hear its melody. Sing it back on the strip: hold each note, then slide to the next without letting go. A lost melody costs one of your notes.',
    helpVoice: 'Tap the cave to hear its melody. Sing it back, in any octave: hold each note, then glide to the next without stopping. A lost melody costs one of your notes.',
    noBest: 'No caves opened yet on this difficulty',
    // under the switch, by the microphone's state (Mic.state). 'wait': switched on in an earlier visit and
    // not asked for yet.
    voice: {
      off: 'Sing the notes into the microphone instead of sliding a finger.',
      wait: 'The microphone will be asked for when you press Play.',
      asking: 'Waiting for the microphone…',
      live: 'Listening. Sing a note to try it: any octave will do.\nHeadphones work best.',
      refused: 'The microphone was not allowed. Check this page\'s permissions in the browser.',
      failed: 'No microphone answered.',
      none: 'This browser gives the page no microphone.',
    },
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
    Title.voice = document.getElementById('title-voice');
    document.getElementById('title-voice-icon').innerHTML = Chrome.svg(Chrome.ICONS.mic);
    Title.voice.addEventListener('click', () => Mic.set(!Mic.wanted));
    document.getElementById('title-play').addEventListener('click', () => Game.start(Title.level));
    Title.select(Results.data.last || D.DEFAULT, true);
    Title.drawVoice();
  },

  select(level, quiet) {
    Title.level = level;
    for (const [id, b] of Object.entries(Title.cells)) { b.classList.toggle('on', id === level); b.setAttribute('aria-checked', id === level); }
    document.getElementById('title-level-note').textContent = CONFIG.DIFFICULTY[level].note;
    if (!quiet) Results.setLast(level);
    Title.refresh();
  },

  refresh() {
    const best = Results.best(Title.level);
    document.getElementById('title-best').innerHTML = best
      ? `<span>Deepest cave</span><b>${Util.fmt(best)}</b>`
      : `<span>${Title.TEXT.noBest}</span>`;
  },

  drawVoice() {
    const b = Title.voice;
    if (!b) return;                                  // the title screen is not built yet
    const on = Mic.wanted, state = Mic.state === 'off' && on ? 'wait' : Mic.state;
    b.classList.toggle('on', on);
    b.classList.toggle('live', Mic.live);
    b.classList.toggle('asking', Mic.state === 'asking');
    b.classList.remove('heard');
    b.style.setProperty('--level', 0);
    Title.loud = 0; Title.heard = false;
    b.setAttribute('aria-checked', on);
    b.disabled = Mic.state === 'none';
    document.getElementById('title-voice-note').textContent = Title.TEXT.voice[state];
    document.getElementById('title-help').textContent = on ? Title.TEXT.helpVoice : Title.TEXT.help;
  },

  // A ring around the microphone swells with the loudness; it turns gold while a note is heard
  update() {
    if (!Mic.live || !Title.shown()) return;
    const loud = Math.round(Mic.level * 25) / 25;
    if (loud !== Title.loud) { Title.voice.style.setProperty('--level', loud); Title.loud = loud; }
    if (Mic.on !== Title.heard) { Title.voice.classList.toggle('heard', Mic.on); Title.heard = Mic.on; }
  },

  show() { Title.refresh(); Title.el.classList.add('show'); },
  hide() { Title.el.classList.remove('show'); },
  shown: () => Title.el.classList.contains('show'),
};
