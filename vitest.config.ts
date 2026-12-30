import { defineConfig } from 'vitest/config';
// `npm run test:slow` runs with --mode slow, which sets SLOW=1 for the slow tests (an env prefix would not work in cmd.exe or PowerShell)
export default defineConfig(({ mode }) => ({
  test: {
    include: ['packages/*/test/**/*.test.ts'],
    testTimeout: 600_000,
    pool: 'forks',
    env: mode === 'slow' || process.env.SLOW ? { SLOW: '1' } : {},
  },
}));
