import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// HTTPS=1 (npm run phone): a self-signed certificate, so a phone on the LAN gets a secure context (Strudel's audio worklets
// need one; plain http://<lan-ip> plays nothing). The phone will warn about the certificate once.
export default defineConfig({
  base: './',   // (served from any path: GitHub Pages, a phone on the LAN)
  plugins: [preact(), ...(process.env.HTTPS ? [basicSsl()] : [])],
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
});
