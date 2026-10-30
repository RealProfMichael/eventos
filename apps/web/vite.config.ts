import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    // Požadavky na /api jdou na backend → žádné CORS starosti při vývoji.
    proxy: { '/api': process.env.EVENTOS_API_PROXY ?? 'http://localhost:3000' },
  },
});
