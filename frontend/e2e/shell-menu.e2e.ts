/**
 * The phone menu is a modal: while it is open, Tab must stay inside it.
 * This needs a real browser, because jsdom (Vitest) does not enforce `inert`.
 */
import { expect, test } from '@playwright/test';
import { createAccount, TestAccount } from './support/accounts';
import { signInAs } from './support/session';

/** Enough presses to cycle through every control in the menu more than once. */
const TAB_PRESSES = 25;

let student: TestAccount;

test.beforeAll(async () => {
  student = await createAccount('student', 'menu');
});

test('on a phone, Tab cannot leave the open menu, and Escape hands focus back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs(page, student);
  await page.goto('/student');

  const menuButton = page.getByRole('button', { name: 'Open menu' });
  await menuButton.click();
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await expect(menu.getByRole('button', { name: 'Close menu' })).toBeFocused();

  for (let press = 0; press < TAB_PRESSES; press += 1) {
    await page.keyboard.press('Tab');
    // The focused element must always be inside the menu (or nothing, while the browser chrome has it).
    const isInsideMenu = await page.evaluate(
      () =>
        !document.activeElement ||
        document.activeElement === document.body ||
        document.activeElement.closest('[role="dialog"]') !== null
    );
    expect(isInsideMenu, `focus left the menu after ${press + 1} Tab presses`).toBe(true);
  }

  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(menuButton).toBeFocused();
});
