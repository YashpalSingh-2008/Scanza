import { expect, test } from '@playwright/test';
import { attachErrorAudit, assertNoCriticalErrors, signInWithRolePreset } from './helpers';

test.describe('11. Functional Edge Cases: Nested Reload, Back/Forward, Pricing Sync & Order Lock', () => {
  test('supports hard page reload on nested routes and browser back/forward navigation', async ({
    page,
  }) => {
    const audit = attachErrorAudit(page);

    // Public Back/Forward navigation
    await page.goto('/');
    await page.locator('.nav-links a', { hasText: 'Pricing' }).first().click();
    await expect(page).toHaveURL(/\/pricing$/);

    // Starter & Growth CTAs on /pricing preserve plan & cycle selection across /signup
    const trialCta = page.locator('.pr-card a.pr-card-btn').first();
    await expect(trialCta).toHaveAttribute('href', '/signup?plan=starter&cycle=monthly');
    await trialCta.click();
    await expect(page).toHaveURL(/\/signup\?plan=starter&cycle=monthly$/);

    await page.goBack();
    await expect(page).toHaveURL(/\/pricing$/);
    await page.goForward();
    await expect(page).toHaveURL(/\/signup\?plan=starter&cycle=monthly$/);

    // Sign in and reload nested operational routes
    await signInWithRolePreset(page, 'Owner');
    await page.waitForURL('**/res/the-punjab-house/res-dash');
    await expect(page.locator('.os-rest-name')).toHaveText('The Punjab House');
    await page.reload();
    await expect(page.locator('.os-rest-name')).toHaveText('The Punjab House');

    await page.goto('/res/the-punjab-house/waiter');
    await expect(page.locator('h1')).toContainText(/Waiter Display/i);
    await page.reload();
    await expect(page.locator('h1')).toContainText(/Waiter Display/i);

    await page.goto('/res/the-punjab-house/kds');
    await expect(page.locator('h1')).toContainText(/Kitchen Display/i);
    await page.reload();
    await expect(page.locator('h1')).toContainText(/Kitchen Display/i);

    await page.goto('/res/the-punjab-house/menu/T-05');
    await expect(page.locator('.sm-brand-name')).toHaveText('The Punjab House');
    await page.reload();
    await expect(page.locator('.sm-brand-name')).toHaveText('The Punjab House');

    // Platform Admin nested reload
    await signInWithRolePreset(page, 'Platform Admin');
    await page.waitForURL('**/platform-admin');
    await expect(page.locator('h1')).toContainText(/Platform Overview/i);
    await page.reload();
    await expect(page.locator('h1')).toContainText(/Platform Overview/i);

    assertNoCriticalErrors(audit, 'Nested Reload & Back/Forward Navigation');
  });

  test('disables New Order creation when subscription is cancelled & enforces modal validation', async ({
    page,
  }) => {
    const audit = attachErrorAudit(page);
    await signInWithRolePreset(page, 'Owner');
    await page.waitForURL('**/res/the-punjab-house/res-dash');

    // Test entity modal form validation on empty Dish Name
    await page.locator('.os-nav-item', { hasText: 'Menu Management' }).click();
    await page.getByRole('button', { name: /Add Dish/i }).click();
    await page.getByRole('button', { name: /^Save$/i }).click();
    await expect(page.locator('.os-modal [role="alert"]')).toContainText(/Enter a dish name/i);
    await page.getByLabel('Close modal').click();

    // Cancel subscription and confirm New Order / Create Order buttons become disabled
    await page.locator('.os-nav-item', { hasText: 'Subscription & Plan' }).click();
    await page.getByRole('button', { name: /Cancel Plan/i }).click();

    await page.locator('.os-nav-item', { hasText: 'Command Center' }).click();
    await expect(page.getByRole('button', { name: /Plan Required/i })).toBeDisabled();

    await page.locator('.os-nav-item', { hasText: /^Orders/ }).click();
    await expect(page.getByRole('button', { name: /Plan Required/i })).toBeDisabled();

    // Re-activate plan restores order creation
    await page.locator('.os-nav-item', { hasText: 'Subscription & Plan' }).click();
    await page.getByRole('button', { name: /Renew Subscription/i }).click();
    await page.locator('.os-nav-item', { hasText: /^Orders/ }).click();
    await expect(page.getByRole('button', { name: /Create Order/i })).toBeEnabled();

    assertNoCriticalErrors(audit, 'Cancelled Order Gate & Modal Validation');
  });
});
