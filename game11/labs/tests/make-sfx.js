// Makes sounds from noise and tones that no other game has: the stone door, and the cards that shine and fly away.
// Windows only: its own MP3 encoder writes the files.
// node labs/tests/make-sfx.js [again]      again: overwrite files that are already there
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const RATE = 44100, out = path.join(__dirname, '../../assets/sfx');
let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const noise = () => rnd() * 2 - 1;
const smooth = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const track = (sec) => new Float64Array(Math.round(sec * RATE));

// Band-pass filter; f may change with time.
function band(x, f, q) {
  const y = new Float64Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const w = 2 * Math.PI * (typeof f === 'function' ? f(i / RATE) : f) / RATE, a = Math.sin(w) / (2 * q), n = 1 + a;
    y[i] = (a * x[i] - a * x2 + 2 * Math.cos(w) * y1 - (1 - a) * y2) / n;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = y[i];
  }
  return y;
}
const hiss = (sec) => track(sec).map(noise);
function add(to, from, at, k) { const s = Math.round(at * RATE); for (let i = 0; i < from.length && s + i < to.length; i++) to[s + i] += from[i] * k; }
// Something hard is struck: tones that die away and a short burst of noise.
function strike(tones, sec, burst) {
  const y = track(sec), h = band(hiss(sec), burst, 1.2);
  for (let i = 0; i < y.length; i++) { const t = i / RATE; y[i] = h[i] * 2 * Math.exp(-t * 90); for (const [f, k, d] of tones) y[i] += k * Math.sin(2 * Math.PI * f * t) * Math.exp(-t * d); }
  return y;
}
// A heavy thud: a low tone that falls.
function thud(f, sec) {
  const y = track(sec), h = band(hiss(sec), 220, 0.8);
  let p = 0;
  for (let i = 0; i < y.length; i++) { const t = i / RATE; p += 2 * Math.PI * f * (0.6 + 0.6 * Math.exp(-t * 14)) / RATE; y[i] = Math.sin(p) * Math.exp(-t * 7) * Math.min(1, t * 400) + h[i] * 2.2 * Math.exp(-t * 16); }
  return y;
}
// The cave answers: a few late, dull copies.
function echo(y, k) { const dull = band(y, 420, 0.5); for (const [at, v] of [[0.09, 0.5], [0.17, 0.35], [0.29, 0.25], [0.43, 0.15]]) add(y, dull, at, v * k); return y; }

// The key slides in, then the bolt gives way 0.37 s later.
function unlock() {
  const y = track(0.95);
  for (let i = 0; i < 4; i++) add(y, strike([[2900 + i * 310, 0.4, 70], [4700, 0.2, 90]], 0.12, 5000), i * 0.035, 0.22);
  add(y, strike([[1750, 0.5, 40], [2630, 0.35, 45], [3900, 0.2, 60]], 0.3, 3200), 0.3, 0.35);
  add(y, strike([[190, 1, 26], [410, 0.6, 30], [1240, 0.35, 28], [2050, 0.2, 34]], 0.4, 900), 0.37, 0.9);
  return echo(y, 0.6);
}

// Stone drags over stone as fast as the leaves move, then both stop with a thud at 1.6 s.
function open() {
  const y = track(2.7), n = hiss(2.7), move = (t) => smooth(0, 0.25, t) * (1 - smooth(1.45, 1.62, t)) * (0.55 + 0.45 * smooth(0.2, 1.2, t));
  const low = band(n, t => 130 + 60 * smooth(0, 1.4, t), 1.1), grit = band(n, t => 520 + 380 * smooth(0, 1.4, t), 0.9), high = band(n, 2300, 0.8);
  // Grinding is a row of small slips, not an even hiss.
  let grab = 0, next = 0;
  for (let i = 0; i < y.length; i++) {
    const t = i / RATE;
    if (t >= next) { grab = 0.5 + rnd() * 0.9; next = t + (0.018 + rnd() * 0.05) / (0.5 + move(t)); }
    grab *= 1 - 14 / RATE;
    const m = move(t);
    y[i] = m * (low[i] * 5 * (0.7 + 0.3 * grab) + grit[i] * 2.6 * grab + high[i] * 0.35 * grab * grab);
  }
  add(y, thud(62, 0.5), 0, 0.5);
  add(y, thud(48, 0.8), 1.58, 1.1);
  add(y, thud(70, 0.4), 1.64, 0.5);
  for (let i = 0; i < 9; i++) add(y, strike([[700 + rnd() * 1500, 0.5, 80]], 0.08, 1800), 1.7 + rnd() * 0.6, 0.05 + rnd() * 0.08);   // grains fall
  return echo(y, 0.8);
}

// Three cards light up one after another: soft bells, each a little higher.
function shine() {
  const y = track(1.1);
  [1318, 1568, 1976].forEach((f, i) => {
    const b = track(0.85);
    for (let j = 0; j < b.length; j++) { const t = j / RATE; b[j] = Math.min(1, t * 120) * (Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 6) + 0.35 * Math.sin(2 * Math.PI * f * 2.01 * t) * Math.exp(-t * 9) + 0.12 * Math.sin(2 * Math.PI * f * 3.98 * t) * Math.exp(-t * 16)); }
    add(y, b, 0.01 + i * 0.12, 0.5);
  });
  add(y, band(hiss(0.5), t => 4000 + 5000 * t, 2).map((v, i) => v * Math.sin(Math.PI * Math.min(1, i / RATE / 0.5))), 0, 0.35);
  return y;
}

// A gust that turns faster and higher until it has swallowed the cards, 1.45 s after the start, and a soft puff.
function wind() {
  const y = track(2), n = hiss(2), up = (t) => smooth(0.1, 1.42, t), turn = (t) => 0.72 + 0.28 * Math.sin(2 * Math.PI * (1.2 * t + 1.5 * t * t));
  const low = band(n, t => 210 + 260 * up(t) * turn(t), 1.1), mid = band(n, t => 480 + 1100 * up(t) * turn(t), 2.2), high = band(n, t => 1700 + 2600 * up(t) * turn(t), 2.5);
  for (let i = 0; i < y.length; i++) {
    const t = i / RATE, m = smooth(0, 0.7, t) * (1 - smooth(1.36, 1.6, t)) * turn(t);
    y[i] = m * (low[i] * 1.6 + mid[i] * 1.5 + high[i] * 0.7 * up(t));
  }
  add(y, thud(74, 0.45), 1.44, 0.28);
  return echo(y, 0.5);
}

// Two heavy shields meet: a blow, two plates that ring against each other, and splinters.
function clash() {
  const y = track(1.7);
  add(y, thud(58, 0.6), 0, 1);
  add(y, strike([[212, 0.9, 7], [327, 0.8, 8], [563, 0.7, 9], [871, 0.6, 10], [1289, 0.45, 12], [1934, 0.35, 15], [2817, 0.25, 19], [4110, 0.15, 26]], 1.4, 1600), 0, 0.42);
  add(y, strike([[233, 0.8, 8], [351, 0.7, 9], [611, 0.6, 10], [934, 0.5, 12], [1402, 0.4, 14], [2210, 0.3, 18], [3350, 0.2, 24]], 1.3, 2400), 0.018, 0.36);
  add(y, band(hiss(0.35), 2600, 0.7).map((v, i) => v * Math.exp(-i / RATE * 16)), 0, 1.3);
  add(y, thud(90, 0.3), 0.2, 0.55);
  for (let i = 0; i < 16; i++) add(y, strike([[1500 + rnd() * 3200, 0.5, 45], [2600 + rnd() * 3000, 0.3, 60]], 0.16, 4200), 0.2 + Math.pow(rnd(), 1.5) * 0.75, 0.06 + rnd() * 0.12);
  return echo(y, 0.8);
}

function wav(y) {
  let top = 0;
  for (const v of y) top = Math.max(top, Math.abs(v));
  const b = Buffer.alloc(44 + y.length * 4), k = 0.85 / top, tail = 0.05 * RATE;
  b.write('RIFF', 0); b.writeUInt32LE(36 + y.length * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(y.length * 4, 40);
  for (let i = 0; i < y.length; i++) { const v = Math.round(y[i] * k * Math.min(1, (y.length - i) / tail) * 32767); b.writeInt16LE(v, 44 + i * 4); b.writeInt16LE(v, 46 + i * 4); }
  return b;
}

const PS = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
[void][Windows.Media.Transcoding.MediaTranscoder, Windows.Media.Transcoding, ContentType = WindowsRuntime]
[void][Windows.Media.MediaProperties.MediaEncodingProfile, Windows.Media.MediaProperties, ContentType = WindowsRuntime]
$all = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 }
$op = ($all | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
$act = ($all | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncActionWithProgress\`1' })[0]
function Get-Result($o, $type) { $t = $op.MakeGenericMethod($type).Invoke($null, @($o)); $t.Wait(); $t.Result }
$from = Get-Result ([Windows.Storage.StorageFile]::GetFileFromPathAsync($env:RDC_WAV)) ([Windows.Storage.StorageFile])
$to = Get-Result ([Windows.Storage.StorageFile]::GetFileFromPathAsync($env:RDC_MP3)) ([Windows.Storage.StorageFile])
$profile3 = [Windows.Media.MediaProperties.MediaEncodingProfile]::CreateMp3([Windows.Media.MediaProperties.AudioEncodingQuality]::Medium)
$ready = Get-Result ((New-Object Windows.Media.Transcoding.MediaTranscoder).PrepareFileTranscodeAsync($from, $to, $profile3)) ([Windows.Media.Transcoding.PrepareTranscodeResult])
if (-not $ready.CanTranscode) { throw $ready.FailureReason }
$act.MakeGenericMethod([double]).Invoke($null, @($ready.TranscodeAsync())).Wait()
`;

for (const [name, make] of [['door_unlock', unlock], ['door_open', open], ['card_shine', shine], ['card_wind', wind], ['shield_clash', clash]]) {
  const to = path.join(out, name + '.mp3');
  if (fs.existsSync(to) && process.argv[2] !== 'again') { console.log(name + ' is already there'); continue; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdc-mk-')), from = path.join(dir, name + '.wav'), made = path.join(dir, name + '.mp3');
  fs.writeFileSync(from, wav(make())); fs.writeFileSync(made, '');
  execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', PS], { env: Object.assign({}, process.env, { RDC_WAV: from, RDC_MP3: made }), stdio: 'inherit' });
  if (!fs.statSync(made).size) throw new Error('no sound came out: ' + name);
  fs.copyFileSync(made, to);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(name + ' made, ' + fs.statSync(to).size + ' bytes');
}
