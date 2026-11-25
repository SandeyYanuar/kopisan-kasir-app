import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Kasir Coffee Shop',
        short_name: 'Kasir',
        lang: 'id',
        display: 'standalone',
        start_url: '/',
        background_color: '#efe2cf',
        theme_color: '#efe2cf',
        icons: [{ src: '/ikon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
    }),
  ],
  // Hanya halaman aplikasi yang dipindai. Tanpa ini Vite ikut memindai halaman lain di folder proyek
  // (halaman promosi di situs/, hasil build Vercel), gagal, lalu memuat ulang halaman di tengah pemakaian.
  optimizeDeps: { entries: ['index.html'] },
  build: {
    rolldownOptions: {
      output: {
        // Pustaka yang jarang berubah dipisah supaya tetap tersimpan di tablet saat aplikasi diperbarui.
        codeSplitting: {
          groups: [
            { name: 'supabase', test: /node_modules[\\/]@supabase/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    exclude: ['tests/db/**', 'tests/e2e/**', 'node_modules/**'],
  },
});
