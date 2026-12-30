/* Rogue Dice Caves — cards, dice and icons as page elements (GDD 10.5).
 * Symbols are drawn in code. The colour of a card is its rarity; the small icon is its type:
 * a red sword, a blue shield or a yellow spark.
 *
 *   RDC.CardFace.card(id, 'deck' | 'slot' | 'enemy' | 'big')   an element
 *   RDC.CardFace.die(value, 'player' | 'enemy')                an element
 *   RDC.CardFace.icon('sword')                                 svg text */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  // 24 × 24 line drawings; a path starting with ! is filled.
  const G = {
    sword: ['M19 3l2 2L10 16l-2-2z', 'M6 12l6 6', 'M8 16l-4 5'], dagger: ['M18 4L9 13l2 2 9-9z', 'M7 12l5 5', 'M8.5 15.500L4 20'],
    stone: ['!M7 9l5-4 6 3 1 7-5 4-7-2-2-4z', 'M2 6l3 1M2 11l2 .5M3 16l2-.5'], hammer: ['!M5 5l8-2 3 5-8 3z', 'M11 9l7 12'],
    fist: ['M4 12h12', 'M12 7l6 5-6 5z'], lance: ['M3 21L16 8', '!M21 3l-2 8-6-6z'], sweep: ['M3 16C6 6 16 3 21 6', 'M5 20C9 11 16 8 21 10', '!M21 6l-1 4-3-3z'],
    fangs: ['!M5 4l4 0-1 13z', '!M15 4l4 0-2 13z', 'M3 4h18'], axe: ['M7 21L16 5', '!M14 3c5 0 7 4 6 9-3-1-6-3-8-6z'],
    slide: ['!M3 8l4-3 3 4-4 3z', '!M10 13l5-2 2 5-5 2z', '!M16 5l3-1 1 3-3 1z', 'M4 15l3 5M10 20l4 1'], mountain: ['M2 20L10 5l4 7 2-3 6 11z', '!M10 12l2.500 3-2.500 4-2.500-4z'],
    shield: ['M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z'], brace: ['M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z', 'M12 7v9M8 11h8'],
    low: ['M4 9l8-2 8 2v4c-1 4-5 7-8 8-3-1-7-4-8-8z', 'M8 3l4 2 4-2'], tower: ['M6 21V7h12v14z', 'M6 7V3h3v2h2V3h2v2h2V3h3v4', 'M10 21v-5h4v5'],
    spikes: ['M12 6l5 2v4c0 4-3 6-5 7-2-1-5-3-5-7V8z', 'M12 1v3M2 6l3 2M22 6l-3 2M2 15l3-1M22 15l-3-1M12 23v-2'], mail: ['M4 6h16M4 11h16M4 16h16', 'M8 6v5M16 6v5M12 11v5M8 16v4M16 16v4'],
    mirror: ['M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z', 'M8 14l7-7M11 16l5-5'], bastion: ['M3 21V9l4-3 5-3 5 3 4 3v12z', '!M12 8l2 4-2 4-2-4z'],
    sun: ['M12 8a4 4 0 100 8 4 4 0 000-8z', 'M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2'],
    up: ['M12 20V6', 'M6 11l6-6 6 6'], weight: ['M6 20l2-11h8l2 11z', 'M10 9a2 2 0 114 0'], foot: ['M7 4v9l-3 4v3h13v-3l-5-2V4z'],
    shards: ['!M12 2l2 6-2 3-2-3z', '!M4 12l5-1 1 3-4 3z', '!M20 12l-5-1-1 3 4 3z', '!M12 15l2 3-2 4-2-4z'], buckler: ['M12 4a8 8 0 100 16 8 8 0 000-16z', '!M12 10a2 2 0 100 4 2 2 0 000-4z'],
    pebble: ['!M8 11l5-3 4 3-1 5-6 1-3-3z', 'M3 8l3 1.500M3 13h3'], even: ['M4 4h16v16H4z', '!M9 9m-1.700 0a1.700 1.700 0 103.400 0 1.700 1.700 0 10-3.400 0', '!M15 15m-1.700 0a1.700 1.700 0 103.400 0 1.700 1.700 0 10-3.400 0'],
    odd: ['M4 4h16v16H4z', '!M12 12m-2 0a2 2 0 104 0 2 2 0 10-4 0'], six: ['M4 4h16v16H4z', 'M9 8h.01M9 12h.01M9 16h.01M15 8h.01M15 12h.01M15 16h.01'],
    leaf: ['M5 19C4 9 10 4 20 4c0 10-5 16-15 15z', 'M5 19l8-8'], again: ['M19 12a7 7 0 11-2-5', '!M20 3v6h-6z'], pair: ['M3 8h9v9H3z', 'M12 5h9v9h-6'],
    dust: ['M4 15c3-5 5 2 8-3s5 2 8-3', 'M4 20c3-5 5 2 8-3s5 2 8-3', 'M8 6h.01M13 4h.01M17 7h.01'], nudge: ['M4 11h9v9H4z', 'M15 9l3-4 3 4M18 5v9'], grip: ['M8 21v-6l-3-4 2-1 2 2V5h2v6V4h2v7V5h2v7V7h2v8l-2 6z'],
    echo: ['!M12 10a2 2 0 100 4 2 2 0 000-4z', 'M7 7a7 7 0 000 10M17 7a7 7 0 010 10M4 4a11 11 0 000 16M20 4a11 11 0 010 16'], knife: ['M20 4L10 14l-2-2z', 'M8 12l-4 7 7-4'],
    stairs: ['M3 20h5v-5h5v-5h5V5h3'], tide: ['M3 9c3-4 6 4 9 0s6 4 9 0', 'M3 15c3-4 6 4 9 0s6 4 9 0'], flip: ['M7 10h10v10H7z', 'M5 7a8 8 0 0114-1', '!M20 2v5h-5z'],
    drill: ['M3 21l7-7', '!M21 3l-4 11-7-7z', 'M13 17l2 2M7 9L5 7'], cut: ['M4 20L20 4', 'M12 4l1 3M20 12l-3-1', '!M12 9l3 3-3 3-3-3z'], crown: ['M3 18l-1-10 6 4 4-8 4 8 6-4-1 10z'],
    bolt: ['!M13 2L5 14h6l-2 8 9-13h-6z'], flask: ['M9 3h6M10 3v6l-5 9c-1 2 0 3 2 3h10c2 0 3-1 2-3l-5-9V3', 'M8 15h8'], oath: ['M12 21C5 16 3 12 3 9a4.500 4.500 0 019-1 4.500 4.500 0 019 1c0 3-2 7-9 12z'],
    crystal: ['M12 2l5 7-5 13L7 9z', 'M7 9h10M12 2v20'], star: ['!M12 2l3 7 7 .5-5.500 4.500 2 7L12 17l-6.500 4 2-7L2 9.500 9 9z'], heart: ['!M12 21C5 16 3 12 3 9a4.500 4.500 0 019-1 4.500 4.500 0 019 1c0 3-2 7-9 12z'],
    skull: ['M5 11a7 7 0 1114 0v4l-3 1v4H8v-4l-3-1z', 'M9 11h.01M15 11h.01'], dice: ['M4 8l8-4 8 4v8l-8 4-8-4z', 'M4 8l8 4 8-4M12 12v8'], cards: ['M4 7l9-3 4 13-9 3z', 'M15 5h5v13h-2'], cog: ['M12 8a4 4 0 100 8 4 4 0 000-8z', 'M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3'],
  };
  const SYMBOL = {
    A01: 'stone', A02: 'dagger', A03: 'hammer', A04: 'fist', A05: 'lance', A06: 'sweep', A07: 'fangs', A08: 'axe', A09: 'slide', A10: 'mountain',
    D01: 'shield', D02: 'brace', D03: 'spikes', D04: 'low', D05: 'tower', D06: 'spikes', D07: 'mail', D08: 'mirror', D09: 'bastion', D10: 'sun',
    M01: 'up', M02: 'weight', M03: 'foot', M04: 'shards', M05: 'buckler', M06: 'pebble', M07: 'even', M08: 'odd', M09: 'leaf', M10: 'six', M11: 'again', M12: 'pair', M13: 'dust', M14: 'slide', M15: 'nudge', M16: 'grip',
    M17: 'echo', M18: 'up', M19: 'shards', M20: 'shield', M21: 'knife', M22: 'pair', M23: 'stairs', M24: 'leaf', M25: 'tide', M26: 'tide', M27: 'flip', M28: 'drill',
    M29: 'echo', M30: 'cut', M31: 'crown', M32: 'mail', M33: 'bolt', M34: 'flask', M35: 'oath', M36: 'again', M37: 'crystal', M38: 'dice', M39: 'heart', M40: 'star',
  };
  const TYPE_ICON = { attack: 'sword', defense: 'shield', modifier: 'star' };

  function icon(name) {
    return '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (G[name] || G.star).map(p => (p[0] === '!' ? '<path d="' + p.slice(1) + '" fill="currentColor"/>' : '<path d="' + p + '"/>')).join('') + '</svg>';
  }
  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }

  function card(id, size) {
    const c = RDC.CARDS[id], [name, text, short] = RDC.TEXT.cards[id];
    const e = el(size === 'deck' ? 'button' : 'div', 'card ' + size + ' ' + c.type + ' ' + c.rarity);
    if (size === 'deck') e.type = 'button';
    e.dataset.card = id;
    e.title = name + ': ' + text;
    e.setAttribute('aria-label', name + '. ' + RDC.t('type.' + c.type) + '. ' + text);
    const long = (s, n) => (s.length >= n ? ' long' : '');   // smaller letters, so that it fits
    const body = size === 'deck' ? '<b class="short' + long(short, 12) + '">' + short + '</b><span class="name">' + name + '</span>'
      : size === 'enemy' ? '<span class="name">' + name + '</span><b class="short">' + short + '</b>'
      : '<span class="name">' + name + '</span><span class="text' + long(text, 70) + '">' + text.replace(/((\d × )?D6( \/ \d)?)/g, '<b>$1</b>') + '</span>';
    e.innerHTML = '<span class="sym">' + icon(SYMBOL[id]) + '</span><span class="type">' + icon(TYPE_ICON[c.type]) + '</span>' + body +
      (size === 'big' ? '<span class="foot">' + RDC.t('type.' + c.type) + ' · ' + RDC.t('rarity.' + c.rarity) + '</span>' : '');
    return e;
  }

  const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  function die(v, side) {
    const e = el('span', 'die ' + side);
    e.setAttribute('aria-label', String(v));
    let h = '';
    for (let i = 0; i < 9; i++) h += PIPS[v].includes(i) ? '<i></i>' : '<u></u>';
    e.innerHTML = h;
    return e;
  }

  RDC.CardFace = { card, die, icon, el, TYPE_ICON };
})(typeof window !== 'undefined' ? window : globalThis);
