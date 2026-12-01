import { test, expect, Page } from '@playwright/test';

const MOCK_USER = {
  userId: 'user-e2e-1',
  email: 'alex@example.com',
  displayName: 'Alex Student',
  avatarUrl: '',
  subscriptionTier: 'free',
};

const MOCK_BILLING_FREE = {
  tier: 'free',
  activePlan: null,
  expiresAt: null,
  photosUsed: 12,
  photosLimit: 50,
  questionsUsed: 8,
  questionsLimit: 30,
  storageUsedBytes: 52428800,
  storageQuotaBytes: 524288000,
};

const MOCK_SUBJECTS = [
  {
    id: 'sub-1',
    name: 'Calculus 1',
    description: 'Limits and derivatives',
    colorHex: '#0050cb',
    semester: '2026-1',
    archived: false,
    createdAt: '2026-11-20T08:00:00Z',
    updatedAt: '2026-11-28T08:00:00Z',
  },
  {
    id: 'sub-2',
    name: 'Linear Algebra',
    description: 'Matrices and eigenvalues',
    colorHex: '#059669',
    semester: '2026-1',
    archived: false,
    createdAt: '2026-11-19T08:00:00Z',
    updatedAt: '2026-11-27T08:00:00Z',
  },
  {
    id: 'sub-3',
    name: 'Macroeconomics',
    description: 'Fiscal and monetary policy',
    colorHex: '#7c3aed',
    semester: '2025-2',
    archived: false,
    createdAt: '2026-11-18T08:00:00Z',
    updatedAt: '2026-11-26T08:00:00Z',
  },
];

const MOCK_MEDIA = [
  {
    id: 'med-1',
    subjectId: 'sub-1',
    fileName: 'derivative_rules.png',
    contentType: 'image/png',
    sizeBytes: 245000,
    caption: 'Derivative Rules',
    url: '/icons/icon-192x192.png',
    ocrStatus: 'completed',
    ocrError: null,
    embeddingStatus: 'completed',
    embeddingError: null,
    createdAt: '2026-11-28T09:00:00Z',
  },
  {
    id: 'med-2',
    subjectId: 'sub-1',
    fileName: 'chain_rule.png',
    contentType: 'image/png',
    sizeBytes: 198000,
    caption: 'Chain Rule Notes',
    url: '/icons/icon-192x192.png',
    ocrStatus: 'processing',
    ocrError: null,
    embeddingStatus: 'pending',
    embeddingError: null,
    createdAt: '2026-11-28T09:05:00Z',
  },
  {
    id: 'med-3',
    subjectId: 'sub-1',
    fileName: 'blurry_board.png',
    contentType: 'image/png',
    sizeBytes: 312000,
    caption: 'Blurry Whiteboard',
    url: '/icons/icon-192x192.png',
    ocrStatus: 'failed',
    ocrError: 'OCR timeout',
    embeddingStatus: 'pending',
    embeddingError: null,
    createdAt: '2026-11-28T09:10:00Z',
  },
];

const MOCK_SESSIONS = [
  {
    sessionId: 'sess-1',
    subjectId: 'sub-1',
    title: 'Explain chain rule',
    createdAt: '2026-11-28T08:00:00Z',
    updatedAt: '2026-11-28T08:30:00Z',
  },
  {
    sessionId: 'sess-2',
    subjectId: null,
    title: 'Matrix inverse steps',
    createdAt: '2026-11-27T10:00:00Z',
    updatedAt: '2026-11-27T10:15:00Z',
  },
];

async function mockApi(page: Page) {
  let profile = { ...MOCK_USER };

  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const method = req.method();

    if (path === '/api/auth/me') {
      if (method === 'PATCH') {
        const body = req.postDataJSON() as { displayName?: string; avatarUrl?: string };
        profile = {
          ...profile,
          displayName: body.displayName ?? profile.displayName,
          avatarUrl: body.avatarUrl ?? profile.avatarUrl,
        };
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(profile) });
    }

    if (path === '/api/billing/summary') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_BILLING_FREE),
      });
    }

    if (path === '/api/billing/orders' && method === 'POST') {
      const body = req.postDataJSON() as { plan?: string };
      const isYearly = body?.plan === 'pro_yearly';
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          orderCode: 987654,
          plan: isYearly ? 'pro_yearly' : 'pro_monthly',
          amountVnd: isYearly ? 490000 : 49000,
          status: 'pending',
          qrCode: '00020101021238570010A000000727',
          checkoutUrl: 'https://pay.payos.vn/web/mock',
          expiresAt: '2026-11-28T23:59:00Z',
        }),
      });
    }

    if (path === '/api/subjects' && method === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_SUBJECTS),
      });
    }

    if (path === '/api/subjects/suggest' && method === 'POST') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ matchedSubjectId: 'sub-1', suggestedName: null, isNew: false }),
      });
    }

    if (path === '/api/media' && method === 'GET') {
      const subjectId = url.searchParams.get('subjectId');
      const items = subjectId ? MOCK_MEDIA.filter((m) => m.subjectId === subjectId) : MOCK_MEDIA;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(items),
      });
    }

    if (/^\/api\/media\/[^/]+\/retry$/.test(path) && method === 'POST') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }

    if (path === '/api/chat/sessions' && method === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_SESSIONS),
      });
    }

    if (/^\/api\/chat\/sessions\/[^/]+\/messages$/.test(path) && method === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            messageId: 'msg-1',
            role: 'user',
            content: 'How does the chain rule work?',
            createdAt: '2026-11-28T08:01:00Z',
            citations: [],
          },
          {
            messageId: 'msg-2',
            role: 'assistant',
            content: 'The chain rule states that $(f \\circ g)\'(x) = f\'(g(x)) \\cdot g\'(x)$.',
            createdAt: '2026-11-28T08:01:05Z',
            citations: [
              {
                chunkId: 'chunk-1',
                mediaId: 'med-1',
                fileName: 'derivative_rules.png',
                imageUrl: '/icons/icon-192x192.png',
                similarityScore: 0.91,
              },
            ],
          },
        ]),
      });
    }

    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
}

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

test.describe('Clean Workspace Canvas — Desktop (1280x800)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('Typography, zero hydration errors, collapsible sidebar persistence, and UpgradeProModal', async ({ page }) => {
    const errors = attachConsoleErrorTracker(page);
    await mockApi(page);

    await page.goto('/dashboard');
    await expect(page.getByText('Calculus 1')).toBeVisible();

    // Review Focus 1: Plus Jakarta Sans computed font on body
    const bodyFont = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    expect(bodyFont).toMatch(/Plus.?Jakarta.?Sans/i);

    // Task 2: Single expanded desktop sidebar (~248px)
    const sidebar = page.locator('aside').first();
    await expect(sidebar).toBeVisible();
    const expandedBox = await sidebar.boundingBox();
    expect(expandedBox).not.toBeNull();
    expect(expandedBox!.width).toBeGreaterThanOrEqual(220);
    expect(expandedBox!.width).toBeLessThanOrEqual(270);

    // Toggle collapse and verify localStorage persistence across reload
    const toggleBtn = page.getByRole('button', { name: /toggle sidebar/i });
    await toggleBtn.click();

    await expect.poll(async () => {
      return await page.evaluate(() => localStorage.getItem('gmp_sidebar_collapsed'));
    }).toBe('true');

    await expect.poll(async () => (await sidebar.boundingBox())?.width ?? 999).toBeLessThanOrEqual(80);

    await page.reload();
    await expect(page.getByText('Calculus 1')).toBeVisible();
    await expect.poll(async () => (await sidebar.boundingBox())?.width ?? 999).toBeLessThanOrEqual(80);

    // Re-expand for Upgrade Pro check
    await page.getByRole('button', { name: /toggle sidebar/i }).click();
    await expect.poll(async () => (await sidebar.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(220);

    // Open UpgradeProModal and switch Monthly / Yearly
    await sidebar.getByRole('button', { name: /upgrade pro/i }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Monthly')).toBeVisible();
    await expect(dialog.getByText('Yearly')).toBeVisible();

    await dialog.getByText('Yearly').click();
    await expect(dialog.getByText(/490,000/)).toBeVisible();

    // Review Focus 2: Zero console/hydration errors
    expect(errors).toEqual([]);
  });

  test('Subjects search filter and Subject Detail status badge cleanup', async ({ page }) => {
    const errors = attachConsoleErrorTracker(page);
    await mockApi(page);

    await page.goto('/dashboard');
    await expect(page.getByText('Calculus 1')).toBeVisible();
    await expect(page.getByText('Linear Algebra')).toBeVisible();
    await expect(page.getByText('Macroeconomics')).toBeVisible();

    // Task 3.1: Search filters by name or semester
    const searchInput = page.getByPlaceholder('Search subjects by name or semester…');
    await expect(searchInput).toBeVisible();
    await searchInput.fill('2025-2');
    await expect(page.getByText('Macroeconomics')).toBeVisible();
    await expect(page.getByText('Calculus 1')).toHaveCount(0);
    await expect(page.getByText('Linear Algebra')).toHaveCount(0);

    await searchInput.fill('Calculus');
    await expect(page.getByText('Calculus 1')).toBeVisible();
    await expect(page.getByText('Macroeconomics')).toHaveCount(0);

    // Navigate to Subject Detail
    await page.getByText('Calculus 1').click();
    await page.waitForURL(/\/dashboard\/subjects\/sub-1/);
    await expect(page.getByText('Derivative Rules')).toBeVisible();

    // Task 3.2: No "Completed" badge text on completed photo cards; Processing & Failed + Retry visible
    await expect(page.getByText('Completed', { exact: true })).toHaveCount(0);
    const completedCard = page.locator('div', { hasText: 'Derivative Rules' }).filter({ has: page.locator('img') }).last();
    await expect(completedCard).not.toContainText(/completed/i);
    await expect(page.getByText('Processing', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Failed', { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /retry/i })).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('Ask AI renders history inside unified sidebar portal and unmounts on navigation', async ({ page }) => {
    const errors = attachConsoleErrorTracker(page);
    await mockApi(page);

    await page.goto('/dashboard/chat');
    await expect(page.locator('aside:visible')).toHaveCount(1);

    const sidebar = page.locator('aside').first();
    await expect(sidebar.getByRole('button', { name: /new chat/i })).toBeVisible();
    await expect(sidebar.getByText('Explain chain rule')).toBeVisible();
    await expect(sidebar.getByText('Matrix inverse steps')).toBeVisible();

    // Review Focus 3 & Task 4.2: Collapsing sidebar shows "Show history" in chat header
    await page.getByRole('button', { name: /toggle sidebar/i }).click();
    await expect(sidebar.getByRole('button', { name: /new chat/i })).not.toBeVisible();
    const showHistoryBtn = page.locator('main').getByRole('button', { name: /show history/i });
    await expect(showHistoryBtn).toBeVisible();

    // Clicking "Show history" re-expands sidebar and reveals history
    await showHistoryBtn.click();
    await expect(sidebar.getByRole('button', { name: /new chat/i })).toBeVisible();
    await expect(sidebar.getByText('Explain chain rule')).toBeVisible();

    // Task 4.3: Navigating back to /dashboard unmounts chat history portal
    await sidebar.getByRole('link', { name: 'Subjects' }).click();
    await page.waitForURL(/\/dashboard$/);
    await expect(sidebar.getByRole('button', { name: /new chat/i })).toHaveCount(0);
    await expect(sidebar.getByText('Explain chain rule')).toHaveCount(0);

    expect(errors).toEqual([]);
  });

  test('Upload and Profile 2-column desktop layouts, JetBrains Mono counters, and payment notice', async ({ page }) => {
    const errors = attachConsoleErrorTracker(page);
    await mockApi(page);

    // Task 5.1: Upload 2-column desktop layout
    await page.goto('/dashboard/upload');
    const subjectSelectLabel = page.getByText('Upload to subject');
    await expect(subjectSelectLabel).toBeVisible();

    const uploadOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect(uploadOverflow).toBe(true);

    const dropzoneEl = page.getByRole('button', { name: /choose from gallery/i }).first();
    await expect(dropzoneEl).toBeVisible();
    const leftBox = await dropzoneEl.boundingBox();
    const rightBox = await subjectSelectLabel.boundingBox();
    expect(leftBox).not.toBeNull();
    expect(rightBox).not.toBeNull();
    expect(rightBox!.x).toBeGreaterThan(leftBox!.x);

    // Task 5.2: Profile 2-column desktop layout, font-mono, and ?payment=cancelled notice
    await page.goto('/dashboard/profile?payment=cancelled');
    await expect(page.getByText('Payment was cancelled.')).toBeVisible();

    const accountHeading = page.getByRole('heading', { name: /account info/i });
    const billingHeading = page.getByRole('heading', { name: /billing/i });
    await expect(accountHeading).toBeVisible();
    await expect(billingHeading).toBeVisible();

    const accountBox = await accountHeading.boundingBox();
    const billingBox = await billingHeading.boundingBox();
    expect(accountBox).not.toBeNull();
    expect(billingBox).not.toBeNull();
    expect(billingBox!.x).toBeGreaterThan(accountBox!.x);

    const quotaValue = page.getByText('12 / 50');
    await expect(quotaValue).toBeVisible();
    const monoFont = await quotaValue.evaluate((el) => getComputedStyle(el).fontFamily);
    expect(monoFont).toMatch(/JetBrains.?Mono/i);

    expect(errors).toEqual([]);
  });

  test('Auth pages preserve GoogleSignInButton, placeholders, and divider contrast', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByTestId('google-signin-btn')).toBeVisible();
    const dividerSpan = page.locator('span', { hasText: /^or$/i }).first();
    await expect(dividerSpan).toBeVisible();
    const dividerBg = await dividerSpan.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(dividerBg).toBe('rgb(255, 255, 255)');

    await page.goto('/register');
    await expect(page.getByPlaceholder('e.g. Alex Student')).toBeVisible();
    await expect(page.getByTestId('google-signin-btn')).toBeVisible();
  });
});

test.describe('Clean Workspace Canvas — Mobile PWA (375x812)', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('Zero horizontal overflow across all routes, Bottom Nav & Camera FAB clickable', async ({ page }) => {
    const errors = attachConsoleErrorTracker(page);
    await mockApi(page);

    for (const route of ['/dashboard', '/dashboard/chat', '/dashboard/upload', '/dashboard/profile']) {
      await page.goto(route);
      await expect(page.locator('main')).toBeVisible();
      const noOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      );
      expect(noOverflow, `Horizontal overflow detected on ${route}`).toBe(true);
    }

    // Verify mobile bottom nav and Camera FAB -> BottomSheet on /dashboard
    await page.goto('/dashboard');
    await expect(page.locator('aside')).toBeHidden();

    const bottomNav = page.locator('nav').last();
    await expect(bottomNav).toBeVisible();
    await expect(bottomNav.getByRole('link', { name: /ask ai/i })).toBeVisible();
    await expect(bottomNav.getByRole('link', { name: /subjects/i })).toBeVisible();

    const cameraFab = page.getByRole('button', { name: /take photo or upload/i });
    await expect(cameraFab).toBeVisible();
    await cameraFab.click();

    const sheetDialog = page.getByRole('dialog');
    await expect(sheetDialog).toBeVisible();
    await expect(sheetDialog.getByText(/take photo/i)).toBeVisible();
    await expect(sheetDialog.getByText(/choose from library/i)).toBeVisible();

    expect(errors).toEqual([]);
  });
});
