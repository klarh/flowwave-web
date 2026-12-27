// SPDX-License-Identifier: AGPL-3.0-or-later (it ships Strudel); core/fw_api.c and the compiled firmware model are MPL-2.0
import { render } from 'preact';
import { Flow } from './core/flow';
import { App, setApp, getApp } from './store';
import { Shell } from './ui/Shell';
import { registerSW } from 'virtual:pwa-register';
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
  // The service worker (vite.config.ts): the page works offline once it's loaded, and can be installed. A new version
  // waits until UPDATE is tapped, so it never reloads in the middle of playing.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    const a = getApp();
    const updateSW = registerSW({
      onNeedRefresh() { a.ui(() => { a.updateReady = () => { a.persist(); updateSW(true); }; }); },
      onOfflineReady() { a.say('READY OFFLINE'); },
      onRegisteredSW(_url, reg) {   // (an app left open for days still hears about new versions: check hourly)
        if (reg) setInterval(() => { if (navigator.onLine) reg.update().catch(() => {}); }, 60 * 60 * 1000);
      },
    });
  }
}).catch((e) => {
  root.textContent = `flowwave could not start: ${e?.message ?? e}`;
});
