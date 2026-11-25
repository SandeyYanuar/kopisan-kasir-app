import { defineConfig, devices } from '@playwright/test';

// Uji alur di browser. Berjalan terhadap proyek Supabase pengembangan (lihat .env).
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5180',
    // Tablet Android posisi mendatar.
    viewport: { width: 1280, height: 800 },
    hasTouch: true,
    locale: 'id-ID',
    timezoneId: 'Asia/Jakarta',
    // Pembukaan halaman masuk dilewati supaya uji tidak menunggu gerakannya.
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'tablet', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, hasTouch: true, reducedMotion: 'reduce' } }],
  webServer: {
    command: 'npx vite --port 5180 --strictPort',
    url: 'http://localhost:5180',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
