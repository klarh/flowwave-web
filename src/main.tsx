// SPDX-License-Identifier: AGPL-3.0-or-later (it ships Strudel); core/fw_api.c and the compiled firmware model are MPL-2.0
import { render } from 'preact';
import { Flow } from './core/flow';
import { App, setApp, getApp } from './store';
import { Shell } from './ui/Shell';
import './styles.css';

const root = document.getElementById('app')!;
Flow.load().then((f) => {
  setApp(new App(f));
  (window as any).flowwave = getApp();   // (for poking at it from the console)
  // (audio may only start from a gesture: Strudel and its sounds load on the first touch, so the first ▶ is quick)
  // Every tap or key also (re)starts the AudioContext until the browser lets it run (a suspended context plays nothing).
  const gesture = () => { getApp().engine.init(); };
  for (const ev of ['pointerdown', 'pointerup', 'keydown', 'touchend']) window.addEventListener(ev, gesture, { capture: true });
  window.addEventListener('pagehide', () => getApp().persist());
  render(<Shell />, root);
}).catch((e) => {
  root.textContent = `flowwave could not start: ${e?.message ?? e}`;
});
