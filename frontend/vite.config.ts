import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const proxyTarget = env.VITE_DEV_PROXY_TARGET || 'http://localhost:4000';

  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': path.resolve(rootDir, 'src') } },
    server: {
      port: 5173,
      // In dev, /api/* is forwarded to the backend so no CORS is needed from the browser's view.
      proxy: { '/api': { target: proxyTarget, changeOrigin: true } },
    },
  };
});
