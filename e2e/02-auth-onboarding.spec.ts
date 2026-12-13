import { expect, test } from '@playwright/test';
import { attachErrorAudit, assertNoCriticalErrors, signInWithRolePreset } from './helpers';

test.describe('2, 3 & 4. Auth Validation, No Local Password Storage, Recovery Guards & Onboarding', () => {
  test('validates signup/login/recovery forms cleanly without localStorage passwordHashes or fake verification bypass', async ({
    page,
  }) => {
    const audit = attachErrorAudit(page);

    // 1. Signup validation on empty submit + password mismatch
    await page.goto('/signup');
    await page.getByRole('button', { name: /Create Account & Continue/i }).click();
    await expect(page.locator('.auth-notice.is-error')).toBeVisible();

    await page.getByLabel('Owner full name').fill('Test Owner');
    await page.getByLabel('Work email').fill('owner.test@scanza.app');
    await page.getByLabel('Phone number').fill('+91 90000 12345');
    await page.getByLabel('Password', { exact: true }).fill('TestScanza!2026');
    await page.getByLabel('Confirm password').fill('Mismatch!9999');
    await page.getByRole('button', { name: /Create Account & Continue/i }).click();
    await expect(page.getByText('Passwords do not match.')).toBeVisible();

    // Ensure no legacy passwordHash or plaintext secrets exist in localStorage
    const storageDump = await page.evaluate(() => JSON.stringify(window.localStorage));
    expect(storageDump).not.toContain('passwordHash');
    expect(storageDump).not.toContain('TestScanza!2026');

    // 2. Verify-email page no longer exposes any fake verification bypass button
    await page.goto('/verify-email?email=owner.test@scanza.app');
    await expect(page.getByRole('button', { name: /I Confirmed My Email/i })).toHaveCount(1);
    await expect(page.getByText(/Confirm Email & Start Onboarding/i)).toHaveCount(0);

    // 3. Forgot password validation & Reset Password recovery-session guard
    await page.goto('/forgot-password');
    await page.getByRole('button', { name: /Send password reset email/i }).click();
    await expect(page.locator('.auth-notice.is-error')).toBeVisible();

    await page.goto('/reset-password');
    await expect(page.getByText(/No valid Supabase recovery session detected/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Update password/i })).toBeDisabled();

    // 4. Unauthenticated protected route redirect check
    await page.goto('/onboarding');
    await expect(page).toHaveURL(/\/login\?redirect=/);

    // 5. Login form validation
    await page.goto('/login');
    await page.getByRole('button', { name: /^Sign In$/i }).click();
    await expect(page.locator('.auth-notice.is-error')).toBeVisible();

    // 6. Offline QA Preset login + clean logout removes session without ?redirect= race
    await signInWithRolePreset(page, 'Owner');
    await page.waitForURL('**/res/the-punjab-house/res-dash');
    await page.getByRole('button', { name: /Sign out/i }).click();
    await page.waitForURL(/\/login$/);
    expect(page.url()).not.toContain('?redirect=');

    assertNoCriticalErrors(audit, 'Auth Validation & Recovery Guards');
  });
});
