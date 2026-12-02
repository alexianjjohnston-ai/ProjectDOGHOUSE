import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    host: '127.0.0.1',
    // The API checks Origin, so the dev proxy presents the API's own origin.
    proxy: { '/api': { target: 'http://127.0.0.1:25565', changeOrigin: true, headers: { origin: 'http://localhost:25565' } } },
  },
  build: { sourcemap: false, chunkSizeWarningLimit: 900 },
});
