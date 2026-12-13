import { expect, test } from '@playwright/test';
import { attachErrorAudit, assertNoCriticalErrors, signInWithRolePreset } from './helpers';

const VIEWPORTS = [
  { name: 'LargeDesktop', width: 1920, height: 1080 },
  { name: 'Desktop', width: 1440, height: 900 },
  { name: 'Laptop', width: 1366, height: 768 },
  { name: 'TabletLandscape', width: 1024, height: 768 },
  { name: 'Tablet', width: 768, height: 1024 },
  { name: 'Mobile', width: 390, height: 844 },
  { name: 'CompactMobile', width: 360, height: 800 },
];

test.describe('9. Responsive Layout Audit (1920px, Desktop, Laptop, Tablet, Mobile, 360px)', () => {
  for (const vp of VIEWPORTS) {
    test(`checks ${vp.name} (${vp.width}x${vp.height}) without horizontal overflow or duplicate toggles`, async ({
      page,
    }) => {
      const audit = attachErrorAudit(page);
      await page.setViewportSize({ width: vp.width, height: vp.height });

      const overflowErrors: string[] = [];

      const checkOverflow = async (label: string) => {
        await page.waitForLoadState('domcontentloaded');
        await page.waitForTimeout(120);
        const metrics = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        if (metrics.scrollWidth > metrics.innerWidth + 4) {
          overflowErrors.push(
            `${label}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`
          );
        }
      };

      await page.goto('/');
      await expect(page.locator('h1')).toBeVisible();
      await checkOverflow(`Homepage (${vp.name})`);

      await page.goto('/faq');
      await expect(page).toHaveURL(/\/faq$/);
      await expect(page.locator('h1')).toBeVisible();
      await checkOverflow(`FAQ (${vp.name})`);

      await page.goto('/login');
      await expect(page).toHaveURL(/\/login/);
      await expect(page.locator('h2.auth-card-title')).toBeVisible();
      await checkOverflow(`Login (${vp.name})`);

      // Owner Dashboard check
      await signInWithRolePreset(page, 'Owner');
      await page.waitForURL('**/res/the-punjab-house/res-dash');

      if (vp.width <= 1024) {
        await expect(page.locator('.os-mobile-menu-btn')).toBeVisible();
        await expect(page.locator('.os-collapse-btn')).toBeHidden();
      } else {
        await expect(page.locator('.os-collapse-btn')).toBeVisible();
        await expect(page.locator('.os-mobile-menu-btn')).toBeHidden();
      }
      await checkOverflow(`Dashboard (${vp.name})`);

      await page.goto('/res/the-punjab-house/waiter');
      await expect(page.locator('h1')).toBeVisible();
      await checkOverflow(`Waiter Display (${vp.name})`);

      await page.goto('/res/the-punjab-house/staff');
      await expect(page.locator('h1')).toBeVisible();
      await checkOverflow(`Staff Display (${vp.name})`);

      await page.goto('/res/the-punjab-house/kds');
      await expect(page.locator('h1')).toBeVisible();
      await checkOverflow(`KDS (${vp.name})`);

      await page.goto('/res/the-punjab-house/menu/T-05');
      await expect(page.locator('.sm-brand-name')).toBeVisible();
      await checkOverflow(`Customer Menu (${vp.name})`);

      expect(overflowErrors, `Horizontal overflow issues on ${vp.name}`).toEqual([]);
      assertNoCriticalErrors(audit, `Responsive Audit ${vp.name}`);
    });
  }
});
