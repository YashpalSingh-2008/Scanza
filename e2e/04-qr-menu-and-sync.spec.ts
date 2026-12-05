import { expect, test } from '@playwright/test';
import { attachErrorAudit, assertNoCriticalErrors, signInWithRolePreset } from './helpers';

test.describe('6 & 7. Customer QR Menu, Cross-Screen Sync & Verified Order Reviews', () => {
  test('validates QR links and rejects invalid/tampered/missing QR references', async ({ page }) => {
    const audit = attachErrorAudit(page);

    await page.goto('/menu');
    await expect(page.getByText('Scan a Table QR Code')).toBeVisible();

    await page.goto('/res/unknown-restaurant-xyz/menu/T-05');
    await expect(page.getByText('Restaurant Not Found')).toBeVisible();

    await page.goto('/res/the-punjab-house/menu/T-99');
    await expect(page.getByText('Table Reference Not Recognized')).toBeVisible();

    await page.goto('/res/the-punjab-house/menu/T-05?tkn=badtoken000');
    await expect(page.getByText('Invalid or Expired QR Link')).toBeVisible();

    assertNoCriticalErrors(audit, 'QR Entry Validation');
  });

  test('synchronizes order across Menu, Dashboard, KDS, Waiter, Staff & unlocks verified review after Served', async ({
    context,
  }) => {
    const dashPage = await context.newPage();
    const dashAudit = attachErrorAudit(dashPage);
    await signInWithRolePreset(dashPage, 'Owner');
    await dashPage.waitForURL('**/res/the-punjab-house/res-dash');

    // Get valid signed QR link for Table T-05
    await dashPage.locator('.os-nav-item', { hasText: 'QR Management' }).click();
    const t05OpenLink = dashPage
      .locator('.os-card', { hasText: 'T-05' })
      .getByRole('link', { name: /Open Menu/i });
    const qrHref = await t05OpenLink.getAttribute('href');
    expect(qrHref).toContain('/res/the-punjab-house/menu/T-05');

    // Customer QR Menu in tab 2
    const customerPage = await context.newPage();
    const customerAudit = attachErrorAudit(customerPage);
    await customerPage.goto(qrHref!);

    await expect(customerPage.locator('.sm-brand-name')).toHaveText('The Punjab House');
    await expect(customerPage.locator('.sm-table-pill')).toHaveText('Table T-05');
    await expect(customerPage.getByTestId('verified-review-form')).toHaveCount(0);

    // Add Garlic Butter Naan and place order
    const naanCard = customerPage.locator('.sm-item-card', { hasText: 'Garlic Butter Naan' }).first();
    await naanCard.getByRole('button', { name: /Add/i }).click();
    await customerPage.locator('.sm-floating-cart').click();
    await expect(customerPage.getByRole('dialog', { name: /Your Order Cart/i })).toBeVisible();

    await customerPage.locator('#sm-guest-name').fill('E2E Test Guest');
    await customerPage.locator('#sm-order-notes').fill('E2E sync verification note');
    await customerPage.getByRole('button', { name: /Place Order/i }).click();

    const trackerDialog = customerPage.getByRole('dialog', { name: /Order Tracking/i });
    await expect(trackerDialog).toBeVisible();
    const orderNumber = await trackerDialog.locator('.sm-order-head strong').first().innerText();
    expect(orderNumber).toMatch(/^SCZ-/);

    // Customer Service Request
    await customerPage.getByRole('button', { name: 'Close order tracker' }).click();
    await customerPage.getByRole('button', { name: /Table service requests/i }).click();
    await customerPage.locator('#sm-service-note').fill('E2E chilled water');
    await customerPage.locator('.sm-service-tile', { hasText: 'Request Water' }).click();
    await customerPage.getByRole('button', { name: 'Close service requests' }).click();

    // Dashboard Orders view
    await dashPage.locator('.os-nav-item', { hasText: /^Orders/ }).click();
    await expect(dashPage.locator('table.os-table')).toContainText(orderNumber);

    // KDS tab -> Start Cooking -> Mark Ready
    const kdsPage = await context.newPage();
    const kdsAudit = attachErrorAudit(kdsPage);
    await kdsPage.goto('/res/the-punjab-house/kds');
    const kdsTicket = kdsPage.locator('.kds-ticket', { hasText: orderNumber });
    await expect(kdsTicket).toBeVisible();
    await kdsTicket.getByRole('button', { name: /Start Cooking/i }).click();
    await kdsTicket.getByRole('button', { name: /Mark Ready/i }).click();

    // Waiter Display -> Confirm Pickup -> Mark Served -> Complete service request
    const waiterPage = await context.newPage();
    const waiterAudit = attachErrorAudit(waiterPage);
    await waiterPage.goto('/res/the-punjab-house/waiter');
    const readyCard = waiterPage.locator('.wt-ticket-card', { hasText: orderNumber });
    await expect(readyCard).toBeVisible();
    await readyCard.getByRole('button', { name: /Confirm Pickup/i }).click();
    await readyCard.getByRole('button', { name: /Mark Served/i }).click();

    const reqCard = waiterPage.locator('.wt-ticket-card', { hasText: 'E2E chilled water' });
    await expect(reqCard).toBeVisible();
    await reqCard.getByRole('button', { name: /Complete/i }).click();

    // Staff Display verifies completed task
    const staffPage = await context.newPage();
    const staffAudit = attachErrorAudit(staffPage);
    await staffPage.goto('/res/the-punjab-house/staff');
    await staffPage.getByRole('tab', { name: /Staff Activity & Tasks/i }).click();
    await expect(staffPage.locator('body')).toContainText(orderNumber);

    // Now Verified Review Form IS unlocked for Served order on Customer Menu!
    const reviewForm = customerPage.getByTestId('verified-review-form');
    await expect(reviewForm).toBeVisible();
    await reviewForm.locator('textarea').fill('Crisp garlic naan and super fast table delivery!');
    await reviewForm.getByRole('button', { name: /Submit Verified Review/i }).click();
    await expect(customerPage.locator('#verified-reviews')).toContainText(
      'Crisp garlic naan and super fast table delivery!'
    );

    // Verify order tracker shows Served at Table
    await customerPage.getByRole('button', { name: /Track orders/i }).click();
    await expect(trackerDialog).toContainText('Served at Table');

    assertNoCriticalErrors(dashAudit, 'Dashboard Sync');
    assertNoCriticalErrors(customerAudit, 'Customer Menu Sync & Reviews');
    assertNoCriticalErrors(kdsAudit, 'KDS Sync');
    assertNoCriticalErrors(waiterAudit, 'Waiter Sync');
    assertNoCriticalErrors(staffAudit, 'Staff Sync');
  });
});
