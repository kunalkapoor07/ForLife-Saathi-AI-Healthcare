import { expect, test } from '@playwright/test';

const signInChunk = /\/assets\/AccountPages-[^/]+\.js$/;

test('a tab recovers when the first sign-in module request fails', async ({ page }) => {
  await page.route(signInChunk, route => route.fulfill({ status: 404, body: '' }), { times: 1 });
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Username' })).toBeVisible({ timeout: 8000 });
  await expect(page).toHaveURL(/\/login$/);
});

test('a persistent module failure shows a recovery page after one automatic refresh', async ({ page }) => {
  let failedRequests = 0;
  await page.route(signInChunk, route => {
    failedRequests++;
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Open again' })).toBeVisible();
  expect(failedRequests).toBe(2);
  await page.getByRole('link', { name: 'Go to the homepage' }).click();
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
});
