import { defineConfig } from 'vite';
export default defineConfig({ root: import.meta.dirname, base: './', server: { fs: { strict: false } }, build: { outDir: '../../dist-bake', emptyOutDir: true, chunkSizeWarningLimit: 2000 } });
