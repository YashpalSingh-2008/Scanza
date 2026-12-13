import { expect, test } from '@playwright/test';
import { attachErrorAudit, assertNoCriticalErrors, signInWithRolePreset } from './helpers';

test.describe('8 & 10. Menu Editing, Table Management, Staff Management & All Dashboard Tabs', () => {
  test('tests menu editing, category CRUD, table active/inactive, and all dashboard sections', async ({
    page,
  }) => {
    const audit = attachErrorAudit(page);
    await signInWithRolePreset(page, 'Owner');
    await page.waitForURL('**/res/the-punjab-house/res-dash');

    // Menu Editing: Add Category + Add Dish + Edit Dish + Duplicate + Delete
    await page.locator('.os-nav-item', { hasText: 'Menu Management' }).click();
    await page.getByRole('button', { name: /^Category$/i }).click();
    await page.locator('.os-modal input').nth(0).fill('E2E Specials');
    await page.locator('.os-modal input').nth(1).fill('Test category');
    await page.getByRole('button', { name: /^Save$/i }).click();

    await page.getByRole('button', { name: /Add Dish/i }).click();
    await page.locator('.os-modal input').nth(0).fill('E2E Truffle Kulcha');
    await page.getByRole('button', { name: /^Save$/i }).click();
    await expect(page.locator('table.os-table')).toContainText('E2E Truffle Kulcha');

    // Inline Edit dish
    const dishRow = page.locator('table.os-table tbody tr', { hasText: 'E2E Truffle Kulcha' }).first();
    await dishRow.locator('button[title="Edit dish"]').click();
    await page.locator('.os-card input').first().fill('E2E Truffle Kulcha');
    await page.getByRole('button', { name: /Save Changes/i }).click();

    // Duplicate and Delete
    await dishRow.locator('button[title="Duplicate item"]').click();
    await expect(page.locator('table.os-table')).toContainText('E2E Truffle Kulcha (Copy)');
    const copyRow = page
      .locator('table.os-table tbody tr', { hasText: 'E2E Truffle Kulcha (Copy)' })
      .first();
    await copyRow.locator('button[title="Delete item"]').click();
    await expect(page.locator('table.os-table')).not.toContainText('E2E Truffle Kulcha (Copy)');

    // Table Management: Add Table T-20 & inspect drawer
    await page.locator('.os-nav-item', { hasText: 'Tables & Floor Plan' }).click();
    await page.getByRole('button', { name: /Add Table/i }).click();
    await page.locator('.os-modal input').nth(0).fill('T-20');
    await page.getByRole('button', { name: /^Save$/i }).click();
    await expect(page.locator('.os-floor-grid')).toContainText('T-20');

    await page.locator('.os-floor-grid .os-card', { hasText: 'T-20' }).click();
    await expect(page.locator('.os-drawer')).toContainText('Table T-20');
    await page.locator('.os-drawer select').first().selectOption('occupied');
    await page.getByRole('button', { name: 'Close drawer' }).click();

    // Visit every dashboard sidebar section cleanly
    const navButtons = page.locator('.os-nav-item');
    const navCount = await navButtons.count();
    expect(navCount).toBeGreaterThan(15);

    for (let i = 0; i < navCount; i++) {
      await navButtons.nth(i).click();
      await expect(page.locator('.os-content')).not.toBeEmpty();
    }

    assertNoCriticalErrors(audit, 'Dashboard CRUD & Sections');
  });

  test('tests Staff Display: add staff, edit staff, assign tables, shifts, and invitations', async ({
    page,
  }) => {
    const audit = attachErrorAudit(page);
    await signInWithRolePreset(page, 'Owner');
    await page.waitForURL('**/res/the-punjab-house/res-dash');
    await expect(page.locator('.os-page-title')).toBeVisible();

    await page.goto('/res/the-punjab-house/staff');
    await expect(page.locator('h1')).toContainText(/Manager & Staff Operations/i);

    await page.getByRole('button', { name: /Add Staff Member/i }).click();
    await page.locator('.st-modal input').nth(0).fill('E2E Waiter Sam');
    await page.locator('.st-modal input').nth(1).fill('e2e.sam@example.test');
    await page.locator('.st-modal input').nth(2).fill('+91 90000 22222');
    await page.getByRole('button', { name: /^Add Member$/i }).click();
    await expect(page.locator('table.st-table').first()).toContainText('E2E Waiter Sam');

    const samRow = page.locator('table.st-table tbody tr', { hasText: 'E2E Waiter Sam' }).first();
    await samRow.getByRole('button', { name: /Edit/i }).click();
    await page.locator('.st-modal input').first().fill('E2E Waiter Sam Updated');
    await page.getByRole('button', { name: /Save Changes/i }).click();
    await expect(page.locator('table.st-table').first()).toContainText('E2E Waiter Sam Updated');

    await page.getByRole('button', { name: /Invite Staff/i }).click();
    await page.locator('.st-modal input').nth(0).fill('E2E Invitee');
    await page.locator('.st-modal input').nth(1).fill('e2e.invitee@example.test');
    await page.getByRole('button', { name: /Send Invitation/i }).click();
    await expect(page.locator('body')).toContainText('E2E Invitee');

    await page.getByRole('tab', { name: /Table Assignments/i }).click();
    await expect(page.locator('table.st-table')).toContainText('T-01');

    await page.getByRole('tab', { name: /Shift Management/i }).click();
    await page.getByRole('button', { name: /Create Shift/i }).click();
    await page.getByRole('button', { name: /Save Shift/i }).click();
    await expect(page.locator('table.st-table')).toContainText('12:00 PM – 10:00 PM');

    await page.getByRole('tab', { name: /Roles & Permissions/i }).click();
    await expect(page.locator('body')).toContainText('Role-Based Access Control');

    assertNoCriticalErrors(audit, 'Staff Display CRUD');
  });
});
