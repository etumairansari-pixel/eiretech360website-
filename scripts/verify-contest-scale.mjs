// Run against a local production preview. All API/email/vote writes are mocked.
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.CONTEST_TEST_URL || 'http://127.0.0.1:4175';
const rows = Array.from({ length: 300 }, (_, n) => ({
  id: `entry-${n}`, business_name: `Business ${n}`, platform: n % 2 ? 'instagram' : 'facebook',
  reel_url: n % 2 ? `https://www.instagram.com/reel/Test_${n}/` : `https://www.facebook.com/reel/${10000 + n}/`,
  vote_count: 0, thumbnail_url: null,
}));
Object.assign(rows[0], { age_restricted: true, thumbnail_url: "https://example.org/private.jpg" });
Object.assign(rows[2], { reel_url: "https://www.facebook.com/share/r/test/", preview_url: "https://www.facebook.com/reel/123456/" });
Object.assign(rows[3], { platform: "tiktok", reel_url: "https://www.tiktok.com/@test/video/1234567890" });
Object.assign(rows[4], { platform: "youtube", reel_url: "https://youtu.be/ABCD1234567" });
Object.assign(rows[5], { thumbnail_url: "https://example.org/cover.jpg" });
const browser = await chromium.launch({ headless: true });
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    let verificationCalls = 0;
    const requests = [];
    let voteCalls = 0;
    let submission;
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (route.request().resourceType() === "document" && url.origin !== base)
        return route.fulfill({ contentType: "text/html", body: "<p>Test player</p>" });
      if (url.hostname === "i.ytimg.com" || url.hostname === "example.org")
        return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>' });
      if (url.pathname.includes('/rest/v1/contest_voting_entries')) {
        const offset = Number(url.searchParams.get('offset'));
        assert.equal(url.searchParams.get('limit'), '25');
        return route.fulfill({ json: rows.slice(offset, offset + 25) });
      }
      if (url.pathname.includes('/auth/v1/') || url.pathname.endsWith('/cast-contest-vote')) {
        verificationCalls++;
        return route.abort();
      }
      if (url.pathname.endsWith('/cast-browser-vote')) {
        voteCalls++;
        requests.push(route.request().postDataJSON());
        if (voteCalls === 1) return route.fulfill({ status: 503, json: { error: 'Temporary test failure' } });
        if (voteCalls > 2) return route.fulfill({ status: 409, json: { error: 'Duplicate' } });
        return route.fulfill({ json: { success: true, voteCount: 1 } });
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
      const previews = page.locator('.contest-preview');
      assert.equal(await previews.count(), ids.length);
      assert.equal(await page.locator('[data-load-preview]').count(), 0);
      if (p === 0) {
        assert.equal(await previews.first().innerText().then(t => t.includes("18+")), true);
        assert.equal(await previews.first().locator('iframe,img').count(), 0);
        for (const [index, expected] of [[1, 'instagram.com/p/Test_1/embed'], [2, 'facebook.com/plugins/video.php'], [3, 'tiktok.com/player/v1/1234567890'], [4, 'i.ytimg.com/vi/ABCD1234567'], [5, 'example.org/cover.jpg']]) {
          await previews.nth(index).scrollIntoViewIfNeeded();
          const src = await previews.nth(index).locator('iframe,img').getAttribute('src', {timeout: 3000});
          assert.ok(src.includes(expected), src);
        }
      }
      await previews.last().scrollIntoViewIfNeeded();
      await previews.last().locator('iframe').waitFor({timeout: 3000});
      assert.ok(await previews.locator('iframe').count() < ids.length, 'Offscreen players should be released');
      assert.equal(await previews.first().locator('iframe').count(), 0);
      if (p < 12) await page.locator('[data-contest-next]').click();
    }
    assert.equal(seen.size, 300);
    assert.equal(await page.locator('[data-contest-next]').isDisabled(), true);
    await page.locator('.contest-preview').first().scrollIntoViewIfNeeded();
    await page.locator('.contest-preview iframe').first().waitFor();
    const button = page.locator('[data-vote-entry]').first();
    await button.evaluate(node => { node.click(); node.click(); });
    await page.getByText('Temporary test failure').waitFor({timeout: 4000});
    assert.equal(voteCalls, 1);
    await button.click();
    await page.getByText('Thank you! Your vote has been recorded.').waitFor({timeout: 4000});
    assert.equal(await page.locator('[data-vote-count]').first().textContent(), '1');
    await page.reload();
    await page.locator('[data-vote-entry]').nth(1).click();
    await page.getByText('You have already voted in this contest.').waitFor({timeout: 4000});
    assert.equal(verificationCalls, 0);
    assert.equal(voteCalls, 3);
    assert.equal(new Set(requests.map(row => row.browserId)).size, 1);
    assert.match(requests[0].fingerprint, /^[0-9a-f]{64}$/);
    assert.equal(await page.locator('[data-vote-modal],input[type=email]').count(), 0);
    await page.goto(`${base}/contest/index.html`);
    for (const [name, value] of Object.entries({ businessName: 'Test business', contactName: 'Test owner', email: 'test@example.com', reelUrl: 'https://www.facebook.com/share/r/1HGLUb91x9/' })) {
      await page.locator(`input[name=${name}]`).fill(value);
    }
    await page.locator('input[type=checkbox]').check();
    await page.locator('button[type=submit]').click();
    await page.getByText('Reel received.', { exact: false }).waitFor();
    assert.equal(submission.reelUrl, 'https://www.facebook.com/share/r/1HGLUb91x9/');
    assert.deepEqual(errors, []);
    console.log(`${width}px: 300 entries, automatic previews, 18+ label, one-click retry, duplicate handling and Facebook submission PASS`);
    await page.close();
  }
} finally { await browser.close(); }
