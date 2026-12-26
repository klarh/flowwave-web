// Checks the WebAssembly core (the firmware's own model) against Strudel 1.3.0, the version the firmware's diff test pins.
// Run after `npm run core` (a newer firmware): every transform, chord quality, condition and the song still make code that
// Strudel evaluates and queries, and .flw files round-trip byte for byte.
//   npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { evalScope } from '@strudel/core';
import { miniAllStrings } from '@strudel/mini';
import { evaluate } from '@strudel/transpiler';
import { Flow, LF, PF, SF } from '../src/core/flow.ts';

await evalScope(import('@strudel/core'), import('@strudel/mini'), import('@strudel/tonal'));
miniAllStrings();
const f = await Flow.load();
const K = f.K;

/** each line that plays: its code evaluated by Strudel and queried over 8 cycles */
async function checkProject(what: string) {
  f.compile();
  let lines = 0;
  for (let li = 0; li < K.LINES; li++) {
    if (!f.lineCompiled(li)) continue;
    const code = f.lineCode(li);
    let haps: unknown[];
    try {
      const { pattern } = (await evaluate(code)) as any;
      haps = pattern.queryArc(0, 8);
    } catch (e: any) {
      assert.fail(`${what}, line ${li + 1}: Strudel refused ${code}\n${e?.message ?? e}`);
    }
    assert.ok(Array.isArray(haps), `${what}, line ${li + 1}`);
    lines++;
  }
  return lines;
}

test('the demo is what the FM-1 shows', () => {
  f.demo();
  assert.equal(f.lineCode(0), 's("[bd ~@3]*4, [~@4 sd ~@3]*2, [hh ~]*8")');
  assert.equal(f.lineCode(1), 'n("0 ~@3 2 ~@3 4 ~@3 3 ~@3").scale("C2:major")');
});

test('names and limits come from the firmware', () => {
  assert.equal(f.kindNames.length, K.KINDS);
  assert.ok(f.xfKinds.length >= 18);
  assert.ok(f.xfKinds.every((k) => f.kindNames[k] && f.kindNames[k] !== '?'));
  assert.equal(f.scaleNames.length, K.SCALES);
  assert.equal(f.condNames.length, K.CONDS);
  assert.equal(f.chordSyms.length, K.CHORD_QUALS);
  assert.equal(f.perfNames.length, K.PERF_N);
});

test('every transform, at its ends, makes code Strudel plays', async () => {
  for (const kind of f.xfKinds) {
    for (const end of [-1, 1]) {
      f.demo();
      for (const li of [0, 1]) {
        const i = f.addXf(li, kind);
        const n = f.xfParams(li, i).length;
        for (let p = 0; p < n; p++) for (let k = 0; k < 40; k++) f.xfDelta(li, i, p, end);
      }
      await checkProject(`${f.kindNames[kind]} (${end < 0 ? 'low' : 'high'})`);
    }
  }
});

test('steps: chords, arps, ratchets, lengths, chances, conditions', async () => {
  f.init();
  const li = 1;
  for (let s = 0; s < 16; s++) {
    f.setStep(li, 0, s, SF.ON, 1);
    f.setStep(li, 0, s, SF.DEG, (s * 3) % 10 - 2);
    if (s % 3) f.setStep(li, 0, s, SF.COND, s % K.CONDS);   // (not with an arp'd chord: see the next test)
    f.setStep(li, 0, s, SF.CHANCE, s % 4);
    f.setStep(li, 0, s, SF.RATCHET, 1 + (s % 4));
    if (s % 3 === 0) { f.setStep(li, 0, s, SF.CH0, 2); f.setStep(li, 0, s, SF.CH1, 4); f.setStep(li, 0, s, SF.ARP, s % 4); }
    if (s % 5 === 0) f.setStep(li, 0, s, SF.LEN, 2);
  }
  assert.equal(await checkProject('pad steps'), 1);
});

// Known firmware limit (flowwave 3f1bce1): a step's mini-notation token is 32 bytes (fl_graph.c TOK). A NOT-condition over an
// UP-DOWN arp'd chord with a ratchet and a chance is longer, so it's cut off and the line plays nothing, on the FM-1 as here.
// When the firmware lifts it, this test fails: turn it into an ordinary check.
test('known limit: a long step token does not fit', () => {
  f.init();
  f.setStep(1, 0, 0, SF.ON, 1); f.setStep(1, 0, 0, SF.CH0, 2); f.setStep(1, 0, 0, SF.CH1, 4);
  f.setStep(1, 0, 0, SF.ARP, 3); f.setStep(1, 0, 0, SF.RATCHET, 4); f.setStep(1, 0, 0, SF.CHANCE, 1);
  f.setStep(1, 0, 0, SF.COND, f.condNames.indexOf('NOT 3:4'));
  f.compile();
  assert.equal(f.lineCompiled(1), false);
});

test('chord lines, every quality, and a pad following them', async () => {
  f.init();
  const ch = 2, pad = 3;
  f.setLine(ch, LF.KIND, K.FK_CHORD);
  f.setPieceLen(ch, 0, 16);
  for (let s = 0; s < 16; s++) {
    f.setStep(ch, 0, s, SF.ON, 1);
    f.setStep(ch, 0, s, SF.DEG, s % 7);
    f.setStep(ch, 0, s, SF.CH0, s < 2 ? s : K.CQ_FIRST + (s % K.CHORD_QUALS));
    f.setStep(ch, 0, s, SF.CH1, s % 3 === 0 ? -1 : s % 3 === 1 ? 1 : K.NO_NOTE);
  }
  for (let s = 0; s < 16; s += 2) { f.setStep(pad, 0, s, SF.ON, 1); f.setStep(pad, 0, s, SF.DEG, s / 2); }
  const v = f.addXf(pad, K.FK_VOICE);
  f.xfDelta(pad, v, 2, ch + 1);   // FOLLOW line 3
  assert.match(f.lineCode(pad), /\.set\(chord\(/);
  assert.equal(await checkProject('chords'), 2);
  assert.ok(f.stepChordNotes(ch, 0, 0).length >= 3);
});

test('chains, holds, scenes, the song and perform', async () => {
  f.demo();
  f.copyPiece(1, 0, 1, 1);
  f.setStep(1, 1, 2, SF.ON, 1);
  f.setChain(1, [0, 0, 1, 0]);
  f.setLine(0, LF.MUTE, 1); f.storeScene(0);
  f.setLine(0, LF.MUTE, 0); f.setHold(1, 1); f.storeScene(1);
  f.setHold(1, -1);
  f.setSong([{ scene: 0, bars: 2 }, { scene: 1, bars: 4 }, { scene: 5, bars: 1 }]);
  f.setProj(PF.SONG_ON, 1);
  f.setProj(PF.SONG_START, 3);
  assert.match(f.lineCode(1), /^n\(arrange\(\[2, /);
  assert.equal(f.pieceAt(0, 3).entry, 0);
  assert.equal(f.pieceAt(0, 3).piece, -1, 'line 1 is muted in scene 1');
  assert.equal(f.pieceAt(1, 5).piece, 1, 'line 2 holds B in scene 2');
  await checkProject('song');
  f.setProj(PF.PERF, (1 << K.PERF_N) - 1);
  for (let k = 0; k < K.PERF_N; k++) f.setPerfEvery(k, k % 4);
  await checkProject('perform');
});

test('.flw round-trips byte for byte', () => {
  f.demo();
  f.addXf(1, f.xfKinds[3]);
  f.setSong([{ scene: 2, bars: 3 }]);
  const a = f.save();
  assert.equal(a[0], 'F'.charCodeAt(0));
  f.init();
  assert.equal(f.load(a), 0);
  assert.deepEqual(f.save(), a);
  const bad = a.slice(); bad[bad.length - 1] ^= 0xff;
  assert.equal(f.load(bad), -4, 'a damaged file is refused');
});
