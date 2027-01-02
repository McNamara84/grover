import { expect, test } from '@playwright/test';
import { bounds } from './bounds';

const currentVersion = 'v0.1.0dev';
const footerLinks = [
  ['Accessibility', 'https://www.gfz.de/erklaerung-zur-barrierefreiheit'],
  ['Data protection', 'https://gfz-data-services.gfz.de/about-us/data-protection'],
  ['Imprint', 'https://gfz-data-services.gfz.de/about-us/legal-notice'],
  ['GFZ on Instagram', 'https://www.instagram.com/gfz_potsdam/'],
  ['GFZ on YouTube', 'https://www.youtube.com/user/GFZvideos'],
  ['GFZ on Bluesky', 'https://bsky.app/profile/gfz.bsky.social'],
  ['GFZ on LinkedIn', 'https://de.linkedin.com/company/gfz-helmholtz-zentrum-fuer-geoforschung'],
] as const;

test.describe('shared footer without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('opens the external links in new tabs and the release notes in a dialog', async ({ page }) => {
    await page.goto('/');
    const footer = page.getByRole('contentinfo');
    const links = footer.getByRole('link');
    await expect(links).toHaveCount(footerLinks.length);
    for (const [index, [name, href]] of footerLinks.entries()) {
      const link = links.nth(index);
      await expect(link).toHaveAccessibleName(name);
      await expect(link).toHaveAttribute('href', href);
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener');
    }
    const information = footer.getByRole('navigation', { name: 'Site information' });
    const social = footer.getByRole('navigation', { name: 'GFZ social media' });
    await expect(information.getByRole('link')).toHaveCount(3);
    await expect(social.locator('a > svg[aria-hidden="true"]')).toHaveCount(4);

    const version = information.getByRole('button', { name: `${currentVersion} changelog` });
    const dialog = page.getByRole('dialog', { name: 'Release notes for GROVER' });
    await expect(dialog).toBeHidden();
    await version.focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
    await expect(page).toHaveURL('/');
    const currentRelease = dialog.getByRole('listitem').first();
    const heading = currentRelease.getByRole('heading', { level: 2 });
    await expect(heading.getByText(currentVersion, { exact: true })).toBeVisible();
    await expect(heading.getByText('Unreleased')).toBeVisible();
    const change = currentRelease.getByRole('listitem').filter({ hasText: 'Open the release notes from the version button' });
    await expect(change.getByText('Added', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(version).toBeFocused();
    await expect(footer).toHaveCount(1);
  });

  test('exposes a visible keyboard focus indicator in reading order', async ({ page }) => {
    await page.goto('/');
    const footer = page.getByRole('contentinfo');
    await page.getByRole('banner').getByRole('link', { name: 'GFZ Data Services' }).focus();
    const controls = footer.getByRole('link').or(footer.getByRole('button'));
    for (const control of await controls.all()) {
      await page.keyboard.press('Tab');
      await expect(control).toBeFocused();
      await expect(control).toHaveCSS('outline-style', 'solid');
    }
  });
});

test('the changelog dialog fits on a narrow screen and uses the page colors', async ({ page }) => {
  function readingColors(element: Element) {
    const text = getComputedStyle(element).color;
    for (let surface: Element | null = element; surface; surface = surface.parentElement) {
      const background = getComputedStyle(surface).backgroundColor;
      if (background !== 'rgba(0, 0, 0, 0)') {
        return { text, background };
      }
    }
    throw new Error('No page background found');
  }

  await page.setViewportSize({ width: 320, height: 240 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const home = await page.getByRole('main').evaluate(readingColors);
  await page.getByRole('contentinfo').getByRole('button', { name: /changelog$/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Release notes for GROVER' });
  await expect(dialog).toBeInViewport({ ratio: 1 });
  const heading = dialog.getByRole('heading', { name: 'Release notes for GROVER' });
  expect(await heading.evaluate(readingColors)).toEqual(home);
});

test('aligns the desktop footer with the reference on a short page', async ({ page }) => {
  await page.setViewportSize({ width: 1496, height: 700 });
  // The home page is taller than this window, so the check uses the short not-found page.
  await page.goto('/browser-test-missing-page');
  const footer = page.getByRole('contentinfo');
  const box = await bounds(footer);
  expect(box.left).toBe(0);
  expect(box.width).toBe(1496);
  expect(box.bottom).toBeCloseTo(700, 0);
  expect(box.height).toBeCloseTo(93, 0);

  const information = await bounds(footer.getByRole('navigation', { name: 'Site information' }));
  expect(information.left).toBeCloseTo(16, 0);
  const social = footer.getByRole('navigation', { name: 'GFZ social media' });
  const icons = social.getByRole('link');
  let previousRight = information.right;
  for (const icon of await icons.all()) {
    const target = await bounds(icon);
    expect(target.width).toBeGreaterThanOrEqual(44);
    expect(target.height).toBeGreaterThanOrEqual(44);
    expect(target.left).toBeGreaterThan(previousRight);
    expect(target.top + target.height / 2).toBeCloseTo(box.top + box.height / 2, 0);
    await expect(icon.locator('svg')).toBeVisible();
    previousRight = target.right;
  }
  const lastIcon = await bounds(icons.last().locator('svg'));
  expect(box.right - lastIcon.right).toBeCloseTo(46.5, 0);
});

test('stacks both link groups below the release notes on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 240 });
  await page.goto('/changelog');
  const footer = page.getByRole('contentinfo');
  const information = await bounds(footer.getByRole('navigation', { name: 'Site information' }));
  const social = await bounds(footer.getByRole('navigation', { name: 'GFZ social media' }));
  expect(social.top).toBeGreaterThanOrEqual(information.bottom);
  const imprint = await bounds(footer.getByRole('link', { name: 'Imprint' }));
  const version = await bounds(footer.getByRole('button', { name: /changelog$/ }));
  expect(version.top).toBeCloseTo(imprint.top, 0);
  expect(version.left).toBeGreaterThan(imprint.right);
  expect(information.left).toBeGreaterThanOrEqual(0);
  expect(social.right).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const lastChange = page.getByRole('main').getByRole('listitem').last();
  expect((await bounds(lastChange)).bottom).toBeLessThanOrEqual((await bounds(footer)).top);
  expect((await bounds(footer)).bottom).toBeGreaterThan(240);
});

test('reflows both footer link groups at 320 px with 32 px text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/changelog');
  await page.addStyleTag({ content: ':root { font-size: 32px; }' });

  const footer = page.getByRole('contentinfo');
  const availableWidth = await footer.evaluate(element => {
    const style = getComputedStyle(element);
    return element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  });
  for (const name of ['Site information', 'GFZ social media']) {
    const group = footer.getByRole('navigation', { name });
    expect.soft(await group.evaluate(element => element.scrollWidth), name).toBeLessThanOrEqual(availableWidth);

    const controls = group.getByRole('link').or(group.getByRole('button'));
    const overflowingControls = await controls.evaluateAll(elements => elements
      .filter(element => element.scrollWidth > element.clientWidth)
      .map(element => element.getAttribute('aria-label') ?? element.textContent));
    expect.soft(overflowingControls, name).toEqual([]);
    expect.soft((await bounds(controls.last())).top, name).toBeGreaterThan((await bounds(controls.first())).top);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
