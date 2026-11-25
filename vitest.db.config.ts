import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';

// Pengujian basis data berjalan terhadap proyek Supabase pengembangan (lihat .env).
export default defineConfig(({ mode }) => ({
  test: {
    include: ['tests/db/**/*.test.ts'],
    env: loadEnv(mode, process.cwd(), ''),
    testTimeout: 30_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
}));
