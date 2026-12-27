import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, loadEnv, type Plugin} from 'vite';

// Tells the service worker every file of this build, so the browser version still
// opens offline after its first visit. Some scripts load only when they're needed.
function precacheList(): Plugin {
  let dir = '';
  return {
    name: 'precache-list',
    apply: 'build',
    configResolved(config) {
      dir = path.resolve(config.root, config.build.outDir);
    },
    writeBundle(_, bundle) {
      const worker = path.join(dir, 'sw.js');
      const files = Object.keys(bundle).filter((name) => name.startsWith('assets/')).map((name) => `/${name}`);
      const source = fs.readFileSync(worker, 'utf8');
      if (!source.includes('const ASSETS = [];')) throw new Error('sw.js has no ASSETS list to fill in');
      fs.writeFileSync(worker, source.replace('const ASSETS = [];', `const ASSETS = ${JSON.stringify(files)};`));
    },
  };
}

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [react(), tailwindcss(), precacheList()],
    define: {
      'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});
