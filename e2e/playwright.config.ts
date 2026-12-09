import { defineConfig, devices } from '@playwright/test'

import { APP_URL, ON_WORKPLACE } from './tests/target'

export default defineConfig({
  testDir: './tests',
  globalSetup: './globalSetup.ts',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  // The tests share the organization: one changes its settings for a while
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // A Workplace runs all but the tests of the stand-ins, the stack all but
  // those that need a Workplace
  grepInvert: ON_WORKPLACE ? /@stack/ : /@workplace/,
  reporter: [
    process.env.CI ? ['github'] : ['list'],
    ['html', { open: 'never', outputFolder: 'report' }]
  ],
  outputDir: 'results',
  use: {
    baseURL: APP_URL,
    locale: 'en-US',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    ...devices['Desktop Chrome'],
    // The stand-in SSO serves a self-signed certificate under the name "oidc"
    ignoreHTTPSErrors: !ON_WORKPLACE,
    launchOptions: {
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        // The browser reaches the stand-ins by their names in the stack
        ...(ON_WORKPLACE
          ? []
          : ['--host-resolver-rules=MAP oidc 127.0.0.1,MAP bbb 127.0.0.1'])
      ]
    },
    permissions: ['microphone', 'camera']
  }
})
