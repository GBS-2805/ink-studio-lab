import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(() => {
  return {
    base: '/ink-studio-lab/',
    server: {
      port: 3000,
      host: '0.0.0.0',
    },
    define: {
      /* Real build stamp: the boards screen deploy tag always shows when this
         bundle was actually built. */
      __BUILD_STAMP__: JSON.stringify(new Date().toISOString()),
    },
    build: {
      target: 'esnext',
      rollupOptions: {
        input: { main: path.resolve(__dirname, 'index.html'), harness: path.resolve(__dirname, 'harness.html') },
      },
    },
    plugins: [react()],
    resolve: {
      alias: [
        /* exact-match only, so the shim's own lucide import reaches the real package */
        { find: /^lucide-react$/, replacement: path.resolve(__dirname, 'components/lucideShim.tsx') },
        { find: '@', replacement: path.resolve(__dirname, '.') },
      ],
    },
  };
});
