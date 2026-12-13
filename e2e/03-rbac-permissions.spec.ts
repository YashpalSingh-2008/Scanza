import { expect, test } from '@playwright/test';
import { attachErrorAudit, assertNoCriticalErrors, signInWithRolePreset } from './helpers';

test.describe('5. RBAC Permissions & Strict Multi-Tenant Restaurant Isolation', () => {
  test('blocks unauthenticated access to all protected platform & restaurant routes', async ({ page }) => {
    const audit = attachErrorAudit(page);
    const protectedRoutes = [
      '/platform-admin',
      '/res/the-punjab-house/res-dash',
      '/res/the-punjab-house/kds',
      '/res/the-punjab-house/waiter',
      '/res/the-punjab-house/staff',
      '/res/the-punjab-house/account',
      '/onboarding',
    ];

    for (const route of protectedRoutes) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login\?redirect=/);
    }
    assertNoCriticalErrors(audit, 'Unauthenticated Route Guards');
  });

  test('enforces strict tenant isolation: Owner cannot open other restaurants or Platform Admin', async ({
    page,
  }) => {
    const audit = attachErrorAudit(page);
    await signInWithRolePreset(page, 'Owner');
    await page.waitForURL('**/res/the-punjab-house/res-dash');

    // Allowed own restaurant workspaces
    await expect(page.locator('.os-nav-item', { hasText: 'Settings' })).toBeVisible();
    await page.goto('/res/the-punjab-house/staff');
    await expect(page.locator('h1')).toContainText(/Manager & Staff Operations/i);
    await page.goto('/res/the-punjab-house/waiter');
    await expect(page.locator('h1')).toContainText(/Waiter Display/i);
    await page.goto('/res/the-punjab-house/kds');
    await expect(page.locator('h1')).toContainText(/Kitchen Display/i);

    // Strictly blocked from OTHER restaurants' routes via URL switching
    await page.goto('/res/olive-and-ember/res-dash');
    await expect(page.getByText('Tenant Isolation Enforced')).toBeVisible();
    await page.goto('/res/urban-tandoor/waiter');
    await expect(page.getByText('Tenant Isolation Enforced')).toBeVisible();

    // Strictly blocked from SaaS Platform Admin Console
    await page.goto('/platform-admin');
    await expect(page.getByText('Access Restricted')).toBeVisible();

    assertNoCriticalErrors(audit, 'Owner RBAC & Tenant Isolation');
  });

  test('enforces Manager, Waiter, and Kitchen Staff role boundaries', async ({ page }) => {
    const audit = attachErrorAudit(page);

    await signInWithRolePreset(page, 'Manager');
    await page.waitForURL('**/res/the-punjab-house/res-dash');
    await expect(page.locator('.os-page-title')).toBeVisible();
    await expect(page.locator('.os-nav-item', { hasText: 'Settings' })).toHaveCount(0);
    await page.goto('/onboarding');
    await expect(page.getByText('Access Restricted')).toBeVisible();

    await signInWithRolePreset(page, 'Waiter');
    await page.waitForURL('**/res/the-punjab-house/waiter');
    await expect(page.locator('h1')).toContainText(/Waiter Display/i);
    for (const denied of [
      '/res/the-punjab-house/res-dash',
      '/res/the-punjab-house/staff',
      '/res/the-punjab-house/kds',
      '/platform-admin',
    ]) {
      await page.goto(denied);
      await expect(page.getByText('Access Restricted')).toBeVisible();
    }

    await signInWithRolePreset(page, 'Kitchen Staff');
    await page.waitForURL('**/res/the-punjab-house/kds');
    await expect(page.locator('h1')).toContainText(/Kitchen Display/i);
    for (const denied of [
      '/res/the-punjab-house/res-dash',
      '/res/the-punjab-house/staff',
      '/res/the-punjab-house/waiter',
      '/platform-admin',
    ]) {
      await page.goto(denied);
      await expect(page.getByText('Access Restricted')).toBeVisible();
    }

    assertNoCriticalErrors(audit, 'Manager, Waiter & Kitchen Staff RBAC');
  });
});
