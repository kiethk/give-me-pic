import { test, expect, Page } from '@playwright/test';

function attachConsoleErrorTracker(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  return errors;
}

test.describe('Phase I3 Web i18n & Studio Output Language', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('Guest /login switches EN <-> VI with reload persistence and <html lang> updates', async ({ page }) => {
    const errors = attachConsoleErrorTracker(page);
    await page.goto('/login');

    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    const toggleGroup = page.getByRole('group', { name: /language|ngôn ngữ/i });
    await toggleGroup.getByRole('button', { name: 'Tiếng Việt' }).click();

    await expect(page.getByRole('heading', { name: 'Chào mừng trở lại' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
    expect(await page.evaluate(() => localStorage.getItem('givemepic_locale'))).toBe('vi');

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Chào mừng trở lại' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'vi');

    await page.getByRole('group', { name: /language|ngôn ngữ/i }).getByRole('button', { name: 'English' }).click();
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    expect(errors).toEqual([]);
  });

  test('Landing (/) and App (/login) sync locale bi-directionally via localStorage', async ({ page }) => {
    const errors = attachConsoleErrorTracker(page);
    const apiRequests: string[] = [];
    page.on('request', (req) => {
      const url = new URL(req.url());
      if (url.pathname.startsWith('/api/')) {
        apiRequests.push(`${req.method()} ${url.pathname}`);
      }
    });

    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
    expect(apiRequests).toEqual([]);

    const landingLangGroup = page.locator('header').getByRole('group', { name: 'Language' });
    await landingLangGroup.getByRole('button', { name: 'EN', exact: true }).click();

    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    const storageAfterLandingToggle = await page.evaluate(() => ({
      landing: localStorage.getItem('givemepic_landing_locale'),
      app: localStorage.getItem('givemepic_locale'),
    }));
    expect(storageAfterLandingToggle).toEqual({ landing: 'en', app: 'en' });

    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    await page.getByRole('group', { name: /language|ngôn ngữ/i }).getByRole('button', { name: 'Tiếng Việt' }).click();
    await expect(page.getByRole('heading', { name: 'Chào mừng trở lại' })).toBeVisible();

    await page.goto('/');
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Chụp bảng trắng. Hỏi AI. Ôn thi trong một chạm.',
      }),
    ).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'vi');

    expect(apiRequests).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Authenticated / keeps 0 API calls on mount and calls PATCH /api/auth/language on toggle', async ({ page }) => {
    const errors = attachConsoleErrorTracker(page);
    const apiRequests: Array<{ method: string; path: string; body: unknown }> = [];

    await page.context().addCookies([
      { name: 'access_token', value: 'mock-token', url: 'http://localhost:3000' },
    ]);

    await page.context().route('**/api/**', async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      let body: unknown = null;
      try {
        body = req.postDataJSON();
      } catch {
        body = null;
      }
      apiRequests.push({ method: req.method(), path: url.pathname, body });
      if (url.pathname === '/api/auth/language' && req.method() === 'PATCH') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            userId: 'user-1',
            email: 'alex@example.com',
            displayName: 'Alex Student',
            avatarUrl: '',
            subscriptionTier: 'free',
            preferredLanguage: (body as { language?: string } | null)?.language ?? 'en',
          }),
        });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });

    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
    expect(apiRequests).toEqual([]);

    const patchPromise = page.waitForRequest(
      (req) => new URL(req.url()).pathname === '/api/auth/language' && req.method() === 'PATCH',
    );
    await page.locator('header').getByRole('group', { name: 'Language' }).getByRole('button', { name: 'EN', exact: true }).click();
    const patchReq = await patchPromise;
    expect(patchReq.postDataJSON()).toEqual({ language: 'en' });
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    expect(errors).toEqual([]);
  });

  test('Authenticated /dashboard/studio Generate modal exposes 9 output languages and submits chosen outputLanguage', async ({ page }) => {
    const errors = attachConsoleErrorTracker(page);
    let capturedGenerateBody: Record<string, unknown> | null = null;

    await page.context().route('**/api/**', async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const path = url.pathname;
      const method = req.method();

      if (path === '/api/auth/me') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            userId: 'user-1',
            email: 'alex@example.com',
            displayName: 'Alex Student',
            avatarUrl: '',
            subscriptionTier: 'free',
            preferredLanguage: 'en',
          }),
        });
      }
      if (path === '/api/billing/summary') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            tier: 'free',
            activePlan: null,
            expiresAt: null,
            photosUsed: 2,
            photosLimit: 50,
            documentsUsed: 1,
            documentsLimit: 5,
            questionsUsed: 1,
            questionsLimit: 30,
            studioGenerationsUsed: 0,
            studioGenerationsLimit: 5,
            storageUsedBytes: 1024,
            storageQuotaBytes: 524288000,
          }),
        });
      }
      if (path === '/api/subjects' && method === 'GET') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([
            {
              id: 'sub-1',
              name: 'Calculus 1',
              description: 'Limits',
              colorHex: '#0050cb',
              semester: '2026-1',
              archived: false,
              createdAt: '2026-11-20T08:00:00Z',
              updatedAt: '2026-11-28T08:00:00Z',
            },
          ]),
        });
      }
      if (path === '/api/studio/overview' && method === 'GET') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            dueFlashcardsCount: 0,
            guides: [],
            decks: [],
            quizzes: [],
          }),
        });
      }
      if (path === '/api/media' && method === 'GET') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([
            {
              id: 'med-1',
              subjectId: 'sub-1',
              fileName: 'notes.png',
              contentType: 'image/png',
              sizeBytes: 12345,
              caption: 'Lecture 1 Notes',
              url: '/icons/icon-192x192.png',
              ocrStatus: 'completed',
              ocrError: null,
              embeddingStatus: 'completed',
              embeddingError: null,
              createdAt: '2026-11-28T09:00:00Z',
            },
          ]),
        });
      }
      if (path === '/api/studio/guides/generate' && method === 'POST') {
        capturedGenerateBody = req.postDataJSON() as Record<string, unknown>;
        return route.fulfill({
          status: 202,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'guide-new',
            subjectId: 'sub-1',
            title: 'Generated Guide',
            status: 'generating',
            errorMessage: null,
            createdAt: '2026-12-27T09:00:00Z',
            updatedAt: '2026-12-27T09:00:00Z',
          }),
        });
      }
      if (path === '/api/studio/guides/guide-new' && method === 'GET') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'guide-new',
            subjectId: 'sub-1',
            title: 'Generated Guide',
            contentMarkdown: '',
            sourceMediaIds: ['med-1'],
            citations: [],
            status: 'generating',
            errorMessage: null,
            createdAt: '2026-12-27T09:00:00Z',
            updatedAt: '2026-12-27T09:00:00Z',
          }),
        });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });

    await page.goto('/dashboard/studio');
    await page.getByRole('button', { name: /^Generate$/i }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    const outputLangSelect = dialog.locator('#studio-generate-output-language');
    await expect(outputLangSelect).toBeVisible();
    await expect(outputLangSelect).toHaveValue('auto');
    await expect(outputLangSelect.locator('option')).toHaveCount(9);

    await outputLangSelect.selectOption('vi');
    await expect(outputLangSelect).toHaveValue('vi');

    const postPromise = page.waitForRequest(
      (req) => new URL(req.url()).pathname === '/api/studio/guides/generate' && req.method() === 'POST',
    );
    await dialog.getByRole('button', { name: /^Generate$/i }).click();
    await postPromise;

    expect(capturedGenerateBody).toMatchObject({
      subjectId: 'sub-1',
      outputLanguage: 'vi',
    });
    expect(errors).toEqual([]);
  });
});