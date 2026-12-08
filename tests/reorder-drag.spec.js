const { test, expect } = require('@playwright/test');

// Reported 2026-12-08 ("言語の順番入れ替えできない", desktop Chrome): pressing a row and moving
// the mouse straight away never started a reorder. The handlers waited 380ms for a long press,
// and any movement over 10px before that fired cancelled the gesture outright - which is exactly
// what a normal mouse drag does. Holding still for 380ms first did work, but nobody drags that
// way with a mouse. The same handler shape is used in three places (言語 / カテゴリ / カード),
// so all three were broken the same way; touch long-press was fine throughout.
// The 10px cancel must stay for touch, where moving means "scroll the list", not "reorder".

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

// Drives the real pointer events a finger produces, which page.mouse cannot (it is always
// pointerType "mouse"). `holdMs` 0 = a quick swipe (should scroll, never reorder).
async function touchDrag(page, selector, index, holdMs, dy) {
  await page.evaluate(async ({ selector, index, holdMs, dy }) => {
    const el = document.querySelectorAll(selector)[index];
    const r = el.getBoundingClientRect();
    const x = r.x + 60, y = r.y + 10;
    const mk = (t, cx, cy) => new PointerEvent(t, {
      pointerId: 1, pointerType: 'touch', isPrimary: true,
      bubbles: true, cancelable: true, clientX: cx, clientY: cy,
    });
    el.dispatchEvent(mk('pointerdown', x, y));
    if (holdMs) await new Promise(r2 => setTimeout(r2, holdMs));
    for (let i = 1; i <= 8; i++) {
      document.dispatchEvent(mk('pointermove', x, y + dy * i / 8));
      await new Promise(r2 => setTimeout(r2, 15));
    }
    document.dispatchEvent(mk('pointerup', x, y + dy));
  }, { selector, index, holdMs, dy });
}

const langKeys = page => page.$$eval('#langPickList .lang-row', rs => rs.map(r => r.dataset.key));

async function openLangPicker(page) {
  await page.goto('/index.html');
  await page.waitForSelector('#deck .ticket');
  await page.click('#langPickerBtn');
  await page.waitForSelector('#langPickerOverlay.open');
}

test.describe('並び替えのドラッグ（マウスは押してすぐ動かす、指は長押ししてから）', () => {
  test.describe('マウス', () => {
    test.skip(({ isMobile }) => isMobile, 'マウス固有の挙動なのでデスクトップのみ');

    test('言語：ハンドルを押してすぐ動かすと並び替わり、保存されて再読み込み後も残る', async ({ page }) => {
      await openLangPicker(page);
      const before = await langKeys(page);
      await mouseDrag(page,
        page.locator('#langPickList .lang-row').nth(0).locator('.handle'),
        await page.locator('#langPickList .lang-row').nth(3).boundingBox());

      const after = await langKeys(page);
      expect(after).not.toEqual(before);
      expect(after[0]).toBe(before[1]);           // the dragged row left the top
      expect(after).toContain(before[0]);         // and is still in the list (nothing lost)
      expect(after.slice().sort()).toEqual(before.slice().sort());
      expect(await page.evaluate(() =>
        JSON.parse(localStorage.getItem('phrasebook-settings')).langOrder)).toEqual(after);

      await page.reload();
      await page.waitForSelector('#deck .ticket');
      await page.click('#langPickerBtn');
      await page.waitForSelector('#langPickerOverlay.open');
      expect(await langKeys(page)).toEqual(after);
    });

    test('カテゴリ：押してすぐ動かすと並び替わる', async ({ page }) => {
      await page.goto('/index.html');
      await page.waitForSelector('#deck .ticket');
      const cats = () => page.$$eval('#cats .cat', bs => bs.map(b => b.dataset.cat));
      const before = await cats();
      await mouseDrag(page, page.locator('#cats .cat').nth(1),
        await page.locator('#cats .cat').nth(4).boundingBox());
      const after = await cats();
      expect(after).not.toEqual(before);
      expect(after[0]).toBe('すべて'); // 「すべて」は常に先頭固定
      expect(after.slice().sort()).toEqual(before.slice().sort());
    });

    test('カード：押してすぐ動かすと並び替わる', async ({ page }) => {
      await page.goto('/index.html');
      await page.waitForSelector('#deck .ticket');
      const keys = () => page.$$eval('#deck .ticket', cs => cs.map(c => c.dataset.key));
      const before = await keys();
      await mouseDrag(page, page.locator('#deck .ticket').nth(0),
        await page.locator('#deck .ticket').nth(3).boundingBox());
      const after = await keys();
      expect(after).not.toEqual(before);
      expect(after.slice().sort()).toEqual(before.slice().sort());
    });

    test('動かさずにクリックした時は、今までどおり選択になる（並び替えが割り込まない）', async ({ page }) => {
      await openLangPicker(page);
      const second = await langKeys(page).then(k => k[1]);
      await page.locator('#langPickList .lang-row').nth(1).click();
      await expect(page.locator('#langPickerOverlay')).not.toHaveClass(/open/);
      expect(await page.evaluate(() => currentLang)).toBe(second);
    });
  });

  test.describe('指（タッチ）', () => {
    test('長押ししてからドラッグすると並び替わる', async ({ page }) => {
      await openLangPicker(page);
      const before = await langKeys(page);
      const rowH = await page.locator('#langPickList .lang-row').nth(0).boundingBox();
      await touchDrag(page, '#langPickList .lang-row', 0, 500, rowH.height * 3.5);
      const after = await langKeys(page);
      expect(after).not.toEqual(before);
      expect(after.slice().sort()).toEqual(before.slice().sort());
    });

    test('長押しせずに指を滑らせた時は並び替わらない（一覧のスクロールを奪わない）', async ({ page }) => {
      await openLangPicker(page);
      const before = await langKeys(page);
      const rowH = await page.locator('#langPickList .lang-row').nth(0).boundingBox();
      await touchDrag(page, '#langPickList .lang-row', 0, 0, rowH.height * 3.5);
      expect(await langKeys(page)).toEqual(before);
    });
  });
});
