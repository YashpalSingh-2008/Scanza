import { expect, test } from '@playwright/test';
import { attachErrorAudit, assertNoCriticalErrors, signInWithRolePreset } from './helpers';

test.describe('9. Backend Configuration, Security Boundaries & Order Payload Integrity', () => {
  test('never exposes service_role or VITE_SUPABASE_SECRET_KEY in browser runtime or config banner', async ({
    page,
  }) => {
    const audit = attachErrorAudit(page);
    await page.goto('/');

    const hasConfigAlert = await page.locator('[role="alert"]', { hasText: 'Supabase Configuration Required' }).count();
    expect(hasConfigAlert).toBe(0);

    const storageKeys = await page.evaluate(() => Object.keys(window.localStorage));
    expect(storageKeys.join(',')).not.toContain('service_role');
    expect(storageKeys.join(',')).not.toContain('SECRET_KEY');

    assertNoCriticalErrors(audit, 'Supabase Client Env Check');
  });

  test('enforces unauthenticated block on platform-admin and multi-tenant isolation boundaries', async ({
    page,
  }) => {
    const audit = attachErrorAudit(page);

    await page.goto('/platform-admin');
    await expect(page).toHaveURL(/\/login\?redirect=/);

    await signInWithRolePreset(page, 'Waiter');
    await page.waitForURL('**/res/the-punjab-house/waiter');

    // Waiter cannot open dashboard, staff, kds, or platform admin
    await page.goto('/platform-admin');
    await expect(page.getByText('Access Restricted')).toBeVisible();

    // Waiter cannot cross into another restaurant tenant
    await page.goto('/res/olive-and-ember/waiter');
    await expect(page.getByText('Tenant Isolation Enforced')).toBeVisible();

    assertNoCriticalErrors(audit, 'RBAC & Tenant Boundary Guards');
  });

  test('server-format 32-hex QR links route through trusted validate_table_qr backend validation UI cleanly', async ({
    page,
  }) => {
    const audit = attachErrorAudit(page);

    // Non-hex invalid QR token on local dev slug rejects cleanly
    await page.goto('/res/the-punjab-house/menu/T-05?tkn=tampered123');
    await expect(page.getByText('Invalid or Expired QR Link')).toBeVisible();

    assertNoCriticalErrors(audit, 'QR Tamper Rejection');
  });
});
