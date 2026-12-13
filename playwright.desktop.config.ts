import { defineConfig } from '@playwright/test';

/**
 * Tests de l'application de bureau compilée (Electron).
 * Par défaut : out/win-unpacked/WorldMap.exe ; WORLDMAP_EXE permet de tester une version installée.
 */
export default defineConfig({
  testDir: 'tests/desktop',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-desktop' }]],
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
});
