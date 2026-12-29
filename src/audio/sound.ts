import { touchDevice } from '../app/native';
// 소리: 파일 없이 Web Audio로 합성한다 (라이선스 걱정 없음, 내려받을 것 없음).
// 효과음은 나무 딱따기·징·북·바람 소리 같은 동양풍, 배경 음악은 5음계로 그때그때 연주한다.

export interface SoundSettings {
  music: number; // 0~1
  sfx: number; // 0~1
  fx: 'high' | 'low'; // 화면 효과
  units: 'art' | 'sprite' | 'token'; // 전투 부대 그림: 그림 병사 / 도트 병사 / 나무 장기말
  unitsV?: number; // 전투 부대 설정 판 (옛 저장값 바꾸기용)
  map: 'art' | 'real' | 'ink'; // 전략 지도: 그림(AI 일러스트) / 실제 지형 / 수묵화
  speed: 1 | 2; // 전투 연출 속도
  castle: 'art' | 'code';
  mapV?: number; // 지도 설정 판 (옛 저장값 바꾸기용) // 성 안 화면: 그림(AI 일러스트) / 코드 그림(성 단계·개발도가 그대로 보임)
}

const KEY = 'tk-settings';
const DEFAULTS: SoundSettings = { music: 0.5, sfx: 0.7, fx: 'high', units: 'art', unitsV: 2, map: 'art', speed: 1, castle: 'art', mapV: 2 };

function loadSettings(): SoundSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    // 그림 지도가 생기기 전 저장값(mapV 없음)은 한 번만 새 기본값(그림)으로 바꾼다
    if (!saved.mapV) { saved.map = 'art'; saved.mapV = 2; }
    // 병사 그림이 생기기 전 기본값(도트)도 한 번만 바꾼다. 장기말을 고른 사람은 그대로 둔다
    if (!saved.unitsV) { if (saved.units !== 'token') saved.units = 'art'; saved.unitsV = 2; }
    return { ...DEFAULTS, ...saved };
  } catch {
    return { ...DEFAULTS };
  }
}

let settings: SoundSettings = typeof localStorage === 'undefined' ? { ...DEFAULTS } : loadSettings();
const listeners = new Set<(s: SoundSettings) => void>();

export const getSettings = () => settings;
export function setSettings(patch: Partial<SoundSettings>) {
  settings = { ...settings, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* 저장 못 해도 계속 */ }
  if (musicGain) musicGain.gain.value = settings.music * 0.35;
  if (sfxGain) sfxGain.gain.value = settings.sfx;
  document.documentElement.dataset.fx = settings.fx;
  for (const l of listeners) l(settings);
}
export function onSettings(fn: (s: SoundSettings) => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
if (typeof document !== 'undefined') document.documentElement.dataset.fx = settings.fx;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicGain: GainNode | null = null;
let sfxGain: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;

/** 브라우저는 사용자가 한 번 누른 뒤에야 소리를 허락한다. 그때 만든다 */
function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.8;
    // 살짝 울리는 공간감 (짧은 메아리)
    const delay = ctx.createDelay();
    delay.delayTime.value = 0.23;
    const fb = ctx.createGain();
    fb.gain.value = 0.25;
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    master.connect(ctx.destination);
    master.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(ctx.destination);
    musicGain = ctx.createGain();
    musicGain.gain.value = settings.music * 0.35;
    musicGain.connect(master);
    sfxGain = ctx.createGain();
    sfxGain.gain.value = settings.sfx;
    sfxGain.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended' && !(document.hidden && touchDevice())) void ctx.resume();
  return ctx;
}

// 휴대폰에서 다른 앱으로 가거나 화면을 끄면 소리를 멈추고, 돌아오면 잇는다 (컴퓨터에서는 다른 탭을 봐도 음악이 이어진다)
if (typeof document !== 'undefined' && touchDevice()) {
  document.addEventListener('visibilitychange', () => { if (ctx) void (document.hidden ? ctx.suspend() : ctx.resume()); });
}

/** 한 음: 모양·높이·길이·크기. 높이가 to로 미끄러질 수 있다 */
function tone(dest: AudioNode, at: number, o: { type?: OscillatorType; f: number; to?: number; dur: number; vol: number; attack?: number }) {
  const c = ctx!;
  const osc = c.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.f, at);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, at + o.dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(o.vol, at + (o.attack ?? 0.005));
  g.gain.exponentialRampToValueAtTime(0.0001, at + o.dur);
  osc.connect(g); g.connect(dest);
  osc.start(at); osc.stop(at + o.dur + 0.05);
}

/** 거른 잡음 (바람·불·북 가죽 소리) */
function noise(dest: AudioNode, at: number, o: { dur: number; vol: number; freq: number; q?: number; type?: BiquadFilterType; attack?: number }) {
  const c = ctx!;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = o.type ?? 'bandpass';
  f.frequency.value = o.freq;
  f.Q.value = o.q ?? 1;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(o.vol, at + (o.attack ?? 0.005));
  g.gain.exponentialRampToValueAtTime(0.0001, at + o.dur);
  src.connect(f); f.connect(g); g.connect(dest);
  src.start(at, Math.random() * 0.5); src.stop(at + o.dur + 0.05);
}

/** 가야금·고쟁 같은 뜯는 소리 */
function pluck(dest: AudioNode, at: number, f: number, vol: number, dur = 1.6) {
  tone(dest, at, { type: 'triangle', f: f * 1.004, to: f, dur, vol });
  tone(dest, at, { type: 'sine', f: f * 2, dur: dur * 0.5, vol: vol * 0.35 });
  noise(dest, at, { dur: 0.04, vol: vol * 0.4, freq: f * 4, q: 3 });
}

/** 큰 북 */
function drum(dest: AudioNode, at: number, vol: number, low = 70) {
  tone(dest, at, { f: low * 1.8, to: low, dur: 0.45, vol });
  noise(dest, at, { dur: 0.12, vol: vol * 0.5, freq: 900, type: 'lowpass' });
}

/** 징 */
function gong(dest: AudioNode, at: number, vol: number, f = 110) {
  for (const [m, v] of [[1, 1], [2.32, 0.5], [3.1, 0.35], [4.6, 0.2]] as const) tone(dest, at, { f: f * m, to: f * m * 0.985, dur: 2.8 / m + 0.6, vol: vol * v, attack: 0.02 });
  noise(dest, at, { dur: 0.3, vol: vol * 0.25, freq: 2400, q: 0.7 });
}

export type Sfx = 'click' | 'stamp' | 'turn' | 'hit' | 'arrow' | 'fire' | 'cutin' | 'victory' | 'defeat' | 'event' | 'clash' | 'move' | 'rout';

/** 효과음 */
export function play(name: Sfx) {
  const c = audio();
  if (!c || settings.sfx <= 0) return;
  const d = sfxGain!, t = c.currentTime + 0.01;
  switch (name) {
    case 'click': // 나무 딱따기
      tone(d, t, { type: 'square', f: 1250, to: 900, dur: 0.05, vol: 0.05 });
      noise(d, t, { dur: 0.03, vol: 0.08, freq: 2600, q: 4 });
      break;
    case 'stamp': // 도장 찍는 소리
      drum(d, t, 0.35, 120);
      noise(d, t, { dur: 0.06, vol: 0.15, freq: 1500, q: 1.5 });
      break;
    case 'turn':
      gong(d, t, 0.18, 98);
      break;
    case 'move':
      noise(d, t, { dur: 0.35, vol: 0.06, freq: 400, q: 0.8, attack: 0.1 });
      break;
    case 'hit':
      drum(d, t, 0.5, 60);
      noise(d, t + 0.02, { dur: 0.18, vol: 0.18, freq: 3000, q: 2 }); // 쇠 부딪는 소리
      tone(d, t + 0.02, { type: 'square', f: 2100, to: 1700, dur: 0.12, vol: 0.03 });
      break;
    case 'arrow':
      for (let i = 0; i < 4; i++) noise(d, t + i * 0.05, { dur: 0.22, vol: 0.1, freq: 2000 + i * 400, q: 6, attack: 0.05 });
      break;
    case 'fire':
      noise(d, t, { dur: 1.2, vol: 0.22, freq: 600, q: 0.6, attack: 0.15 });
      for (let i = 0; i < 10; i++) noise(d, t + Math.random() * 1.0, { dur: 0.03, vol: 0.15, freq: 3000, q: 5 }); // 타닥
      break;
    case 'cutin':
      drum(d, t, 0.55, 55);
      gong(d, t + 0.05, 0.12, 147);
      noise(d, t, { dur: 0.35, vol: 0.15, freq: 1200, q: 0.5, attack: 0.08 }); // 붓 휘두르는 바람
      break;
    case 'clash':
      tone(d, t, { type: 'square', f: 1800, to: 1400, dur: 0.2, vol: 0.05 });
      noise(d, t, { dur: 0.25, vol: 0.2, freq: 4200, q: 3 });
      break;
    case 'rout':
      drum(d, t, 0.3, 45);
      noise(d, t, { dur: 0.6, vol: 0.1, freq: 300, q: 0.5, attack: 0.05 });
      break;
    case 'event':
      for (const [i, f] of [440, 660, 880].entries()) tone(d, t + i * 0.12, { f, dur: 1.6, vol: 0.08 });
      break;
    case 'victory': {
      const notes = [294, 330, 392, 440, 587];
      notes.forEach((f, i) => pluck(d, t + i * 0.14, f, 0.25, 2));
      drum(d, t, 0.5); drum(d, t + 0.28, 0.5); gong(d, t + 0.7, 0.2, 147);
      break;
    }
    case 'defeat':
      [330, 294, 220, 196].forEach((f, i) => pluck(d, t + i * 0.3, f, 0.2, 2.5));
      gong(d, t + 1.2, 0.12, 82);
      break;
  }
}

// ── 배경 음악: 5음계를 그때그때 뜯는다 ──
export type Mood = 'title' | 'map' | 'battle' | null;
let mood: Mood = null;
let timer: number | null = null;
let nextAt = 0;
let beat = 0;
let lastNote = 2;

const SCALE = [147, 165, 196, 220, 247, 294, 330, 392, 440, 494, 587]; // D 5음계 (레미솔라시)

export function setMood(m: Mood) {
  if (m === mood) return;
  mood = m;
  if (timer !== null) { clearInterval(timer); timer = null; }
  if (!m) return;
  const c = audio();
  if (!c) return;
  nextAt = c.currentTime + 0.3;
  beat = 0;
  timer = window.setInterval(schedule, 120);
}

/** 앞으로 0.6초 안에 칠 음을 미리 예약한다 */
function schedule() {
  if (!ctx || !musicGain || settings.music <= 0 || ctx.state !== 'running') { if (ctx) nextAt = ctx.currentTime + 0.2; return; }
  while (nextAt < ctx.currentTime + 0.6) {
    const d = musicGain, t = nextAt;
    if (mood === 'battle') {
      // 북 장단 + 긴장된 높은 선율
      const step = beat % 8;
      if (step === 0 || step === 3 || step === 6) drum(d, t, step === 0 ? 0.6 : 0.4, 58);
      if (step === 7) drum(d, t, 0.25, 90);
      if (beat % 16 === 0) gong(d, t, 0.05, 73);
      if (Math.random() < 0.35) pluck(d, t, SCALE[5 + Math.floor(Math.random() * 6)], 0.12, 0.9);
      nextAt += 0.3;
    } else {
      // 느리게 흐르는 선율: 이웃 음으로 조금씩 움직인다
      if (beat % 24 === 0) {
        tone(d, t, { f: 73.5, dur: 9, vol: 0.09, attack: 2 }); // 낮은 울림
        tone(d, t, { f: 110, dur: 9, vol: 0.05, attack: 3 });
      }
      if (Math.random() < (mood === 'title' ? 0.55 : 0.45)) {
        lastNote = Math.max(0, Math.min(SCALE.length - 1, lastNote + Math.floor(Math.random() * 5) - 2));
        pluck(d, t, SCALE[lastNote], 0.16 + Math.random() * 0.08, 2.4);
        if (Math.random() < 0.2) pluck(d, t + 0.18, SCALE[Math.min(SCALE.length - 1, lastNote + 2)], 0.1, 2);
      }
      nextAt += mood === 'title' ? 0.55 : 0.65;
    }
    beat++;
  }
}

/** 첫 클릭에 소리를 켜고, 버튼을 누르면 딱따기 소리를 낸다 */
export function installUiSounds() {
  const unlock = () => { audio(); };
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b || (b as HTMLButtonElement).disabled) return;
    play(b.classList.contains('end-turn') || b.classList.contains('big') ? 'stamp' : 'click');
  }, { capture: true });
}
