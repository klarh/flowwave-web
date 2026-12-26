import type { ComponentChildren } from 'preact';
import { useRef } from 'preact/hooks';

/** a button that repeats while held (a knob's turn, on a touch screen) */
export function RepeatButton(props: { onStep: () => void; children: ComponentChildren; class?: string; disabled?: boolean; title?: string }) {
  const timer = useRef(0);
  const stop = () => { clearTimeout(timer.current); timer.current = 0; };
  const start = (e: PointerEvent) => {
    if (props.disabled) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    props.onStep();
    let delay = 380;
    const again = () => { props.onStep(); delay = Math.max(50, delay * 0.8); timer.current = window.setTimeout(again, delay); };
    timer.current = window.setTimeout(again, delay);
  };
  return (
    <button class={props.class} disabled={props.disabled} title={props.title}
      onPointerDown={start} onPointerUp={stop} onPointerCancel={stop} onPointerLeave={stop}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); props.onStep(); } }}>
      {props.children}
    </button>
  );
}

/** a value turned down and up: what a knob is on the FM-1 */
export function Stepper(props: { label: string; text: string | number; onDelta: (d: number) => void; badge?: string; title?: string; wide?: boolean }) {
  return (
    <div class={`stepper${props.wide ? ' wide' : ''}`} title={props.title}>
      <div class="stepper-label">{props.label}{props.badge && <span class="badge">{props.badge}</span>}</div>
      <div class="stepper-row">
        <RepeatButton class="stepper-btn" onStep={() => props.onDelta(-1)}>‹</RepeatButton>
        <div class="stepper-value">{props.text}</div>
        <RepeatButton class="stepper-btn" onStep={() => props.onDelta(1)}>›</RepeatButton>
      </div>
    </div>
  );
}

export function Btn(props: { onClick: () => void; children: ComponentChildren; on?: boolean; class?: string; disabled?: boolean; title?: string }) {
  return (
    <button class={`btn${props.on ? ' on' : ''}${props.class ? ' ' + props.class : ''}`} disabled={props.disabled} title={props.title}
      onClick={props.onClick}>{props.children}</button>
  );
}

export function Section(props: { title: string; children: ComponentChildren; right?: ComponentChildren; class?: string }) {
  return (
    <section class={`section${props.class ? ' ' + props.class : ''}`}>
      <div class="section-head"><h2>{props.title}</h2>{props.right}</div>
      {props.children}
    </section>
  );
}

const NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const noteName = (m: number) => (m < 0 ? '–' : `${NOTE[m % 12]}${Math.floor(m / 12) - 1}`);
export const LETTERS = 'ABCDEFGH';
