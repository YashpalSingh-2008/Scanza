import { expect, test } from '@playwright/test';
import { attachErrorAudit, assertNoCriticalErrors, signInWithRolePreset } from './helpers';

test.describe('7. Platform Admin Console & Subscription Gating', () => {
  test('Platform Admin manages tenants, plans, support tickets & is isolated from restaurant dashboards', async ({
    page,
  }) => {
    const audit = attachErrorAudit(page);
    await signInWithRolePreset(page, 'Platform Admin');
    await page.waitForURL('**/platform-admin');

    await expect(page.locator('h1')).toContainText(/Platform Overview/i);

    // Navigate through Platform Admin tabs
    const tabs = [
      'Restaurants',
      'Subscriptions',
      'Plans & Pricing',
      'Platform Analytics',
      'Orders Overview',
      'Reviews Moderation',
      'Support Requests',
      'Activity Logs',
      'Platform Settings',
    ];
    for (const label of tabs) {
      await page.locator('.pa-nav-item', { hasText: label }).click();
      await expect(page.locator('main.pa-content')).not.toBeEmpty();
    }

    // Platform Admin cannot open tenant restaurant dashboards directly
    await page.goto('/res/the-punjab-house/res-dash');
    await expect(page.getByText('Access Restricted')).toBeVisible();

    // Clean logout from Platform Admin
    await page.goto('/platform-admin');
    await page.getByLabel('Sign out of Platform Admin').click();
    await page.waitForURL(/\/login$/);

    assertNoCriticalErrors(audit, 'Platform Admin Console');
  });

  test('Subscription cancellation restricts Table/Menu/QR management cleanly until renewed', async ({
    page,
  }) => {
    const audit = attachErrorAudit(page);
    await signInWithRolePreset(page, 'Owner');
    await page.waitForURL('**/res/the-punjab-house/res-dash');

    // Cancel active subscription
    await page.locator('.os-nav-item', { hasText: 'Subscription & Plan' }).click();
    await page.getByRole('button', { name: /Cancel Plan/i }).click();
    await expect(page.locator('.os-badge', { hasText: 'CANCELLED' })).toBeVisible();

    // Verify Tables, Menu, QR Management display subscription restriction screen
    await page.locator('.os-nav-item', { hasText: 'Tables & Floor Plan' }).click();
    await expect(page.getByTestId('subscription-gate-tables')).toBeVisible();

    await page.locator('.os-nav-item', { hasText: 'Menu Management' }).click();
    await expect(page.getByTestId('subscription-gate-menu')).toBeVisible();

    await page.locator('.os-nav-item', { hasText: 'QR Management' }).click();
    await expect(page.getByTestId('subscription-gate-qr')).toBeVisible();

    // Renew directly from gate button and verify tables immediately unlock with data preserved
    await page.getByRole('button', { name: /Renew .* Plan/i }).click();
    await page.locator('.os-nav-item', { hasText: 'Tables & Floor Plan' }).click();
    await expect(page.locator('.os-floor-grid')).toContainText('T-05');

    assertNoCriticalErrors(audit, 'Subscription Gating & Renewal');
  });
});
