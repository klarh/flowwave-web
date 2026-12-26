import { useRef } from 'preact/hooks';
import { useApp } from '../store';
import { SOURCE } from '../core/flow';

const WEB_REPO = 'https://github.com/klarh/flowwave-web';
import { Btn, Section } from './widgets';

function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const el = document.createElement('a');
  el.href = url; el.download = name;
  document.body.appendChild(el); el.click(); el.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const utf8b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));

/** FILE: new, the demo, .flw to and from the FM-1, the whole program as Strudel */
export function FileView() {
  const a = useApp();
  const input = useRef<HTMLInputElement>(null);
  const code = a.exportStrudel();
  const open = async (e: Event) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const err = a.importFlw(new Uint8Array(await file.arrayBuffer()));
    a.say(err ? `NOT LOADED: ${err.toUpperCase()}` : `${file.name.toUpperCase()} LOADED`);
    (e.target as HTMLInputElement).value = '';
  };
  return (
    <div class="file-view">
      <Section title="PROJECT">
        <div class="row wrap">
          <Btn onClick={() => { if (confirm('Start a new, empty project? (Undo brings this one back.)')) a.newProject(false); }}>NEW</Btn>
          <Btn onClick={() => a.newProject(true)}>DEMO</Btn>
          <Btn onClick={() => input.current?.click()}>OPEN .FLW</Btn>
          <Btn onClick={() => download('flowwave.flw', a.exportFlw() as Uint8Array<ArrayBuffer>, 'application/octet-stream')}>SAVE .FLW</Btn>
          <input ref={input} type="file" accept=".flw,application/octet-stream" hidden onChange={open} />
        </div>
        <div class="hint">
          A <code>.flw</code> is the FM-1’s own project file: the lines, pieces, chains, transforms, scenes and song.
          To and from the device: <code>fm1_slots.py pull flow 1 song1.flw</code> and <code>fm1_slots.py push song1.flw 1</code>.
          The sounds aren’t in it (on the FM-1 they’re Fune’s song file). Everything here is also kept in this browser as you go.
        </div>
      </Section>
      <Section title="STRUDEL" right={
        <div class="row">
          <Btn onClick={() => { navigator.clipboard?.writeText(code); a.say('CODE COPIED'); }}>COPY</Btn>
          <Btn onClick={() => window.open(`https://strudel.cc/#${encodeURIComponent(utf8b64(code))}`, '_blank')}>STRUDEL.CC</Btn>
          <Btn onClick={() => download('flowwave.js', code, 'text/javascript')}>.JS</Btn>
        </div>
      }>
        <pre class="code big">{code}</pre>
      </Section>
      <div class="hint pad-x">
        Built from flowwave{' '}
        {SOURCE.repo && !SOURCE.commit.includes('+')
          ? <a href={`${SOURCE.repo}/tree/${SOURCE.commit}`} target="_blank" rel="noopener">{SOURCE.commit.slice(0, 7)}</a>
          : SOURCE.commit.slice(0, 7)}
        : “{SOURCE.subject}”. Velocities, nudges, locks and MOTION are kept for the FM-1 but not heard here.
      </div>
      <div class="hint pad-x">
        Source: <a href={WEB_REPO} target="_blank" rel="noopener">flowwave-web</a> (AGPL-3.0, with{' '}
        <a href="https://codeberg.org/uzu/strudel" target="_blank" rel="noopener">Strudel</a>) and{' '}
        <a href={SOURCE.repo ?? 'https://github.com/klarh/flowwave'} target="_blank" rel="noopener">flowwave</a>.
      </div>
    </div>
  );
}
