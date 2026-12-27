import { useEffect, useRef, useState } from 'preact/hooks';
import { useApp, usePlayhead, type View } from '../store';
import { LF, PF } from '../core/flow';
import { INST_COLORS } from '../sounds';
import { RepeatButton, LETTERS } from './widgets';
import { StepView } from './StepView';
import { ChainView } from './ChainView';
import { SongView } from './SongView';
import { PerformView } from './PerformView';
import { SoundView } from './SoundView';
import { FileView } from './FileView';

const TABS: [View, string][] = [
  ['step', 'STEP'], ['chain', 'ARRANGE'], ['song', 'SONG'], ['perform', 'PERFORM'], ['sound', 'SOUND'], ['code', 'FILE'],
];

export function Shell() {
  const a = useApp();
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (e.code === 'Space') { e.preventDefault(); a.togglePlay(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? a.doRedo() : a.doUndo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); a.doRedo(); }
      else if (!e.ctrlKey && !e.metaKey && (e.code === 'BracketLeft' || e.code === 'BracketRight')) {   // [ ] tempo (shift: by 10)
        e.preventDefault();
        setBpm(a, a.f.proj(PF.BPM) + (e.code === 'BracketRight' ? 1 : -1) * (e.shiftKey ? 10 : 1));
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [a]);
  const view = a.view;
  const setView = (v: View) => a.ui(() => {
    if (a.view === 'perform' && v !== 'perform') {   // (leaving PERFORM turns every transform off, as on the FM-1)
      a.perfLatch = 0;
      if (a.f.proj(PF.PERF)) a.live(() => a.f.setProj(PF.PERF, 0));
    }
    a.view = v;
  });
  return (
    <div class="app">
      <Header />
      <Lines />
      <nav class="tabs">
        {TABS.map(([v, label]) => (
          <button class={`tab${view === v ? ' on' : ''}`} onClick={() => setView(v)}>{label}</button>
        ))}
      </nav>
      <main class="main">
        {view === 'step' && <StepView />}
        {view === 'chain' && <ChainView />}
        {view === 'song' && <SongView />}
        {view === 'perform' && <PerformView />}
        {view === 'sound' && <SoundView />}
        {view === 'code' && <FileView />}
      </main>
      {a.toast && <div class="toast">{a.toast}</div>}
      {a.engine.blocked && (
        <button class="audio-bar" onClick={() => a.engine.unlock()}>
          The browser is holding the sound back: tap here to turn audio on
        </button>
      )}
      {a.updateReady && (
        <div class="update-bar">
          <span>A new version of flowwave is ready.</span>
          <button class="btn" onClick={() => a.updateReady?.()}>UPDATE</button>
          <button class="btn icon" title="later" onClick={() => a.ui(() => { a.updateReady = null; })}>✕</button>
        </div>
      )}
      {a.engine.error && <div class="error-bar" title={a.engine.error}>Strudel: {a.engine.error}</div>}
    </div>
  );
}

const BPM_MIN = 20, BPM_MAX = 300;   // (fw_api.c clamps to these as well)
const PRESETS = [70, 85, 90, 100, 110, 120, 125, 128, 135, 140, 160, 174];

function setBpm(a: ReturnType<typeof useApp>, v: number) {
  const b = Math.round(Math.min(BPM_MAX, Math.max(BPM_MIN, v)));
  if (b !== a.f.proj(PF.BPM)) a.live(() => a.f.setProj(PF.BPM, b));
}

/** the BPM readout: drag it (up or right is faster) or scroll on it to change the tempo; a tap without a drag opens the panel */
function BpmValue(props: { onTap: () => void }) {
  const a = useApp();
  const drag = useRef<{ x: number; y: number; bpm: number; moved: boolean } | null>(null);
  const PX = 4;   // (pixels a BPM)
  return (
    <div class="bpm-value" title="drag or scroll to change the tempo, tap for more ([ and ] on a keyboard)"
      onPointerDown={(e) => {
        e.preventDefault();
        try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* (no capture: the drag still works over the readout) */ }
        drag.current = { x: e.clientX, y: e.clientY, bpm: a.f.proj(PF.BPM), moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dist = (e.clientX - d.x) - (e.clientY - d.y);   // (right and up both count as faster)
        if (!d.moved && Math.abs(dist) < 6) return;
        d.moved = true;
        setBpm(a, d.bpm + Math.trunc(dist / PX));
      }}
      onPointerUp={() => { const d = drag.current; drag.current = null; if (d && !d.moved) props.onTap(); }}
      onPointerCancel={() => { drag.current = null; }}
      onWheel={(e) => {
        e.preventDefault();
        if (e.deltaY) setBpm(a, a.f.proj(PF.BPM) + (e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 10 : 1));
      }}>
      <b>{a.f.proj(PF.BPM)}</b><small>BPM</small>
    </div>
  );
}

/** quicker tempo changes: type it, jump by 1/5/10, halve or double it, or pick a common one */
function TempoPanel(props: { onClose: () => void }) {
  const a = useApp();
  const bpm = a.f.proj(PF.BPM);
  const [text, setText] = useState(String(bpm));
  useEffect(() => { setText(String(bpm)); }, [bpm]);
  const commit = (raw: string) => { const v = parseInt(raw, 10); if (Number.isFinite(v)) setBpm(a, v); else setText(String(bpm)); };
  return (
    <>
      <div class="tempo-scrim" onPointerDown={props.onClose} />
      <div class="tempo-panel" role="dialog" aria-label="tempo">
        <div class="tempo-row">
          <input class="tempo-input" type="number" inputMode="numeric" min={BPM_MIN} max={BPM_MAX} value={text}
            onInput={(e) => setText((e.target as HTMLInputElement).value)}
            onBlur={(e) => commit((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { commit((e.target as HTMLInputElement).value); props.onClose(); } else if (e.key === 'Escape') props.onClose(); }} />
          <span class="tempo-unit">BPM</span>
          <div class="spacer" />
          <button class="btn" onClick={() => setBpm(a, bpm / 2)} title="half time">÷2</button>
          <button class="btn" onClick={() => setBpm(a, bpm * 2)} title="double time">×2</button>
          <button class="btn icon" onClick={props.onClose} title="close">✕</button>
        </div>
        <div class="tempo-steps">
          {[-10, -5, -1, 1, 5, 10].map((d) => (
            <RepeatButton class="btn" onStep={() => setBpm(a, a.f.proj(PF.BPM) + d)}>{d > 0 ? `+${d}` : `−${-d}`}</RepeatButton>
          ))}
        </div>
        <div class="tempo-presets">
          {PRESETS.map((p) => (
            <button class={`btn${p === bpm ? ' on' : ''}`} onClick={() => setBpm(a, p)}>{p}</button>
          ))}
        </div>
      </div>
    </>
  );
}

function Header() {
  const a = useApp();
  const cyc = usePlayhead(15);
  const taps = useRef<number[]>([]);
  const [panel, setPanel] = useState(false);
  const tap = () => {
    const now = performance.now();
    const t = taps.current.filter((x) => now - x < 2000);
    t.push(now);
    taps.current = t.slice(-5);
    if (t.length >= 2) {
      const gaps = t.slice(1).map((x, i) => x - t[i]);
      const avg = gaps.reduce((s, g) => s + g, 0) / gaps.length;
      const b = Math.round(60000 / avg);
      setBpm(a, b);
    }
  };
  let pos = '';
  if (a.engine.playing) {
    const bar = Math.floor(cyc), beat = Math.floor((cyc - bar) * 4);
    const song = a.f.song();
    const e = a.f.proj(PF.SONG_ON) && song.length ? a.f.pieceAt(0, bar).entry : -1;
    if (e >= 0) {
      const total = a.f.songTotal(), start = a.f.proj(PF.SONG_START);
      const r = ((((bar - start) % total) + total) % total) - a.f.songEntryStart(e);
      pos = `S${e + 1} ${r + 1}/${song[e].bars}`;
    } else pos = `${bar + 1}.${beat + 1}`;
  }
  return (
    <header class="header">
      <button class={`transport${a.engine.playing ? ' on' : ''}`} onClick={() => a.togglePlay()} title="play / stop (space)">
        {a.engine.loading ? '…' : a.engine.playing ? '■' : '▶'}
      </button>
      <div class="bpm">
        <RepeatButton class="stepper-btn" onStep={() => setBpm(a, a.f.proj(PF.BPM) - 1)}>‹</RepeatButton>
        <BpmValue onTap={() => setPanel(!panel)} />
        <RepeatButton class="stepper-btn" onStep={() => setBpm(a, a.f.proj(PF.BPM) + 1)}>›</RepeatButton>
      </div>
      <button class="btn tap" onPointerDown={tap}>TAP</button>
      <div class="pos">{pos}</div>
      <div class="spacer" />
      <button class="btn icon" disabled={!a.canUndo()} onClick={() => a.doUndo()} title="undo (ctrl+z)">↶</button>
      <button class="btn icon" disabled={!a.canRedo()} onClick={() => a.doRedo()} title="redo (ctrl+shift+z)">↷</button>
      {panel && <TempoPanel onClose={() => setPanel(false)} />}
    </header>
  );
}

function Lines() {
  const a = useApp();
  const cyc = usePlayhead(10);
  const f = a.f;
  return (
    <div class="lines">
      {Array.from({ length: f.K.LINES }, (_, li) => {
        const inst = f.line(li, LF.INST), mute = f.line(li, LF.MUTE);
        const kind = f.kindNames[f.line(li, LF.KIND)];
        const hold = f.hold(li);
        const playing = a.engine.playing && !mute && f.lineCompiled(li);
        const now = playing ? f.pieceAt(li, Math.floor(cyc)).piece : -1;
        const used = Array.from({ length: f.K.PIECES }, (_, p) => !f.pieceEmpty(li, p)).some(Boolean);
        return (
          <div class={`line-chip${a.line === li ? ' sel' : ''}${mute ? ' muted' : ''}${used ? '' : ' empty'}`}
            style={{ '--c': INST_COLORS[inst] }} onClick={() => a.selectLine(li)}>
            <div class="line-num">{li + 1}</div>
            <div class="line-info">
              <div class="line-kind">{kind}</div>
              <div class="line-sub">
                {a.sounds[inst]?.preset ?? ''}
              </div>
            </div>
            <div class="line-now">{now >= 0 ? LETTERS[now] : hold !== f.K.HOLD_NONE ? LETTERS[hold] : ''}</div>
            <button class={`mute${mute ? ' on' : ''}`} title="mute"
              onClick={(e) => { e.stopPropagation(); a.live(() => f.setLine(li, LF.MUTE, mute ? 0 : 1)); }}>M</button>
          </div>
        );
      })}
    </div>
  );
}
