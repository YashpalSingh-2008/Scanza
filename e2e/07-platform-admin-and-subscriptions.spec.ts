import { expect, test } from '@playwright/test';
import { attachErrorAudit, assertNoCriticalErrors, signInWithRolePreset } from './helpers';

test.describe('7. Platform Admin Console, Live Pricing & Subscription Gating', () => {
  test('Public Pricing renders dynamic 4-plan catalog, add-ons, comparison table & billing toggle', async ({
    page,
  }) => {
    const audit = attachErrorAudit(page);
    await page.goto('/pricing');
    for (const slug of ['starter', 'growth', 'pro', 'enterprise']) {
      await expect(page.getByTestId(`pricing-plan-card-${slug}`)).toBeVisible();
    }
    await expect(page.locator('#addons')).toBeVisible();
    await expect(page.locator('#compare')).toBeVisible();
    await page.getByRole('button', { name: /Yearly/i }).click();
    await expect(page.getByTestId('pricing-plan-card-starter')).toContainText('/year');
    assertNoCriticalErrors(audit, 'Public Pricing Page');
  });

  test('Platform Admin manages tenants, plans, add-ons, filters & is isolated from restaurant dashboards', async ({
    page,
  }) => {
    const audit = attachErrorAudit(page);
    await signInWithRolePreset(page, 'Platform Admin');
    await page.waitForURL('**/platform-admin');

    await expect(page.locator('h1')).toContainText(/Platform Overview/i);

    const tabs = [
      'Restaurants',
      'Subscriptions',
      'Payments & Webhooks',
      'Plans & Pricing',
      'Platform Analytics',
      'Orders Overview',
      'Reviews Moderation',
      'Support Requests',
      'Announcements',
      'Activity & Audit Logs',
      'Platform Settings',
    ];
    for (const label of tabs) {
      await page.locator('.pa-nav-item', { hasText: label }).click();
      await expect(page.locator('main.pa-content')).not.toBeEmpty();
    }

    // Verify Restaurant Detail inspection drawer opens cleanly
    await page.locator('.pa-nav-item', { hasText: 'Restaurants' }).click();
    await page.getByRole('button', { name: /Details/i }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByLabel('Close restaurant details').click();

    // Verify Announcements publishing works
    await page.locator('.pa-nav-item', { hasText: 'Announcements' }).click();
    await page.getByPlaceholder('Announcement title').fill('Planned Maintenance Window');
    await page.getByPlaceholder('Message shown in restaurant workspaces...').fill('Routine index check at 3 AM IST.');
    await page.getByRole('button', { name: /Publish Announcement/i }).click();
    await expect(page.locator('main.pa-content')).toContainText('Planned Maintenance Window');

    // Verify 4 configurable plans appear in Plans & Pricing
    await page.locator('.pa-nav-item', { hasText: 'Plans & Pricing' }).click();
    for (const slug of ['starter', 'growth', 'pro', 'enterprise']) {
      await expect(page.getByTestId(`admin-plan-card-${slug}`)).toBeVisible();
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

  test('Subscription usage panel renders live quotas and cancellation restricts Table/Menu/QR management cleanly until renewed', async ({
    page,
  }) => {
    const audit = attachErrorAudit(page);
    await signInWithRolePreset(page, 'Owner');
    await page.waitForURL('**/res/the-punjab-house/res-dash');

    await page.locator('.os-nav-item', { hasText: 'Subscription & Plan' }).click();
    await expect(page.getByTestId('subscription-status-card')).toBeVisible();
    await expect(page.getByTestId('subscription-usage-panel')).toBeVisible();

    await page.getByRole('button', { name: /Cancel Plan/i }).click();
    await expect(page.locator('.os-badge', { hasText: 'CANCELLED' })).toBeVisible();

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

    // Verify all 5 Payment Result states render cleanly inside tenant context
    for (const [status, expectedHeading] of [
      ['success', /Payment Verified & Subscription Active/i],
      ['processing', /Processing Payment Verification/i],
      ['pending', /Payment Verification Pending/i],
      ['failed', /Payment Failed/i],
      ['cancelled', /Checkout Cancelled/i],
    ] as const) {
      await page.goto(`/res/the-punjab-house/payment-result?status=${status}&plan=Growth&cycle=monthly&amount=2499`);
      await expect(page.locator('h1')).toContainText(expectedHeading);
    }

    assertNoCriticalErrors(audit, 'Subscription Gating & Renewal');
  });
});
