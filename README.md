# flowwave-web

[flowwave](https://github.com/klarh/flowwave) (the FM-1 firmware) in a browser, for desktop and phone, played through
[Strudel](https://strudel.cc). It's for when the FM-1 isn't with you.

**Play it: <https://klarh.github.io/flowwave-web/>**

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

`.github/workflows/pages.yml` builds the page and publishes it on every push to `main`. It needs Settings → Pages →
Source set to **GitHub Actions** (once). On a fork, the page is at `https://<user>.github.io/<repo>/`. The address is
HTTPS, so a phone plays sound with no certificate step. The workflow doesn't run emscripten or `npm test`: the core is
committed prebuilt, and the tests need Node ≥ 23 to run `.ts` directly. Run `npm run core` and `npm test` locally
before pushing a firmware update.

Projects are kept in each browser (localStorage), so a phone and a desktop each have their own. To move a song between
them, use FILE → SAVE .FLW / OPEN .FLW.

## Installing it (PWA)

On the hosted page, use the browser's install option: on iOS, Safari's Share → Add to Home Screen; on Android or
desktop Chrome, Install. It then opens full screen from its own icon, and works offline:

- **The page itself** (the app, the wasm core, the icons) is cached when it first loads.
- **Sounds are cached as they're played.** A kit, sample or soundfont heard once plays offline after that. One never
  played needs a network the first time. The synths (Saw Lead, Fat Bass, Supersaw…) need nothing.
- **Updates wait for you.** After a deploy, the page shows "A new version of flowwave is ready" with an UPDATE button.
  It never reloads by itself in the middle of playing.
- **On iOS, the installed app keeps its own storage,** apart from Safari's. Move a project between the two with
  SAVE/OPEN .FLW.

It's `vite-plugin-pwa` (Workbox), configured in `vite.config.ts`. The service worker runs only in a production build
(`npm run build && npm run preview`), never under `npm run dev`. The icons in `public/` are rendered from `icon.svg`.

## How it stays in sync with the FM-1

The song model doesn't live in this repo. It's [flowwave](https://github.com/klarh/flowwave)'s own C (`src/flow`),
compiled to WebAssembly. Only the compiled result, `src/core/flowcore.js`, is committed here. Next to it,
`src/core/source.json` records the flowwave commit it was built from, and the FILE tab links to that commit.

| | Where it comes from |
| --- | --- |
| lines, pieces, steps, chains, scenes, the song, perform | `src/flow/fl_graph.[ch]` (the structs and their limits) |
| each transform's values: names, ranges, how they read (`1/3`, `UP-DN`, `NOT 2:4`) | `fl_xf_param_*`, `fl_src_param_*` |
| the Strudel code each line plays | `fl_project_line_code`: the same text the FM-1's code view shows |
| chord names and voicings, scales, conditions, drum names | `fl_graph.c`, `fl_pat.c`, `fl_voicing.c`, `fl_mini.c` |
| `.flw` files | `fl_save.c`: the files `fm1_slots.py pull/push` moves to and from the device |

`core/fw_api.c` is a thin flat API over that (get/set a step's field, add a transform, the line's code). It names the
structs' fields, so a model change in the firmware breaks the core build instead of drifting quietly. The page then builds
its lists from what the core reports: the transform menu is every kind between `FK_FIRST_XF` and `FK_LAST_XF`, and each
transform's knobs are `fl_xf_param_count/name/text/delta`. A new transform, a new scale or a new condition in the firmware
shows up here with no page changes.

**After changing the firmware** (with a flowwave checkout next to this one, at `../flowwave`):

```
npm run core       # rebuilds src/core/flowcore.js from ../flowwave (or FLOWWAVE=/path npm run core); needs emscripten
npm test           # every transform at its extremes, chords, follow, songs, perform: Strudel must evaluate them; .flw round-trips
```

Build from a flowwave commit that's pushed: `npm run core` warns if it isn't, or if `src/flow` has uncommitted changes.
That way the page's link leads to the exact source. Commit `src/core/flowcore.js` and `src/core/source.json`, so the
page builds without emscripten. Two cases still need a hand edit:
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
  screen: a piano roll for PADs (as many degrees as the screen fits, 15 to 29, of the model's −24..48; the FM-1's keys
  enter 0..15), a chord palette (I–VII, sevenths, ♭/♯ and Strudel Flow's kinds) for CHORD lines, lanes
  for BEATs. KEYS (live play and recording) isn't here yet.
- **Undo** (ctrl+z) and autosave in the browser. Space is play/stop on desktop.
- **Tempo:** drag the BPM number (up or right is faster) or scroll on it. Tap it for a panel: type a tempo, jump by
  1/5/10, halve or double it, or pick a common one. TAP sets it from your taps, and `[` `]` nudge it on a keyboard
  (shift: by 10).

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
| `src/core/flowcore.js`, `source.json` | the built core (committed), and the flowwave commit it's from |
| `.github/workflows/pages.yml` | build and deploy to GitHub Pages |
| `scripts/build-core.sh` | emscripten build → `src/core/flowcore.js` (single file, wasm inlined) |
| `src/core/flow.ts` | the typed wrapper; field enums mirror `fw_api.c` |
| `src/audio.ts` | Strudel 1.3.0 (pinned to the firmware's diff-test version): the REPL, superdough, previews |
| `src/store.ts` | selection, undo, autosave, the program sent to Strudel, `fl_ui.c`'s editing helpers |
| `src/ui/` | the views (Preact) |
| `tests/core.test.ts` | the core against Strudel |
| `public/icon*.png`, `apple-touch-icon.png` | the app's icons (maskable has the artwork in the safe zone) |
| `public/phone.html` | dev: the app framed at two phone sizes, for checking layouts on a desktop |

## Licences

The page as a whole is [AGPL-3.0-or-later](LICENSE): it ships [Strudel](https://codeberg.org/uzu/strudel) (AGPL-3.0),
and so does flowwave's `fl_voicing.c`, a port of Strudel's voicing. `core/fw_api.c`, and flowwave's other `src/flow`
files compiled into `src/core/flowcore.js`, are [MPL-2.0](LICENSE-MPL-2.0.txt). MPL-2.0 s. 3.3 allows that combination.
Their source is at [klarh/flowwave](https://github.com/klarh/flowwave), at the commit in `src/core/source.json`. The FILE
tab links to both repos, as the AGPL asks of a page served over a network.
