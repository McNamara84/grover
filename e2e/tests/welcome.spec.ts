import { expect, test } from '@playwright/test';
import { allBounds, bounds } from './bounds';

// Viewport width, layout stage, inline inset, navigation width (0 for the stepper), column gap,
// top padding and bottom padding. Each threshold is covered at its first and last pixel.
const stages = [
  [5120, 'Ultrawide', 1090, 300, 40, 48, 64],
  [3440, 'Ultrawide', 250, 300, 40, 48, 64],
  [2560, 'Ultrawide', 32, 300, 40, 48, 64],
  [2559, 'Laptop', 32, 260, 24, 32, 48],
  [1920, 'Laptop', 32, 260, 24, 32, 48],
  [1440, 'Laptop', 32, 260, 24, 32, 48],
  [1439, 'Laptop HD', 24, 220, 20, 24, 32],
  [1280, 'Laptop HD', 24, 220, 20, 24, 32],
  [1200, 'Laptop HD', 24, 220, 20, 24, 32],
  [1199, 'Tablet', 20, 0, 0, 20, 32],
  [1180, 'Tablet', 20, 0, 0, 20, 32],
  [820, 'Tablet', 20, 0, 0, 20, 32],
  [704, 'Tablet', 20, 0, 0, 20, 32],
  [703, 'Phone', 16, 0, 0, 16, 32],
  [390, 'Phone', 16, 0, 0, 16, 32],
  [320, 'Phone', 16, 0, 0, 16, 32],
] as const;

test.describe('server-rendered Step 1 layout', () => {
  test.use({ javaScriptEnabled: false });

  for (const [width, stage, inset, navigationWidth, gap, paddingTop, paddingBottom] of stages) {
    test(`arranges the placeholders for ${stage} at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/');
      const main = page.getByRole('main');
      const content = main.locator('.wizard-main');
      const context = main.locator('.wizard-context');
      const label = main.locator('.layout-stage');
      const sidebar = navigationWidth > 0;
      const ultrawide = stage === 'Ultrawide';
      const phone = stage === 'Phone';
      const available = width - 2 * inset;

      expect(await label.evaluate(element => getComputedStyle(element, '::after').content)).toBe(`"${stage}"`);
      await expect(label).toBeInViewport({ ratio: 1 });
      await expect(label).toHaveCSS('pointer-events', 'none');

      const header = await bounds(page.getByRole('banner'));
      const shell = await bounds(main.locator('.wizard'));
      const navigation = await bounds(main.getByRole('navigation', { name: 'Metadata assistant' }));
      const column = await bounds(content);
      expect(shell.top).toBeCloseTo(header.bottom, 0);
      expect(navigation.left).toBeCloseTo(inset, 0);
      expect(navigation.top).toBeCloseTo(header.bottom + paddingTop, 0);
      expect(navigation.width).toBeCloseTo(sidebar ? navigationWidth : available, 0);
      expect(navigation.height).toBeCloseTo(sidebar ? 528 : 98, 0);
      expect(column.left).toBeCloseTo(sidebar ? navigation.right + gap : inset, 0);
      expect(column.top).toBeCloseTo(sidebar ? navigation.top : navigation.bottom + 24, 0);
      // On ultrawide screens the content and context columns share the remaining width 5 to 3.
      const columnWidth = ultrawide ? (available - navigationWidth - 2 * gap) * 5 / 8 : available - (sidebar ? navigationWidth + gap : 0);
      expect(column.width).toBeCloseTo(columnWidth, 0);

      let lowest = Math.max(navigation.bottom, column.bottom);
      if (ultrawide) {
        const aside = await bounds(main.getByRole('complementary', { name: 'Context' }));
        const checklist = await bounds(context.getByText('Before you start', { exact: true }));
        const draft = await bounds(context.getByText('Draft in this browser', { exact: true }));
        expect(aside.left).toBeCloseTo(column.right + gap, 0);
        expect(aside.right).toBeCloseTo(width - inset, 0);
        expect(aside.top).toBeCloseTo(navigation.top, 0);
        expect(checklist.top).toBeCloseTo(aside.top, 0);
        expect(checklist.height).toBeCloseTo(246, 0);
        expect(draft.top - checklist.bottom).toBeCloseTo(24, 0);
        expect(draft.height).toBeCloseTo(270, 0);
        for (const card of [checklist, draft]) {
          expect(card.left).toBeCloseTo(aside.left, 0);
          expect(card.right).toBeCloseTo(aside.right, 0);
        }
        lowest = Math.max(lowest, aside.bottom);
      } else {
        await expect(context).toBeHidden();
      }

      const blocks = await allBounds(content.locator(':scope > *'));
      const heights = [44, 54, 66, phone ? 3 * 110 + 2 * 16 : 110, 268, 152];
      expect(blocks).toHaveLength(heights.length);
      let top = column.top;
      for (const [index, block] of blocks.entries()) {
        expect(block.top, `top of block ${index + 1}`).toBeCloseTo(top, 0);
        expect(block.height, `height of block ${index + 1}`).toBeCloseTo(heights[index], 0);
        expect(block.left).toBeCloseTo(column.left, 0);
        expect(block.right).toBeCloseTo(column.right, 0);
        top = block.bottom + 24;
      }
      expect(column.bottom).toBeCloseTo(blocks[blocks.length - 1].bottom, 0);

      const cards = await allBounds(content.locator('.welcome-overview > .placeholder'));
      expect(cards).toHaveLength(3);
      for (const [index, card] of cards.entries()) {
        expect(card.width).toBeCloseTo(phone ? column.width : (column.width - 2 * 16) / 3, 0);
        expect(card.height).toBeCloseTo(110, 0);
        if (index === 0) {
          expect(card.left).toBeCloseTo(column.left, 0);
        } else if (phone) {
          expect(card.left).toBeCloseTo(column.left, 0);
          expect(card.top - cards[index - 1].bottom).toBeCloseTo(16, 0);
        } else {
          expect(card.top).toBeCloseTo(cards[index - 1].top, 0);
          expect(card.left - cards[index - 1].right).toBeCloseTo(16, 0);
        }
      }

      expect(shell.bottom - lowest).toBeCloseTo(paddingBottom, 0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    });
  }
});

test('keeps the placeholders inside a 320 px screen with 32 px text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/');
  await page.addStyleTag({ content: ':root { font-size: 32px; }' });
  const placeholders = await allBounds(page.getByRole('main').locator('.placeholder:visible'));
  expect(placeholders).toHaveLength(9);
  for (const placeholder of placeholders) {
    expect(placeholder.left).toBeGreaterThanOrEqual(0);
    expect(placeholder.right).toBeLessThanOrEqual(320);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
