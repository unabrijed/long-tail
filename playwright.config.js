import { defineConfig } from 'playwright/test';

const baseURL = process.env.CHART_TEST_URL || 'http://127.0.0.1:3145';
export default defineConfig({
  testDir: './apps/web/test',
  workers: 1,
  use: { baseURL, screenshot: 'only-on-failure' },
  webServer: process.env.CHART_TEST_URL
    ? undefined
    : {
        command: 'yarn workspace @tailsmith/web dev --hostname 127.0.0.1 --port 3145',
        url: baseURL,
        env: { NEXT_PUBLIC_API_URL: 'http://127.0.0.1:4145' },
      },
});
