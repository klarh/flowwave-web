import { useApp } from '../store';
import { INST_COLORS, presetsFor, presetSound } from '../sounds';
import { Btn, Section } from './widgets';

/** SOUND: the four instruments. On the FM-1 these are Fune's engines; here, Strudel sounds (kept in this browser, not the .flw) */
export function SoundView() {
  const a = useApp();
  return (
    <div class="sound-view">
      {a.sounds.map((snd, i) => {
        const lines = a.linesOn(i);
        const hear = () => a.engine.preview(snd.type === 'kit' ? `s("bd sd").fast(2)${snd.code}` : `note("c3,g3,e4")${snd.code}`, 0.6);
        return (
          <Section title={`INSTRUMENT ${i + 1}`} class="inst-card" right={
            <span class="hint">{lines.length ? `lines ${lines.map((l) => l + 1).join(' ')}` : 'no lines'}</span>
          }>
            <div class="inst-bar" style={{ '--c': INST_COLORS[i] }} />
            <div class="row wrap">
              <Btn on={snd.type === 'kit'} onClick={() => a.setSound(i, presetSound('kit', 'TR-909'))}>DRUM KIT</Btn>
              <Btn on={snd.type === 'synth'} onClick={() => a.setSound(i, presetSound('synth', 'Saw Lead'))}>SYNTH</Btn>
              <select value={snd.preset} onChange={(e) => a.setSound(i, presetSound(snd.type, (e.target as HTMLSelectElement).value))}>
                {presetsFor(snd.type).map((p) => <option value={p.name}>{p.name}</option>)}
                {snd.preset === 'Custom' && <option value="Custom">Custom</option>}
              </select>
              <Btn onClick={hear}>HEAR</Btn>
            </div>
            <textarea class="code-edit" spellcheck={false} value={snd.code} rows={2}
              onChange={(e) => a.setSound(i, { ...snd, preset: 'Custom', code: (e.target as HTMLTextAreaElement).value })} />
          </Section>
        );
      })}
      <div class="hint pad-x">
        Each line’s code ends with its instrument’s: any Strudel methods (<code>.lpf(800).room(0.4)</code>). A drum kit makes
        its lines BEATs; a synth, PADs or CHORD lines, as on the FM-1.
      </div>
    </div>
  );
}
