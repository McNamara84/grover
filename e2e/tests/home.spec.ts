import { expect, test, type Page } from '@playwright/test';

// The home page is Step 1 of the metadata assistant. Its navigation identifies the page.
function assistant(page: Page) {
  return page.getByRole('main').getByRole('navigation', { name: 'Metadata assistant' });
}

test.describe('server-rendered pages', () => {
  test.use({ javaScriptEnabled: false });

  test('shows the Step 1 placeholders without JavaScript', async ({ page }) => {
    const response = await page.goto('/');
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle('GROVER');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    const main = page.getByRole('main');
    await expect(assistant(page)).toHaveText('Metadata Assistant');
    for (const name of [
      'Draft bar', 'Intro', 'Info banner', 'Overview card 1', 'Overview card 2', 'Overview card 3',
      'Start a new metadata session', 'Resources',
    ]) {
      await expect(main.getByText(name, { exact: true })).toBeVisible();
    }
    // The context column only appears on ultrawide screens.
    await expect(main.getByText('Before you start', { exact: true })).toBeHidden();
    await expect(main.getByText('Draft in this browser', { exact: true })).toBeHidden();
  });

  test('returns home by keyboard after opening the changelog directly on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/changelog');
    const backLink = page.getByRole('main').getByRole('link', { name: 'Back to GROVER', exact: true });
    await expect(backLink).toHaveAttribute('href', '/');
    await expect(backLink).toBeInViewport();
    await page.getByRole('banner').getByRole('link', { name: 'GFZ Data Services' }).focus();
    await page.keyboard.press('Tab');
    await expect(backLink).toBeFocused();
    await expect(backLink).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/');
    await expect(assistant(page)).toBeVisible();
  });
});

// This suite also runs against the packaged release image in CI.
test('loads the local header artwork and font when the viewport changes', async ({ page, baseURL }) => {
  const origin = new URL('/', baseURL).origin;
  const assets = new Map<string, string>();
  page.on('response', response => {
    const url = new URL(response.url());
    if (response.ok() && url.origin === origin) {
      assets.set(url.pathname, response.headers()['content-type']);
    }
  });
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  const logo = page.getByRole('banner').getByRole('img', { name: 'GFZ Helmholtz Centre for Geosciences' });
  await expect(logo).toHaveJSProperty('currentSrc', `${origin}/brand/gfz-en.svg`);
  await page.setViewportSize({ width: 820, height: 800 });
  await expect(logo).toHaveJSProperty('currentSrc', `${origin}/brand/gfz-small.svg`);
  await logo.evaluate(element => (element as HTMLImageElement).decode());
  for (const name of ['gfz-en', 'gfz-small', 'gfz-data-services']) {
    expect(assets.get(`/brand/${name}.svg`)).toBe('image/svg+xml');
  }
  expect(assets.get('/fonts/instrument-sans.ttf')).toBe('font/ttf');
});

test('hydrates the page and handles browser history', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' || (message.type() === 'warning' && /hydrat/i.test(message.text()))) {
      errors.push(message.text());
    }
  });

  // The placeholders are already visible during SSR. History becomes usable during hydration.
  await page.addInitScript(() => {
    const register = window.addEventListener;
    window.addEventListener = function (...args: Parameters<typeof register>) {
      register.apply(this, args);
      if (args[0] === 'popstate') {
        performance.mark('grover-history-ready');
        window.addEventListener = register;
      }
    };
  });

  const wasm = page.waitForResponse(response => new URL(response.url()).pathname.endsWith('.wasm'));
  const style = page.waitForResponse(response => response.request().resourceType() === 'stylesheet');
  await page.goto('/');
  const bundle = await wasm;
  expect(bundle.status()).toBe(200);
  expect(bundle.headers()['content-type']).toContain('application/wasm');
  expect((await style).ok()).toBe(true);
  await page.waitForFunction(() => performance.getEntriesByName('grover-history-ready').length > 0);

  const main = page.getByRole('main');
  const home = assistant(page);
  await expect(home).toBeVisible();

  // Seed two entries in this document so that Back and Forward exercise the client-side router.
  await page.evaluate(() => {
    history.replaceState(null, '', '/browser-test-missing-page');
    history.pushState(null, '', '/');
  });
  await page.goBack();
  await expect(main).toHaveText('Page not found.');
  // The notice rendered in the browser is styled like a server-rendered one.
  await expect(main.getByRole('paragraph')).toHaveCSS('border-left-width', '4px');
  await page.goForward();
  await expect(home).toBeVisible();
  await expect(main.getByText('Resources', { exact: true })).toBeVisible();

  // GROVER has no form yet. Add a field to the current view to detect navigation that discards inputs.
  await home.evaluate(element => {
    const input = document.createElement('input');
    input.setAttribute('aria-label', 'Draft metadata');
    element.after(input);
  });
  const draft = page.getByRole('textbox', { name: 'Draft metadata' });
  await draft.fill('Draft project name');
  const historyLength = await page.evaluate(() => history.length);
  const footer = page.getByRole('contentinfo');
  await footer.getByRole('button', { name: /changelog$/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Release notes for GROVER' });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL('/');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(draft).toHaveValue('Draft project name');
  expect(await page.evaluate(() => history.length)).toBe(historyLength);

  await page.goto('/changelog');
  await page.waitForFunction(() => performance.getEntriesByName('grover-history-ready').length > 0);
  const banner = page.getByRole('banner');
  const heading = page.getByRole('main').getByRole('heading', { name: 'Release notes for GROVER' });
  await expect(heading).toBeVisible();
  // A full document navigation would discard this mark.
  await page.evaluate(() => performance.mark('before-home-click'));

  await page.getByRole('link', { name: 'Back to GROVER', exact: true }).click();
  await expect(page).toHaveURL('/');
  await expect(home).toBeVisible();
  expect(await page.evaluate(() => performance.getEntriesByName('before-home-click').length)).toBe(1);
  await page.goBack();
  await expect(heading).toBeVisible();
  await banner.getByRole('link', { name: 'GROVER home' }).click();
  await expect(page).toHaveURL('/');
  await expect(home).toBeVisible();
  expect(await page.evaluate(() => performance.getEntriesByName('before-home-click').length)).toBe(1);
  await page.goBack();
  await expect(heading).toBeVisible();
  await page.goForward();
  await expect(home).toBeVisible();
  await page.goBack();
  await expect(heading).toBeVisible();
  await page.reload();
  await page.waitForFunction(() => performance.getEntriesByName('grover-history-ready').length > 0);
  await expect(heading).toBeVisible();
  await expect(footer).toHaveCount(1);
  await expect(banner).toHaveCount(1);
  expect(errors).toEqual([]);
});
