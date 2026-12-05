import { expect, test } from '@playwright/test';
import { attachErrorAudit, assertNoCriticalErrors } from './helpers';

test.describe('2, 3 & 4. Signup, Auth Security, Verification, Simplified Onboarding, Logout & Reset', () => {
  test('completes signup -> email verification -> simplified onboarding -> plan trial -> clean logout -> login -> password reset', async ({
    page,
  }) => {
    const audit = attachErrorAudit(page);
    const uniqueId = Date.now().toString(36);
    const testEmail = `e2e.owner.${uniqueId}@example.test`;
    const testPass = 'TestScanza!2026';
    const newPass = 'TestScanza!9999';
    const testRestaurant = `Bistro ${uniqueId}`;
    const testLocation = 'Koregaon Park, Pune';

    // 1. Signup validation on empty submit
    await page.goto('/signup');
    await page.getByRole('button', { name: /Create Account & Continue/i }).click();
    await expect(page.locator('.auth-notice.is-error')).toBeVisible();

    // 2. Fill owner registration fields
    await page.getByLabel('Owner full name').fill('E2E Test Owner');
    await page.getByLabel('Work email').fill(testEmail);
    await page.getByLabel('Phone number').fill('+91 90000 12345');
    await page.getByLabel('Password', { exact: true }).fill(testPass);
    await page.getByLabel('Confirm password').fill(testPass);
    await page.locator('.auth-check input[type="checkbox"]').check();
    await page.getByRole('button', { name: /Create Account & Continue/i }).click();

    // 3. Verify no plaintext password in localStorage
    await page.waitForURL('**/verify-email');
    const storageDump = await page.evaluate(() => JSON.stringify(window.localStorage));
    expect(storageDump).not.toContain(testPass);
    expect(storageDump).toContain('passwordHash');

    // 4. Email verification -> Simplified Onboarding
    await page.getByRole('button', { name: /Confirm Email & Start Onboarding/i }).click();
    await page.waitForURL('**/onboarding');

    // Stage 1: Restaurant Name + Location ONLY
    await page.locator('#onb-rest-name').fill(testRestaurant);
    await page.locator('#onb-rest-loc').fill(testLocation);
    await expect(page.locator('.onb-slug-preview')).toContainText(`/res/bistro-${uniqueId}/res-dash`);
    await page.getByRole('button', { name: /Continue to Plan Selection/i }).click();

    // Stage 2: Select & activate 14-day free trial
    await page.getByTestId('onb-plan-growth').click();
    await page.getByTestId('start-trial-btn').click();

    // 5. Lands on restaurant-specific clean URL with 0 seed contamination
    await page.waitForURL(new RegExp(`/res/bistro-${uniqueId}/res-dash$`));
    await expect(page.locator('.os-rest-name')).toHaveText(testRestaurant);
    await expect(page.locator('.os-kpi-card', { hasText: 'Total Orders' }).locator('.os-kpi-val')).toHaveText('0');

    // 6. Explicit Logout lands cleanly on /login WITHOUT ?redirect= race
    await page.getByRole('button', { name: /Sign out/i }).click();
    await page.waitForURL(/\/login$/);
    expect(page.url()).not.toContain('?redirect=');

    // 7. Attempting protected URL when logged out redirects with ?redirect=
    await page.goto(`/res/bistro-${uniqueId}/res-dash`);
    await page.waitForURL(/\/login\?redirect=/);

    // 8. Login with newly registered account credentials
    await page.getByLabel('Work email').fill(testEmail);
    await page.getByLabel('Password', { exact: true }).fill(testPass);
    await page.getByRole('button', { name: /^Sign In$/i }).click();
    await page.waitForURL(new RegExp(`/res/bistro-${uniqueId}/res-dash`));
    await expect(page.locator('.os-rest-name')).toHaveText(testRestaurant);

    // 9. Forgot Password & Reset Password
    await page.getByRole('button', { name: /Sign out/i }).click();
    await page.waitForURL(/\/login$/);
    await page.getByRole('link', { name: /Forgot password\?/i }).click();
    await page.waitForURL('**/forgot-password');
    await page.getByLabel('Work email').fill(testEmail);
    await page.getByRole('button', { name: /Request password reset/i }).click();

    const continueResetLink = page.getByRole('link', { name: /Continue to Reset Password/i });
    await expect(continueResetLink).toBeVisible();
    await continueResetLink.click();
    await page.waitForURL('**/reset-password**');

    await page.getByLabel('New password', { exact: true }).fill(newPass);
    await page.getByLabel('Confirm new password').fill(newPass);
    await page.getByRole('button', { name: /Update password/i }).click();
    await page.waitForURL('**/login');

    // Login with updated password
    await page.getByLabel('Work email').fill(testEmail);
    await page.getByLabel('Password', { exact: true }).fill(newPass);
    await page.getByRole('button', { name: /^Sign In$/i }).click();
    await page.waitForURL(new RegExp(`/res/bistro-${uniqueId}/res-dash`));
    await expect(page.locator('.os-rest-name')).toHaveText(testRestaurant);

    assertNoCriticalErrors(audit, 'Signup, Simplified Onboarding, Logout & Reset');
  });
});
