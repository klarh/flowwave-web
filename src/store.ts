// The page's state: the project lives in the firmware's model (Flow, WebAssembly); this keeps what the FM-1's UI keeps
// (the line and piece in hand, the cursor, the view), the instruments' sounds, undo, and the autosave.
import { useEffect, useState } from 'preact/hooks';
import { Flow, LF, PF, SF, LOAD_ERRORS } from './core/flow';
import { Engine } from './audio';
import { defaultSounds, presetSound, type InstSound } from './sounds';

export type View = 'step' | 'chain' | 'song' | 'perform' | 'sound' | 'code';

const STORE_KEY = 'flowwave-web/v1';
const UNDO_MAX = 100;

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** a Pad's grid: the degrees shown at once, as many as the screen has room for between these (the FM-1's white keys
 * enter degrees 0..15; MAKE UP and transposing go past them), and the degrees a step takes (fl_graph.h) */
export const PAD_ROWS_MIN = 15, PAD_ROWS_MAX = 29, DEG_MIN = -24, DEG_MAX = 48;

export class App {
  readonly f: Flow;
  readonly engine = new Engine();
  sounds: InstSound[] = defaultSounds();
  view: View = 'step';
  line = 0;
  piece: number[];
  lane: number[];
  cursor = 0;
  chordMode = false;   // a Pad: tapping another degree on a step adds it to the step's chord
  clip: PieceSnap | null = null;   // a copied piece
  perfLatch = 0;
  toast = '';
  /** a new version is downloaded and waiting: calling this saves and reloads into it */
  updateReady: (() => void) | null = null;
  private toastTimer = 0;
  private undo: Uint8Array[] = [];
  private redo: Uint8Array[] = [];
  private listeners = new Set<() => void>();
  private saveTimer = 0;
  version = 0;
  genSeed = 0;

  constructor(f: Flow) {
    this.f = f;
    this.piece = Array(f.K.LINES).fill(0);
    this.lane = Array(f.K.LINES).fill(0);
    this.restore();
    this.engine.onChange = () => this.bump(false);
  }

  // ---- change notification ----

  subscribe(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private bump(changed = true) {
    this.version++;
    for (const fn of this.listeners) fn();
    if (changed) {
      this.engine.update(this.program(), this.cps());
      clearTimeout(this.saveTimer);
      this.saveTimer = window.setTimeout(() => this.persist(), 400);
    }
  }
  /** UI-only change (selection, view): redraw, nothing to hear or save */
  ui(fn: () => void) { fn(); this.bump(false); }

  /** an edit to the project: undoable, heard, saved */
  edit(fn: () => void) {
    this.undo.push(this.f.save());
    if (this.undo.length > UNDO_MAX) this.undo.shift();
    this.redo = [];
    fn();
    this.bump();
  }
  /** a live change (perform, mutes while playing): heard and saved, not undone */
  live(fn: () => void) { fn(); this.bump(); }

  say(msg: string) {
    this.toast = msg;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => { this.toast = ''; this.bump(false); }, 1600);
    this.bump(false);
  }

  private loadKeepingLive(bytes: Uint8Array) {
    // (perform and where the song started aren't in a .flw: they're the moment's, so they stay as they are)
    const perf = this.f.proj(PF.PERF), perfLines = this.f.proj(PF.PERF_LINES), start = this.f.proj(PF.SONG_START);
    this.f.load(bytes);
    this.f.setProj(PF.PERF, perf); this.f.setProj(PF.PERF_LINES, perfLines); this.f.setProj(PF.SONG_START, start);
  }
  canUndo() { return this.undo.length > 0; }
  canRedo() { return this.redo.length > 0; }
  doUndo() {
    const b = this.undo.pop();
    if (!b) return;
    this.redo.push(this.f.save());
    this.loadKeepingLive(b);
    this.clampSelection();
    this.bump();
  }
  doRedo() {
    const b = this.redo.pop();
    if (!b) return;
    this.undo.push(this.f.save());
    this.loadKeepingLive(b);
    this.clampSelection();
    this.bump();
  }

  // ---- saving ----

  persist() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        flw: b64(this.f.save()), sounds: this.sounds, line: this.line, piece: this.piece, view: this.view,
      }));
    } catch { /* (private mode, full) */ }
  }
  private restore() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) { this.f.init(); this.kindsFollow(); return; }   // (a first visit starts empty, as the FM-1 does)
      const s = JSON.parse(raw);
      if (s.flw && this.f.load(unb64(s.flw)) !== 0) this.f.init();
      if (Array.isArray(s.sounds) && s.sounds.length === this.f.K.INSTR) this.sounds = s.sounds;
      if (typeof s.line === 'number') this.line = s.line;
      if (Array.isArray(s.piece)) this.piece = s.piece.slice(0, this.f.K.LINES);
      if (s.view) this.view = s.view;
      this.clampSelection();
    } catch { this.f.init(); }
  }
  private clampSelection() {
    const K = this.f.K;
    this.line = Math.max(0, Math.min(K.LINES - 1, this.line | 0));
    this.piece = Array.from({ length: K.LINES }, (_, i) => Math.max(0, Math.min(K.PIECES - 1, this.piece[i] | 0)));
    this.cursor = Math.min(this.cursor, this.f.pieceLen(this.line, this.pc) - 1);
    this.revealNotes();
  }

  newProject(demo: boolean) {
    this.edit(() => {
      if (demo) this.f.demo(); else this.f.init();
      this.kindsFollow();
    });
    this.line = 0; this.piece.fill(0); this.cursor = 0; this.rowBase = [];
    this.say(demo ? 'THE DEMO' : 'A NEW PROJECT');
  }

  exportFlw(): Uint8Array { return this.f.save(); }
  importFlw(bytes: Uint8Array): string | null {
    const before = this.f.save();
    const rc = this.f.load(bytes);
    if (rc !== 0) return LOAD_ERRORS[rc] ?? `refused (${rc})`;
    this.undo.push(before);
    this.redo = [];
    // (the FM-1's kinds come with it; the instruments here follow them: a kit where a Beat plays)
    for (let i = 0; i < this.f.K.INSTR; i++) {
      const beat = this.linesOn(i).some((li) => this.f.line(li, LF.KIND) === this.f.K.FK_BEAT);
      const other = this.linesOn(i).some((li) => this.f.line(li, LF.KIND) !== this.f.K.FK_BEAT);
      if (beat && !other && this.sounds[i].type !== 'kit') this.sounds[i] = presetSound('kit', 'TR-909');
      if (!beat && other && this.sounds[i].type !== 'synth') this.sounds[i] = presetSound('synth', 'Saw Lead');
    }
    this.kindsFollow();
    this.clampSelection();
    this.bump();
    return null;
  }

  // ---- the program ----

  cps() { return this.f.proj(PF.BPM) / 240; }   // (a cycle is a bar of four beats)

  isKit(inst: number) { return this.sounds[inst]?.type === 'kit'; }
  linesOn(inst: number) { return Array.from({ length: this.f.K.LINES }, (_, i) => i).filter((i) => this.f.line(i, LF.INST) === inst); }

  /** line li's code with its instrument's sound: what Strudel plays */
  lineProgram(li: number): string {
    const inst = this.f.line(li, LF.INST);
    return this.f.lineCode(li) + (this.sounds[inst]?.code ?? '') + `.orbit(${inst + 1})`;
  }

  /** every line that plays something (the firmware's compile says which), stacked */
  program(): string {
    this.f.compile();
    const parts: string[] = [];
    for (let li = 0; li < this.f.K.LINES; li++) if (this.f.lineCompiled(li)) parts.push(`  ${this.lineProgram(li)}`);
    return parts.length ? `stack(\n${parts.join(',\n')}\n)` : 'silence';
  }

  /** the whole project as one Strudel program, for strudel.cc (as the firmware's flexport writes it) */
  exportStrudel(): string {
    const K = this.f.K;
    const out = [
      `// flowwave project, exported by flowwave-web.`,
      `// ${this.f.proj(PF.BPM)} BPM: a cycle is one bar of four beats.`,
      `// velocities, nudges, locks and MOTION are flowwave's own and are not in this code.`,
      `setcpm(${this.f.proj(PF.BPM)}/4)`, '', 'stack(',
    ];
    let any = false;
    for (let li = 0; li < K.LINES; li++) {
      const used = Array.from({ length: K.PIECES }, (_, p) => !this.f.pieceEmpty(li, p)).some(Boolean);
      if (!used) continue;
      const mute = this.f.line(li, LF.MUTE);
      out.push(`  // line ${li + 1}: ${this.f.kindNames[this.f.line(li, LF.KIND)]} on instrument ${this.f.line(li, LF.INST) + 1}${mute ? ' (muted)' : ''}`);
      out.push(`  ${mute ? '// ' : ''}${this.lineProgram(li)},`);
      any = true;
    }
    if (!any) out.push('  silence,');
    out.push(')');
    return out.join('\n');
  }

  async togglePlay() {
    if (this.engine.playing) { this.engine.stop(); return; }
    this.engine.unlock();   // (synchronously, inside the tap: before any await)
    this.f.setProj(PF.SONG_START, 0);   // (the scheduler starts again at cycle 0)
    await this.engine.play(this.program(), this.cps());
  }

  /** the cycle the next bar starts on (where a song started or jumped to lands) */
  nextBar(): number { return this.engine.playing ? Math.ceil(this.engine.now() + 0.02) : 0; }

  // ---- what's in hand ----

  get pc() { return this.piece[this.line]; }

  /** a Pad's grid: how many degrees it shows (set by the grid from the screen's height) */
  padRows = PAD_ROWS_MIN;
  /** a Pad's grid: each line's lowest degree shown (padRows from there), the page's own, not kept */
  rowBase: number[] = [];
  /** the lowest degree a line's grid shows: where it was scrolled, or else 0 (the FM-1's keys), an octave lower when the
   * screen has room for three octaves of rows (then a made-up piece, -3..9, shows whole) */
  viewBase(li = this.line) { return this.rowBase[li] ?? (this.padRows >= 21 ? -7 : 0); }
  setPadRows(n: number) {
    n = Math.max(PAD_ROWS_MIN, Math.min(PAD_ROWS_MAX, n));
    if (n === this.padRows) return;
    this.padRows = n;
    for (let li = 0; li < this.f.K.LINES; li++) {   // (a scrolled grid keeps its top within the range)
      if (this.rowBase[li] != null) this.rowBase[li] = Math.min(this.rowBase[li], DEG_MAX - n + 1);
    }
    this.revealNotes();
    this.bump(false);
  }
  /** the degrees a Pad's piece plays (its notes and their chord notes): [lowest, highest], or null when it's empty */
  padRange(li = this.line, p = this.piece[li]): [number, number] | null {
    const f = this.f, K = f.K, len = f.pieceLen(li, p);
    let lo = Infinity, hi = -Infinity;
    for (let s = 0; s < len; s++) {
      if (!f.step(li, p, s, SF.ON)) continue;
      for (const k of [SF.DEG, SF.CH0, SF.CH1]) {
        const d = f.step(li, p, s, k);
        if (d === K.NO_NOTE) continue;
        lo = Math.min(lo, d); hi = Math.max(hi, d);
      }
    }
    return lo <= hi ? [lo, hi] : null;
  }
  /** a Pad's grid scrolled (in sevens, so the roots keep their rows) until every note of the piece in hand shows. Left
   * alone when they all show already; when they can't all show, it shows from the lowest. */
  revealNotes(li = this.line) {
    if (this.f.line(li, LF.KIND) !== this.f.K.FK_PAD) return;
    const r = this.padRange(li);
    if (!r) return;
    const rows = this.padRows, [lo, hi] = r, cur = this.viewBase(li), top = (b: number) => b + rows - 1;
    if (lo >= cur && hi <= top(cur)) return;
    const fits: number[] = [];
    for (let b = DEG_MIN; b <= DEG_MAX - rows + 1; b++) {
      if ((b % 7 === 0 || b === DEG_MIN || b === DEG_MAX - rows + 1) && lo >= b && hi <= top(b)) fits.push(b);
    }
    this.rowBase[li] = fits.length
      ? fits.reduce((x, y) => (Math.abs(y - cur) < Math.abs(x - cur) ? y : x))
      : Math.max(DEG_MIN, Math.min(DEG_MAX - rows + 1, lo));
    this.bump(false);
  }
  get kind() { return this.f.line(this.line, LF.KIND); }
  get isBeat() { return this.kind === this.f.K.FK_BEAT; }
  get isChord() { return this.kind === this.f.K.FK_CHORD; }

  selectLine(li: number) { this.ui(() => { this.line = li; this.cursor = Math.min(this.cursor, this.f.pieceLen(li, this.piece[li]) - 1); this.revealNotes(); }); }
  selectPiece(p: number) { this.ui(() => { this.piece[this.line] = p; this.cursor = Math.min(this.cursor, this.f.pieceLen(this.line, p) - 1); this.revealNotes(); }); }

  // ---- kinds follow instruments (fl_ui.c: line_kind, kinds_follow) ----

  /** a line made another kind: a Pad's chord notes and a Chord line's qualities are not each other's (cleared); an empty
   * piece of a new Chord line four steps, a chord a beat */
  setKind(li: number, k: number) {
    const f = this.f, K = f.K, was = f.line(li, LF.KIND);
    if ((was === K.FK_CHORD) !== (k === K.FK_CHORD)) {
      for (let p = 0; p < K.PIECES; p++) {
        if (k === K.FK_CHORD && f.pieceEmpty(li, p)) f.setPieceLen(li, p, 4);
        for (let s = 0; s < K.STEPS; s++) { f.setStep(li, p, s, SF.CH0, K.NO_NOTE); f.setStep(li, p, s, SF.CH1, K.NO_NOTE); }
      }
    }
    f.setLine(li, LF.KIND, k);
  }
  kindsFollow() {
    const K = this.f.K;
    for (let li = 0; li < K.LINES; li++) {
      const kind = this.f.line(li, LF.KIND);
      const k = this.isKit(this.f.line(li, LF.INST)) ? K.FK_BEAT : kind === K.FK_CHORD ? K.FK_CHORD : K.FK_PAD;
      if (k !== kind) this.setKind(li, k);
    }
  }
  setInstrument(li: number, inst: number, chord?: boolean) {
    this.edit(() => {
      this.f.setLine(li, LF.INST, inst);
      const K = this.f.K;
      const k = this.isKit(inst) ? K.FK_BEAT : chord ?? this.f.line(li, LF.KIND) === K.FK_CHORD ? K.FK_CHORD : K.FK_PAD;
      this.setKind(li, k);
    });
  }
  setSound(inst: number, s: InstSound) {
    this.sounds[inst] = s;
    this.edit(() => this.kindsFollow());
  }

  // ---- pieces (fl_ui.c: piece_keys, piece_transpose, piece_rotate, generate) ----

  copyPiece() { this.clip = this.snapshotPiece(this.line, this.pc); this.say(`PIECE ${'ABCDEFGH'[this.pc]} COPIED`); }
  pastePiece() {
    if (!this.clip) { this.say('NOTHING COPIED YET'); return; }
    this.edit(() => this.applyPiece(this.line, this.pc, this.clip!));
    this.revealNotes();
    this.say(`PASTED INTO PIECE ${'ABCDEFGH'[this.pc]}`);
  }
  private snapshotPiece(li: number, p: number): PieceSnap {
    const f = this.f, K = f.K;
    return {
      len: f.pieceLen(li, p),
      lanes: Array.from({ length: K.LANES }, (_, l) => f.lane(li, p, l)),
      steps: Array.from({ length: K.STEPS }, (_, s) => Object.values(SF).map((fld) => f.step(li, p, s, fld))),
    };
  }
  private applyPiece(li: number, p: number, snap: PieceSnap) {
    const f = this.f;
    f.setPieceLen(li, p, snap.len);
    snap.lanes.forEach((bits, l) => f.setLane(li, p, l, bits));
    snap.steps.forEach((vals, s) => Object.values(SF).forEach((fld, i) => f.setStep(li, p, s, fld, vals[i])));
  }
  copyToNext() {
    const p = this.pc;
    if (p >= this.f.K.PIECES - 1) { this.say('H IS THE LAST PIECE'); return; }
    this.edit(() => this.f.copyPiece(this.line, p, this.line, p + 1));
    this.piece[this.line] = p + 1;
    this.revealNotes();
    this.say(`PIECE ${'ABCDEFGH'[p]} COPIED TO ${'ABCDEFGH'[p + 1]}`);
  }
  clearPiece() { this.edit(() => this.f.clearPiece(this.line, this.pc)); this.say(`PIECE ${'ABCDEFGH'[this.pc]} CLEARED`); }

  transpose(d: number) {
    const f = this.f, K = f.K, li = this.line, p = this.pc, chord = this.isChord;
    const ok = (x: number) => x >= DEG_MIN && x <= DEG_MAX;
    for (let s = 0; s < K.STEPS; s++) {
      if (!ok(f.step(li, p, s, SF.DEG) + d)) { this.say('AS FAR AS IT GOES'); return; }
      if (!chord) for (const c of [SF.CH0, SF.CH1]) { const v = f.step(li, p, s, c); if (v !== K.NO_NOTE && !ok(v + d)) { this.say('AS FAR AS IT GOES'); return; } }
    }
    this.edit(() => {
      for (let s = 0; s < K.STEPS; s++) {
        f.setStep(li, p, s, SF.DEG, f.step(li, p, s, SF.DEG) + d);
        if (!chord) for (const c of [SF.CH0, SF.CH1]) { const v = f.step(li, p, s, c); if (v !== K.NO_NOTE) f.setStep(li, p, s, c, v + d); }
      }
    });
    this.revealNotes();
  }

  rotate(d: number) {
    const f = this.f, li = this.line, p = this.pc, len = f.pieceLen(li, p);
    if (len < 2) return;
    const mod = (x: number) => ((x % len) + len) % len;
    this.edit(() => {
      const snap = this.snapshotPiece(li, p);
      for (let i = 0; i < len; i++) Object.values(SF).forEach((fld, k) => f.setStep(li, p, mod(i + d), fld, snap.steps[i][k]));
      for (let l = 0; l < f.K.LANES; l++) {
        let m = 0;
        for (let i = 0; i < len; i++) if ((snap.lanes[l] >> i) & 1) m |= 1 << mod(i + d);
        f.setLane(li, p, l, (snap.lanes[l] & ~((1 << len) - 1)) | m);
      }
    });
    this.cursor = mod(this.cursor + d);
  }

  private rnd() {
    let x = this.genSeed || ((Date.now() | 1) * 2654435761) >>> 0;
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    return (this.genSeed = x || 1);
  }
  private clearKeepLocks(li: number, p: number) {
    const f = this.f;
    for (let s = 0; s < f.K.STEPS; s++) {
      const lk = [SF.LK0, SF.LK1, SF.LK2, SF.LK3].map((k) => f.step(li, p, s, k));
      f.clearStep(li, p, s);
      [SF.LK0, SF.LK1, SF.LK2, SF.LK3].forEach((k, i) => f.setStep(li, p, s, k, lk[i]));
    }
  }
  /** a piece made up: each press another variation (fl_ui.c: gen_pad, gen_chords, gen_lane) */
  generate() {
    const f = this.f, K = f.K, li = this.line, p = this.pc, len = f.pieceLen(li, p);
    this.edit(() => {
      if (this.isBeat) {
        const pulses = [[3, 4, 5], [2, 2, 3], [6, 8, 11], [1, 2, 3], [1, 2, 2], [2, 3, 5], [2, 3, 5], [3, 5, 7]];
        const lane = this.lane[li];
        const k = Math.max(1, Math.min(len, Math.floor((pulses[lane & 7][this.rnd() % 3] * len) / 16)));
        const rot = lane === 0 ? 0 : lane === 1 || lane === 4 ? Math.floor(len / 4) : this.rnd() % len;
        const bits = bjorklund(k, len);
        let m = 0;
        for (let i = 0; i < len; i++) if (bits[(i + rot) % len]) m |= 1 << i;
        f.setLane(li, p, lane, m);
      } else if (this.isChord) {
        const next = [[3, 4, 5], [4, 4, 6], [5, 3, 5], [4, 0, 1], [0, 5, 3], [1, 3, 4], [0, 0, 2]];
        const q = len >= 4 ? Math.floor(len / 4) : 1;
        this.clearKeepLocks(li, p);
        let deg = 0;
        for (let i = 0; i < len; i += q) {
          if (i) deg = next[deg][this.rnd() % 3];
          f.setStep(li, p, i, SF.ON, 1); f.setStep(li, p, i, SF.DEG, deg); f.setStep(li, p, i, SF.LEN, q);
          f.setStep(li, p, i, SF.CH0, this.rnd() % 4 === 0 ? 1 : 0);   // (FL_CQ_AUTO7 now and then)
        }
      } else {
        const walk = [-2, -1, -1, 0, 1, 1, 2, 3];
        this.clearKeepLocks(li, p);
        let deg = 0;
        for (let i = 0; i < len; i++) {
          const chance = i === 0 ? 90 : i % 4 === 0 ? 70 : i % 2 === 0 ? 40 : 22;
          if (this.rnd() % 100 >= chance) continue;
          if (i) deg = Math.max(-3, Math.min(9, deg + walk[this.rnd() % 8]));
          f.setStep(li, p, i, SF.ON, 1); f.setStep(li, p, i, SF.DEG, deg);
          if (i + 1 < len && this.rnd() % 6 === 0) { f.setStep(li, p, i, SF.LEN, 2); i++; }
        }
      }
      void K;
    });
    this.revealNotes();
    this.say('MADE UP: A VARIATION');
  }

  // ---- steps ----

  /** TIE: the note before the cursor held on over it, and on */
  tie() {
    const f = this.f, li = this.line, p = this.pc;
    let j = this.cursor - 1;
    while (j >= 0 && !f.step(li, p, j, SF.ON)) j--;
    if (j < 0) { this.say('NOTHING BEFORE IT TO TIE'); return; }
    this.edit(() => { f.setStep(li, p, j, SF.LEN, this.cursor - j + 1); f.setStep(li, p, this.cursor, SF.ON, 0); });
    this.moveCursor(1);
  }
  rest() { this.edit(() => this.f.setStep(this.line, this.pc, this.cursor, SF.ON, 0)); this.moveCursor(1); }
  moveCursor(d: number) {
    const len = this.f.pieceLen(this.line, this.pc);
    this.ui(() => { this.cursor = (((this.cursor + d) % len) + len) % len; });
  }

  /** heard at once while stopped (as the FM-1 previews an edit) */
  previewStep(step: number, lane = -1) {
    if (this.engine.playing) return;
    const f = this.f, li = this.line, p = this.pc, K = f.K;
    const inst = f.line(li, LF.INST), snd = this.sounds[inst]?.code ?? '';
    const gain = (f.line(li, LF.LEVEL) / 100).toFixed(2);
    let code: string;
    if (this.isBeat) {
      if (lane < 0) return;
      code = `s("${f.drumNames[lane]}").gain(${gain})${snd}`;
    } else {
      if (!f.step(li, p, step, SF.ON)) return;
      let notes: number[];
      if (this.isChord) notes = f.stepChordNotes(li, p, step);
      else notes = [SF.DEG, SF.CH0, SF.CH1].map((k) => f.step(li, p, step, k)).filter((d) => d !== K.NO_NOTE).map((d) => f.degreeNote(li, d)).filter((n) => n >= 0);
      if (!notes.length) return;
      code = `note("${notes.join(',')}").gain(${gain})${snd}`;
    }
    this.engine.preview(code, 0.3);
  }
}

/** Bjorklund's: k onsets spread over n steps */
export function bjorklund(k: number, n: number): boolean[] {
  const out: boolean[] = [];
  for (let i = 0; i < n; i++) out.push(Math.floor(((i + 1) * k) / n) - Math.floor((i * k) / n) === 1);
  // (rotated so the first onset is on step 0)
  const first = out.indexOf(true);
  return first <= 0 ? out : [...out.slice(first), ...out.slice(0, first)];
}

type PieceSnap = { len: number; lanes: number[]; steps: number[][] };

let app: App | null = null;
export const setApp = (a: App) => { app = a; };
export const getApp = () => app!;

/** re-render on every change */
export function useApp(): App {
  const a = getApp();
  const [, set] = useState(0);
  useEffect(() => a.subscribe(() => set((v) => v + 1)), [a]);
  return a;
}

/** the playhead: the cycle now, while playing (a component using it redraws as it moves) */
export function usePlayhead(fps = 30): number {
  const a = getApp();
  const [c, setC] = useState(0);
  useEffect(() => {
    if (!a.engine.playing) { setC(0); return; }
    let raf = 0, last = 0;
    const tick = (t: number) => {
      if (t - last > 1000 / fps) { last = t; setC(a.engine.now()); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [a.engine.playing]);
  return c;
}
