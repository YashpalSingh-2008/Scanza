import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export interface PageAuditErrors {
  consoleErrors: string[];
  pageErrors: string[];
  localFailedRequests: string[];
  externalFailedRequests: string[];
}

export function attachErrorAudit(page: Page): PageAuditErrors {
  const audit: PageAuditErrors = {
    consoleErrors: [],
    pageErrors: [],
    localFailedRequests: [],
    externalFailedRequests: [],
  };

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (text.includes('images.unsplash.com')) return;
      audit.consoleErrors.push(text);
    }
  });

  page.on('pageerror', (err) => {
    audit.pageErrors.push(err.message || String(err));
  });

  page.on('requestfailed', (req) => {
    const url = req.url();
    if (url.startsWith('http://127.0.0.1:4173') || url.startsWith('http://localhost:4173')) {
      audit.localFailedRequests.push(`${req.method()} ${url} (${req.failure()?.errorText || 'failed'})`);
    } else {
      audit.externalFailedRequests.push(`${req.method()} ${url}`);
    }
  });

  page.on('response', (res) => {
    const url = res.url();
    if (
      (url.startsWith('http://127.0.0.1:4173') || url.startsWith('http://localhost:4173')) &&
      res.status() >= 400
    ) {
      audit.localFailedRequests.push(`${res.status()} ${url}`);
    }
  });

  return audit;
}

export function assertNoCriticalErrors(audit: PageAuditErrors, contextLabel: string) {
  expect(audit.pageErrors, `Uncaught page errors in ${contextLabel}`).toEqual([]);
  expect(audit.consoleErrors, `Console errors in ${contextLabel}`).toEqual([]);
  expect(audit.localFailedRequests, `Local failed HTTP requests in ${contextLabel}`).toEqual([]);
}

export async function signInWithRolePreset(
  page: Page,
  role: 'Owner' | 'Manager' | 'Waiter' | 'Kitchen Staff' | 'Platform Admin'
) {
  await page.goto('/login');
  if (role === 'Platform Admin') {
    const adminBtn = page.getByTestId('dev-platform-admin-btn');
    await expect(adminBtn).toBeVisible();
    await adminBtn.click();
    return;
  }
  const roleBtn = page.locator('.auth-role-btn', { hasText: role }).first();
  await expect(roleBtn).toBeVisible();
  await roleBtn.click();
}
