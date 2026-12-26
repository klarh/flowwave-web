// Strudel, as the sound: the program (each line's code, as the firmware writes it, plus its instrument's sound) is
// evaluated by Strudel's own REPL and played by superdough. Loaded on the first touch (browsers start audio only then).
import { evalScope, silence, repl as strudelRepl } from '@strudel/core';
import { miniAllStrings } from '@strudel/mini';
import { transpiler, evaluate as transpile } from '@strudel/transpiler';
import { registerSynthSounds, samples, getAudioContext, initAudio, superdough } from '@strudel/webaudio';
import { registerSoundfonts } from '@strudel/soundfonts';

const DS = 'https://raw.githubusercontent.com/felixroos/dough-samples/main';

type Repl = any;

export class Engine {
  private repl: Repl | null = null;
  private ready: Promise<void> | null = null;
  playing = false;
  error = '';
  loading = false;
  private code = '';
  private cps = 0.5;
  private pendingCode: string | null = null;
  private timer = 0;
  onChange: () => void = () => {};

  /** the AudioContext started, from inside a user's tap (call it synchronously in the handler, before any await).
   * Browsers keep a context suspended until it's resumed during a gesture; superdough's own initAudio doesn't resume it,
   * and a resume after awaiting the sample downloads can fall outside the gesture (Firefox, Safari). iOS also wants a
   * sound started in the gesture: a one-sample silent buffer. */
  unlock() {
    const ac = getAudioContext();
    if (ac.state !== 'running') {
      ac.resume?.().then(() => this.onChange(), () => {});
      try {
        const src = ac.createBufferSource();
        src.buffer = ac.createBuffer(1, 1, ac.sampleRate);
        src.connect(ac.destination);
        src.start(0);
      } catch { /* (an old browser) */ }
    }
  }

  /** suspended: the browser hasn't let it start yet (needs a tap) */
  get blocked(): boolean {
    if (!this.ready) return false;
    try { return getAudioContext().state !== 'running'; } catch { return false; }
  }

  /** load Strudel (once): call from a user gesture */
  init(): Promise<void> {
    this.unlock();
    if (this.ready) return this.ready;
    this.loading = true;
    this.onChange();
    this.ready = (async () => {
      miniAllStrings();
      await initAudio().catch(() => {});
      const ac = getAudioContext();
      ac.onstatechange = () => this.onChange();
      // (core 1.3.0's repl, wired to superdough as @strudel/webaudio's webaudioRepl did before onSchedule replaced defaultOutput)
      this.repl = strudelRepl({
        transpiler,
        getTime: () => ac.currentTime,
        onSchedule: (hap: any, time: number, cps: number) => {
          hap.ensureObjectValue?.();
          superdough(hap.value, time, hap.duration / cps, cps, hap.whole?.begin.valueOf());
        },
        onEvalError: (e: any) => { this.error = String(e?.message ?? e); this.onChange(); },
        onSchedulerError: (e: any) => { this.error = String(e?.message ?? e); this.onChange(); },
      } as any);
      await Promise.all([
        evalScope(import('@strudel/core'), import('@strudel/mini'), import('@strudel/tonal'), import('@strudel/webaudio')),
        registerSynthSounds(),
        registerSoundfonts(),
        samples(`${DS}/tidal-drum-machines.json`),
        samples(`${DS}/Dirt-Samples.json`),
      ]).catch((e) => { this.error = `loading sounds: ${e?.message ?? e}`; });
      this.loading = false;
      this.onChange();
    })();
    return this.ready;
  }

  /** the scheduler's cycle now (what's being heard, give or take the output latency) */
  now(): number {
    const s: any = this.repl?.scheduler;
    if (!s || !this.playing) return 0;
    try { return Math.max(0, s.now() - (s.latency ?? 0.1) * this.cps); } catch { return 0; }
  }

  async play(code: string, cps: number) {
    this.unlock();
    await this.init();
    this.code = code;
    this.cps = cps;
    this.playing = true;
    this.error = '';
    this.repl!.setCps(cps);
    await this.evaluate(code);
    this.onChange();
  }

  stop() {
    this.playing = false;
    this.repl?.stop();
    this.onChange();
  }

  /** a changed program (or tempo): heard at once while playing */
  update(code: string, cps: number) {
    if (cps !== this.cps) { this.cps = cps; this.repl?.setCps(cps); }
    if (code === this.code) return;
    this.code = code;
    if (!this.playing) return;
    this.pendingCode = code;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      const c = this.pendingCode;
      this.pendingCode = null;
      if (c != null && this.playing) this.evaluate(c);
    }, 30);
  }

  private async evaluate(code: string) {
    try {
      this.error = '';
      await this.repl!.evaluate(code, true);
    } catch (e: any) {
      this.error = String(e?.message ?? e);
    }
    this.onChange();
  }

  /** a short sound now (an edited step heard while stopped): the pattern's first cycle, cut to at most maxSec */
  async preview(code: string, maxSec = 0.3) {
    try {
      this.unlock();
      await this.init();
      const ac = getAudioContext();
      const { pattern } = (await transpile(code)) as any;
      const p = pattern ?? silence;
      const t0 = ac.currentTime + 0.03;
      for (const hap of p.queryArc(0, 1)) {
        if (!hap.hasOnset?.() && hap.whole == null) continue;
        const begin = Number(hap.whole.begin) / this.cps;
        if (begin > 0.001) continue;   // (the first event only: a step's notes)
        const dur = Math.min(maxSec, Number(hap.duration) / this.cps);
        superdough(hap.value, t0, dur);
      }
    } catch (e) {
      console.warn('preview', e);
    }
  }
}
