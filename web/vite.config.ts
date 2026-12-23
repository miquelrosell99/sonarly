import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const allowedHosts = env.SONARLY_DEV_ALLOWED_HOSTS
    ? env.SONARLY_DEV_ALLOWED_HOSTS.split(',').map((h) => h.trim()).filter(Boolean)
    : [];

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      host: '0.0.0.0',
      port: 5173,
      allowedHosts,
      proxy: {
        '/api': env.SONARLY_DEV_API ?? 'http://localhost:3000',
        '/rest': env.SONARLY_DEV_API ?? 'http://localhost:3000',
      },
    },
    build: {
      outDir: 'dist',
      rolldownOptions: {
        treeshake: {
          moduleSideEffects(id: string) {
            return !id.includes('@dnd-kit');
          },
        },
        output: {
          advancedChunks: {
            groups: [
              { name: 'react', test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
              { name: 'tanstack', test: /[\\/]node_modules[\\/]@tanstack[\\/]/ },
              { name: 'dnd-kit', test: /[\\/]node_modules[\\/]@dnd-kit[\\/]/ },
              { name: 'wouter', test: /[\\/]node_modules[\\/]wouter[\\/]/ },
              { name: 'zustand', test: /[\\/]node_modules[\\/]zustand[\\/]/ },
            ],
          },
        },
      },
    },
    test: {
      environment: 'jsdom',
      exclude: ['e2e/**', '**/node_modules/**', '**/dist/**'],
      setupFiles: ['./src/vitest-setup.ts'],
    },
  };
});
