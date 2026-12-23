import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: '/',
  plugins: [react(), tailwindcss()],
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        superAdmin: resolve(__dirname, 'super-admin.html'),
      },
      output: {
        manualChunks(id) {
          const normalized = String(id || '').replace(/\\/g, '/');
          if (!normalized.includes('/node_modules/')) return undefined;
          if (
            normalized.includes('/node_modules/react/') ||
            normalized.includes('/node_modules/react-dom/') ||
            normalized.includes('/node_modules/scheduler/')
          ) {
            return 'react-vendor';
          }
          if (normalized.includes('/node_modules/@supabase/')) {
            return 'supabase-vendor';
          }
          if (normalized.includes('/node_modules/lucide-react/')) {
            return 'icons-vendor';
          }
          if (
            normalized.includes('/node_modules/jspdf/') ||
            normalized.includes('/node_modules/html2canvas/')
          ) {
            return 'pdf-vendor';
          }
          if (normalized.includes('/node_modules/xlsx/')) {
            return 'xlsx-vendor';
          }
          if (normalized.includes('/node_modules/html5-qrcode/')) {
            return 'qr-vendor';
          }
          if (normalized.includes('/node_modules/jszip/')) {
            return 'zip-vendor';
          }
          return undefined;
        },
      },
    },
  },
});
