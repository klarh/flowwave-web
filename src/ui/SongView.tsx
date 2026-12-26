import { useApp, usePlayhead } from '../store';
import { PF } from '../core/flow';
import { Btn, Section, Stepper } from './widgets';

let cur = 0;   // the song's cursor (the page's)
const BARS = [1, 2, 3, 4, 6, 8, 12, 16];

/** SONG: scenes in order, each for some bars (Strudel's arrange) */
export function SongView() {
  const a = useApp();
  const cyc = usePlayhead(10);
  const f = a.f, K = f.K;
  const song = f.song();
  cur = Math.min(cur, song.length);
  const on = !!f.proj(PF.SONG_ON);
  const playing = a.engine.playing && on && song.length ? f.pieceAt(0, Math.floor(cyc)).entry : -1;
  const put = (s: typeof song) => a.edit(() => f.setSong(s));
  const sceneAt = (k: number) => {
    const s = [...song];
    if (cur >= s.length) {
      if (s.length >= K.SONG) { a.say('THE SONG IS FULL'); return; }
      s.push({ scene: k, bars: s.length ? s[s.length - 1].bars : 4 });
    } else s[cur] = { ...s[cur], scene: k };
    put(s);
    cur = Math.min(cur + 1, K.SONG);
  };
  const barsAt = (b: number) => {
    const i = cur >= song.length ? song.length - 1 : cur;
    if (i < 0) return;
    const s = [...song];
    s[i] = { ...s[i], bars: Math.max(1, Math.min(64, b)) };
    put(s);
  };
  const toggle = () => a.live(() => {
    f.setProj(PF.SONG_ON, on ? 0 : 1);
    f.setProj(PF.SONG_START, on ? 0 : a.nextBar());   // (on: from its top, at the next bar while playing)
  });
  const goTo = () => {
    const e = Math.min(cur, song.length - 1);
    if (e < 0) return;
    const total = f.songTotal();
    a.live(() => {
      f.setProj(PF.SONG_ON, 1);
      f.setProj(PF.SONG_START, ((((a.nextBar() - f.songEntryStart(e)) % total) + total) % total));
    });
    a.say(`TO S${e + 1} AT THE NEXT BAR`);
  };
  const ci = cur >= song.length ? song.length - 1 : cur;
  return (
    <div class="song-view">
      <Section title="SONG" right={<Btn on={on} onClick={toggle}>{on ? 'SONG ON' : 'SONG OFF'}</Btn>}>
        <div class="song">
          {song.map((e, i) => (
            <button class={`song-entry${cur === i ? ' cursor' : ''}${playing === i ? ' play' : ''}${f.sceneUsed(e.scene) ? '' : ' unused'}`}
              onClick={() => a.ui(() => { cur = i; })}>
              <b>{e.scene + 1}</b><small>{e.bars} bar{e.bars > 1 ? 's' : ''}</small>
            </button>
          ))}
          {song.length < K.SONG && (
            <button class={`song-entry add${cur >= song.length ? ' cursor' : ''}`} onClick={() => a.ui(() => { cur = song.length; })}>+</button>
          )}
        </div>
        <div class="label">SCENE {cur >= song.length ? '(a new entry)' : `of entry ${cur + 1}`}</div>
        <div class="scenes">
          {Array.from({ length: K.SCENES }, (_, k) => (
            <button class={`scene${f.sceneUsed(k) ? ' used' : ''}`} onClick={() => sceneAt(k)}>{k + 1}</button>
          ))}
        </div>
        {ci >= 0 && (
          <>
            <div class="label">BARS of entry {ci + 1}</div>
            <div class="row wrap">
              {BARS.map((b) => <Btn on={song[ci].bars === b} onClick={() => barsAt(b)}>{b}</Btn>)}
              <Stepper label="BARS" text={song[ci].bars} onDelta={(d) => barsAt(song[ci].bars + d)} />
            </div>
          </>
        )}
        <div class="row wrap">
          <Btn onClick={() => a.ui(() => { cur = Math.max(0, cur - 1); })}>‹</Btn>
          <Btn onClick={() => a.ui(() => { cur = Math.min(song.length, cur + 1); })}>›</Btn>
          <Btn disabled={!song.length} onClick={() => { const s = song.filter((_, i) => i !== ci); put(s); cur = Math.min(cur, s.length); }}>DELETE</Btn>
          <Btn disabled={!song.length || song.length >= K.SONG} onClick={() => { const s = [...song]; s.splice(ci + 1, 0, song[ci]); put(s); cur = ci + 1; }}>REPEAT</Btn>
          <Btn disabled={!song.length} onClick={() => { put([]); cur = 0; }}>CLEAR</Btn>
          <Btn disabled={!song.length || !a.engine.playing} onClick={goTo} title="jump to the entry at the cursor at the next bar">GO TO</Btn>
        </div>
        <div class="hint">
          While the song is on, each line plays in each entry what its scene gives it: muted, a held piece, or its own chain.
          Scenes are stored in ARRANGE; a scene never stored lets every line play its chain.
          {on && f.songTotal() > 0 && ` ${f.songTotal()} bars in all.`}
        </div>
      </Section>
    </div>
  );
}
