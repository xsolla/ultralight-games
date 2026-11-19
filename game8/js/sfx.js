// ============================================================================
// sfx.js — звуковые эффекты (CONFIG.SFX). Каждый звук это список вариантов-файлов, при проигрывании берётся
// случайный (не тот же, что в прошлый раз). Звуки зовут сами модули в момент события: Sfx.play('crash').
//
// Как и музыка (music.js), только обычные <audio>, без fetch и Web Audio, чтобы работало и как file://.
// Чтобы одинаковые звуки могли накладываться, у файла до SFX.POOL копий: первая создаётся сразу (предзагрузка),
// остальные по мере надобности.
//
// Звучит, если кнопка звука в "on" или "musicoff" (chrome.js), вкладка видна и игрок уже нажимал на странице.
// Звуки интерфейса (наведение и нажатие на любую кнопку, кристаллы над названием) ловятся здесь же, делегированием
// с document, так что новым кнопкам ничего добавлять не надо.
//
//   Sfx.init()        предзагрузка, первый жест, звуки кнопок
//   Sfx.play(name)    проиграть звук CONFIG.SFX.SOUNDS[name]
// ============================================================================

const Sfx = {
  pool: {},          // имя файла -> [Audio, ...]
  last: {},          // имя звука -> { file, at }: прошлый вариант и время (performance.now, мс)
  unlocked: false,   // игрок уже нажимал на странице: браузер разрешает звук

  init() {
    const S = CONFIG.SFX;
    for (const s of Object.values(S.SOUNDS)) for (const f of s.files) Sfx.copy(f);   // по одной копии сразу
    const unlock = () => { Sfx.unlocked = true; };
    for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, unlock, true);

    // Кнопки интерфейса: наведение мышью (не пальцем) и нажатие. Фаза перехвата: chrome.js гасит всплытие.
    const ui = e => e.target.closest && e.target.closest('button, #title-gems canvas');
    document.addEventListener('pointerover', e => {
      const el = ui(e);
      if (el && e.pointerType === 'mouse' && !el.contains(e.relatedTarget) && !el.disabled) Sfx.play('uiHover');
    }, true);
    document.addEventListener('click', e => { if (ui(e)) Sfx.play('uiClick'); }, true);
  },

  // Новая копия файла в пуле
  copy(file) {
    const a = new Audio();
    a.preload = 'auto';
    a.src = encodeURI(CONFIG.SFX.DIR + file);
    (Sfx.pool[file] = Sfx.pool[file] || []).push(a);
    return a;
  },

  // Свободная копия файла: та, что не играет; все заняты: новая, пока пул не полон, иначе самая старая с начала
  free(file) {
    const list = Sfx.pool[file] || [];
    return list.find(a => a.paused || a.ended) || (list.length < CONFIG.SFX.POOL ? Sfx.copy(file) : list[0]);
  },

  audible: () => Sfx.unlocked && Chrome.sound !== 'off' && !document.hidden,

  play(name) {
    const S = CONFIG.SFX, s = S.SOUNDS[name];
    if (!s || !Sfx.audible()) return;
    const now = performance.now(), prev = Sfx.last[name];
    if (prev && s.gap && now - prev.at < s.gap * 1000) return;
    const choices = s.files.length > 1 && prev ? s.files.filter(f => f !== prev.file) : s.files;
    const file = choices[Math.random() * choices.length | 0];
    Sfx.last[name] = { file, at: now };
    const a = Sfx.free(file);
    a.volume = Util.clamp(S.VOLUME * (s.vol == null ? 1 : s.vol), 0, 1);
    a.currentTime = 0;
    const p = a.play(); if (p && p.catch) p.catch(() => {});
  },
};
