import { useEffect, useRef, useState } from 'preact/hooks';
import { useApp, usePlayhead, type App, DEG_MIN, DEG_MAX } from '../store';
import { LF, SF } from '../core/flow';
import { INST_COLORS } from '../sounds';
import { Btn, LETTERS, Section, Stepper, noteName } from './widgets';


export function StepView() {
  const a = useApp();
  return (
    <div class="step-view">
      <div class="col-main">
        <SourceBar />
        <PieceBar />
        {a.isBeat ? <BeatGrid /> : a.isChord ? <ChordGrid /> : <PadGrid />}
        <StepPanel />
      </div>
      <div class="col-side">
        <Transforms />
        <LineCode />
      </div>
    </div>
  );
}

// ---- the source: instrument, kind, and the firmware's own source values (STEPS LEVEL SCALE KEY) ----

function SourceBar() {
  const a = useApp();
  const f = a.f, li = a.line, K = f.K;
  const inst = f.line(li, LF.INST);
  const params = f.srcParams(li, a.pc);
  return (
    <div class="source-bar">
      <div class="inst-pick">
        {Array.from({ length: K.INSTR }, (_, i) => (
          <button class={`inst${inst === i ? ' on' : ''}`} style={{ '--c': INST_COLORS[i] }}
            onClick={() => a.setInstrument(li, i)} title={a.sounds[i].preset}>
            <b>{i + 1}</b><small>{a.sounds[i].preset}</small>
          </button>
        ))}
      </div>
      {!a.isBeat && (
        <div class="kind-pick">
          <Btn on={!a.isChord} onClick={() => a.edit(() => a.setKind(li, K.FK_PAD))}>PAD</Btn>
          <Btn on={a.isChord} onClick={() => a.edit(() => a.setKind(li, K.FK_CHORD))}>CHORD</Btn>
        </div>
      )}
      <div class="params">
        {params.map((p, i) => (
          <Stepper label={p.name} text={p.text} onDelta={(d) => a.edit(() => {
            f.srcDelta(li, a.pc, i, d);
            if (i === 0) a.cursor = Math.min(a.cursor, f.pieceLen(li, a.pc) - 1);
          })} />
        ))}
        {!a.isBeat && (
          <Stepper label="OCT" text={f.line(li, LF.OCT)} onDelta={(d) => a.edit(() => f.setLine(li, LF.OCT, f.line(li, LF.OCT) + d))} />
        )}
      </div>
    </div>
  );
}

// ---- pieces A..H ----

function PieceBar() {
  const a = useApp();
  const cyc = usePlayhead(10);
  const f = a.f, li = a.line;
  const now = a.engine.playing ? f.pieceAt(li, Math.floor(cyc)).piece : -1;
  const [more, setMore] = useState(false);
  return (
    <div class="piece-bar">
      <div class="pieces">
        {Array.from({ length: f.K.PIECES }, (_, p) => (
          <button class={`piece${a.pc === p ? ' on' : ''}${f.pieceEmpty(li, p) ? '' : ' full'}${now === p ? ' now' : ''}`}
            onClick={() => a.selectPiece(p)}>{LETTERS[p]}</button>
        ))}
        <button class={`btn more${more ? ' on' : ''}`} onClick={() => setMore(!more)} title="piece tools">⋯</button>
      </div>
      {more && (
        <div class="piece-tools">
          <Btn onClick={() => a.copyToNext()} title="copy into the next piece, and take that one">→{LETTERS[Math.min(a.pc + 1, 7)]}</Btn>
          <Btn onClick={() => a.copyPiece()}>COPY</Btn>
          <Btn onClick={() => a.pastePiece()}>PASTE</Btn>
          <Btn onClick={() => a.clearPiece()}>CLEAR</Btn>
          <Btn onClick={() => a.rotate(-1)} title="the steps a step earlier">⟲ EARLIER</Btn>
          <Btn onClick={() => a.rotate(1)} title="the steps a step later">LATER ⟳</Btn>
          {!a.isBeat && <Btn onClick={() => a.transpose(-1)} title="the notes a scale degree down">DEG −</Btn>}
          {!a.isBeat && <Btn onClick={() => a.transpose(1)} title="the notes a scale degree up">DEG +</Btn>}
        </div>
      )}
    </div>
  );
}

/** the step playing in the piece in hand, -1 none */
function usePlayStep(a: App): number {
  const cyc = usePlayhead(30);
  if (!a.engine.playing) return -1;
  const c = Math.floor(cyc);
  if (a.f.pieceAt(a.line, c).piece !== a.pc) return -1;
  const len = a.f.pieceLen(a.line, a.pc);
  return Math.floor((cyc - c) * len);
}

/** a beat's steps (as the FM-1 counts them: 4 a beat at 16, 3 at 12 ...) */
const beatSteps = (len: number) => (len % 4 === 0 ? len / 4 : len % 3 === 0 ? 3 : 4);

function StepHeader(props: { len: number; play: number }) {
  const a = useApp();
  const bs = beatSteps(props.len);
  return (
    <>
      <div class="corner" />
      {Array.from({ length: props.len }, (_, s) => (
        <div class={`col-head${a.cursor === s ? ' cursor' : ''}${props.play === s ? ' play' : ''}${s % bs === 0 ? ' beat' : ''}`}
          onClick={() => a.ui(() => { a.cursor = s; })}>{s % bs === 0 ? s / bs + 1 : '·'}</div>
      ))}
    </>
  );
}

// ---- a Pad: degrees up, steps across ----

/** a Pad's grid as tall as the screen lets it be (at least PAD_ROWS_MIN, at most PAD_ROWS_MAX): on a phone, from the
 * grid's top to the first screen's bottom; on a wide screen, the window below the sticky header and tabs */
function useFitRows(ref: { current: HTMLDivElement | null }) {
  const a = useApp();
  useEffect(() => {
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const g = ref.current, cell = g?.querySelector('.cell') as HTMLElement | null;
        if (!g || !cell) return;
        const gap = parseFloat(getComputedStyle(g).rowGap) || 0;
        const rowH = cell.offsetHeight + gap;
        const head = (g.querySelector('.col-head') as HTMLElement | null)?.offsetHeight ?? 0;
        let room: number;
        if (window.matchMedia('(min-width: 960px)').matches) {
          // a wide screen: the grid and its tools fill the window below the sticky header and tabs (scrolled to, past the
          // source and piece bars above it)
          const sticky = ['.header', '.tabs'].reduce((h, sel) => h + ((document.querySelector(sel) as HTMLElement | null)?.offsetHeight ?? 0), 0);
          const tools = (g.previousElementSibling as HTMLElement | null)?.offsetHeight ?? 0;
          room = window.innerHeight - sticky - 16 - tools - 6 - head - gap - 16;   // (the frame above and below, the tools' margin)
        } else {
          // a phone: the grid from where it starts to the first screen's bottom
          const top = g.getBoundingClientRect().top + window.scrollY - document.documentElement.clientTop;
          room = window.innerHeight - (top + head + gap) - 16;   // (16: the grid's frame below it)
        }
        a.setPadRows(Math.floor(room / rowH));
      });
    };
    fit();
    window.addEventListener('resize', fit);
    window.visualViewport?.addEventListener('resize', fit);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', fit); window.visualViewport?.removeEventListener('resize', fit); };
  }, [a, ref]);
}

function PadGrid() {
  const a = useApp();
  const f = a.f, li = a.line, p = a.pc, K = f.K;
  const len = f.pieceLen(li, p);
  const play = usePlayStep(a);
  const base = a.viewBase(li), ROWS = a.padRows;
  const gridRef = useRef<HTMLDivElement>(null);
  useFitRows(gridRef);
  const steps = Array.from({ length: len }, (_, s) => ({
    on: !!f.step(li, p, s, SF.ON), deg: f.step(li, p, s, SF.DEG), len: f.step(li, p, s, SF.LEN),
    ch: [f.step(li, p, s, SF.CH0), f.step(li, p, s, SF.CH1)].filter((c) => c !== K.NO_NOTE),
    ratchet: f.step(li, p, s, SF.RATCHET), chance: f.step(li, p, s, SF.CHANCE), cond: f.step(li, p, s, SF.COND),
  }));
  // which degree each step holds over from an earlier note (its LENGTH)
  const held: Map<number, number[]>[] = steps.map(() => new Map());
  steps.forEach((st, s) => {
    if (!st.on) return;
    for (let k = 1; k < st.len && s + k < len; k++) held[s + k].set(s, [st.deg, ...st.ch]);
  });
  const tap = (s: number, d: number) => {
    const st = steps[s];
    a.cursor = s;
    let sound = true;
    a.edit(() => {
      if (!st.on) { f.setStep(li, p, s, SF.ON, 1); f.setStep(li, p, s, SF.DEG, d); return; }
      if (st.deg === d) { f.setStep(li, p, s, SF.ON, 0); sound = false; return; }   // (its own note tapped: a rest)
      for (const c of [SF.CH0, SF.CH1]) if (f.step(li, p, s, c) === d) { f.setStep(li, p, s, c, K.NO_NOTE); sound = false; return; }
      if (a.chordMode) {   // (fl_ui.c: chord_toggle)
        for (const c of [SF.CH0, SF.CH1]) if (f.step(li, p, s, c) === K.NO_NOTE) { f.setStep(li, p, s, c, d); return; }
        f.setStep(li, p, s, SF.CH1, d);
        return;
      }
      f.setStep(li, p, s, SF.DEG, d);
    });
    if (sound) a.previewStep(s);
  };
  const rows = Array.from({ length: ROWS }, (_, r) => base + ROWS - 1 - r);
  // the notes out of sight, above and below (▲ and ▼ count them)
  let above = 0, below = 0;
  for (const st of steps) if (st.on) for (const d of [st.deg, ...st.ch]) { if (d > base + ROWS - 1) above++; else if (d < base) below++; }
  const bs = beatSteps(len);
  return (
    <div class="grid-wrap">
      <div class="grid-tools">
        <Btn on={above > 0} onClick={() => a.ui(() => { a.rowBase[li] = Math.min(DEG_MAX - ROWS + 1, base + 7); })}
          title={above ? `higher degrees (${above} note${above > 1 ? 's' : ''} up there)` : 'higher degrees'}>▲{above ? ` ${above}` : ''}</Btn>
        <Btn on={below > 0} onClick={() => a.ui(() => { a.rowBase[li] = Math.max(DEG_MIN, base - 7); })}
          title={below ? `lower degrees (${below} note${below > 1 ? 's' : ''} down there)` : 'lower degrees'}>▼{below ? ` ${below}` : ''}</Btn>
        <Btn on={a.chordMode} onClick={() => a.ui(() => { a.chordMode = !a.chordMode; })}
          title="tapping another degree on a step adds it to the step's chord (up to three notes)">+ CHORD NOTES</Btn>
        <div class="spacer" />
        <Btn onClick={() => a.generate()} title="a made-up piece: each press another variation">MAKE UP</Btn>
      </div>
      <div class="grid pad" ref={gridRef} style={{ '--n': len }}>
        <StepHeader len={len} play={play} />
        {rows.map((d) => (
          <>
            <div class={`row-head${d % 7 === 0 ? ' root' : ''}`}>
              <span>{d}</span><small>{noteName(f.degreeNote(li, d))}</small>
            </div>
            {steps.map((st, s) => {
              const main = st.on && st.deg === d, chord = st.on && st.ch.includes(d);
              const hold = [...held[s].values()].some((v) => v.includes(d));
              const cls = `cell${main ? ' on' : chord ? ' chord' : hold ? ' held' : ''}${a.cursor === s ? ' cursor' : ''}` +
                `${play === s ? ' play' : ''}${s % bs === 0 ? ' beat' : ''}${d % 7 === 0 ? ' root' : ''}`;
              return (
                <div class={cls} onPointerDown={(e) => { e.preventDefault(); tap(s, d); }}>
                  {main && (st.ratchet > 1 || st.chance || st.cond) ? (
                    <span class="marks">{st.ratchet > 1 ? `×${st.ratchet}` : ''}{st.chance ? '?' : ''}{st.cond ? '◇' : ''}</span>
                  ) : null}
                </div>
              );
            })}
          </>
        ))}
      </div>
    </div>
  );
}

// ---- a Chord line: a chord a step ----

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

function ChordGrid() {
  const a = useApp();
  const f = a.f, li = a.line, p = a.pc;
  const len = f.pieceLen(li, p);
  const play = usePlayStep(a);
  const bs = beatSteps(len);
  const cells: { s: number; w: number; on: boolean; text: string }[] = [];
  for (let s = 0; s < len;) {
    const on = !!f.step(li, p, s, SF.ON);
    const w = on ? Math.max(1, Math.min(f.step(li, p, s, SF.LEN), len - s)) : 1;
    cells.push({ s, w, on, text: on ? f.stepChordText(li, p, s) : '' });
    s += w;
  }
  return (
    <div class="grid-wrap">
      <div class="grid-tools">
        <div class="spacer" />
        <Btn onClick={() => a.generate()} title="a made-up progression: each press another">MAKE UP</Btn>
      </div>
      <div class="grid chord" style={{ '--n': len }}>
        <StepHeader len={len} play={play} />
        <div class="row-head"><span>♪</span></div>
        {cells.map((c) => (
          <div class={`cell chord-cell${c.on ? ' on' : ''}${a.cursor >= c.s && a.cursor < c.s + c.w ? ' cursor' : ''}` +
            `${play >= c.s && play < c.s + c.w ? ' play' : ''}`} style={{ gridColumn: `span ${c.w}` }}
            onClick={() => { a.ui(() => { a.cursor = c.s; }); if (c.on) a.previewStep(c.s); }}>
            {c.text || (c.s % bs === 0 ? '·' : '')}
          </div>
        ))}
      </div>
      <ChordPalette />
    </div>
  );
}

/** the FM-1's chord keys: I..VII (the scale's triad), their sevenths, the root flat or sharp, and Strudel Flow's chord kinds */
function ChordPalette() {
  const a = useApp();
  const f = a.f, li = a.line, p = a.pc, s = a.cursor, K = f.K;
  const on = !!f.step(li, p, s, SF.ON), deg = f.step(li, p, s, SF.DEG);
  const cq = f.step(li, p, s, SF.CH0), acc = f.step(li, p, s, SF.CH1);
  const auto = cq > 0 ? cq : 0;
  const set = (fn: () => void) => { a.edit(fn); a.previewStep(s); };
  const root = (d: number, seventh: boolean) => set(() => {
    f.setStep(li, p, s, SF.ON, 1); f.setStep(li, p, s, SF.DEG, d);
    f.setStep(li, p, s, SF.CH0, seventh ? 1 : 0); f.setStep(li, p, s, SF.CH1, K.NO_NOTE);
  });
  return (
    <div class="chord-palette">
      <div class="roman">
        {ROMAN.map((r, d) => <Btn on={on && deg === d && auto === 0} onClick={() => root(d, false)}>{r}</Btn>)}
      </div>
      <div class="roman">
        {ROMAN.map((r, d) => <Btn on={on && deg === d && auto === 1} onClick={() => root(d, true)}>{r}<sup>7</sup></Btn>)}
      </div>
      <div class="quals">
        <Btn on={on && acc === -1} disabled={!on} onClick={() => set(() => f.setStep(li, p, s, SF.CH1, acc === -1 ? K.NO_NOTE : -1))}>♭</Btn>
        <Btn on={on && acc === 1} disabled={!on} onClick={() => set(() => f.setStep(li, p, s, SF.CH1, acc === 1 ? K.NO_NOTE : 1))}>♯</Btn>
        {f.chordSyms.map((sym, q) => (
          <Btn on={on && cq === K.CQ_FIRST + q} onClick={() => set(() => {
            if (!on) { f.setStep(li, p, s, SF.ON, 1); f.setStep(li, p, s, SF.DEG, 0); f.setStep(li, p, s, SF.CH1, K.NO_NOTE); }
            f.setStep(li, p, s, SF.CH0, cq === K.CQ_FIRST + q ? 0 : K.CQ_FIRST + q);
          })}>{sym || 'maj'}</Btn>
        ))}
      </div>
    </div>
  );
}

// ---- a Beat: lanes down, steps across ----

function BeatGrid() {
  const a = useApp();
  const f = a.f, li = a.line, p = a.pc, K = f.K;
  const len = f.pieceLen(li, p);
  const play = usePlayStep(a);
  const bs = beatSteps(len);
  const lanes = Array.from({ length: K.LANES }, (_, l) => f.lane(li, p, l));
  const tap = (l: number, s: number) => {
    const on = !((lanes[l] >> s) & 1);
    a.cursor = s; a.lane[li] = l;
    a.edit(() => f.setLane(li, p, l, lanes[l] ^ (1 << s)));
    if (on) a.previewStep(s, l);
  };
  return (
    <div class="grid-wrap">
      <div class="grid-tools">
        <span class="hint">lane {f.drumNames[a.lane[li]].toUpperCase()}</span>
        <div class="spacer" />
        <Btn onClick={() => a.edit(() => f.setLane(li, p, a.lane[li], 0))} title="clear the lane in hand">CLEAR LANE</Btn>
        <Btn onClick={() => a.generate()} title="a made-up rhythm for the lane in hand (a Euclidean one)">MAKE UP</Btn>
      </div>
      <div class="grid beat" style={{ '--n': len }}>
        <StepHeader len={len} play={play} />
        {lanes.map((bits, l) => (
          <>
            <div class={`row-head lane${a.lane[li] === l ? ' sel' : ''}`}
              onClick={() => { a.ui(() => { a.lane[li] = l; }); a.previewStep(-1, l); }}>
              <span>{f.drumNames[l].toUpperCase()}</span>
            </div>
            {Array.from({ length: len }, (_, s) => (
              <div class={`cell${(bits >> s) & 1 ? ' on' : ''}${a.cursor === s ? ' cursor' : ''}${play === s ? ' play' : ''}${s % bs === 0 ? ' beat' : ''}`}
                onPointerDown={(e) => { e.preventDefault(); tap(l, s); }} />
            ))}
          </>
        ))}
      </div>
    </div>
  );
}

// ---- the step in hand: the FM-1's knobs with a step held ----

const CHANCE = ['ALWAYS', '75%', '50%', '25%'];
const VEL = ['NORM', 'ACC', 'SOFT'];
const FM1_ONLY = 'kept in the project and played by the FM-1; Strudel’s code has no place for it';

function StepPanel() {
  const a = useApp();
  const f = a.f, li = a.line, p = a.pc, s = a.cursor, K = f.K;
  const len = f.pieceLen(li, p);
  const get = (fld: number) => f.step(li, p, s, fld);
  const set = (fld: number, v: number) => a.edit(() => f.setStep(li, p, s, fld, v));
  const cyc = (fld: number, n: number, d: number) => set(fld, (((get(fld) + d) % n) + n) % n);
  const bs = beatSteps(len);
  const notes = [SF.CH0, SF.CH1].filter((c) => get(c) !== K.NO_NOTE).length;
  const lockCount = [SF.LK0, SF.LK1, SF.LK2, SF.LK3].filter((k) => get(k) !== K.LOCK_NONE).length;
  return (
    <Section title={`STEP ${Math.floor(s / bs) + 1}.${(s % bs) + 1}`} class="step-panel" right={
      <div class="row">
        <Btn onClick={() => a.moveCursor(-1)}>‹</Btn>
        <Btn onClick={() => a.moveCursor(1)}>›</Btn>
      </div>
    }>
      <div class="params">
        {!a.isBeat && <>
          <Stepper label="COND" text={f.condNames[get(SF.COND)]} onDelta={(d) => cyc(SF.COND, K.CONDS, d)}
            title="which of the piece's turns the step plays on (2:4: the second of every four)" />
          <Stepper label="RATCHET" text={get(SF.RATCHET)} onDelta={(d) => set(SF.RATCHET, get(SF.RATCHET) + d)} />
          <Stepper label="LENGTH" text={get(SF.LEN)} onDelta={(d) => set(SF.LEN, get(SF.LEN) + d)} />
          <Stepper label="CHANCE" text={CHANCE[get(SF.CHANCE)]} onDelta={(d) => set(SF.CHANCE, get(SF.CHANCE) + d)} />
          {!a.isChord && notes > 0 && (
            <Stepper label="ARP" text={f.arpNames[get(SF.ARP)]} onDelta={(d) => cyc(SF.ARP, K.ARPS, d)}
              title="the chord's notes one after another inside the step" />
          )}
        </>}
        <Stepper label="VELOCITY" badge="FM-1" title={FM1_ONLY} text={VEL[get(SF.VEL)]} onDelta={(d) => cyc(SF.VEL, K.VELS, d)} />
        <Stepper label="NUDGE" badge="FM-1" title={FM1_ONLY} text={get(SF.NUDGE) > 0 ? `+${get(SF.NUDGE)}` : get(SF.NUDGE)}
          onDelta={(d) => set(SF.NUDGE, get(SF.NUDGE) + d)} />
      </div>
      <div class="row wrap">
        {!a.isBeat && <Btn onClick={() => a.rest()} title="the step empty, and on to the next">REST</Btn>}
        {!a.isBeat && <Btn onClick={() => a.tie()} title="the note before held on over this step, and on">TIE</Btn>}
        <Btn onClick={() => a.edit(() => { const d = get(SF.DEG), on = get(SF.ON); f.clearStep(li, p, s); f.setStep(li, p, s, SF.DEG, d); if (a.isBeat) f.setStep(li, p, s, SF.ON, on); })}
          title="the step's modifiers back to their defaults">RESET STEP</Btn>
        {lockCount > 0 && (
          <Btn onClick={() => a.edit(() => [SF.LK0, SF.LK1, SF.LK2, SF.LK3].forEach((k) => f.setStep(li, p, s, k, K.LOCK_NONE)))}
            title={`this step locks ${lockCount} of the FM-1 instrument's macros`}>CLEAR {lockCount} LOCK{lockCount > 1 ? 'S' : ''}</Btn>
        )}
      </div>
    </Section>
  );
}

// ---- transforms: the firmware's own list, values, ranges and names ----

function Transforms() {
  const a = useApp();
  const f = a.f, li = a.line, K = f.K;
  const n = f.line(li, LF.NXF);
  return (
    <Section title="TRANSFORMS" right={
      <select class="add-xf" disabled={n >= K.XF} value=""
        onChange={(e) => { const k = +(e.target as HTMLSelectElement).value; (e.target as HTMLSelectElement).value = ''; if (k) a.edit(() => f.addXf(li, k)); }}>
        <option value="">{n >= K.XF ? 'full' : '+ add'}</option>
        {f.xfKinds.map((k) => <option value={k}>{f.kindNames[k]}</option>)}
      </select>
    }>
      {n === 0 && <div class="hint">None yet: a transform changes the whole chain (FAST, REV, EUCLID, SWING…).</div>}
      <div class="xfs">
        {Array.from({ length: n }, (_, i) => {
          const kind = f.xf(li, i);
          const params = f.xfParams(li, i);
          return (
            <div class="xf">
              <div class="xf-head">
                <select value={kind} onChange={(e) => a.edit(() => f.setXf(li, i, -1, +(e.target as HTMLSelectElement).value))}>
                  {f.xfKinds.map((k) => <option value={k}>{f.kindNames[k]}</option>)}
                </select>
                <div class="spacer" />
                <button class="btn icon" disabled={i === 0} onClick={() => a.edit(() => f.moveXf(li, i, -1))}>↑</button>
                <button class="btn icon" disabled={i === n - 1} onClick={() => a.edit(() => f.moveXf(li, i, 1))}>↓</button>
                <button class="btn icon" onClick={() => a.edit(() => f.removeXf(li, i))}>×</button>
              </div>
              <div class="params">
                {params.map((pr, k) => (
                  <Stepper label={pr.name} text={pr.text} onDelta={(d) => a.edit(() => f.xfDelta(li, i, k, d))}
                    badge={kind === K.FK_MOTION ? 'FM-1' : undefined} title={kind === K.FK_MOTION ? FM1_ONLY : undefined} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

function LineCode() {
  const a = useApp();
  const li = a.line, inst = a.f.line(li, LF.INST);
  a.f.compile();
  const fits = a.f.lineCompiled(li) || a.f.line(li, LF.MUTE);
  return (
    <Section title="CODE">
      <pre class="code">{a.f.lineCode(li)}<span class="dim">{a.sounds[inst].code}</span></pre>
      {!fits && Array.from({ length: a.f.K.PIECES }, (_, p) => !a.f.pieceEmpty(li, p)).some(Boolean) && (
        <div class="hint warn">Nothing of this line plays as it is (an empty chain, or too big for the FM-1’s pattern memory).</div>
      )}
    </Section>
  );
}
