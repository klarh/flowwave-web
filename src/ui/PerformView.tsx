import { useState } from 'preact/hooks';
import { useApp } from '../store';
import { LF, PF } from '../core/flow';
import { INST_COLORS } from '../sounds';
import { Btn, Section } from './widgets';

/** PERFORM: transforms held on the pads over the lines picked; latched, and on the first of every n cycles */
export function PerformView() {
  const a = useApp();
  const f = a.f, K = f.K;
  const perf = f.proj(PF.PERF), lines = f.proj(PF.PERF_LINES);
  const [latchMode, setLatchMode] = useState(false);
  const [everyFor, setEveryFor] = useState(-1);
  const held = (k: number) => (perf >> k) & 1;
  const setBit = (k: number, on: boolean) => a.live(() => { const p = f.proj(PF.PERF); f.setProj(PF.PERF, on ? p | (1 << k) : p & ~(1 << k)); });
  const down = (k: number) => {
    if (latchMode) {
      const l = (a.perfLatch >> k) & 1;
      a.perfLatch ^= 1 << k;
      setBit(k, !l);
      return;
    }
    if (!((a.perfLatch >> k) & 1)) setBit(k, true);
  };
  const up = (k: number) => { if (!latchMode && !((a.perfLatch >> k) & 1)) setBit(k, false); };
  return (
    <div class="perform-view">
      <Section title="PERFORM" right={
        <div class="row">
          <Btn on={latchMode} onClick={() => setLatchMode(!latchMode)} title="tap a pad to latch it on until tapped again">LATCH</Btn>
          <Btn onClick={() => { a.perfLatch = 0; a.live(() => f.setProj(PF.PERF, 0)); }}>ALL OFF</Btn>
        </div>
      }>
        <div class="perf-pads">
          {f.perfNames.map((name, k) => {
            const ev = f.perfEvery(k);
            return (
              <div class="pad-wrap">
                <button class={`perf-pad${held(k) ? ' on' : ''}${(a.perfLatch >> k) & 1 ? ' latched' : ''}`}
                  onPointerDown={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); down(k); }}
                  onPointerUp={() => up(k)} onPointerCancel={() => up(k)}>
                  {name}{ev > 1 ? <small>/{ev}</small> : null}
                </button>
                <button class={`every${everyFor === k ? ' on' : ''}`} onClick={() => setEveryFor(everyFor === k ? -1 : k)}
                  title="only the first of every n cycles">{ev > 1 ? `1 of ${ev}` : 'every'}</button>
              </div>
            );
          })}
        </div>
        {everyFor >= 0 && (
          <div class="every-pick">
            <div class="label">{f.perfNames[everyFor]}: on the first of every…</div>
            <div class="row wrap">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <Btn on={Math.max(1, f.perfEvery(everyFor)) === n} onClick={() => { a.live(() => f.setPerfEvery(everyFor, n === 1 ? 0 : n)); setEveryFor(-1); }}>
                  {n === 1 ? 'every' : n}
                </Btn>
              ))}
            </div>
          </div>
        )}
      </Section>
      <Section title="ACTS ON">
        <div class="line-toggles">
          {Array.from({ length: K.LINES }, (_, li) => (
            <button class={`lt${(lines >> li) & 1 ? ' on' : ''}`} style={{ '--c': INST_COLORS[f.line(li, LF.INST)] }}
              onClick={() => a.live(() => f.setProj(PF.PERF_LINES, f.proj(PF.PERF_LINES) ^ (1 << li)))}>{li + 1}</button>
          ))}
        </div>
      </Section>
      <Section title="MUTES">
        <div class="line-toggles">
          {Array.from({ length: K.LINES }, (_, li) => {
            const m = f.line(li, LF.MUTE);
            return (
              <button class={`lt mute-t${m ? ' on' : ''}`} style={{ '--c': INST_COLORS[f.line(li, LF.INST)] }}
                onClick={() => a.live(() => f.setLine(li, LF.MUTE, m ? 0 : 1))}>{li + 1}</button>
            );
          })}
        </div>
      </Section>
    </div>
  );
}
