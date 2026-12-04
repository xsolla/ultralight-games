// ============================================================================
// melody.js — the music of a cave: which notes its crystals sing and in what order. No sound is made here
// (synth.js does that); this file is only the choice of notes.
//
// A tune is { mode, low, tonic, notes, order }:
//   low     pitch of the left end of the strip; its right end is low + MELODY.RANGE
//   tonic   the key note
//   notes   one pitch per crystal, lowest first: notes[rank] is the voice of the crystal of that rank
//   order   the melody: ranks in the order they sound, every crystal once
// Pitches are MIDI note numbers (69 = 440 Hz, one unit = a semitone).
//
// Why it sounds well: the notes come from a five-note scale with no harsh neighbours, so any of them fit
// together in any order, also while the last ones are still ringing in the cave's echo. Among the possible
// orders the generator prefers small moves over jumps, avoids plain runs up or down the scale, and likes
// to end on the key note, which is what makes a handful of notes sound finished.
//
// What the player needs: the notes are at least MELODY.MIN_GAP apart and stay clear of the ends of the
// strip. The strip's own pitch (low) is drawn anew for every cave, so no place on it means the same note
// twice.
//
//   Melody.make(n, rnd)        a tune for n crystals
//   Melody.hz(midi)            pitch -> frequency
//   Melody.midiAt(tune, u)     place on the strip (0..1) -> pitch
//   Melody.uOf(tune, midi)     pitch -> place on the strip
// ============================================================================

const Melody = {
  hz: midi => 440 * Math.pow(2, (midi - 69) / 12),
  midiAt: (tune, u) => tune.low + u * CONFIG.MELODY.RANGE,
  uOf: (tune, midi) => (midi - tune.low) / CONFIG.MELODY.RANGE,

  make(n, rnd) {
    const M = CONFIG.MELODY;
    // not every scale holds n notes far enough apart in every key: such a draw is simply made again
    for (let attempt = 0; attempt < 40; attempt++) {
      const mode = Melody.mode(rnd), low = Util.lerp(M.LOW[0], M.LOW[1], rnd());
      const lo = low + M.EDGE, hi = low + M.RANGE - M.EDGE, tonic = Math.ceil(lo + rnd() * M.TONIC_ROOM), pool = [];
      for (let octave = -1; octave <= 1; octave++) for (const step of M.MODES[mode].steps) {
        const midi = tonic + octave * 12 + step;
        if (midi >= lo && midi <= hi) pool.push(midi);
      }
      const notes = Melody.choose(pool, n, tonic, rnd);
      if (notes) return { mode, low, tonic, notes, order: Melody.order(notes, tonic, rnd) };
    }
    // with the scales as configured this is never reached; an even ladder keeps the game alive if it is
    const low = M.LOW[0], notes = Array.from({ length: n }, (_, i) => Math.ceil(low + M.EDGE) + i * M.MIN_GAP);
    return { mode: 'ladder', low, tonic: notes[0], notes, order: notes.map((_, i) => i) };
  },

  mode(rnd) {
    const modes = Object.entries(CONFIG.MELODY.MODES);
    let pick = rnd() * modes.reduce((sum, [, m]) => sum + m.weight, 0);
    for (const [name, m] of modes) if ((pick -= m.weight) < 0) return name;
    return modes[0][0];
  },

  // n of the pool's notes, the key note among them, none too close to another; of the sets that qualify,
  // a wide one. Returns them lowest first, or null if there is no such set.
  choose(pool, n, tonic, rnd) {
    const M = CONFIG.MELODY;
    let best = null, bestScore = -1;
    for (let k = 0; k < M.PICKS; k++) {
      const pick = Util.shuffle(pool.slice(), rnd).slice(0, n).sort((a, b) => a - b);
      if (pick.length < n || !pick.includes(tonic) || pick.some((midi, i) => i && midi - pick[i - 1] < M.MIN_GAP)) continue;
      const score = pick[n - 1] - pick[0] + rnd() * M.SPREAD_NOISE;
      if (score > bestScore) { bestScore = score; best = pick; }
    }
    return best;
  },

  // The best of many random orders (MELODY.ORDER says what "best" means)
  order(notes, tonic, rnd) {
    const M = CONFIG.MELODY, O = M.ORDER, n = notes.length;
    let best = null, bestScore = -Infinity;
    for (let k = 0; k < M.PICKS; k++) {
      const order = Util.shuffle(notes.map((_, i) => i), rnd);
      let score = rnd() * O.NOISE, ups = 0;
      for (let i = 1; i < n; i++) {
        const move = notes[order[i]] - notes[order[i - 1]], size = Math.abs(move);
        if (move > 0) ups++;
        score += size <= O.STEP ? O.STEP_GAIN : size > O.LEAP ? -O.LEAP_COST : 0;
      }
      if (ups === 0 || ups === n - 1) score -= O.RUN_COST;
      const end = ((notes[order[n - 1]] - tonic) % 12 + 12) % 12;
      score += end === 0 ? O.END_TONIC : end === 7 ? O.END_FIFTH : 0;
      if (score > bestScore) { bestScore = score; best = order; }
    }
    return best;
  },
};
