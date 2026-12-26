// The instruments' sounds. On the FM-1 these are Fune's engines and presets (kept in Fune's song file, not the .flw); here
// each of the four instruments is a Strudel sound: a drum kit (a sample bank) or a synth (a chain of Strudel methods).
// A line's kind follows its instrument, as on the FM-1: a kit plays a BEAT, a synth a PAD or a CHORD line.

export type InstSound = {
  type: 'kit' | 'synth';
  preset: string;   // a preset's name, or 'Custom'
  code: string;     // what's appended to the line's code: .bank("..") / .s("..")...
};

export type Preset = { name: string; code: string };

export const KITS: Preset[] = [
  { name: 'TR-909', code: '.bank("RolandTR909")' },
  { name: 'TR-808', code: '.bank("RolandTR808")' },
  { name: 'TR-707', code: '.bank("RolandTR707")' },
  { name: 'TR-606', code: '.bank("RolandTR606")' },
  { name: 'LinnDrum', code: '.bank("LinnDrum")' },
  { name: 'DMX', code: '.bank("OberheimDMX")' },
  { name: 'CR-78', code: '.bank("RolandCompurhythm78")' },
  { name: 'Casio RZ-1', code: '.bank("CasioRZ1")' },
  { name: 'Dirt', code: '' },
];

export const SYNTHS: Preset[] = [
  { name: 'Fat Bass', code: '.s("sawtooth").lpf(380).lpenv(4).lpq(7).decay(0.25).sustain(0.5).release(0.06).postgain(0.8)' },
  { name: 'Sub Bass', code: '.s("sine").decay(0.4).sustain(0.8).release(0.05).postgain(1.1)' },
  { name: 'Acid', code: '.s("sawtooth").lpf(500).lpenv(5).lpdecay(0.15).lpq(16).decay(0.2).sustain(0.4).postgain(0.6)' },
  { name: 'E.Piano', code: '.s("gm_epiano1").release(0.3).postgain(1.2)' },
  { name: 'Piano', code: '.s("gm_piano").release(0.3)' },
  { name: 'Saw Lead', code: '.s("sawtooth").lpf(2600).attack(0.005).release(0.12).delay(0.25).delaytime(0.1875).delayfeedback(0.35).postgain(0.5)' },
  { name: 'Square Lead', code: '.s("square").lpf(3000).release(0.1).postgain(0.45)' },
  { name: 'Supersaw', code: '.s("supersaw").lpf(2200).attack(0.01).release(0.3).room(0.3).postgain(0.45)' },
  { name: 'Warm Pad', code: '.s("sawtooth").attack(0.25).release(0.8).lpf(1400).room(0.6).roomsize(4).postgain(0.4)' },
  { name: 'Strings', code: '.s("gm_string_ensemble_1").attack(0.1).release(0.6).room(0.4)' },
  { name: 'Organ', code: '.s("gm_drawbar_organ").release(0.05).postgain(0.8)' },
  { name: 'Pluck', code: '.s("triangle").decay(0.18).sustain(0).release(0.05).delay(0.3).delaytime(0.125).postgain(0.9)' },
  { name: 'FM Bell', code: '.s("sine").fm(3.5).fmh(3.01).fmdecay(0.4).fmsustain(0).decay(0.8).sustain(0).postgain(0.7)' },
  { name: 'Chip Pulse', code: '.s("pulse").pw(0.25).decay(0.12).sustain(0.5).release(0.02).postgain(0.4)' },
  { name: 'Chip Triangle', code: '.s("triangle").crush(5).release(0.02).postgain(0.9)' },
];

export const presetsFor = (type: InstSound['type']) => (type === 'kit' ? KITS : SYNTHS);

export function presetSound(type: InstSound['type'], name: string): InstSound {
  const p = presetsFor(type).find((x) => x.name === name) ?? presetsFor(type)[0];
  return { type, preset: p.name, code: p.code };
}

/** the FM-1's starting sounds (Classic, Fat Bass, E.Piano, Saw Lead), as near as Strudel has them */
export const defaultSounds = (): InstSound[] => [
  presetSound('kit', 'TR-909'),
  presetSound('synth', 'Fat Bass'),
  presetSound('synth', 'E.Piano'),
  presetSound('synth', 'Saw Lead'),
];

export const INST_COLORS = ['#ff9f43', '#5ad1c8', '#b392f0', '#f472b6'];
