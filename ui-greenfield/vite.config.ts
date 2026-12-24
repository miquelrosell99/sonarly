import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: process.env.SONARLY_UI_HOST ?? '127.0.0.1',
    port: Number(process.env.SONARLY_UI_PORT ?? 43131),
    strictPort: true,
  },
  preview: {
    host: process.env.SONARLY_UI_HOST ?? '127.0.0.1',
    port: Number(process.env.SONARLY_UI_PORT ?? 43131),
    strictPort: true,
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react-vendor', test: /node_modules\/(?:react|react-dom|scheduler)\// },
            { name: 'react-aria', test: /react-aria-components|@react-aria|@react-stately/ },
          ],
        },
      },
    },
  },
});
