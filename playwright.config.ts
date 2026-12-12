import { defineConfig, devices } from '@playwright/test';

// E2E runs against a production build (`next build` + `next start`): guest-only (start never loads
// .env.development.local), static `/` and the real CSP. A separate port keeps it clear of `npm run dev`.
const PORT = 3100;

export default defineConfig({
    testDir: './tests/e2e',
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 1 : 0,
    reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
    use: {
        baseURL: `http://localhost:${PORT}`,
        trace: 'retain-on-failure',
        // Requests answered by a service worker never reach `page.route`, which would break the specs' mocks, and the
        // worker would precache every photo in every test. The offline spec opts back in (`serviceWorkers: 'allow'`).
        serviceWorkers: 'block',
    },
    projects: [
        { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
        { name: 'mobile', use: { ...devices['Pixel 7'] } },
    ],
    webServer: {
        command: `npm run build && npx next start -p ${PORT}`,
        url: `http://localhost:${PORT}`,
        // Always build fresh: a server left on :3100 (e.g. an orphaned `next start`) would otherwise be reused and
        // the tests would run against a stale build. Playwright then fails fast with "already used". Opt in to reuse
        // with PW_REUSE_SERVER=1 when you're deliberately serving an up-to-date build on :3100 yourself.
        reuseExistingServer: process.env.PW_REUSE_SERVER === '1',
        timeout: 240_000,
    },
});
