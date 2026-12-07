import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(() => {
  return {
    base: 'https://gbs-2805.github.io/ink-studio-lab/',
    build: {
      target: 'esnext',
      assetsInlineLimit: 100000000,
      outDir: 'dist-sf',
      emptyOutDir: true,
      cssCodeSplit: false,
      rollupOptions: {
        input: { main: path.resolve(__dirname, 'index.html') },
        output: { inlineDynamicImports: true },
      },
    },
    plugins: [react()],
    resolve: {
      alias: [
        { find: /^lucide-react$/, replacement: path.resolve(__dirname, 'components/lucideShim.tsx') },
        { find: '@', replacement: path.resolve(__dirname, '.') },
      ],
    },
  };
});
