const { test, expect } = require('@playwright/test');

// 並び替えのドラッグで続けて2件報告が出た場所。どちらも「操作が一度も始まらない」症状だった。
//
// ①2026-12-08（デスクトップChrome）: 押してすぐ動かすと始まらない。380msの長押しが発火する
//   前に10px動くとジェスチャーを降ろしていたため。マウスの自然なドラッグがまさにそれだった。
// ②2026-12-09（実機iPhone）: 指では長押ししても始まらない。touch-action（pan-y/pan-x）が
//   ブラウザ側のスクロールを許しているので、指が動いた瞬間にブラウザがジェスチャーを引き取り、
//   pointercancelでドラッグが死んでいた。→ 並び替え中だけtouchmoveをpreventDefault()する。
//
// **①を直した時のタッチ側テストは、page.evaluate()から合成PointerEventを投げるものだった。
// 合成イベントはtouch-actionもブラウザのスクロールも通らないので②を素通しで「合格」にした。**
// 指の検証は必ずCDPのInput.dispatchTouchEvent（本物の入力経路）で行うこと。

async function mouseDrag(page, source, destBox, steps = 10) {
  const from = await source.boundingBox();
  const sx = from.x + from.width / 2, sy = from.y + from.height / 2;
  const tx = destBox.x + destBox.width / 2, ty = destBox.y + destBox.height / 2;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(sx + (tx - sx) * i / steps, sy + (ty - sy) * i / steps);
    await page.waitForTimeout(20);
  }
  await page.mouse.up();
}

// holdMs>0 = 長押ししてからドラッグ（並び替え）。0 = そのまま滑らせる（スクロールのはず）。
async function touchDrag(page, x, y, dx, dy, holdMs, steps = 12) {
  const c = await page.context().newCDPSession(page);
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  if (holdMs) await page.waitForTimeout(holdMs);
  for (let i = 1; i <= steps; i++) {
    await c.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x: x + dx * i / steps, y: y + dy * i / steps }],
    });
    await page.waitForTimeout(25);
  }
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(150);
}

const langKeys = page => page.$$eval('#langPickList .lang-row', rs => rs.map(r => r.dataset.key));
const catKeys = page => page.$$eval('#cats .cat', bs => bs.map(b => b.dataset.cat));
const cardKeys = page => page.$$eval('#deck .ticket', cs => cs.map(c => c.dataset.key));

async function openLangPicker(page) {
  await page.goto('/index.html');
  await page.waitForSelector('#deck .ticket');
  await page.click('#langPickerBtn');
  await page.waitForSelector('#langPickerOverlay.open');
}

test.describe('並び替えのドラッグ', () => {
  test.describe('マウス（押してすぐ動かす）', () => {
    test.skip(({ isMobile }) => isMobile, 'マウス固有の挙動なのでデスクトップのみ');

    test('言語：並び替わり、保存されて再読み込み後も残る', async ({ page }) => {
      await openLangPicker(page);
      const before = await langKeys(page);
      await mouseDrag(page,
        page.locator('#langPickList .lang-row').nth(0).locator('.handle'),
        await page.locator('#langPickList .lang-row').nth(3).boundingBox());

      const after = await langKeys(page);
      expect(after).not.toEqual(before);
      expect(after[0]).toBe(before[1]);                       // 掴んだ行が先頭から離れた
      expect(after.slice().sort()).toEqual(before.slice().sort()); // 増減していない
      expect(await page.evaluate(() =>
        JSON.parse(localStorage.getItem('phrasebook-settings')).langOrder)).toEqual(after);

      await page.reload();
      await page.waitForSelector('#deck .ticket');
      await page.click('#langPickerBtn');
      await page.waitForSelector('#langPickerOverlay.open');
      expect(await langKeys(page)).toEqual(after);
    });

    test('カテゴリ：並び替わる（「すべて」は先頭固定のまま）', async ({ page }) => {
      await page.goto('/index.html');
      await page.waitForSelector('#deck .ticket');
      const before = await catKeys(page);
      await mouseDrag(page, page.locator('#cats .cat').nth(1),
        await page.locator('#cats .cat').nth(4).boundingBox());
      const after = await catKeys(page);
      expect(after).not.toEqual(before);
      expect(after[0]).toBe('すべて');
      expect(after.slice().sort()).toEqual(before.slice().sort());
    });

    test('カード：並び替わる', async ({ page }) => {
      await page.goto('/index.html');
      await page.waitForSelector('#deck .ticket');
      const before = await cardKeys(page);
      await mouseDrag(page, page.locator('#deck .ticket').nth(0),
        await page.locator('#deck .ticket').nth(3).boundingBox());
      const after = await cardKeys(page);
      expect(after).not.toEqual(before);
      expect(after.slice().sort()).toEqual(before.slice().sort());
    });

    test('動かさずにクリックした時は、今までどおり選択になる', async ({ page }) => {
      await openLangPicker(page);
      const second = (await langKeys(page))[1];
      await page.locator('#langPickList .lang-row').nth(1).click();
      await expect(page.locator('#langPickerOverlay')).not.toHaveClass(/open/);
      expect(await page.evaluate(() => currentLang)).toBe(second);
    });
  });

  test.describe('指（長押ししてからドラッグ）', () => {
    // CDPの本物のタッチ入力を使うため、chromiumのタッチ端末としてだけ走らせる。
    // WebKitにCDPは無く、合成イベントではtouch-actionを通らないので代用にならない。
    // devices[...] をそのまま渡すと defaultBrowserType ごと入ってdescribe内では使えないので、
    // タッチ端末になる最低限の設定だけを書く。
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 393, height: 727 }, deviceScaleFactor: 2.75 });
    test.skip(({ browserName }) => browserName !== 'chromium', 'CDPのタッチ入力はchromiumのみ');

    test('言語：ハンドルを長押ししてドラッグすると並び替わる（pointercancelで死なない）', async ({ page }) => {
      await openLangPicker(page);
      await page.evaluate(() => {
        window.__cancelled = 0;
        document.addEventListener('pointercancel', () => window.__cancelled++, true);
      });
      const before = await langKeys(page);
      const hb = await page.locator('#langPickList .lang-row').nth(0).locator('.handle').boundingBox();
      const rowH = (await page.locator('#langPickList .lang-row').nth(0).boundingBox()).height;
      await touchDrag(page, hb.x + hb.width / 2, hb.y + hb.height / 2, 0, rowH * 3.5, 500);

      const after = await langKeys(page);
      expect(after).not.toEqual(before);
      expect(after.slice().sort()).toEqual(before.slice().sort());
      // ブラウザがジェスチャーを横取りしていたら、ここが1以上になって並び替えも起きない
      expect(await page.evaluate(() => window.__cancelled)).toBe(0);
    });

    test('言語：行の本体を長押ししてドラッグしても並び替わる', async ({ page }) => {
      await openLangPicker(page);
      const before = await langKeys(page);
      const rb = await page.locator('#langPickList .lang-row').nth(0).boundingBox();
      await touchDrag(page, rb.x + rb.width / 2, rb.y + rb.height / 2, 0, rb.height * 3.5, 500);
      const after = await langKeys(page);
      expect(after).not.toEqual(before);
      expect(after.slice().sort()).toEqual(before.slice().sort());
    });

    test('カテゴリ：長押ししてドラッグすると並び替わる', async ({ page }) => {
      await page.goto('/index.html');
      await page.waitForSelector('#deck .ticket');
      const before = await catKeys(page);
      const b = await page.locator('#cats .cat').nth(1).boundingBox();
      const target = await page.locator('#cats .cat').nth(3).boundingBox();
      await touchDrag(page, b.x + b.width / 2, b.y + b.height / 2,
        target.x + target.width - (b.x + b.width / 2), 0, 500);
      const after = await catKeys(page);
      expect(after).not.toEqual(before);
      expect(after[0]).toBe('すべて');
      expect(after.slice().sort()).toEqual(before.slice().sort());
    });

    test('カード：長押ししてドラッグすると並び替わる', async ({ page }) => {
      await page.goto('/index.html');
      await page.waitForSelector('#deck .ticket');
      const before = await cardKeys(page);
      const b = await page.locator('#deck .ticket').nth(0).boundingBox();
      await touchDrag(page, b.x + b.width / 2, b.y + b.height / 2, 0, b.height * 3.5, 500);
      const after = await cardKeys(page);
      expect(after).not.toEqual(before);
      expect(after.slice().sort()).toEqual(before.slice().sort());
    });

    // ここから下は「スクロールを奪っていないこと」。並び替えを直す過程でいちばん壊しやすい。
    test('言語：長押しせずに滑らせた時は、一覧がスクロールして並び替わらない', async ({ page }) => {
      await openLangPicker(page);
      const panel = '#langPickerOverlay .panel';
      const before = await langKeys(page);
      const top0 = await page.$eval(panel, el => el.scrollTop);
      const rb = await page.locator('#langPickList .lang-row').nth(1).boundingBox();
      await touchDrag(page, rb.x + rb.width / 2, rb.y + rb.height / 2, 0, -rb.height * 3, 0);
      expect(await page.$eval(panel, el => el.scrollTop)).toBeGreaterThan(top0);
      expect(await langKeys(page)).toEqual(before);
    });

    test('カード：長押しせずに滑らせた時は、ページがスクロールして並び替わらない', async ({ page }) => {
      await page.goto('/index.html');
      await page.waitForSelector('#deck .ticket');
      const before = await cardKeys(page);
      const y0 = await page.evaluate(() => window.scrollY);
      const b = await page.locator('#deck .ticket').nth(1).boundingBox();
      await touchDrag(page, b.x + b.width / 2, b.y + b.height / 2, 0, -b.height * 3, 0);
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(y0);
      expect(await cardKeys(page)).toEqual(before);
    });

    test('カテゴリ：長押しせずに滑らせた時は、カテゴリバーが横スクロールする', async ({ page }) => {
      await page.goto('/index.html');
      await page.waitForSelector('#deck .ticket');
      const before = await catKeys(page);
      const sx0 = await page.$eval('#cats', el => el.scrollLeft);
      const b = await page.locator('#cats .cat').nth(1).boundingBox();
      await touchDrag(page, b.x + b.width / 2, b.y + b.height / 2, -200, 0, 0);
      expect(await page.$eval('#cats', el => el.scrollLeft)).toBeGreaterThan(sx0);
      expect(await catKeys(page)).toEqual(before);
    });
  });
});
