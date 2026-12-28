import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The ERP server (backend/) serves ../public, so the build goes there:
// public/index.html plus hashed files in public/assets. publicDir is off
// because the icons, manifest and service worker already live in ../public.
export default defineConfig({
  plugins: [react()],
  publicDir: false,
  build: {
    outDir: '../public',
    emptyOutDir: false,
    assetsDir: 'assets',
    chunkSizeWarningLimit: 4500,
  },
  server: {
    port: 5174,
    proxy: Object.fromEntries(
      ['/api', '/sync', '/ptis-logo.png', '/icon-', '/manifest.webmanifest', '/pdf-lib.min.js', '/card-studio.html', '/vendor']
        .map((p) => [p, process.env.ERP_API || 'http://localhost:5050']),
    ),
  },
});
