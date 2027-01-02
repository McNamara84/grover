import { expect, test } from '@playwright/test';
import { bounds } from './bounds';

const destinations = [
  ['GFZ Helmholtz Centre for Geosciences', 'https://www.gfz.de/en/'],
  ['GROVER home', '/'],
  ['Feedback', 'https://github.com/McNamara84/grover/issues/new'],
  ['GFZ Data Services', 'https://dataservices.gfz.de/'],
] as const;

test.describe('server-rendered header', () => {
  test.use({ javaScriptEnabled: false });

  for (const [path, status, width, nextLink] of [
    ['/', 200, 1440, 'Accessibility'],
    ['/changelog', 200, 320, 'Back to GROVER'],
    ['/unknown-page', 404, 820, 'Accessibility'],
  ] as const) {
    test(`links and keyboard navigation on ${path}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      expect((await page.goto(path))?.status()).toBe(status);
      const header = page.getByRole('banner');
      await expect(header).toHaveCount(1);
      await expect(header.getByRole('link')).toHaveCount(4);
      for (const [name, href] of destinations) {
        const link = header.getByRole('link', { name, exact: true });
        await expect(link).toHaveAttribute('href', href);
        if (href.startsWith('https://')) {
          await expect(link).toHaveAttribute('target', '_blank');
          await expect(link).toHaveAttribute('rel', 'noopener');
        } else {
          await expect(link).not.toHaveAttribute('target', '_blank');
        }
        await page.keyboard.press('Tab');
        await expect(link).toBeFocused();
        await expect(link).toHaveCSS('outline-style', 'solid');
      }
      await page.keyboard.press('Tab');
      await expect(page.getByRole('link', { name: nextLink, exact: true })).toBeFocused();

      const help = header.getByRole('navigation', { name: 'GROVER support' }).getByRole('button', { name: 'Help' });
      await expect(help).toBeDisabled();
      await help.scrollIntoViewIfNeeded();
      const before = await page.evaluate(() => ({ url: location.href, scroll: scrollY }));
      const box = await bounds(help);
      await page.mouse.click(box.left + box.width / 2, box.top + box.height / 2);
      expect(await page.evaluate(() => ({ url: location.href, scroll: scrollY }))).toEqual(before);
      await expect(page.getByRole('dialog')).toHaveCount(0);

      await header.getByRole('link', { name: 'GROVER home' }).click();
      await expect(page).toHaveURL('/');
      await expect(page.getByRole('main').getByRole('navigation', { name: 'Metadata assistant' })).toBeVisible();
    });
  }
});

for (const [width, wide, inset] of [
  [3440, true, 250], [1440, true, 32], [1280, true, 32], [1180, true, 32],
  [1120, true, 32], [1119, false, 20], [820, false, 20], [704, false, 20],
] as const) {
  test(`matches the ${wide ? 'Wide' : 'Compact'} header at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    const header = page.getByRole('banner');
    const gfz = header.getByRole('img', { name: destinations[0][0] });
    const home = header.getByRole('link', { name: 'GROVER home' });
    const subtitle = header.getByText('IGSN Metadata Generator');
    const alpha = header.locator('.header-status');
    const services = header.getByRole('link', { name: 'GFZ Data Services' });
    expect(await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].some(face => face.family.includes('Instrument Sans') && face.status === 'loaded');
    })).toBe(true);
    await header.evaluate(element => Promise.all([...element.querySelectorAll('img')].map(image => image.decode())));
    expect(await gfz.evaluate(image => new URL((image as HTMLImageElement).currentSrc).pathname))
      .toBe(wide ? '/brand/gfz-en.svg' : '/brand/gfz-small.svg');
    await expect(header).toHaveCSS('background-color', 'rgb(26, 62, 116)');
    await expect(home).toHaveCSS('font-size', '22px');
    await expect(home).toHaveCSS('font-weight', '700');
    await expect(alpha).toBeVisible();
    await expect(alpha).toHaveText('Closed Alpha');
    await expect(alpha).toHaveCSS('background-color', 'rgb(232, 238, 246)');
    await expect(alpha).toHaveCSS('font-weight', '600');
    await expect(subtitle).toBeVisible({ visible: wide });
    await expect(header.locator('.header-icon:visible')).toHaveCount(0);

    const box = await bounds(header);
    const logo = await bounds(gfz);
    const wordmark = await bounds(home);
    const servicesLink = await bounds(services);
    const servicesImage = await bounds(services.getByRole('img'));
    const helpText = await bounds(header.getByText('Help', { exact: true }));
    const feedbackText = await bounds(header.getByText('Feedback', { exact: true }));
    const gap = wide ? 40 : 24;
    expect(box.left).toBe(0);
    expect(box.top).toBe(0);
    expect(box.width).toBe(width);
    expect(box.height).toBe(wide ? 68 : 60);
    expect(logo.left).toBe(inset);
    expect(logo.height).toBeCloseTo(wide ? 36 : 32, 0);
    expect(logo.width).toBeCloseTo(wide ? 197.447 : 94.43, 0);
    expect(logo.top + logo.height / 2).toBeCloseTo(box.height / 2, 0);
    expect(wordmark.left - logo.right).toBeCloseTo(gap, 0);
    if (wide) {
      expect((await bounds(subtitle)).left - wordmark.right).toBeCloseTo(12, 0);
      await expect(subtitle).toHaveCSS('color', 'rgba(255, 255, 255, 0.8)');
    }
    const beforeBadge = wide ? await bounds(subtitle) : wordmark;
    expect((await bounds(alpha)).left - beforeBadge.right).toBeCloseTo(12, 0);
    expect(feedbackText.left - helpText.right).toBeCloseTo(24, 0);
    expect(servicesLink.left - feedbackText.right).toBeCloseTo(gap, 0);
    expect(box.right - servicesLink.right).toBeCloseTo(inset, 0);
    expect(servicesLink.width).toBeCloseTo(wide ? 198.354 : 158.683, 0);
    expect(servicesImage.width).toBeCloseTo(wide ? 190.77 : 152.62, 0);
    expect(servicesImage.height).toBeCloseTo(wide ? 31.39 : 25.11, 0);
    expect(servicesImage.left - servicesLink.left).toBeCloseTo(servicesLink.width * 0.0198, 0);
    expect(servicesImage.top + servicesImage.height / 2).toBeCloseTo(box.height / 2, 0);
  });
}

for (const [width, textSize] of [[703, 16], [390, 16], [320, 16], [320, 32]] as const) {
  test(`reflows the three mobile icons at ${width} px with ${textSize} px text`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/changelog');
    await page.addStyleTag({ content: `:root { font-size: ${textSize}px; }` });
    await page.evaluate(() => document.fonts.ready);
    const header = page.getByRole('banner');
    const help = header.getByRole('button', { name: 'Help' });
    const feedback = header.getByRole('link', { name: 'Feedback' });
    const alpha = header.locator('.header-status');
    await expect(help).toBeDisabled();
    await expect(alpha).toMatchAriaSnapshot('- text: Closed Alpha');
    await expect(header.getByText('IGSN Metadata Generator')).toBeHidden();
    for (const [control, icon] of [[alpha, 'lock'], [help, 'question-circle'], [feedback, 'chat-left-text']] as const) {
      await expect(control.locator(`[aria-hidden="true"] svg.bi-${icon}`)).toBeVisible();
      await expect(control.locator('.header-label')).toHaveCSS('clip-path', 'inset(50%)');
    }
    for (const control of [...await header.getByRole('link').all(), help]) {
      const box = await bounds(control);
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(width);
    }
    const home = await bounds(header.getByRole('link', { name: 'GROVER home' }));
    const status = await bounds(alpha);
    const navigation = await bounds(header.getByRole('navigation'));
    const services = await bounds(header.getByRole('link', { name: 'GFZ Data Services' }));
    if (width <= 390) {
      expect(navigation.top).toBeGreaterThanOrEqual(Math.max(home.bottom, status.bottom));
      expect(services.left >= navigation.right || services.top >= navigation.bottom).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}
