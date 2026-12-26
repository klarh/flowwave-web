# flowwave-web

[flowwave](../flowwave) (the FM-1 firmware) in a browser, for desktop and phone, played through
[Strudel](https://strudel.cc). It's for when the FM-1 isn't with you.

```
npm install
npm run dev        # http://localhost:5173 on this computer
npm run phone      # https://<this computer's LAN address>:5173 for a phone (accept the self-signed certificate once)
npm run build      # dist/: static files, host anywhere (GitHub Pages, any web server; needs HTTPS for sound)
npm test           # the core against Strudel 1.3.0
```

The phone needs HTTPS because Strudel's audio worklets only run in a secure context. Plain `http://<lan-ip>` loads the
page but plays nothing. `localhost` counts as secure, so the desktop is fine without it.

## Hosting on GitHub Pages

`.github/workflows/pages.yml` builds the page and publishes it on every push to `main`. To turn it on, push this repo
to GitHub, then go to Settings → Pages and set Source to **GitHub Actions**. The page is then at
`https://<user>.github.io/<repo>/`. That address is HTTPS, so a phone plays sound with no certificate step. The
workflow doesn't run emscripten or `npm test`: the core is committed prebuilt, and the tests need Node ≥ 23 to run
`.ts` directly. Run `npm run core` and `npm test` locally before pushing a firmware update.

Projects are kept in each browser (localStorage), so a phone and a desktop each have their own. To move a song between
them, use FILE → SAVE .FLW / OPEN .FLW.

## How it stays in sync with the FM-1

The song model doesn't live in this repo. It's the firmware's own C, compiled to WebAssembly:

| | Where it comes from |
| --- | --- |
| lines, pieces, steps, chains, scenes, the song, perform | `../flowwave/src/flow/fl_graph.[ch]` (the structs and their limits) |
| each transform's values: names, ranges, how they read (`1/3`, `UP-DN`, `NOT 2:4`) | `fl_xf_param_*`, `fl_src_param_*` |
| the Strudel code each line plays | `fl_project_line_code`: the same text the FM-1's code view shows |
| chord names and voicings, scales, conditions, drum names | `fl_graph.c`, `fl_pat.c`, `fl_voicings.h`, `fl_mini.c` |
| `.flw` files | `fl_save.c`: the files `fm1_slots.py pull/push` moves to and from the device |

`core/fw_api.c` is a thin flat API over that (get/set a step's field, add a transform, the line's code). It names the
structs' fields, so a model change in the firmware breaks the core build instead of drifting quietly. The page then builds
its lists from what the core reports: the transform menu is every kind between `FK_FIRST_XF` and `FK_LAST_XF`, and each
transform's knobs are `fl_xf_param_count/name/text/delta`. A new transform, a new scale or a new condition in the firmware
shows up here with no page changes.

**After changing the firmware:**

```
npm run core       # rebuilds src/core/flowcore.js from ../flowwave (or FLOWWAVE=/path npm run core); needs emscripten
npm test           # every transform at its extremes, chords, follow, songs, perform: Strudel must evaluate them; .flw round-trips
```

Commit `src/core/flowcore.js` and `src/core/source.json` (the firmware commit it was built from, shown in FILE). That
way the page builds without emscripten. Two cases still need a hand edit:
- **A new field on a step, line or project** (like `level` was): add it to the enums in `core/fw_api.c` and to the
  matching table in `src/core/flow.ts`, then give it a control.
- **A new line kind**: give it a grid in `src/ui/StepView.tsx`.

A few editing gestures copy `fl_ui.c` rather than calling it (made-up pieces, rotate, transpose, tie, a line's kind
following its instrument). They're in `src/store.ts`, each marked with the `fl_ui.c` function it mirrors. `fl_ui.c`
itself is tied to Fune's screen and keys, so it can't be compiled in.

## What's different from the FM-1

- **The sound is Strudel's.** Each of the four instruments is a Strudel drum bank or a synth chain (SOUND tab: presets,
  or any Strudel methods). It plays Strudel's samples, soundfonts and superdough, not Fune's engines. A kit makes its
  lines BEATs, as Fune's drum engine does. The sounds are kept in the browser, not in the `.flw` (on the FM-1 they live
  in Fune's song file).
- **Strudel's code has no place for some things:** velocity, nudge, locks and MOTION. They're kept, edited (marked
  `FM-1`) and saved in the `.flw`, so the FM-1 plays them, but the browser doesn't. The firmware's own Strudel export
  has the same note.
- **Edits are heard at once**, not at the next bar. Strudel swaps the pattern in mid-cycle, at the same cycle position.
- **The UI is touch, not keys.** Same views (STEP, ARRANGE, SONG, PERFORM) and the same operations, laid out for a
  screen: a piano roll for PADs, a chord palette (I–VII, sevenths, ♭/♯ and Strudel Flow's kinds) for CHORD lines, lanes
  for BEATs. KEYS (live play and recording) isn't here yet.
- **Undo** (ctrl+z) and autosave in the browser. Space is play/stop on desktop.

## Moving a project between the two

FILE → SAVE .FLW, then on the computer with the FM-1 attached (from the firmware's checkout):

```
.venv/bin/python platforms/fm1hw/fm1_slots.py push flowwave.flw 1    # then LOAD slot 1 on the device
.venv/bin/python platforms/fm1hw/fm1_slots.py pull flow 1 song1.flw  # and back: FILE → OPEN .FLW
```

## Layout

| Where | What |
| --- | --- |
| `core/fw_api.c` | the WebAssembly core's API over the firmware's `src/flow` |
| `scripts/build-core.sh` | emscripten build → `src/core/flowcore.js` (single file, wasm inlined) |
| `src/core/flow.ts` | the typed wrapper; field enums mirror `fw_api.c` |
| `src/audio.ts` | Strudel 1.3.0 (pinned to the firmware's diff-test version): the REPL, superdough, previews |
| `src/store.ts` | selection, undo, autosave, the program sent to Strudel, `fl_ui.c`'s editing helpers |
| `src/ui/` | the views (Preact) |
| `tests/core.test.ts` | the core against Strudel |
| `public/phone.html` | dev: the app framed at two phone sizes, for checking layouts on a desktop |

## Licences

flowwave's `src/flow` (compiled into `src/core/flowcore.js`) is MPL-2.0, and so is `core/fw_api.c`. Unlike the firmware,
this page ships Strudel, which is AGPL-3.0. If you publish the page, publish its source under the AGPL too.
