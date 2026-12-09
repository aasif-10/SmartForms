import { test, expect, chromium } from '@playwright/test';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distPath = path.resolve(__dirname, '../dist');
const testFormHtml = fs.readFileSync(path.resolve(__dirname, '../test-forms/index.html'), 'utf8');

let server: http.Server;
let baseUrl: string;

test.beforeAll(async () => {
  server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(testFormHtml);
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address && typeof address === 'object') {
        baseUrl = `http://127.0.0.1:${address.port}`;
      }
      resolve();
    });
  });
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test('loads extension popup and triggers save dialog on non-sensitive fields only', async () => {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: process.env.PW_HEADLESS !== 'false',
    args: [
      `--disable-extensions-except=${distPath}`,
      `--load-extension=${distPath}`,
      '--no-sandbox',
    ],
  });

  try {
    let [serviceWorker] = context.serviceWorkers();
    if (!serviceWorker) {
      serviceWorker = await context.waitForEvent('serviceworker');
    }

    const extensionId = serviceWorker.url().split('/')[2];
    expect(extensionId).toBeTruthy();

    // 1. Verify popup UI renders
    const popupPage = await context.newPage();
    await popupPage.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
    await expect(popupPage.getByRole('heading', { name: 'SmartForm Saver' })).toBeVisible();
    await popupPage.close();

    // 2. Verify content script behavior on test-forms/index.html
    const formPage = await context.newPage();
    await formPage.goto(baseUrl, { waitUntil: 'domcontentloaded' });

    const nameInput = formPage.locator('#f1-name');
    await nameInput.click();
    await nameInput.fill('Aasif Khan');
    await formPage.locator('#f1-email').click();

    const saveTitle = formPage.locator('#smartform-saver-shadow-host .sf-save-title');
    await expect(saveTitle).toHaveText('Save this information?', { timeout: 5000 });

    // Dismiss the save dialog
    await formPage.locator('#smartform-saver-shadow-host .sf-save-dismiss').click();

    // 3. Sensitive fields must never trigger a save prompt
    const passwordInput = formPage.locator('#f6-pass');
    await passwordInput.click();
    await passwordInput.fill('super-secret-password');
    await formPage.locator('#f6-user').click();

    await formPage.waitForTimeout(800);
    await expect(saveTitle).toHaveCount(0);
  } finally {
    await context.close();
  }
});
