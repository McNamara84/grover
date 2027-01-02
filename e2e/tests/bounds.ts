import type { Locator } from '@playwright/test';

export async function bounds(locator: Locator) {
  return locator.evaluate(element => {
    const { left, right, top, bottom, width, height } = element.getBoundingClientRect();
    return { left, right, top, bottom, width, height };
  });
}

export async function allBounds(locator: Locator) {
  return locator.evaluateAll(elements => elements.map(element => {
    const { left, right, top, bottom, width, height } = element.getBoundingClientRect();
    return { left, right, top, bottom, width, height };
  }));
}
