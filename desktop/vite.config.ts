import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import electron from 'vite-plugin-electron';
import renderer from 'vite-plugin-electron-renderer';
import path from 'path';
import fs from 'fs';

export default defineConfig({
  plugins: [
    react(),
    electron([
      {
        entry: 'electron/main.ts',
        vite: {
          build: {
            outDir: 'dist-electron',
            rollupOptions: {
              external: ['electron']
            }
          }
        }
      }
    ]),
    {
      name: 'copy-preload',
      closeBundle() {
        const src = path.resolve(__dirname, 'electron/preload.cjs');
        const dest = path.resolve(__dirname, 'dist-electron/preload.cjs');
        fs.copyFileSync(src, dest);
        console.log('[copy-preload] Copied electron/preload.cjs to dist-electron/preload.cjs');
      }
    },
    renderer()
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src')
    }
  }
});
