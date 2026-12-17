import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.CONTEST_TEST_URL || 'http://127.0.0.1:4175';
const browser = await chromium.launch({ headless: true });
function luminance(rgb) {
  const c = rgb.match(/[\d.]+/g).slice(0, 3).map(n => {
    const s = Number(n) / 255;
    return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4;
  });
  return c[0] * .2126 + c[1] * .7152 + c[2] * .0722;
}
async function readable(page, selector, backgroundSelector = selector) {
  const foreground = await page.locator(selector).evaluate(el => getComputedStyle(el).color);
  const background = await page.locator(backgroundSelector).evaluate(el => getComputedStyle(el).backgroundColor);
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  const contrast = (values[0] + .05) / (values[1] + .05);
  assert.ok(contrast >= 4.5, `${selector}: contrast ${contrast.toFixed(2)} (${foreground} on ${background})`);
}
try {
  for (const width of [1440, 390, 320]) {
    for (const theme of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.pathname.includes('/rest/v1/contest_voting_entries')) return route.fulfill({ json: [{ id: 'test', business_name: 'Business owner', platform: 'facebook', reel_url: 'https://www.facebook.com/share/r/example/', vote_count: 1 }] });
        if (url.pathname.endsWith('/cast-browser-vote')) return route.fulfill({ json: { success: true, voteCount: 2 } });
        return url.origin === base ? route.continue() : route.abort();
      });
      await page.goto(`${base}/contest/vote/index.html`);
      const before = await page.locator('.contest-voting-page').evaluate(el => getComputedStyle(el).backgroundColor);
      await page.locator('.dm-theme-toggle').click();
      const after = await page.locator('.contest-voting-page').evaluate(el => getComputedStyle(el).backgroundColor);
      assert.notEqual(before, after, 'Theme toggle must change the voting page background');
      if (theme === 'light') await page.locator('.dm-theme-toggle').click();
      await page.reload();
      assert.equal(await page.locator('html').evaluate(el => el.classList.contains('dark')), theme === 'dark');
      await page.locator('[data-vote-entry]').click();
      await readable(page, '[data-contest-vote-list] article h2', '[data-contest-vote-list] article');
      await page.locator('.contest-vote-notice[data-success=true]').waitFor({timeout:5000});
      await readable(page, '.contest-vote-notice');
      assert.equal(await page.locator('[data-vote-modal],input[type=email]').count(), 0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      console.log(`${width}px ${theme}: theme, saved preference, card heading and vote confirmation PASS`);
      await page.close();
    }
  }
} finally { await browser.close(); }
