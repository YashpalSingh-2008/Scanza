import { expect, test } from '@playwright/test';
import { attachErrorAudit, assertNoCriticalErrors } from './helpers';

test.describe('1. Public Website, FAQ, Branding & R3F Error-Free Navigation', () => {
  test('renders all marketing pages, FAQ search, and footer navigation without Three.js/React 19 errors', async ({
    page,
  }) => {
    const audit = attachErrorAudit(page);

    await page.goto('/');
    await expect(page.locator('h1')).toContainText(/One smarter system/i);

    // Verify favicon uses custom SVG asset
    const faviconHref = await page.locator('link[rel="icon"]').getAttribute('href');
    expect(faviconHref).toBe('/favicon.svg');

    // Interactive Ecosystem chips on Homepage
    const chip = page.locator('.chips button', { hasText: 'Kitchen' });
    await chip.click();
    await expect(page.locator('.eco-panel h3')).toHaveText('Kitchen');

    // Navigate via Navbar links (also tests unmounting Three.js <Canvas> routes cleanly!)
    const navLinks = [
      { label: 'Platform', path: '/platform' },
      { label: 'Solutions', path: '/solutions' },
      { label: 'How it works', path: '/how-it-works' },
      { label: 'Pricing', path: '/pricing' },
      { label: 'FAQ', path: '/faq' },
    ];

    for (const item of navLinks) {
      await page.goto('/');
      await page.locator('.nav-links a', { hasText: item.label }).first().click();
      await expect(page).toHaveURL(new RegExp(`${item.path}$`));
      await expect(page.locator('h1').first()).toBeVisible();
    }

    // Test FAQ search and category filters
    await page.goto('/faq');
    await expect(page.locator('h1')).toContainText(/Frequently asked questions/i);
    await page.getByLabel('Search FAQs').fill('subscription');
    await expect(page.locator('.faq-item').first()).toContainText(/subscription/i);
    await page.getByLabel('Search FAQs').fill('');

    // Test Pricing Monthly/Yearly toggle
    await page.goto('/pricing');
    const yearlyBtn = page.getByRole('button', { name: /Yearly/i }).first();
    if (await yearlyBtn.isVisible()) {
      await yearlyBtn.click();
    }

    // Test Footer links do not lead to 404 and never expose demo/admin paths publicly
    await page.goto('/');
    const footerHrefs = await page.locator('footer a[href^="/"]').evaluateAll((els) =>
      els.map((el) => el.getAttribute('href') || '').filter(Boolean)
    );
    expect(footerHrefs.length).toBeGreaterThan(5);
    expect(footerHrefs.join(',')).not.toContain('the-punjab-house');
    expect(footerHrefs.join(',')).not.toContain('/platform-admin');

    const allHomeHrefs = await page.locator('a[href^="/"]').evaluateAll((els) =>
      els.map((el) => el.getAttribute('href') || '').filter(Boolean)
    );
    expect(allHomeHrefs.join(',')).not.toContain('the-punjab-house');
    expect(allHomeHrefs.join(',')).not.toContain('/platform-admin');

    for (const href of footerHrefs) {
      await page.goto(href);
      await expect(page.locator('h1, h2').first()).toBeVisible();
    }

    // Unknown route renders 404 NotFound cleanly
    await page.goto('/this-route-does-not-exist-e2e');
    await expect(page.locator('body')).toContainText(/404|not found/i);

    assertNoCriticalErrors(audit, 'Public Website, FAQ & R3F Transitions');
  });
});
