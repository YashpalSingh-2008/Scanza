import { expect, test } from '@playwright/test';
import { attachErrorAudit, assertNoCriticalErrors, signInWithRolePreset } from './helpers';

test.describe('10. Theme Tokens, Navbar Spacing & Dashboard Sidebar Non-Overlap Audit', () => {
  test('verifies Crisp Porcelain Light SaaS tokens across public, auth, dashboard & QR menu', async ({
    page,
  }) => {
    const audit = attachErrorAudit(page);

    await page.goto('/');
    await expect(page.locator('h1')).toBeVisible();

    const tokens = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      return {
        background: root.getPropertyValue('--color-background').trim().toUpperCase(),
        primary: root.getPropertyValue('--color-primary').trim().toUpperCase(),
        secondary: root.getPropertyValue('--color-secondary').trim().toUpperCase(),
        bodyBg: getComputedStyle(document.body).backgroundColor,
      };
    });

    expect(tokens.background).toBe('#F8FAFC');
    expect(tokens.primary).toBe('#2563EB');
    expect(tokens.secondary).toBe('#0F766E');
    expect(tokens.bodyBg).toBe('rgb(248, 250, 252)');

    await signInWithRolePreset(page, 'Owner');
    await page.waitForURL('**/res/the-punjab-house/res-dash');
    const dashBg = await page
      .locator('.scanza-os-root')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(dashBg).toBe('rgb(248, 250, 252)');

    await page.goto('/res/the-punjab-house/menu/T-05');
    await expect(page.locator('.sm-brand-name')).toBeVisible();
    const menuBg = await page
      .locator('.scanza-menu-root')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(menuBg).toBe('rgb(248, 250, 252)');

    assertNoCriticalErrors(audit, 'Brand Theme Audit');
  });

  test('verifies Navbar spacing has zero overlapping/squeezed elements at 1440px, 1366px, and 1024px', async ({
    page,
  }) => {
    const audit = attachErrorAudit(page);

    for (const width of [1440, 1366, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/');
      await expect(page.locator('.nav-links a').first()).toBeVisible();

      const navMetrics = await page.evaluate(() => {
        const links = Array.from(document.querySelectorAll('.nav-links a'))
          .filter((el) => {
            const st = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0;
          })
          .map((el) => {
            const r = el.getBoundingClientRect();
            return {
              text: el.textContent?.trim() || '',
              left: r.left,
              right: r.right,
              top: r.top,
              bottom: r.bottom,
            };
          });
        const logo = document.querySelector('.logo')?.getBoundingClientRect();
        const actions = document.querySelector('.nav-actions')?.getBoundingClientRect();
        return { links, logo, actions };
      });

      expect(navMetrics.links.length).toBeGreaterThanOrEqual(5);
      for (let i = 0; i < navMetrics.links.length - 1; i += 1) {
        const a = navMetrics.links[i];
        const b = navMetrics.links[i + 1];
        expect(
          b.left - a.right,
          `Navbar links "${a.text}" and "${b.text}" too close/overlapping at ${width}px`
        ).toBeGreaterThanOrEqual(8);
      }

      if (navMetrics.logo && navMetrics.actions) {
        const firstLink = navMetrics.links[0];
        const lastLink = navMetrics.links[navMetrics.links.length - 1];
        expect(firstLink.left - navMetrics.logo.right).toBeGreaterThanOrEqual(8);
        expect(navMetrics.actions.left - lastLink.right).toBeGreaterThanOrEqual(8);
      }
    }

    // Mobile drawer check at 390px
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const hamburger = page.locator('button[aria-label="Toggle navigation"]');
    await expect(hamburger).toBeVisible();
    await hamburger.click();
    await expect(page.locator('.nav-links.open a', { hasText: 'Pricing' })).toBeVisible();
    await page.locator('.nav-links.open a', { hasText: 'Pricing' }).click();
    await expect(page).toHaveURL(/\/pricing$/);
    await expect(page.locator('h1')).toBeVisible();

    assertNoCriticalErrors(audit, 'Navbar Spacing Audit');
  });

  test('verifies Restaurant Dashboard sidebar items do not overlap and collapse cleanly', async ({
    page,
  }) => {
    const audit = attachErrorAudit(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await signInWithRolePreset(page, 'Owner');
    await page.waitForURL('**/res/the-punjab-house/res-dash');
    await expect(page.locator('.os-nav-item').first()).toBeVisible();

    const sidebarGeometry = await page.evaluate(() => {
      const items = Array.from(document.querySelectorAll('.os-nav-item')).map((el) => {
        const r = el.getBoundingClientRect();
        return {
          text: el.textContent?.trim() || '',
          top: r.top,
          bottom: r.bottom,
          height: r.height,
        };
      });
      const sidebar = document.querySelector('.os-sidebar')?.getBoundingClientRect();
      const main = document.querySelector('.os-main')?.getBoundingClientRect();
      const signOutBtn = document.querySelector('.os-signout-link')?.getBoundingClientRect();
      return { items, sidebar, main, signOutBtn };
    });

    expect(sidebarGeometry.items.length).toBeGreaterThan(10);
    for (let i = 0; i < sidebarGeometry.items.length - 1; i += 1) {
      const curr = sidebarGeometry.items[i];
      const next = sidebarGeometry.items[i + 1];
      expect(curr.height).toBeGreaterThanOrEqual(34);
      expect(
        next.top - curr.bottom,
        `Sidebar items "${curr.text}" and "${next.text}" overlap`
      ).toBeGreaterThanOrEqual(-1);
    }

    if (sidebarGeometry.sidebar && sidebarGeometry.main) {
      expect(sidebarGeometry.main.left).toBeGreaterThanOrEqual(sidebarGeometry.sidebar.right - 1);
    }
    expect(sidebarGeometry.signOutBtn?.height || 0).toBeGreaterThan(10);

    // Toggle collapse and verify width shrinks without overlap
    await page.locator('.os-collapse-btn').click();
    await expect
      .poll(() => page.locator('.os-sidebar').evaluate((el) => el.getBoundingClientRect().width))
      .toBeLessThan(100);
    await expect(page.locator('.os-collapse-btn')).toBeVisible();
    await expect(page.locator('button[aria-label="Sign out"]')).toBeVisible();

    // Expand back and verify full labels return cleanly
    await page.locator('.os-collapse-btn').click();
    await expect
      .poll(() => page.locator('.os-sidebar').evaluate((el) => el.getBoundingClientRect().width))
      .toBeGreaterThan(220);

    // Verify new Purchase Orders flow in Suppliers tab
    await page.locator('.os-nav-item', { hasText: 'Suppliers' }).click();
    await page.getByRole('button', { name: 'Create Purchase Order' }).click();
    await page.getByRole('button', { name: 'Submit Purchase Order' }).click();
    await expect(page.getByRole('button', { name: 'Receive Stock' }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Receive Stock' }).first().click();

    assertNoCriticalErrors(audit, 'Dashboard Sidebar & Suppliers PO Audit');
  });
});
