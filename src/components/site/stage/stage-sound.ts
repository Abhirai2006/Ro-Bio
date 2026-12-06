// The stage screens' sound effects, all made in the browser with Web Audio, so there are no sound files to load
// or license: the Sumo gong, the race start beep and finish horn, the buzzer, the drumroll and crash for the
// prize reveal, and small pops and whooshes. Browsers only allow sound after a click on the page, so the screen
// asks for one click first (unlockSound). Until then every sound is silently skipped.

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;

/** Starts sound. Call it from a click. True when sound is ready. */
export function unlockSound(): boolean {
  try {
    if (!ctx) {
      const A = (window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext) as typeof AudioContext;
      ctx = new A();
      master = ctx.createGain();
      master.gain.value = 0.9;
      master.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const ch = noise.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    }
    void ctx.resume();
    return true;
  } catch {
    return false;
  }
}

/** A tone: a wave at a pitch, with a quick rise and a long fall. */
function tone(
  freq: number,
  at: number,
  len: number,
  opts: { type?: OscillatorType; vol?: number; to?: number; filter?: number } = {},
) {
  if (!ctx || !master) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = opts.type ?? "sine";
  o.frequency.setValueAtTime(freq, at);
  if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, at + len);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(opts.vol ?? 0.3, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  let node: AudioNode = o.connect(g);
  if (opts.filter) {
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = opts.filter;
    node = node.connect(f);
  }
  node.connect(master);
  o.start(at);
  o.stop(at + len + 0.05);
}

/** A burst of noise through a filter: drums, crashes, whooshes. */
function hiss(
  at: number,
  len: number,
  opts: { type?: BiquadFilterType; freq?: number; to?: number; vol?: number; q?: number } = {},
) {
  if (!ctx || !master || !noise) return;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = opts.type ?? "bandpass";
  f.frequency.setValueAtTime(opts.freq ?? 1800, at);
  if (opts.to) f.frequency.exponentialRampToValueAtTime(opts.to, at + len);
  f.Q.value = opts.q ?? 1;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(opts.vol ?? 0.3, at + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  src.connect(f).connect(g).connect(master);
  src.start(at, Math.random());
  src.stop(at + len + 0.05);
}

const at0 = () => (ctx ? ctx.currentTime + 0.01 : 0);

export const sound = {
  /** The Sumo winner's gong: a struck metal plate, ringing on and dying away. */
  gong() {
    const t = at0();
    hiss(t, 0.25, { type: "lowpass", freq: 900, vol: 0.35 });
    const partials: [number, number][] = [
      [1, 0.32],
      [1.48, 0.2],
      [2.09, 0.16],
      [2.73, 0.1],
      [3.4, 0.07],
      [4.53, 0.05],
    ];
    partials.forEach(([m, v], i) => tone(98 * m, t, 5.5 - i * 0.6, { vol: v, to: 98 * m * 0.985 }));
  },
  /** The race start: one bright beep. */
  beep() {
    const t = at0();
    tone(880, t, 0.55, { type: "square", vol: 0.12, filter: 4000 });
    tone(1760, t, 0.55, { vol: 0.12 });
  },
  /** The finish horn: a short brass chord. */
  horn() {
    const t = at0();
    for (const f of [233, 294, 349, 466])
      tone(f, t, 1.3, { type: "sawtooth", vol: 0.09, filter: 2200 });
    tone(116, t, 1.3, { type: "sawtooth", vol: 0.08, filter: 900 });
  },
  /** Time is up: a buzzer. */
  buzzer() {
    const t = at0();
    tone(118, t, 1.3, { type: "square", vol: 0.16, filter: 1100 });
    tone(124, t, 1.3, { type: "square", vol: 0.16, filter: 1100 });
  },
  /** Did not finish: three falling notes. */
  sad() {
    const t = at0();
    [392, 370, 311].forEach((f, i) =>
      tone(f, t + i * 0.32, i === 2 ? 1 : 0.3, { type: "triangle", vol: 0.25 }),
    );
  },
  /** A penalty lands. */
  thud() {
    const t = at0();
    tone(150, t, 0.25, { vol: 0.4, to: 60 });
    hiss(t, 0.08, { freq: 2500, vol: 0.12 });
  },
  /** A party popper. */
  pop() {
    const t = at0();
    hiss(t, 0.18, { type: "highpass", freq: 1500, vol: 0.4 });
    tone(600, t, 0.15, { vol: 0.15, to: 1400 });
  },
  /** Something sliding into place. */
  whoosh() {
    hiss(at0(), 0.6, { freq: 400, to: 3000, vol: 0.18, q: 2 });
  },
  /** A snare drumroll that gets faster and louder, for `secs`. */
  drumroll(secs: number) {
    const t = at0();
    let at = 0;
    while (at < secs) {
      const p = at / secs;
      hiss(t + at, 0.07, { freq: 2200, vol: 0.06 + p * 0.22, q: 0.8 });
      at += 0.075 - p * 0.04;
    }
  },
  /** The cymbal crash and boom when the winner is shown, with a short fanfare. */
  crash() {
    const t = at0();
    hiss(t, 2.4, { type: "highpass", freq: 5000, vol: 0.35 });
    tone(70, t, 1.2, { vol: 0.5, to: 40 });
    [523, 659, 784, 1047].forEach((f, i) =>
      tone(f, t + 0.15 + i * 0.12, i === 3 ? 1.4 : 0.3, { type: "triangle", vol: 0.18 }),
    );
  },
};

export type SoundName = keyof typeof sound;
