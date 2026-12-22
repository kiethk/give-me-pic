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

async function assertNavbarFitsViewport(page: Page, maxRightEdge: number) {
  const headerControls = page.locator('header a, header button');
  const count = await headerControls.count();
  let visibleCount = 0;

  for (let i = 0; i < count; i++) {
    const control = headerControls.nth(i);
    if (await control.isVisible()) {
      visibleCount += 1;
      const box = await control.boundingBox();
      expect(box, `Visible navbar control #${i} missing bounding box`).not.toBeNull();
      expect(box!.x, `Navbar control #${i} clipped on left`).toBeGreaterThanOrEqual(0);
      expect(
        box!.x + box!.width,
        `Navbar control #${i} overflows right edge (${box!.x + box!.width} > ${maxRightEdge})`,
      ).toBeLessThanOrEqual(maxRightEdge);
    }
  }

  expect(visibleCount).toBeGreaterThanOrEqual(3);
}

async function scrollStoryTo(page: Page, fraction: number) {
  await page.evaluate((targetFraction) => {
    const story = document.getElementById('story')!;
    const trackTop = story.getBoundingClientRect().top + window.scrollY;
    const headerOffset = 64;
    const startY = Math.max(0, trackTop - headerOffset);
    const endY = Math.max(startY + 1, trackTop + story.offsetHeight - window.innerHeight);
    window.scrollTo({
      top: Math.round(startY + targetFraction * (endY - startY)),
      behavior: 'auto',
    });
  }, fraction);

  await expect
    .poll(
      async () => {
        const raw = await page
          .getByTestId('landing-sticky-stage')
          .getAttribute('data-timeline-progress');
        return raw === null ? Number.NaN : Number.parseFloat(raw);
      },
      { timeout: 5000, message: `Waiting for GSAP scrub timeline to settle near ${fraction}` },
    )
    .toBeCloseTo(fraction, 1);
}

test.describe('Landing Page — Desktop (1280x800)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('Guest / renders Raise-to-Shoot hero with zero CTA collision, real Mobile PWA screens at 76%/94%, pricing, FAQ & EN persistence', async ({
    page,
  }) => {
    const errors = attachConsoleErrorTracker(page);
    const apiRequests: string[] = [];
    page.on('request', (req) => {
      const url = new URL(req.url());
      if (url.pathname.startsWith('/api/')) {
        apiRequests.push(`${req.method()} ${url.pathname}`);
      }
    });

    await page.goto('/');

    // Default Vietnamese Hero headline + Guest navbar CTAs
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Chụp bảng trắng. Hỏi AI. Ôn thi trong một chạm.',
      }),
    ).toBeVisible();

    const header = page.locator('header');
    await expect(header.getByRole('link', { name: 'Dùng miễn phí' })).toBeVisible();
    await expect(header.getByRole('link', { name: 'Đăng nhập' })).toBeVisible();
    expect(apiRequests).toEqual([]);

    // At p = 0: Phone peeks cleanly from bottom with >= 12px clearance below Hero primary CTA (ZERO overlap)
    const phoneRig = page.getByTestId('landing-phone-rig');
    const chassis = page.getByTestId('phone-screen-chassis').first();
    const heroPrimaryCta = page.getByTestId('hero-primary-cta');
    await expect(phoneRig).toBeVisible();
    await expect(chassis).toHaveAttribute('data-active-screen', 'camera');

    const ctaBox = await heroPrimaryCta.boundingBox();
    const peekBox = await phoneRig.boundingBox();
    expect(ctaBox).not.toBeNull();
    expect(peekBox).not.toBeNull();
    expect(
      peekBox!.y,
      `Phone top (${peekBox!.y}) overlaps Hero CTA bottom (${ctaBox!.y + ctaBox!.height})`,
    ).toBeGreaterThanOrEqual(ctaBox!.y + ctaBox!.height + 12);

    // At p = 0.25: Phone raised dead-center, 100% of Cobalt shutter button visible inside 800px viewport
    await scrollStoryTo(page, 0.25);
    const shutterBtn = page.getByTestId('phone-shutter-button').first();
    await expect(shutterBtn).toBeVisible();
    const shutterBox = await shutterBtn.boundingBox();
    expect(shutterBox).not.toBeNull();
    expect(shutterBox!.y).toBeGreaterThanOrEqual(64);
    expect(shutterBox!.y + shutterBox!.height).toBeLessThanOrEqual(800);

    // At p = 0.38: OCR scan active with both BBox frames visible and non-overflowing viewfinder pill
    await scrollStoryTo(page, 0.38);
    await expect(chassis).toHaveAttribute('data-active-screen', 'ocr');
    await expect(page.getByTestId('phone-ocr-bbox-1')).toBeVisible();
    await expect(page.getByTestId('phone-ocr-bbox-2')).toBeVisible();

    const pillBox = await phoneRig.getByTestId('phone-viewfinder-pill').boundingBox();
    const chassisBoxAtOcr = await chassis.boundingBox();
    expect(pillBox).not.toBeNull();
    expect(chassisBoxAtOcr).not.toBeNull();
    expect(pillBox!.x).toBeGreaterThanOrEqual(chassisBoxAtOcr!.x + 8);
    expect(pillBox!.x + pillBox!.width).toBeLessThanOrEqual(
      chassisBoxAtOcr!.x + chassisBoxAtOcr!.width - 8,
    );

    // At p = 0.76: Right-docked phone is 100% inside 800px height AND displays real Mobile Ask AI screen
    await scrollStoryTo(page, 0.76);
    await expect(chassis).toHaveAttribute('data-active-screen', 'askAi');
    await expect(phoneRig.getByTestId('phone-real-screen-askai')).toHaveAttribute(
      'data-active',
      'true',
    );

    const rightBox = await phoneRig.boundingBox();
    expect(rightBox).not.toBeNull();
    expect(rightBox!.y).toBeGreaterThanOrEqual(64);
    expect(rightBox!.y + rightBox!.height).toBeLessThanOrEqual(800);
    expect(rightBox!.x).toBeGreaterThan(peekBox!.x + 140);

    // Click chapter 03 in vertical rail -> switches to real Mobile Study Studio screen
    const chapter3Pill = page.getByTestId('chapter-pill-3');
    await chapter3Pill.click();
    await expect(chassis).toHaveAttribute('data-active-screen', 'studio', { timeout: 6000 });
    await expect(chapter3Pill).toHaveAttribute('aria-pressed', 'true');
    await expect(phoneRig.getByTestId('phone-real-screen-studio')).toHaveAttribute(
      'data-active',
      'true',
    );

    // Pricing toggle Hàng năm (490,000đ) <-> Hàng tháng (49,000đ)
    const pricingSection = page.locator('#pricing');
    await pricingSection.scrollIntoViewIfNeeded();
    await pricingSection.getByRole('button', { name: /Hàng năm/i }).click();
    await expect(pricingSection.getByText('490,000đ')).toBeVisible();

    await pricingSection.getByRole('button', { name: /^Hàng tháng$/i }).click();
    await expect(pricingSection.getByText('49,000đ')).toBeVisible();

    // Expand FAQ #1 & confirm closed FAQ #2 stays inert
    const faqSection = page.locator('#faq');
    await faqSection.scrollIntoViewIfNeeded();
    const firstFaqBtn = faqSection.locator('button').first();
    await expect(firstFaqBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(faqSection.locator('#faq-panel-1')).toHaveAttribute('inert', '');
    await firstFaqBtn.click();
    await expect(firstFaqBtn).toHaveAttribute('aria-expanded', 'true');
    await expect(faqSection.getByText(/JPG, PNG, WEBP, HEIC/i)).toBeVisible();

    // Switch to EN, verify English copy, reload / to verify localStorage persistence with 0 hydration errors, then switch back to VI
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'auto' }));
    const langGroup = header.getByRole('group', { name: 'Language' });
    await langGroup.getByRole('button', { name: 'EN', exact: true }).click();

    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Snap the board. Ask AI. Study in one tap.',
      }),
    ).toBeVisible();
    await expect(pricingSection.getByRole('link', { name: 'Get started with Pro' })).toBeVisible();

    await page.reload();
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Snap the board. Ask AI. Study in one tap.',
      }),
    ).toBeVisible();
    await expect(
      header.getByRole('group', { name: 'Language' }).getByRole('button', { name: 'EN', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');

    // Switch back to VI
    await header
      .getByRole('group', { name: 'Language' })
      .getByRole('button', { name: 'VI', exact: true })
      .click();
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Chụp bảng trắng. Hỏi AI. Ôn thi trong một chạm.',
      }),
    ).toBeVisible();

    expect(apiRequests).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Authenticated / stays on landing page with tier-neutral CTAs', async ({ page }) => {
    const errors = attachConsoleErrorTracker(page);
    const apiRequests: string[] = [];
    page.on('request', (req) => {
      const url = new URL(req.url());
      if (url.pathname.startsWith('/api/')) {
        apiRequests.push(`${req.method()} ${url.pathname}`);
      }
    });

    await page.context().addCookies([
      {
        name: 'access_token',
        value: 'mock-token',
        url: 'http://localhost:3000',
      },
    ]);

    await page.goto('/');
    expect(new URL(page.url()).pathname).toBe('/');

    const header = page.locator('header');
    await expect(header.getByRole('link', { name: /Mở không gian học/i })).toBeVisible();

    const pricingSection = page.locator('#pricing');
    await expect(pricingSection.getByRole('link', { name: 'Mở không gian học' })).toBeVisible();
    await expect(pricingSection.getByRole('link', { name: 'Quản lý gói Pro' })).toBeVisible();

    expect(apiRequests).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('Reduced motion prefers-reduced-motion renders static calm layout with interactive chapters', async ({
    page,
  }) => {
    const errors = attachConsoleErrorTracker(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });

    await page.goto('/');

    await expect(page.getByTestId('landing-scrollytelling-reduced')).toBeVisible();
    const chassis = page.getByTestId('phone-screen-chassis').first();
    const box = await chassis.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(450);

    await page.getByTestId('chapter-pill-3').click();
    await expect(chassis).toHaveAttribute('data-active-screen', 'studio');

    expect(errors).toEqual([]);
  });

  test('Expired session on /dashboard redirects to /login (not /)', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.context().addCookies([
      {
        name: 'access_token',
        value: 'expired-token',
        url: 'http://localhost:3000',
      },
    ]);

    await page.context().route('**/api/**', (route) => {
      return route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Unauthorized' }),
      });
    });

    await page.goto('/dashboard');
    await page.waitForURL('**/login', { timeout: 10000 });
    expect(new URL(page.url()).pathname).toBe('/login');
    expect(pageErrors).toEqual([]);
  });
});

test.describe('Landing Page — Compact Laptop (1366x768)', () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test('Phone & shutter remain 100% inside 768px viewport across capture and right-dock phases', async ({
    page,
  }) => {
    const errors = attachConsoleErrorTracker(page);
    await page.goto('/');

    const phoneRig = page.getByTestId('landing-phone-rig');
    const heroPrimaryCta = page.getByTestId('hero-primary-cta');
    const ctaBox = await heroPrimaryCta.boundingBox();
    const peekBox = await phoneRig.boundingBox();
    expect(ctaBox).not.toBeNull();
    expect(peekBox).not.toBeNull();
    expect(peekBox!.y).toBeGreaterThanOrEqual(ctaBox!.y + ctaBox!.height + 8);

    await scrollStoryTo(page, 0.25);
    const shutterBox = await page.getByTestId('phone-shutter-button').first().boundingBox();
    expect(shutterBox).not.toBeNull();
    expect(shutterBox!.y + shutterBox!.height).toBeLessThanOrEqual(768);

    await scrollStoryTo(page, 0.76);
    const rightBox = await phoneRig.boundingBox();
    expect(rightBox).not.toBeNull();
    expect(rightBox!.y).toBeGreaterThanOrEqual(64);
    expect(rightBox!.y + rightBox!.height).toBeLessThanOrEqual(768);
    expect(errors).toEqual([]);
  });
});

test.describe('Landing Page — Mobile (375x812)', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('Zero horizontal overflow, navbar fits 375px, Tap-to-Capture works & Chapter 3 updates mobile phone tour', async ({
    page,
  }) => {
    const errors = attachConsoleErrorTracker(page);

    // 1. Guest mobile check
    await page.goto('/');
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Chụp bảng trắng. Hỏi AI. Ôn thi trong một chạm.',
      }),
    ).toBeVisible();

    const guestNoOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect(guestNoOverflow, 'Horizontal overflow detected on mobile guest /').toBe(true);
    await assertNavbarFitsViewport(page, 375);

    // Tap "Chạm để chụp thử" and confirm capture rig switches to OCR mode
    const captureRig = page.getByTestId('mobile-phone-capture-rig');
    await page.getByTestId('mobile-tap-capture').click();
    await expect(captureRig).toHaveAttribute('data-capture-phase', 'captured', { timeout: 3000 });
    await expect(captureRig.getByTestId('phone-screen-chassis')).toHaveAttribute(
      'data-active-screen',
      'ocr',
    );

    // Tap Chapter 3 tab in Mobile PWA tour
    const chapter3Pill = page.getByTestId('mobile-chapter-pill-3');
    await chapter3Pill.scrollIntoViewIfNeeded();
    await chapter3Pill.click();
    await expect(chapter3Pill).toHaveAttribute('aria-pressed', 'true');
    await expect(
      page.getByTestId('mobile-tour-phone').getByTestId('phone-screen-chassis'),
    ).toHaveAttribute('data-active-screen', 'studio');

    // 2. Authenticated mobile check
    await page.context().addCookies([
      {
        name: 'access_token',
        value: 'mock-token',
        url: 'http://localhost:3000',
      },
    ]);
    await page.goto('/');
    await expect(page.locator('header').getByRole('link', { name: /Vào app/i })).toBeVisible();

    const authNoOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect(authNoOverflow, 'Horizontal overflow detected on mobile authenticated /').toBe(true);
    await assertNavbarFitsViewport(page, 375);

    expect(errors).toEqual([]);
  });
});
