/* SPDX-License-Identifier: MPL-2.0
 * flowwave-web: the FM-1 firmware's own project model (src/flow: fl_graph, fl_save, fl_pat, fl_mini), compiled to WebAssembly,
 * with a small flat API for the browser. One project lives here; the page reads and edits it through these calls, gets each
 * line's Strudel code from fl_project_line_code (exactly what the FM-1's code view shows), and saves .flw files the FM-1 loads.
 *
 * Everything song-shaped (what a step, piece, chain, transform, scene or song can hold, the names and ranges of a transform's
 * values, the code each one becomes) comes from the firmware's sources. This file only moves values across: it names the
 * fields of fl_graph.h, so a change there breaks this build instead of drifting quietly. */
#include <string.h>
#include <stdio.h>
#include <emscripten/emscripten.h>
#include "fl_graph.h"
#include "fl_save.h"
#include "fl_mini.h"

#define API EMSCRIPTEN_KEEPALIVE

static FlProject proj;
static FlProgram prog;
static char text[16384];
static uint8_t file[FL_SAVE_MAX + 64];
static uint32_t file_n;

static int clampi(int v, int lo, int hi) { return v < lo ? lo : v > hi ? hi : v; }
static int okl(int li) { return li >= 0 && li < FL_LINES; }
static FlLine *L(int li) { return &proj.line[clampi(li, 0, FL_LINES - 1)]; }
static FlPiece *P(int li, int pc) { return &L(li)->piece[clampi(pc, 0, FL_PIECES - 1)]; }
static FlStep *S(int li, int pc, int st) { return &P(li, pc)->step[clampi(st, 0, FL_STEPS - 1)]; }

/* ---- constants ---- */

enum {
    C_LINES, C_INSTR, C_PIECES, C_CHAIN, C_XF, C_STEPS, C_LANES, C_PARAMS, C_CHORD, C_LOCKS, C_LOCK_NONE, C_NO_NOTE,
    C_SCENES, C_HOLD_NONE, C_SONG, C_KINDS, C_FIRST_XF, C_LAST_XF, C_CONDS, C_VELS, C_ARPS, C_NUDGE_DIV, C_PERF_N,
    C_SCALES, C_CHORD_QUALS, C_CQ_FIRST, C_GATE_DEFAULT, C_SAVE_VERSION, C_SAVE_MAX, C_FK_PAD, C_FK_BEAT, C_FK_CHORD,
    C_FK_NONE, C_FK_MOTION, C_FK_GATE, C_FK_VOICE, C_DRUMS, C_COUNT
};
API int fw_const(int c)
{
    switch (c) {
    case C_LINES: return FL_LINES;
    case C_INSTR: return FL_INSTR;
    case C_PIECES: return FL_PIECES;
    case C_CHAIN: return FL_CHAIN;
    case C_XF: return FL_XF;
    case C_STEPS: return FL_STEPS;
    case C_LANES: return FL_LANES;
    case C_PARAMS: return FL_PARAMS;
    case C_CHORD: return FL_CHORD;
    case C_LOCKS: return FL_LOCKS;
    case C_LOCK_NONE: return FL_LOCK_NONE;
    case C_NO_NOTE: return FL_NO_NOTE;
    case C_SCENES: return FL_SCENES;
    case C_HOLD_NONE: return FL_HOLD_NONE;
    case C_SONG: return FL_SONG;
    case C_KINDS: return FK_COUNT;
    case C_FIRST_XF: return FK_FIRST_XF;
    case C_LAST_XF: return FK_LAST_XF;
    case C_CONDS: return FL_CONDS;
    case C_VELS: return FL_VELS;
    case C_ARPS: return FL_ARPS;
    case C_NUDGE_DIV: return FL_NUDGE_DIV;
    case C_PERF_N: return FL_PERF_N;
    case C_SCALES: return fl_scale_count();
    case C_CHORD_QUALS: return fl_chord_count();
    case C_CQ_FIRST: return FL_CQ_FIRST;
    case C_GATE_DEFAULT: return FL_GATE_DEFAULT;
    case C_SAVE_VERSION: return FL_SAVE_VERSION;
    case C_SAVE_MAX: return (int)FL_SAVE_MAX;
    case C_FK_PAD: return FK_PAD;
    case C_FK_BEAT: return FK_BEAT;
    case C_FK_CHORD: return FK_CHORD;
    case C_FK_NONE: return FK_NONE;
    case C_FK_MOTION: return FK_MOTION;
    case C_FK_GATE: return FK_GATE;
    case C_FK_VOICE: return FK_VOICE;
    case C_DRUMS: return fl_mini_drum_count();
    default: return 0;
    }
}

/* ---- names (static strings; the page copies them) ---- */

API const char *fw_kind_name(int k) { return fl_kind_name(k); }
API const char *fw_scale_name(int i) { return fl_scale_name(i); }
API const char *fw_key_name(int k) { return fl_key_name(k); }
API const char *fw_cond_name(int c) { return fl_cond_name(c); }
API int fw_cond_period(int c) { return fl_cond_period(c); }
API const char *fw_perf_name(int k) { return fl_perf_name(k); }
API const char *fw_arp_name(int a) { return fl_arp_name(a); }
API const char *fw_chord_sym(int q) { return fl_chord_sym(q); }
API const char *fw_drum_name(int lane) { return fl_mini_drum_name(lane); }
API int fw_vel_value(int v) { return fl_vel_value(v); }

/* ---- the project ---- */

API void fw_init(void) { fl_project_init(&proj); }
API void fw_demo(void) { fl_project_demo(&proj); }

enum { P_BPM, P_NSONG, P_SONG_ON, P_SONG_START, P_PERF, P_PERF_LINES };
API int fw_proj_get(int f)
{
    switch (f) {
    case P_BPM: return proj.bpm;
    case P_NSONG: return proj.nsong;
    case P_SONG_ON: return proj.song_on;
    case P_SONG_START: return (int)proj.song_start;
    case P_PERF: return proj.perf;
    case P_PERF_LINES: return proj.perf_lines;
    default: return 0;
    }
}
API void fw_proj_set(int f, int v)
{
    switch (f) {
    case P_BPM: proj.bpm = (uint16_t)clampi(v, 20, 300); break;
    case P_NSONG: proj.nsong = (uint8_t)clampi(v, 0, FL_SONG); break;
    case P_SONG_ON: proj.song_on = v ? 1 : 0; break;
    case P_SONG_START: proj.song_start = (uint32_t)(v < 0 ? 0 : v); break;
    case P_PERF: proj.perf = (uint16_t)(v & ((1 << FL_PERF_N) - 1)); break;
    case P_PERF_LINES: proj.perf_lines = (uint8_t)v; break;
    default: break;
    }
}
API int fw_hold_get(int li) { return okl(li) ? proj.hold[li] : FL_HOLD_NONE; }
API void fw_hold_set(int li, int pc) { if (okl(li)) proj.hold[li] = (uint8_t)(pc < 0 || pc >= FL_PIECES ? FL_HOLD_NONE : pc); }
API int fw_perf_every_get(int k) { return k >= 0 && k < FL_PERF_N ? proj.perf_every[k] : 0; }
API void fw_perf_every_set(int k, int n) { if (k >= 0 && k < FL_PERF_N) proj.perf_every[k] = (uint8_t)clampi(n, 0, 16); }

/* ---- a line ---- */

enum { L_KIND, L_INST, L_OCT, L_SCALE, L_KEY, L_MUTE, L_LEVEL, L_NCHAIN, L_NXF };
API int fw_line_get(int li, int f)
{
    const FlLine *l = L(li);
    switch (f) {
    case L_KIND: return l->kind;
    case L_INST: return l->inst;
    case L_OCT: return l->oct;
    case L_SCALE: return l->scale;
    case L_KEY: return l->key;
    case L_MUTE: return l->mute;
    case L_LEVEL: return l->level;
    case L_NCHAIN: return l->nchain;
    case L_NXF: return l->nxf;
    default: return 0;
    }
}
API void fw_line_set(int li, int f, int v)
{
    FlLine *l = L(li);
    switch (f) {
    case L_KIND: if (v == FK_PAD || v == FK_BEAT || v == FK_CHORD) l->kind = (uint8_t)v; break;
    case L_INST: l->inst = (uint8_t)clampi(v, 0, FL_INSTR - 1); break;
    case L_OCT: l->oct = (int8_t)clampi(v, 0, 7); break;
    case L_SCALE: l->scale = (int8_t)clampi(v, 0, fl_scale_count() - 1); break;
    case L_KEY: l->key = (int8_t)clampi(v, 0, 11); break;
    case L_MUTE: l->mute = v ? 1 : 0; break;
    case L_LEVEL: l->level = (uint8_t)clampi(v, 0, 100); break;
    case L_NCHAIN: l->nchain = (uint8_t)clampi(v, 1, FL_CHAIN); break;
    default: break;
    }
}
API void fw_line_reset(int li, int kind, int inst) { if (okl(li)) fl_line_init(L(li), kind, inst); }
API void fw_line_copy(int from, int to) { if (okl(from) && okl(to) && from != to) proj.line[to] = proj.line[from]; }
API int fw_chain_get(int li, int i) { return L(li)->chain[clampi(i, 0, FL_CHAIN - 1)]; }
API void fw_chain_set(int li, int i, int pc) { L(li)->chain[clampi(i, 0, FL_CHAIN - 1)] = (uint8_t)clampi(pc, 0, FL_PIECES - 1); }

/* the piece line li plays at cycle c (its hold, its chain, or the song's entry there); -1 nothing. *entry: the song's entry */
API int fw_piece_at(int li, int c, int *entry)
{
    const uint8_t *chain;
    int n;
    long local = c;
    if (!okl(li)) return -1;
    if (entry) *entry = -1;
    if (fl_song_active(&proj)) {
        const int e = fl_song_at(&proj, c, &local);
        if (entry) *entry = e;
        if (e < 0) return -1;
        n = fl_song_line(&proj, e, li, &chain);
    } else n = fl_line_chain(&proj, li, &chain);
    if (n <= 0) return -1;
    return chain[((local % n) + n) % n] % FL_PIECES;
}
API int fw_song_entry_at(int c) { long local; return fl_song_at(&proj, c, &local); }
API int fw_song_total(void) { return fl_song_total(&proj); }
API int fw_song_entry_start(int e) { return fl_song_entry_start(&proj, e); }

/* ---- transforms ---- */

API int fw_xf_get(int li, int i, int p)   /* p -1: its kind */
{
    const FlXf *x = &L(li)->xf[clampi(i, 0, FL_XF - 1)];
    return p < 0 ? x->kind : x->p[clampi(p, 0, FL_PARAMS - 1)];
}
API void fw_xf_set(int li, int i, int p, int v)
{
    FlXf *x = &L(li)->xf[clampi(i, 0, FL_XF - 1)];
    if (p < 0) fl_xf_init(x, v);
    else x->p[clampi(p, 0, FL_PARAMS - 1)] = (int8_t)v;
}
API int fw_xf_add(int li, int kind)
{
    FlLine *l = L(li);
    if (l->nxf >= FL_XF) return -1;
    fl_xf_init(&l->xf[l->nxf], kind);
    return l->nxf++;
}
API void fw_xf_remove(int li, int i)
{
    FlLine *l = L(li);
    if (i < 0 || i >= l->nxf) return;
    memmove(&l->xf[i], &l->xf[i + 1], (size_t)(l->nxf - i - 1) * sizeof l->xf[0]);
    l->nxf--;
    memset(&l->xf[l->nxf], 0, sizeof l->xf[0]);
}
API void fw_xf_move(int li, int i, int d)
{
    FlLine *l = L(li);
    const int j = i + d;
    FlXf t;
    if (i < 0 || i >= l->nxf || j < 0 || j >= l->nxf) return;
    t = l->xf[i]; l->xf[i] = l->xf[j]; l->xf[j] = t;
}
API int fw_xf_param_count(int li, int i) { return fl_xf_param_count(&L(li)->xf[clampi(i, 0, FL_XF - 1)]); }
API const char *fw_xf_param_name(int li, int i, int p) { return fl_xf_param_name(&L(li)->xf[clampi(i, 0, FL_XF - 1)], p); }
API const char *fw_xf_param_text(int li, int i, int p)
{
    fl_xf_param_text(&L(li)->xf[clampi(i, 0, FL_XF - 1)], clampi(p, 0, FL_PARAMS - 1), text, (int)sizeof text);
    return text;
}
API void fw_xf_param_delta(int li, int i, int p, int d) { fl_xf_param_delta(&L(li)->xf[clampi(i, 0, FL_XF - 1)], p, d); }

/* ---- the source's values (STEPS LEVEL SCALE KEY: the FM-1's K1..K4 on the source) ---- */

API int fw_src_param_count(int li) { return fl_src_param_count(L(li)); }
API const char *fw_src_param_name(int li, int i) { return fl_src_param_name(L(li), i); }
API const char *fw_src_param_text(int li, int pc, int i) { fl_src_param_text(L(li), P(li, pc), i, text, (int)sizeof text); return text; }
API void fw_src_param_delta(int li, int pc, int i, int d) { fl_src_param_delta(L(li), P(li, pc), i, d); }

/* ---- pieces and steps ---- */

API int fw_piece_len(int li, int pc) { return P(li, pc)->len; }
API void fw_piece_set_len(int li, int pc, int n) { P(li, pc)->len = (uint8_t)clampi(n, 1, FL_STEPS); }
API int fw_piece_empty(int li, int pc) { return fl_piece_empty(L(li), P(li, pc)); }
API void fw_piece_clear(int li, int pc) { fl_piece_init(P(li, pc)); }
API void fw_piece_copy(int li, int from, int tli, int to) { *P(tli, to) = *P(li, from); }
API int fw_lane_get(int li, int pc, int lane) { return P(li, pc)->lane[clampi(lane, 0, FL_LANES - 1)]; }
API void fw_lane_set(int li, int pc, int lane, int bits) { P(li, pc)->lane[clampi(lane, 0, FL_LANES - 1)] = (uint16_t)bits; }
API const char *fw_piece_mini(int li, int pc) { int f; fl_piece_mini(L(li), P(li, pc), text, (int)sizeof text, &f); return text; }

enum { S_ON, S_DEG, S_RATCHET, S_LEN, S_CHANCE, S_COND, S_CH0, S_CH1, S_LK0, S_LK1, S_LK2, S_LK3, S_VEL, S_NUDGE, S_ARP };
API int fw_step_get(int li, int pc, int st, int f)
{
    const FlStep *s = S(li, pc, st);
    switch (f) {
    case S_ON: return s->on;
    case S_DEG: return s->deg;
    case S_RATCHET: return s->ratchet;
    case S_LEN: return s->len;
    case S_CHANCE: return s->chance;
    case S_COND: return s->cond;
    case S_CH0: return s->chord[0];
    case S_CH1: return s->chord[1];
    case S_LK0: case S_LK1: case S_LK2: case S_LK3: return s->lk[f - S_LK0];
    case S_VEL: return fl_step_vel(s);
    case S_NUDGE: return fl_step_nudge(s);
    case S_ARP: return fl_step_arp(s);
    default: return 0;
    }
}
API void fw_step_set(int li, int pc, int st, int f, int v)
{
    FlStep *s = S(li, pc, st);
    switch (f) {
    case S_ON: s->on = v ? 1 : 0; break;
    case S_DEG: s->deg = (int8_t)clampi(v, -24, 48); break;
    case S_RATCHET: s->ratchet = (uint8_t)clampi(v, 1, 4); break;
    case S_LEN: s->len = (uint8_t)clampi(v, 1, FL_STEPS); break;
    case S_CHANCE: s->chance = (uint8_t)clampi(v, 0, 3); break;
    case S_COND: s->cond = (uint8_t)clampi(v, 0, FL_CONDS - 1); break;
    case S_CH0: case S_CH1: s->chord[f - S_CH0] = (int8_t)(v == FL_NO_NOTE ? FL_NO_NOTE : clampi(v, -24, 48)); break;
    case S_LK0: case S_LK1: case S_LK2: case S_LK3: s->lk[f - S_LK0] = (uint8_t)(v == FL_LOCK_NONE ? FL_LOCK_NONE : clampi(v, 0, 200)); break;
    case S_VEL: fl_step_set_vel(s, v); break;
    case S_NUDGE: fl_step_set_nudge(s, v); break;
    case S_ARP: fl_step_set_arp(s, v); break;
    default: break;
    }
}
API void fw_step_clear(int li, int pc, int st)   /* the step as an empty piece has it */
{
    FlPiece e;
    fl_piece_init(&e);
    *S(li, pc, st) = e.step[0];
}
/* a Chord line's step as Strudel writes it ("Am7"); a Pad step's chord root as a key name is not needed */
API const char *fw_step_chord_text(int li, int pc, int st) { fl_chord_text(fl_step_chord(L(li), S(li, pc, st)), text, (int)sizeof text); return text; }
/* a Chord line's step's notes as voicing() plays them (MIDI, up to 5, into out); returns how many */
API int fw_step_chord_notes(int li, int pc, int st, int *out)
{
    int mode, anchor, follow;
    fl_line_voice(L(li), &mode, &anchor, &follow);
    return fl_chord_notes(fl_step_chord(L(li), S(li, pc, st)), anchor, mode, out);
}
/* a Pad degree as a MIDI note, in the line's scale, key and octave (what a key press previews) */
API int fw_degree_note(int li, int deg)
{
    const FlLine *l = L(li);
    FlOut o;
    FVal v;
    memset(&o, 0, sizeof o);
    o.scale = (uint8_t)clampi(l->scale, 0, fl_scale_count() - 1);
    o.key = (uint8_t)clampi(l->key, 0, 11);
    o.octave = (uint8_t)clampi(l->oct, 0, 7);
    memset(&v, 0, sizeof v);
    v.kind = FV_DEGREE; v.n = (int16_t)deg;
    return fl_out_note(&o, v);
}

/* ---- scenes and the song ---- */

API int fw_scene_used(int k) { return proj.scene[clampi(k, 0, FL_SCENES - 1)].used; }
API int fw_scene_mute(int k) { return proj.scene[clampi(k, 0, FL_SCENES - 1)].mute; }
API int fw_scene_hold(int k, int li) { return proj.scene[clampi(k, 0, FL_SCENES - 1)].hold[clampi(li, 0, FL_LINES - 1)]; }
/* store: the lines' mutes and holds now (as the FM-1's SHIFT + white 9..16 in ARRANGE) */
API void fw_scene_store(int k)
{
    FlScene *sc = &proj.scene[clampi(k, 0, FL_SCENES - 1)];
    int i;
    sc->used = 1; sc->mute = 0;
    for (i = 0; i < FL_LINES; i++) { if (proj.line[i].mute) sc->mute |= (uint8_t)(1u << i); sc->hold[i] = proj.hold[i]; }
}
/* recall: back into the lines (a scene never stored: every line unmuted, on its chain) */
API void fw_scene_recall(int k)
{
    const FlScene *sc = &proj.scene[clampi(k, 0, FL_SCENES - 1)];
    int i;
    for (i = 0; i < FL_LINES; i++) {
        proj.line[i].mute = sc->used ? (uint8_t)(sc->mute >> i & 1u) : 0;
        proj.hold[i] = sc->used ? sc->hold[i] : FL_HOLD_NONE;
    }
}
API void fw_scene_clear(int k) { FlScene *sc = &proj.scene[clampi(k, 0, FL_SCENES - 1)]; memset(sc, 0, sizeof *sc); memset(sc->hold, FL_HOLD_NONE, sizeof sc->hold); }
API int fw_song_scene(int e) { return proj.song[clampi(e, 0, FL_SONG - 1)].scene; }
API int fw_song_bars(int e) { return proj.song[clampi(e, 0, FL_SONG - 1)].bars; }
API void fw_song_set(int e, int scene, int bars)
{
    FlSongEntry *s = &proj.song[clampi(e, 0, FL_SONG - 1)];
    s->scene = (uint8_t)clampi(scene, 0, FL_SCENES - 1);
    s->bars = (uint8_t)clampi(bars, 1, 64);
}

/* ---- code ---- */

/* line li's code as it plays in the project (holds, the song, perform), as Strudel's REPL reads it */
API const char *fw_line_code(int li) { fl_project_line_code(&proj, clampi(li, 0, FL_LINES - 1), text, (int)sizeof text, FL_CODE_STRUDEL); return text; }
/* the project compiled by the firmware's own engine: 0, or -1 when a line did not fit the FM-1's pools (it plays nothing there) */
API int fw_compile(void) { return fl_compile(&proj, &prog); }
API int fw_line_compiled(int li) { return okl(li) && prog.out[li].root >= 0; }

/* ---- files ---- */

static void sink_put(void *ctx, const uint8_t *b, uint32_t n)
{
    (void)ctx;
    if (file_n + n <= sizeof file) memcpy(file + file_n, b, n);
    file_n += n;
}
/* the project as a .flw: its bytes at fw_file(), returns their count */
API int fw_save(void)
{
    FlSink s;
    memset(&s, 0, sizeof s);
    s.put = sink_put;
    file_n = 0;
    return (int)fl_save(&proj, &s);
}
API uint8_t *fw_file(void) { return file; }
API int fw_file_cap(void) { return (int)sizeof file; }
/* n bytes put at fw_file() read in: FL_LOAD_OK (0) or FL_LOAD_ERR_* (the project as it was) */
API int fw_load(int n) { return fl_load_mem(&proj, file, (uint32_t)clampi(n, 0, (int)sizeof file)); }
API uint32_t fw_print(void) { return fl_save_print(&proj); }
