import { useState } from 'preact/hooks';
import { useApp, usePlayhead } from '../store';
import { LF } from '../core/flow';
import { INST_COLORS } from '../sounds';
import { Btn, LETTERS, Section } from './widgets';

let arr = 0;   // the chain's cursor (the page's)

/** ARRANGE: a line's chain (the order its pieces play in, one a cycle), holds, the lines side by side, and the scenes */
export function ChainView() {
  const a = useApp();
  const cyc = usePlayhead(10);
  const f = a.f, li = a.line, K = f.K;
  const chain = f.chain(li);
  arr = Math.min(arr, chain.length);
  const hold = f.hold(li);
  const [storeMode, setStoreMode] = useState(false);
  const [copyTo, setCopyTo] = useState(-1);
  const write = (p: number) => {
    const c = [...chain];
    if (arr >= c.length) { if (c.length >= K.CHAIN) { a.say('THE CHAIN IS FULL'); return; } c.push(p); } else c[arr] = p;
    a.edit(() => f.setChain(li, c));
    arr = Math.min(arr + 1, K.CHAIN);
  };
  const del = () => {
    if (chain.length <= 1) { a.say('A CHAIN KEEPS ONE ENTRY'); return; }
    const c = chain.filter((_, i) => i !== Math.min(arr, chain.length - 1));
    a.edit(() => f.setChain(li, c));
    arr = Math.min(arr, c.length - 1);
  };
  const repeat = () => {
    if (chain.length >= K.CHAIN) { a.say('THE CHAIN IS FULL'); return; }
    const i = Math.min(arr, chain.length - 1), c = [...chain];
    c.splice(i + 1, 0, chain[i]);
    a.edit(() => f.setChain(li, c));
    arr = i + 1;
  };
  const playingEntry = (l: number) => {
    if (!a.engine.playing) return -1;
    if (f.hold(l) !== K.HOLD_NONE || f.pieceAt(l, Math.floor(cyc)).entry >= 0) return -1;
    const n = f.line(l, LF.NCHAIN);
    return Math.floor(cyc) % n;
  };
  const pe = playingEntry(li);
  return (
    <div class="chain-view">
      <Section title={`LINE ${li + 1}: CHAIN`} right={<span class="hint">one piece a bar</span>}>
        <div class="chain">
          {chain.map((p, i) => (
            <button class={`entry${arr === i ? ' cursor' : ''}${pe === i ? ' play' : ''}${f.pieceEmpty(li, p) ? ' empty' : ''}`}
              onClick={() => a.ui(() => { arr = i; })}>{LETTERS[p]}</button>
          ))}
          {chain.length < K.CHAIN && (
            <button class={`entry add${arr >= chain.length ? ' cursor' : ''}`} onClick={() => a.ui(() => { arr = chain.length; })}>+</button>
          )}
        </div>
        <div class="pieces big">
          {Array.from({ length: K.PIECES }, (_, p) => (
            <button class={`piece${f.pieceEmpty(li, p) ? '' : ' full'}`} onClick={() => write(p)}>{LETTERS[p]}</button>
          ))}
        </div>
        <div class="row wrap">
          <Btn onClick={() => a.ui(() => { arr = Math.max(0, arr - 1); })}>‹</Btn>
          <Btn onClick={() => a.ui(() => { arr = Math.min(chain.length, arr + 1); })}>›</Btn>
          <Btn onClick={del}>DELETE</Btn>
          <Btn onClick={repeat}>REPEAT</Btn>
          <Btn onClick={() => { a.edit(() => f.setChain(li, [a.pc])); arr = 1; }} title="the chain cleared to the piece in hand">CLEAR</Btn>
        </div>
        <div class="row wrap">
          <Btn on={hold !== K.HOLD_NONE} onClick={() => a.live(() => f.setHold(li, hold === a.pc ? -1 : a.pc))}
            title="the line loops the piece in hand instead of its chain">
            {hold !== K.HOLD_NONE ? `HOLDING ${LETTERS[hold]}` : `HOLD ${LETTERS[a.pc]}`}
          </Btn>
          <Btn onClick={() => a.live(() => { for (let l = 0; l < K.LINES; l++) f.setHold(l, -1); })}>ALL BACK TO CHAINS</Btn>
        </div>
      </Section>

      <Section title="LINES">
        <div class="overview">
          {Array.from({ length: K.LINES }, (_, l) => {
            const ch = f.chain(l), h = f.hold(l), mute = f.line(l, LF.MUTE), ple = playingEntry(l);
            return (
              <div class={`ov-row${l === li ? ' sel' : ''}${mute ? ' muted' : ''}`} style={{ '--c': INST_COLORS[f.line(l, LF.INST)] }}
                onClick={() => (copyTo >= 0 ? null : a.selectLine(l))}>
                <div class="ov-num">{l + 1}</div>
                <div class="ov-kind">{f.kindNames[f.line(l, LF.KIND)]}</div>
                <div class="ov-chain">
                  {h !== K.HOLD_NONE ? <span class="entry small hold">{LETTERS[h]}∞</span>
                    : ch.map((p, i) => <span class={`entry small${ple === i ? ' play' : ''}${f.pieceEmpty(l, p) ? ' empty' : ''}`}>{LETTERS[p]}</span>)}
                </div>
                {copyTo >= 0 ? (
                  <Btn disabled={l === copyTo} onClick={() => { a.edit(() => f.copyLine(copyTo, l)); a.say(`LINE ${copyTo + 1} COPIED ONTO ${l + 1}`); setCopyTo(-1); }}>HERE</Btn>
                ) : (
                  <button class={`mute${mute ? ' on' : ''}`} onClick={(e) => { e.stopPropagation(); a.live(() => f.setLine(l, LF.MUTE, mute ? 0 : 1)); }}>M</button>
                )}
              </div>
            );
          })}
        </div>
        <div class="row">
          {copyTo < 0
            ? <Btn onClick={() => setCopyTo(li)}>COPY LINE {li + 1} ONTO…</Btn>
            : <Btn on onClick={() => setCopyTo(-1)}>CANCEL COPY</Btn>}
        </div>
      </Section>

      <Section title="SCENES" right={<Btn on={storeMode} onClick={() => setStoreMode(!storeMode)}>{storeMode ? 'TAP ONE TO STORE' : 'STORE'}</Btn>}>
        <div class="scenes">
          {Array.from({ length: K.SCENES }, (_, k) => (
            <button class={`scene${f.sceneUsed(k) ? ' used' : ''}${storeMode ? ' storing' : ''}`}
              onClick={() => {
                if (storeMode) { a.edit(() => f.storeScene(k)); setStoreMode(false); a.say(`SCENE ${k + 1} STORED`); }
                else if (!f.sceneUsed(k)) a.say(`SCENE ${k + 1} IS EMPTY: STORE FIRST`);
                else { a.live(() => f.recallScene(k)); a.say(`SCENE ${k + 1}`); }
              }}>{k + 1}</button>
          ))}
        </div>
        <div class="hint">A scene is which lines are muted and which hold a piece. The SONG plays scenes in order.</div>
      </Section>
    </div>
  );
}
