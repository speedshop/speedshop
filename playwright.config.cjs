// @ts-check
const path = require('node:path');
const { defineConfig } = require('@playwright/test');

const EXTERNAL_BASE_URL = process.env.BASE_URL;
const TEST_SERVER_PORT = Number(process.env.TEST_SERVER_PORT) || 4174;
const TEST_SERVER_URL = EXTERNAL_BASE_URL || `http://127.0.0.1:${TEST_SERVER_PORT}`;

module.exports = defineConfig({
  fullyParallel: true,
  testMatch: /\.spec\.cjs$/,
  timeout: 15000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 4,
  reporter: 'list',

  use: {
    baseURL: TEST_SERVER_URL,
    trace: 'on-first-retry',
    viewport: { width: 1920, height: 4000 },
  },

  projects: [
    {
      name: 'contract',
      testDir: path.resolve(__dirname, 'test/contract'),
      use: {
        browserName: 'chromium',
        ...(process.env.CI ? {} : { channel: 'chrome' }),
      },
    },
    {
      name: 'no-js',
      testDir: path.resolve(__dirname, 'test/no-js'),
      use: {
        browserName: 'chromium',
        javaScriptEnabled: false,
        ...(process.env.CI ? {} : { channel: 'chrome' }),
      },
    },
    {
      name: 'impl',
      testDir: path.resolve(__dirname, 'test/impl'),
      use: {
        browserName: 'chromium',
        ...(process.env.CI ? {} : { channel: 'chrome' }),
      },
    },
  ],

  ...(EXTERNAL_BASE_URL
    ? {}
    : {
        webServer: {
          command: `npx wrangler dev --port ${TEST_SERVER_PORT}`,
          url: `${TEST_SERVER_URL}/card?format=help`,
          reuseExistingServer: false,
          timeout: 60000,
        },
      }),
});
