import { test, expect, Page } from '@playwright/test';

function buildMinimalPdfBuffer(pageCount = 3): Buffer {
  const objects: string[] = [];
  const pageIds: number[] = [];
  const firstPageId = 3;
  for (let i = 0; i < pageCount; i++) {
    pageIds.push(firstPageId + i);
  }
  const kidsRef = pageIds.map((id) => `${id} 0 R`).join(' ');

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [${kidsRef}] /Count ${pageCount} >>\nendobj\n`);
  for (const id of pageIds) {
    objects.push(`${id} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] >>\nendobj\n`);
  }

  let body = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, 'utf8'));
    body += obj;
  }

  const xrefOffset = Buffer.byteLength(body, 'utf8');
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(body + xref + trailer, 'utf8');
}

const MINIMAL_PDF_BUFFER = buildMinimalPdfBuffer(3);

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
  documentsUsed: 2,
  documentsLimit: 5,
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
    fileName: 'Screenshot 2025-01-07 073637.png',
    contentType: 'image/png',
    sizeBytes: 312000,
    caption: null,
    url: '/icons/icon-192x192.png',
    ocrStatus: 'failed',
    ocrError: 'OCR timeout',
    embeddingStatus: 'pending',
    embeddingError: null,
    createdAt: '2026-11-28T09:10:00Z',
  },
  {
    id: 'med-4',
    subjectId: 'sub-1',
    fileName: 'calculus_textbook.pdf',
    contentType: 'application/pdf',
    sizeBytes: 4200000,
    caption: 'Calculus Textbook Ch.3',
    url: '/api/media/med-4/file',
    fileUrl: '/api/media/med-4/file',
    sourceType: 'pdf',
    totalPageCount: 45,
    processedPageCount: 30,
    truncated: true,
    ocrWarning: null,
    ocrStatus: 'completed',
    ocrError: null,
    embeddingStatus: 'completed',
    embeddingError: null,
    createdAt: '2026-11-28T09:15:00Z',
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
  let sessions = MOCK_SESSIONS.map((s) => ({ ...s }));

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

    if (path === '/api/media/presigned-url' && method === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          url: `${url.origin}/api/mock-s3-put`,
          objectKey: 'users/user-e2e-1/uploaded.pdf',
        }),
      });
    }

    if (path === '/api/mock-s3-put' && method === 'PUT') {
      return route.fulfill({ status: 200, body: '' });
    }

    if (path === '/api/media/confirm-upload' && method === 'POST') {
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_MEDIA[3]),
      });
    }

    if (path === '/api/media/med-1/blocks' && method === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'blk-img-1',
            pageNumber: 1,
            blockIndex: 0,
            blockType: 'text',
            bbox: [0.1, 0.2, 0.8, 0.5],
            croppedImageUrl: null,
            contentMarkdown: 'Derivative rule: $(fg)\' = f\'g + fg\'$',
            ocrEngine: 'paddleocr',
            confidenceScore: 0.96,
          },
        ]),
      });
    }

    if (path === '/api/media/med-4/file' && method === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/pdf',
        headers: {
          'Content-Type': 'application/pdf',
        },
        body: MINIMAL_PDF_BUFFER,
      });
    }

    if (path === '/api/media/med-4/blocks' && method === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            id: 'blk-pdf-3',
            pageNumber: 3,
            blockIndex: 0,
            blockType: 'figure',
            bbox: [0.1, 0.2, 0.9, 0.6],
            croppedImageUrl: '/icons/icon-192x192.png',
            contentMarkdown: '### Chain Rule Diagram\nShows composition $f(g(x))$.',
            ocrEngine: 'gemini-vision',
            confidenceScore: 0.95,
          },
        ]),
      });
    }

    if (/^\/api\/media\/[^/]+\/retry$/.test(path) && method === 'POST') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }

    if (path === '/api/chat/sessions' && method === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(sessions),
      });
    }

    const patchSessionMatch = path.match(/^\/api\/chat\/sessions\/([^/]+)$/);
    if (patchSessionMatch && method === 'PATCH') {
      const sessionId = patchSessionMatch[1];
      const body = req.postDataJSON() as { title?: string };
      const nextTitle = body?.title?.trim();
      if (nextTitle) {
        sessions = sessions.map((s) =>
          s.sessionId === sessionId ? { ...s, title: nextTitle } : s
        );
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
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
                sourceType: 'image',
                pageNumber: 1,
                blockId: 'blk-img-1',
                bbox: [0.1, 0.2, 0.8, 0.5],
                croppedImageUrl: null,
              },
              {
                chunkId: 'chunk-2',
                mediaId: 'med-1',
                fileName: 'legacy_photo.png',
                imageUrl: '/icons/icon-192x192.png',
                similarityScore: 0.88,
                sourceType: 'image',
                pageNumber: null,
                blockId: null,
                bbox: null,
                croppedImageUrl: null,
              },
              {
                chunkId: 'chunk-3',
                mediaId: 'med-4',
                fileName: 'calculus_textbook.pdf',
                imageUrl: '/api/media/med-4/file',
                similarityScore: 0.86,
                sourceType: 'pdf',
                pageNumber: 3,
                blockId: 'blk-pdf-3',
                bbox: [0.1, 0.2, 0.9, 0.6],
                croppedImageUrl: '/icons/icon-192x192.png',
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

    // Task 2: Single expanded desktop sidebar (~248px) with 3 top-level nav links (no Unsorted in sidebar)
    const sidebar = page.locator('aside').first();
    await expect(sidebar).toBeVisible();
    const sidebarNav = sidebar.getByRole('navigation', { name: 'Main navigation' });
    await expect(sidebarNav.getByRole('link', { name: 'Ask AI' })).toBeVisible();
    await expect(sidebarNav.getByRole('link', { name: 'Subjects' })).toBeVisible();
    await expect(sidebarNav.getByRole('link', { name: 'Upload' })).toBeVisible();
    await expect(sidebarNav.getByRole('link', { name: /unsorted/i })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /unsorted/i }).first()).toBeVisible();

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

  test('Ask AI renders Antigravity-style Subject folder tree inside unified sidebar portal and unmounts on navigation', async ({ page }) => {
    const errors = attachConsoleErrorTracker(page);
    await mockApi(page);

    await page.goto('/dashboard/chat');
    await expect(page.locator('aside:visible')).toHaveCount(1);

    const sidebar = page.locator('aside').first();
    await expect(sidebar.getByRole('button', { name: 'New chat', exact: true })).toBeVisible();
    await expect(sidebar.getByRole('button', { name: 'Calculus 1', exact: true })).toBeVisible();
    await expect(sidebar.getByRole('button', { name: 'Linear Algebra', exact: true })).toBeVisible();
    await expect(sidebar.getByRole('button', { name: 'All subjects', exact: true })).toBeVisible();
    await expect(sidebar.getByText('Explain chain rule')).toBeVisible();
    await expect(sidebar.getByText('Matrix inverse steps')).toBeVisible();
    await expect(sidebar.locator('button', { hasText: 'Explain chain rule' }).locator('span.font-mono')).toHaveText(/^(now|\d+(m|h|d|w|mo|y))$/);

    // New chat renders interactive Subject select above composer with no duplicate header pill or readonly chip
    const subjectSelect = page.getByTestId('composer-subject-select');
    await expect(subjectSelect).toBeVisible();
    await expect(subjectSelect).toHaveValue('');
    await expect(page.getByTestId('composer-subject-readonly')).toHaveCount(0);
    await expect(page.getByTestId('active-subject-pill')).toHaveCount(0);
    await expect(page.getByText('Get answers grounded in your uploaded photos and documents.')).toBeVisible();

    const composerInput = page.getByPlaceholder('Ask anything about your notes…');
    const selectBox = await subjectSelect.boundingBox();
    const inputBox = await composerInput.boundingBox();
    expect(selectBox).not.toBeNull();
    expect(inputBox).not.toBeNull();
    expect(selectBox!.y).toBeLessThan(inputBox!.y);

    await subjectSelect.selectOption('sub-1');
    await expect(subjectSelect).toHaveValue('sub-1');

    // Clicking a subject's new-chat action pre-selects that subject in the composer dropdown without duplicate header pills or repeated subject subtitle
    await sidebar.getByRole('button', { name: 'New chat in Linear Algebra' }).click();
    await expect(subjectSelect).toBeVisible();
    await expect(subjectSelect).toHaveValue('sub-2');
    await expect(page.getByTestId('composer-subject-readonly')).toHaveCount(0);
    await expect(page.getByTestId('active-subject-pill')).toHaveCount(0);
    await expect(page.getByText('Get answers grounded in your uploaded photos and documents.')).toBeVisible();
    await expect(page.getByText(/Searching inside .* with verifiable source citations/i)).toHaveCount(0);
    await expect(page.getByText('Asking in Linear Algebra')).toHaveCount(0);
    await expect(page.getByText('Asking across all subjects')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Switch to all subjects' })).toHaveCount(0);

    // ChatGPT-style AI disclaimer beneath the composer input
    await expect(
      page.getByText('Give Me Pic AI can make mistakes. Verify important details against the cited sources.')
    ).toBeVisible();

    // Double-click inline rename on draft "New conversation" header title
    const headerTitle = page.locator('main h2').first();
    await expect(headerTitle).toHaveText('New conversation');
    await headerTitle.dblclick();
    const headerRenameInput = page.getByRole('textbox', { name: 'Rename conversation title' });
    await expect(headerRenameInput).toBeVisible();
    await expect(headerRenameInput).toBeFocused();
    await headerRenameInput.fill('Linear Algebra Exam Prep');
    await headerRenameInput.press('Enter');
    await expect(headerRenameInput).toBeHidden();
    await expect(headerTitle).toHaveText('Linear Algebra Exam Prep');

    // Clicking an existing session renders static read-only Subject pill and hides the select dropdown; double-click rename triggers PATCH
    await sidebar.getByText('Explain chain rule').click();
    await expect(headerTitle).toHaveText('Explain chain rule');
    const readonlySubjectPill = page.getByTestId('composer-subject-readonly');
    await expect(readonlySubjectPill).toBeVisible();
    await expect(readonlySubjectPill).toContainText('Calculus 1');
    await expect(page.getByTestId('composer-subject-select')).toHaveCount(0);
    await headerTitle.dblclick();
    await expect(headerRenameInput).toBeVisible();
    await expect(headerRenameInput).toBeFocused();
    const patchPromise = page.waitForRequest(
      (req) => req.url().includes('/api/chat/sessions/sess-1') && req.method() === 'PATCH'
    );
    await headerRenameInput.fill('Chain rule mastery');
    await headerRenameInput.press('Enter');
    const patchReq = await patchPromise;
    expect(patchReq.postDataJSON()).toEqual({ title: 'Chain rule mastery' });
    await expect(headerTitle).toHaveText('Chain rule mastery');
    await expect(sidebar.getByText('Chain rule mastery')).toBeVisible();

    // Review Focus 3 & Task 4.2: Collapsing sidebar shows "Show history" in chat header
    await page.getByRole('button', { name: /toggle sidebar/i }).click();
    await expect(sidebar.getByRole('button', { name: 'New chat', exact: true })).not.toBeVisible();
    const showHistoryBtn = page.locator('main').getByRole('button', { name: /show history/i });
    await expect(showHistoryBtn).toBeVisible();

    // Clicking "Show history" re-expands sidebar and reveals history
    await showHistoryBtn.click();
    await expect(sidebar.getByRole('button', { name: 'New chat', exact: true })).toBeVisible();
    await expect(sidebar.getByText('Chain rule mastery')).toBeVisible();

    // Task 4.3: Navigating back to /dashboard unmounts chat history portal
    await sidebar.getByRole('link', { name: 'Subjects' }).click();
    await page.waitForURL(/\/dashboard$/);
    await expect(sidebar.getByRole('button', { name: 'New chat', exact: true })).toHaveCount(0);
    await expect(sidebar.getByText('Chain rule mastery')).toHaveCount(0);

    // Navigating to /dashboard/unsorted highlights Subjects in sidebar nav
    await page.getByRole('link', { name: /unsorted/i }).first().click();
    await page.waitForURL(/\/dashboard\/unsorted$/);
    await expect(sidebar.getByRole('link', { name: 'Subjects' })).toHaveAttribute('aria-current', 'page');

    expect(errors).toEqual([]);
  });

  test('Upload single-column workspace, Profile 2-column layout, JetBrains Mono counters, and payment notice', async ({ page }) => {
    const errors = attachConsoleErrorTracker(page);
    await mockApi(page);

    // Focused single-column Upload workspace
    await page.goto('/dashboard/upload');
    const destinationLabel = page.getByLabel('Destination');
    await expect(destinationLabel).toBeVisible();
    await expect(page.getByRole('switch', { name: /toggle instant upload/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /choose files/i })).toBeVisible();
    await expect(page.getByText('Photos · JPG, PNG, HEIC · 20 MB')).toBeVisible();
    await expect(page.getByText('Docs · PDF, DOCX, PPTX · 25 MB')).toBeVisible();
    await expect(page.getByText(/how background sorting works/i)).toHaveCount(0);

    // Technical image filenames hidden in Recent uploads (fallback to "Lecture photo")
    await expect(page.getByText('Lecture photo').first()).toBeVisible();
    await expect(page.getByText(/Screenshot 2025-01-07/i)).toHaveCount(0);

    const uploadOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect(uploadOverflow).toBe(true);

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

    await expect(page.getByText('Documents this month')).toBeVisible();
    const docQuotaValue = page.getByText('2 / 5', { exact: true });
    await expect(docQuotaValue).toBeVisible();
    const docMonoFont = await docQuotaValue.evaluate((el) => getComputedStyle(el).fontFamily);
    expect(docMonoFont).toMatch(/JetBrains.?Mono/i);

    expect(errors).toEqual([]);
  });

  test('Milestone A: Citation bbox highlight, legacy null bbox, PDF Page N preview, and truncated PDF card', async ({ page }) => {
    const errors = attachConsoleErrorTracker(page);
    await mockApi(page);

    // 1. Chat citations: image bbox, legacy null bbox, and PDF citation with Page N + figure preview
    await page.goto('/dashboard/chat');
    await page.locator('aside').getByText('Explain chain rule').click();
    await expect(page.getByRole('button', { name: /sources \(3\)/i })).toBeVisible();
    await page.getByRole('button', { name: /sources \(3\)/i }).click();

    // Image citation with bbox [0.1, 0.2, 0.8, 0.5] + ImageZoomViewer
    await page.getByTitle('View source citation 1').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: /zoom in/i })).toBeVisible();
    const bboxOverlay = dialog.getByTestId('citation-bbox-highlight');
    await expect(bboxOverlay).toBeVisible();
    const overlayStyle = await bboxOverlay.evaluate((el) => ({
      left: el.style.left,
      top: el.style.top,
      width: el.style.width,
      height: el.style.height,
    }));
    expect(overlayStyle).toEqual({
      left: '10%',
      top: '20%',
      width: '70%',
      height: '30%',
    });
    await dialog.getByRole('button', { name: /close source preview/i }).click();
    await expect(dialog).toBeHidden();

    // Legacy image citation with null bbox
    await page.getByTitle('View source citation 2').click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('citation-bbox-highlight')).toHaveCount(0);
    await dialog.getByRole('button', { name: /close source preview/i }).click();
    await expect(dialog).toBeHidden();

    // PDF citation with Page 3, PdfCanvasViewer canvas + bbox highlight, cropped figure preview, and Open source file
    await page.getByTitle(/calculus_textbook\.pdf/i).click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Page 3', { exact: true }).first()).toBeVisible();
    await expect(dialog.getByText('Page 3 / 3')).toBeVisible();
    const pdfCanvas = dialog.getByTestId('pdf-canvas');
    await expect(pdfCanvas).toBeVisible();
    await expect(dialog.getByTestId('citation-bbox-highlight')).toBeVisible();
    await expect(dialog.getByAltText('calculus_textbook.pdf figure preview')).toBeVisible();
    const openLink = dialog.getByRole('link', { name: /open source file/i });
    await expect(openLink).toHaveAttribute('href', /\/api\/media\/med-4\/file$/);
    await dialog.getByRole('button', { name: /close source preview/i }).click();

    // 2. Subject Detail: truncated PDF card (30/45) + DocumentDetailModal (Preview default + Extracted Text + Figures)
    await page.goto('/dashboard/subjects/sub-1');
    await expect(page.getByText('Calculus Textbook Ch.3')).toBeVisible();
    await expect(page.getByText('30/45').first()).toBeVisible();
    await expect(page.getByText(/Upgrade to Pro to index the rest/i)).toBeVisible();

    await page.getByText('Calculus Textbook Ch.3').click();
    const docDialog = page.getByRole('dialog');
    await expect(docDialog).toBeVisible();
    await expect(docDialog.getByRole('button', { name: /^preview$/i })).toBeVisible();
    await expect(docDialog.getByTestId('pdf-canvas')).toBeVisible();
    await expect(docDialog.getByRole('button', { name: /extracted text/i })).toBeVisible();
    await expect(docDialog.getByRole('button', { name: /figures/i })).toBeVisible();
    await docDialog.getByRole('button', { name: /extracted text/i }).click();
    await expect(docDialog.getByText(/Chain Rule Diagram/i)).toBeVisible();
    await docDialog.getByRole('button', { name: /figures/i }).click();
    await expect(docDialog.getByAltText('Figure on page 3')).toBeVisible();
    await docDialog.getByRole('button', { name: /close document preview/i }).click();

    // 3. Upload page: Recent uploads preview (PDF & Image) + staged local file preview when Instant upload is OFF
    await page.goto('/dashboard/upload');

    // Click recent PDF row -> opens DocumentDetailModal on Preview tab
    await page.getByRole('button', { name: /Calculus Textbook Ch\.3/i }).click();
    const recentPdfDialog = page.getByRole('dialog');
    await expect(recentPdfDialog).toBeVisible();
    await expect(recentPdfDialog.getByTestId('pdf-canvas')).toBeVisible();
    await recentPdfDialog.getByRole('button', { name: /close document preview/i }).click();

    // Click recent Image row -> opens DocumentDetailModal with Zoom + Extracted Text tab
    await page.getByRole('button', { name: /Derivative Rules/i }).click();
    const recentImgDialog = page.getByRole('dialog');
    await expect(recentImgDialog).toBeVisible();
    await expect(recentImgDialog.getByRole('button', { name: /zoom in/i })).toBeVisible();
    await recentImgDialog.getByRole('button', { name: /extracted text/i }).click();
    await expect(recentImgDialog.getByText(/Derivative rule:/i)).toBeVisible();
    await recentImgDialog.getByRole('button', { name: /close document preview/i }).click();

    // Turn OFF Instant upload, stage a local PDF, click to preview it before uploading
    await page.getByRole('switch', { name: /toggle instant upload/i }).click();
    const fileInput = page.locator('input[type="file"][accept*=".pdf"]');
    await fileInput.setInputFiles({
      name: 'staged_notes.pdf',
      mimeType: 'application/pdf',
      buffer: MINIMAL_PDF_BUFFER,
    });
    await expect(page.getByText('Selected files (1)')).toBeVisible();
    await page.getByRole('button', { name: /preview staged staged_notes\.pdf/i }).click();
    const stagedDialog = page.getByRole('dialog');
    await expect(stagedDialog).toBeVisible();
    await expect(stagedDialog.getByText('Page 1 / 3')).toBeVisible();
    await expect(stagedDialog.getByTestId('pdf-canvas')).toBeVisible();
    await stagedDialog.getByRole('button', { name: /close document preview/i }).click();

    // Upload the staged PDF via presigned S3 flow
    await page.getByRole('button', { name: /upload 1 file/i }).click();
    await expect(page.getByText(/Calculus Textbook Ch\.3/i).first()).toBeVisible();

    // 4. Clipboard Ctrl+V paste upload (with Instant upload OFF) & plain text paste preservation
    await page.getByLabel('Destination').selectOption('__new__');
    const newSubjectInput = page.getByLabel('New subject name');
    await expect(newSubjectInput).toBeVisible();
    await newSubjectInput.focus();
    const textPasteNotPrevented = await newSubjectInput.evaluate((el) => {
      const dt = new DataTransfer();
      dt.setData('text/plain', 'Operating Systems');
      const evt = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      return el.dispatchEvent(evt);
    });
    expect(textPasteNotPrevented).toBe(true);

    // Paste an image file onto window -> stages it and shows clipboard feedback
    await page.evaluate(() => {
      const dt = new DataTransfer();
      const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
      dt.items.add(new File([pngBytes], 'image.png', { type: 'image/png' }));
      const evt = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      window.dispatchEvent(evt);
    });
    await expect(page.getByText(/Pasted 1 file from clipboard/i)).toBeVisible();
    await expect(page.getByText('Selected files (1)')).toBeVisible();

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

    for (const route of ['/dashboard', '/dashboard/subjects/sub-1', '/dashboard/unsorted', '/dashboard/chat', '/dashboard/upload', '/dashboard/profile']) {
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
