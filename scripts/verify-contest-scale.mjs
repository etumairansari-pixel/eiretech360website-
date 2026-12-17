// Run against a local production preview. All API/email/vote writes are mocked.
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.CONTEST_TEST_URL || 'http://127.0.0.1:4175';
const rows = Array.from({ length: 300 }, (_, n) => ({
  id: `entry-${n}`, business_name: `Business ${n}`, platform: n % 2 ? 'instagram' : 'facebook',
  reel_url: n % 2 ? `https://www.instagram.com/reel/Test_${n}/` : `https://www.facebook.com/reel/${10000 + n}/`,
  vote_count: 0, thumbnail_url: null,
}));
const browser = await chromium.launch({ headless: true });
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    let verificationCalls = 0;
    let voteCalls = 0;
    let submission;
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.pathname.includes('/rest/v1/contest_voting_entries')) {
        const offset = Number(url.searchParams.get('offset'));
        assert.equal(url.searchParams.get('limit'), '25');
        return route.fulfill({ json: rows.slice(offset, offset + 25) });
      }
      if (url.pathname.endsWith('/auth/v1/otp')) return route.fulfill({ json: {} });
      if (url.pathname.endsWith('/auth/v1/verify')) {
        verificationCalls++;
        return route.fulfill({ json: { access_token: 'test-only-token' } });
      }
      if (url.pathname.endsWith('/cast-contest-vote')) {
        voteCalls++;
        return voteCalls === 1
          ? route.fulfill({ status: 503, json: { error: 'Temporary test failure' } })
          : route.fulfill({ json: { success: true, voteCount: 1 } });
      }
      if (url.pathname.endsWith('/submit-contest-entry')) {
        submission = route.request().postDataJSON();
        return route.fulfill({ json: { success: true } });
      }
      return url.origin === base ? route.continue() : route.abort();
    });
    await page.goto(`${base}/contest/vote/index.html`);
    const seen = new Set();
    for (let p = 0; p < 13; p++) {
      await page.waitForFunction(expected => document.querySelector('[data-contest-page]')?.textContent === `Page ${expected}`, p + 1);
      await page.locator('[data-vote-entry]').first().waitFor();
      const ids = await page.locator('[data-vote-entry]').evaluateAll(nodes => nodes.map(n => n.dataset.voteEntry));
      assert.equal(ids.length, p === 12 ? 12 : 24);
      ids.forEach(id => { assert.ok(!seen.has(id)); seen.add(id); });
      assert.equal(await page.locator('iframe').count(), 0);
      if (p < 12) await page.locator('[data-contest-next]').click();
    }
    assert.equal(seen.size, 300);
    assert.equal(await page.locator('[data-contest-next]').isDisabled(), true);
    await page.locator('[data-load-preview]').nth(0).click();
    assert.equal(await page.locator('iframe').count(), 1);
    await page.locator('[data-load-preview]').nth(1).click();
    assert.equal(await page.locator('iframe').count(), 1);
    await page.locator('[data-vote-entry]').first().click();
    await page.locator('input[type=email]').fill('test@example.com');
    await page.locator('[data-email-form] button').click();
    await page.locator('input[name=token]').fill('123456');
    await page.locator('[data-code-form] button[type=submit]').click();
    await page.getByText('Temporary test failure').waitFor();
    await page.locator('[data-code-form] button[type=submit]').click();
    await page.locator('[data-vote-modal]').waitFor({ state: 'detached' });
    assert.equal(verificationCalls, 1, 'Retry must reuse verification rather than consume OTP twice');
    assert.equal(voteCalls, 2);
    await page.goto(`${base}/contest/index.html`);
    for (const [name, value] of Object.entries({ businessName: 'Test business', contactName: 'Test owner', email: 'test@example.com', reelUrl: 'https://www.facebook.com/share/r/1HGLUb91x9/' })) {
      await page.locator(`input[name=${name}]`).fill(value);
    }
    await page.locator('input[type=checkbox]').check();
    await page.locator('button[type=submit]').click();
    await page.getByText('Reel received.', { exact: false }).waitFor();
    assert.equal(submission.reelUrl, 'https://www.facebook.com/share/r/1HGLUb91x9/');
    assert.deepEqual(errors, []);
    console.log(`${width}px: all 300 entries accessible, 24 cards/page, one active player, OTP/vote retry and Facebook share submission PASS`);
    await page.close();
  }
} finally { await browser.close(); }
