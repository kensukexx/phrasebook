const { test, expect } = require('@playwright/test');
const { mockGoogleTTS } = require('./helpers');

test.describe('英単語3000（頻出英単語を頻度順に学ぶ独立ページ）', () => {
  test('opens as its own page, defaulting to the examples-collapsed state', async ({ page }) => {
    await page.goto('/words3000.html');
    await page.waitForSelector('.w3k-card');

    const card = page.locator('.w3k-card').first();
    await expect(card).toBeVisible();
    await expect(card.locator('.w3k-word')).toHaveText('the');
    // the word meaning and the example sentence (English + Japanese) are visible on the
    // front at a glance, without tapping - laid out beside the word/kana column so the
    // whitespace that would otherwise sit to the right of a short word is put to use
    await expect(card.locator('.w3k-ja-front')).toHaveText('その、あの（定冠詞）');
    await expect(card.locator('.w3k-ex-front')).toHaveText('I saw the movie.');
    await expect(card.locator('.w3k-ex-ja-front')).toHaveText('私はその映画を見た。');
    // the example's kana and the word-by-word gloss stay hidden until the card is tapped
    await expect(card).not.toHaveClass(/revealed/);
    await expect(card.locator('.w3k-back')).toBeHidden();
  });

  test('the tools menu in the main phrase deck links directly to this page', async ({ page }) => {
    await page.goto('/index.html');
    await page.waitForSelector('#deck .ticket');
    await page.click('#toolsBtn');
    await expect(page.locator('#menuWords3000')).toHaveAttribute('href', 'words3000.html');
  });

  test('the back-to-phrasebook link lives in the sticky panel, so it stays reachable after scrolling (not stuck at the top of the page)', async ({ page }) => {
    // Regression guard: this link used to sit only in the page header, which isn't sticky -
    // scrolling down (e.g. during auto-play, which auto-scrolls to the playing card) carried
    // it off-screen with no way back short of scrolling all the way back up.
    await page.goto('/words3000.html');
    await page.waitForSelector('.w3k-card');
    const backLink = page.locator('.w3k-back-btn');
    await expect(backLink).toHaveAttribute('href', './index.html');
    await expect(backLink).toBeVisible();

    await page.evaluate(() => window.scrollTo(0, 3000));
    await expect(backLink).toBeVisible(); // still reachable, inside .w3k-sticky
  });

  test('the sticky panel never swallows the screen: cards stay visible and tappable after scrolling', async ({ page }) => {
    // Regression guard. Two extra rows in 詳細設定 once pushed the panel to 600px on a 664px
    // phone viewport - scrolling then put the cards behind it, and a tap aimed at a card
    // landed on a control inside the panel instead. The panel's detail area is now height
    // capped (and scroll-padding-top keeps scrollIntoView landing below the panel), so this
    // checks the outcome that actually matters rather than the specific pixel values.
    await page.goto('/words3000.html');
    await page.waitForSelector('.w3k-card');
    await page.locator('.w3k-card').first().locator('.w3k-front').scrollIntoViewIfNeeded();

    const geometry = await page.evaluate(() => {
      const sticky = document.querySelector('.w3k-sticky').getBoundingClientRect();
      const card = document.querySelector('.w3k-card').getBoundingClientRect();
      const hit = document.elementFromPoint(card.left + card.width / 2, card.top + card.height / 2);
      return {
        hiddenBehindPanel: Math.max(0, sticky.bottom - card.top),
        roomLeftForCards: window.innerHeight - sticky.height,
        tapLandsOnCard: !!(hit && hit.closest('.w3k-card')),
      };
    });

    expect(geometry.hiddenBehindPanel).toBe(0);
    expect(geometry.tapLandsOnCard).toBe(true);
    expect(geometry.roomLeftForCards).toBeGreaterThan(150); // a couple of cards' worth
  });

  test('tapping a card reveals the meaning and example sentence, tapping again hides it', async ({ page }) => {
    await mockGoogleTTS(page);
    await page.goto('/words3000.html');
    await page.waitForSelector('.w3k-card');

    const card = page.locator('.w3k-card').first();
    await card.locator('.w3k-front').click();
    await expect(card).toHaveClass(/revealed/);
    await expect(card.locator('.w3k-ja')).toHaveText('その、あの（定冠詞）');
    await expect(card.locator('.w3k-ex-en')).toHaveText('I saw the movie.');
    // word-by-word gloss for the example sentence, same "word(meaning)" format/display as the main phrasebook's gloss feature
    await expect(card.locator('.w3k-ex-gloss .gloss-line')).toHaveText('🔤 I(私は) saw(見た) the(その、あの（定冠詞）) movie(映画).');

    await card.locator('.w3k-front').click();
    await expect(card).not.toHaveClass(/revealed/);
  });

  test('tapping a card immediately plays its pronunciation, not just on the dedicated 🔊 button', async ({ page }) => {
    await mockGoogleTTS(page);
    const ttsRequest = page.waitForRequest(req => req.url().includes('translate_tts'), { timeout: 15000 });
    await page.goto('/words3000.html');
    await page.waitForSelector('.w3k-card');

    await page.locator('.w3k-card').first().locator('.w3k-front').click();
    const req = await ttsRequest;
    expect(new URL(req.url()).searchParams.get('q')).toBe('the');
  });

  test('the tier selector is computed from the data (six 500-word tiers, plus a whole-3000 option, for the complete set)', async ({ page }) => {
    await page.goto('/words3000.html');
    await page.waitForSelector('.w3k-card');

    const options = await page.locator('#words3000TierSel option').allTextContents();
    expect(options).toEqual([
      '1〜500語', '501〜1000語', '1001〜1500語', '1501〜2000語', '2001〜2500語', '2501〜3000語',
      '全3000語（1〜3000語）',
      '🔁 今日の復習（0語）',
      '⚠️ 苦手な単語（0語）',
    ]);
    await expect(page.locator('.w3k-card')).toHaveCount(500);
    await page.selectOption('#words3000TierSel', '501-1000');
    await expect(page.locator('.w3k-card')).toHaveCount(500);
    await page.selectOption('#words3000TierSel', '1001-1500');
    await expect(page.locator('.w3k-card')).toHaveCount(500);
    await page.selectOption('#words3000TierSel', '1501-2000');
    await expect(page.locator('.w3k-card')).toHaveCount(500);
    await page.selectOption('#words3000TierSel', '2001-2500');
    await expect(page.locator('.w3k-card')).toHaveCount(500);
    await page.selectOption('#words3000TierSel', '2501-3000');
    await expect(page.locator('.w3k-card')).toHaveCount(500);
    await page.selectOption('#words3000TierSel', '1-3000');
    await expect(page.locator('.w3k-card')).toHaveCount(3000);
  });

  test('search filters by English word or Japanese meaning, and updates the progress count', async ({ page }) => {
    await page.goto('/words3000.html');
    await page.waitForSelector('.w3k-card');

    await page.fill('#words3000Search', 'water');
    await expect(page.locator('.w3k-card')).toHaveCount(1);
    await expect(page.locator('.w3k-word').first()).toHaveText('water');
    await expect(page.locator('#words3000Progress')).toHaveText('覚えた 0 / 1');

    await page.fill('#words3000Search', '空気');
    await expect(page.locator('.w3k-word').first()).toHaveText('air');
  });

  test('marking a word learned toggles ✓, persists across reload, and is stored under the same key the main phrase deck syncs', async ({ page }) => {
    await page.goto('/words3000.html');
    await page.waitForSelector('.w3k-card');

    const card = page.locator('.w3k-card').first();
    await card.locator('[data-role="learn"]').click();
    await expect(card).toHaveClass(/learned/);
    await expect(card.locator('[data-role="learn"]')).toHaveClass(/done/);
    await expect(page.locator('#words3000Progress')).toHaveText('覚えた 1 / 500');

    // the value carries the spaced-repetition schedule ({step, due}); what the rest of the app
    // cares about is only that the entry exists and is truthy
    const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('phrasebook-words-learned')));
    expect(Object.keys(stored)).toEqual(['the']);
    expect(stored.the).toBeTruthy();

    await page.reload();
    await page.waitForSelector('.w3k-card');
    await expect(page.locator('.w3k-card').first()).toHaveClass(/learned/);

    // unrelated to the phrase deck's own 覚えた state (learnedKey/learned) - keyed and stored separately
    const phraseLearned = await page.evaluate(() => localStorage.getItem('phrasebook-learned'));
    expect(phraseLearned === null || !JSON.parse(phraseLearned).the).toBeTruthy();
  });

  test('a word learned here shows up as learned when the main phrase deck reads the syncable state (same localStorage key, same origin)', async ({ page }) => {
    await page.goto('/words3000.html');
    await page.waitForSelector('.w3k-card');
    await page.locator('.w3k-card').first().locator('[data-role="learn"]').click();
    await expect(page.locator('.w3k-card').first()).toHaveClass(/learned/);

    await page.goto('/index.html');
    await page.waitForSelector('#deck .ticket');
    const syncable = await page.evaluate(() => window.getSyncableState());
    expect(Object.keys(syncable.wordsLearned)).toEqual(['the']);
    expect(syncable.wordsLearned.the).toBeTruthy();
  });

  test('both speak buttons (word and example sentence) work without crashing', async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await mockGoogleTTS(page);
    await page.goto('/words3000.html');
    await page.waitForSelector('.w3k-card');

    const card = page.locator('.w3k-card').first();
    await card.locator('[data-role="speak-word"]').click();
    await page.waitForTimeout(300);
    await card.locator('.w3k-front').click(); // reveal to access the example's speak button
    await card.locator('[data-role="speak-ex"]').click();
    await page.waitForTimeout(300);
    expect(errors).toEqual([]);
  });

  test.describe('自動再生（フレーズ帳の聞き流しと同じ操作感を再現した独立版）', () => {
    test('the listen button plays through the current range in rank order and highlights the playing card', async ({ page }) => {
      await mockGoogleTTS(page);
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');

      await expect(page.locator('#words3000ListenBtn')).toHaveText('▶');
      const firstReq = page.waitForRequest(req => req.url().includes('translate_tts'), { timeout: 15000 });
      await page.click('#words3000ListenBtn');
      expect(new URL((await firstReq).url()).searchParams.get('q')).toBe('the');
      await expect(page.locator('#words3000ListenBtn')).toHaveText('■');
      await expect(page.locator('.w3k-card.now-playing')).toHaveAttribute('data-word', 'the');

      await page.click('#words3000ListenBtn'); // stop
      await expect(page.locator('#words3000ListenBtn')).toHaveText('▶');
      await expect(page.locator('.w3k-card.now-playing')).toHaveCount(0);
    });

    test('loop playback wraps back to the first word of the filtered list when the loop toggle is on', async ({ page }) => {
      await mockGoogleTTS(page);
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');

      // "can" matches exactly two words in tier 1 (rank order: can, then cancel)
      await page.fill('#words3000Search', 'can');
      await expect(page.locator('.w3k-card')).toHaveCount(2);

      await page.click('#words3000LoopBtn');
      await expect(page.locator('#words3000LoopBtn')).toHaveClass(/on/);

      await page.click('#words3000ListenBtn');
      await expect(page.locator('.w3k-card.now-playing')).toHaveAttribute('data-word', 'can');
      await expect(page.locator('.w3k-card.now-playing')).toHaveAttribute('data-word', 'cancel', { timeout: 10000 });
      // with loop on, after the last word it wraps back to the first instead of stopping
      await expect(page.locator('.w3k-card.now-playing')).toHaveAttribute('data-word', 'can', { timeout: 10000 });
      await expect(page.locator('#words3000ListenBtn')).toHaveText('■');

      await page.click('#words3000ListenBtn'); // stop before the test ends
    });

    test('without loop, playback stops automatically after the last word in the filtered list', async ({ page }) => {
      await mockGoogleTTS(page);
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');

      await page.fill('#words3000Search', 'water'); // exactly one match
      await expect(page.locator('.w3k-card')).toHaveCount(1);

      await page.click('#words3000ListenBtn');
      await expect(page.locator('.w3k-card.now-playing')).toHaveAttribute('data-word', 'water');
      await expect(page.locator('#words3000ListenBtn')).toHaveText('▶', { timeout: 10000 });
      await expect(page.locator('.w3k-card.now-playing')).toHaveCount(0);
    });

    test('the speed button cycles through presets and persists via the shared settings key', async ({ page }) => {
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');

      await expect(page.locator('#words3000RateBtn')).toHaveText('1.0x');
      await page.click('#words3000RateBtn');
      await expect(page.locator('#words3000RateBtn')).toHaveText('1.25x');

      const settings = JSON.parse(await page.evaluate(() => localStorage.getItem('phrasebook-settings')));
      expect(settings.rate).toBe(1.25);
    });

    test('changing the tier or the search filter while playing stops playback', async ({ page }) => {
      await mockGoogleTTS(page);
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');

      await page.click('#words3000ListenBtn');
      await expect(page.locator('#words3000ListenBtn')).toHaveText('■');
      await page.fill('#words3000Search', 'water');
      await expect(page.locator('#words3000ListenBtn')).toHaveText('▶');
      await expect(page.locator('.w3k-card.now-playing')).toHaveCount(0);
    });

    test('stopping mid-playback and pressing ▶ again resumes from where it left off, not from the start', async ({ page }) => {
      await mockGoogleTTS(page);
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      // "can" matches exactly two words in tier 1 (rank order: can, then cancel)
      await page.fill('#words3000Search', 'can');

      await page.click('#words3000ListenBtn');
      await expect(page.locator('.w3k-card.now-playing')).toHaveAttribute('data-word', 'can');
      await expect(page.locator('.w3k-card.now-playing')).toHaveAttribute('data-word', 'cancel', { timeout: 10000 });
      await page.click('#words3000ListenBtn'); // stop while "cancel" is playing
      await expect(page.locator('#words3000ListenBtn')).toHaveText('▶');

      await page.click('#words3000ListenBtn'); // resume
      // resumes at "cancel" (where it was stopped), not back at "can" (the start of the range)
      await expect(page.locator('.w3k-card.now-playing')).toHaveAttribute('data-word', 'cancel');
    });

    test('changing a filter after pausing discards the resume point, so the next play starts fresh', async ({ page }) => {
      await mockGoogleTTS(page);
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.fill('#words3000Search', 'can');

      await page.click('#words3000ListenBtn');
      await expect(page.locator('.w3k-card.now-playing')).toHaveAttribute('data-word', 'cancel', { timeout: 10000 });
      await page.click('#words3000ListenBtn'); // stop
      await page.fill('#words3000Search', 'water'); // change the filter while paused

      await page.click('#words3000ListenBtn'); // start again
      await expect(page.locator('.w3k-card.now-playing')).toHaveAttribute('data-word', 'water');
    });
  });

  test.describe('上部コントロールの固定表示（自動再生中に隠れない）', () => {
    test('the range/part-of-speech/playback controls stay pinned near the top of the viewport even after scrolling down the list', async ({ page }) => {
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');

      const position = await page.locator('.w3k-sticky').evaluate(el => getComputedStyle(el).position);
      expect(position).toBe('sticky');

      await page.evaluate(() => window.scrollTo(0, 3000));
      const rect = await page.locator('.w3k-sticky').evaluate(el => el.getBoundingClientRect());
      expect(rect.top).toBeGreaterThanOrEqual(-1);
      expect(rect.top).toBeLessThan(5);

      // and it's still interactive - not just visually present
      await page.selectOption('#words3000PosSel', '動詞');
      await expect(page.locator('#words3000PosSel')).toHaveValue('動詞');
    });
  });

  test.describe('品詞フィルタ', () => {
    test('narrows the list to words of the selected part of speech only', async ({ page }) => {
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');

      const options = await page.locator('#words3000PosSel option').allTextContents();
      expect(options[0]).toBe('すべての品詞');
      expect(options).toEqual(expect.arrayContaining(['名詞', '動詞', '形容詞', '副詞']));

      await page.selectOption('#words3000PosSel', '動詞');
      // rank 1-500 (デフォルトの範囲) 内の「動詞」は67件
      await expect(page.locator('.w3k-card')).toHaveCount(67);
      const posTexts = await page.locator('.w3k-pos').allTextContents();
      expect(posTexts.every(t => t === '動詞')).toBeTruthy();

      await page.selectOption('#words3000PosSel', '');
      await expect(page.locator('.w3k-card')).toHaveCount(500);
    });
  });

  test.describe('未習得のみ', () => {
    test('hides words already marked learned, and the toggle persists across reload', async ({ page }) => {
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');

      await page.fill('#words3000Search', 'water');
      await page.locator('.w3k-card').first().locator('[data-role="learn"]').click();
      await page.fill('#words3000Search', '');
      await expect(page.locator('.w3k-card')).toHaveCount(500);

      await page.click('#words3000UnlearnedBtn');
      await expect(page.locator('#words3000UnlearnedBtn')).toHaveClass(/on/);
      await expect(page.locator('.w3k-card')).toHaveCount(499);
      await expect(page.locator('.w3k-word', { hasText: 'water' })).toHaveCount(0);

      await page.reload();
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#words3000UnlearnedBtn')).toHaveClass(/on/);
      await expect(page.locator('.w3k-card')).toHaveCount(499);
    });
  });

  test.describe('自動再生中のカードの見やすさ', () => {
    test('the word being spoken is shown much larger, and does not collide with its meaning', async ({ page }) => {
      // A ring around the card tells you *which* one is playing but does not make it readable.
      // Enlarging the word inside the existing two-column layout made a long word overlap the
      // meaning column ("interesting" ran straight through 面白い), so the playing card stacks.
      await mockGoogleTTS(page, { seconds: 0.3 });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.fill('#words3000Search', 'interesting'); // a long word, the case that broke
      await expect(page.locator('.w3k-card')).toHaveCount(1);

      const normal = await page.evaluate(() =>
        parseFloat(getComputedStyle(document.querySelector('.w3k-word')).fontSize));

      await page.click('#words3000ListenBtn');
      await page.waitForSelector('.w3k-card.now-playing');

      const playing = await page.evaluate(() => {
        const card = document.querySelector('.w3k-card.now-playing');
        const word = card.querySelector('.w3k-word');
        const wordBox = word.getBoundingClientRect();
        const meaningBox = card.querySelector('.w3k-ja-front').getBoundingClientRect();
        return {
          size: parseFloat(getComputedStyle(word).fontSize),
          overlap: Math.max(0, Math.round(wordBox.bottom - meaningBox.top)),
          pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });

      expect(playing.size).toBeGreaterThan(normal * 1.5); // readable at a glance
      expect(playing.overlap).toBe(0);                    // stacked, so nothing runs into anything
      expect(playing.pageOverflow).toBe(0);

      // and it goes back to the compact row once it is no longer the one playing
      await page.click('#words3000ListenBtn');
      await expect(page.locator('.w3k-card.now-playing')).toHaveCount(0);
      expect(await page.evaluate(() =>
        parseFloat(getComputedStyle(document.querySelector('.w3k-word')).fontSize))).toBe(normal);
    });
  });

  test.describe('日常英会話フレーズ100', () => {
    // The phrase set reuses this page wholesale: the two datasets share one shape, so the
    // study machinery (auto-play, test, quiz, SRS, weak list, streak, sync) works for both.
    // These guard the seams - the dataset swap, the multi-example schema, and the labels.
    test('the switch swaps the dataset, the tiers, the filter and the heading', async ({ page }) => {
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('.w3k-card')).toHaveCount(500);

      await page.click('.w3k-set-btn[data-set="phrases"]');
      await expect(page.locator('#w3kTitle')).toHaveText(/フレーズ100/);
      await expect(page.locator('.w3k-card')).toHaveCount(25);            // 100 in tiers of 25
      await expect(page.locator('#words3000PosLabel')).toHaveText('用途'); // not 品詞
      await expect(page.locator('#words3000TierSel option').first()).toHaveText('1〜25フレーズ');
      await expect(page.locator('.w3k-word').first()).toHaveText('I want to ~');

      await page.click('.w3k-set-btn[data-set="words"]');
      await expect(page.locator('.w3k-card')).toHaveCount(500);
      await expect(page.locator('#words3000PosLabel')).toHaveText('品詞');
    });

    test('every phrase carries three examples, each with its own reading and word meanings', async ({ page }) => {
      // one example is enough for a word, but a pattern is about what goes in the slot -
      // with a single example it does not read as a pattern at all
      await page.goto('/words3000.html?set=phrases');
      await page.waitForSelector('.w3k-card');

      const data = await page.evaluate(() => ({
        count: PHRASES100.length,
        ranksOk: PHRASES100.every((x, i) => x.rank === i + 1),
        allHaveThree: PHRASES100.every((x) => x.ex.length === 3),
        allFieldsPresent: PHRASES100.every((x) => x.word && x.pos && x.kana && x.ja
          && x.ex.every((e) => e.en && e.kana && e.ja && e.gloss)),
        // the gloss must only use words that are actually in the sentence
        glossMismatch: PHRASES100.flatMap((x) => x.ex)
          .filter((e) => {
            const inGloss = (e.gloss.match(/[A-Za-z][A-Za-z'\-]*/g) || [])
              .filter((w) => !/^(.)$/.test(w));
            const inSentence = new Set((e.en.match(/[A-Za-z][A-Za-z'\-]*/g) || []).map((w) => w.toLowerCase()));
            return inGloss.some((w) => !inSentence.has(w.toLowerCase()));
          }).map((e) => e.en),
      }));
      expect(data.count).toBe(100);
      expect(data.ranksOk).toBe(true);
      expect(data.allHaveThree).toBe(true);
      expect(data.allFieldsPresent).toBe(true);
      expect(data.glossMismatch).toEqual([]);

      await page.locator('.w3k-card .w3k-front').first().click();
      await expect(page.locator('.w3k-card.revealed .w3k-ex-one')).toHaveCount(3);
      await expect(page.locator('.w3k-card.revealed .w3k-ex-gloss')).toHaveCount(3);
    });

    test('how many examples to show is a setting, and the opened card obeys it', async ({ page }) => {
      await mockGoogleTTS(page, { seconds: 0.15 });
      await page.goto('/words3000.html?set=phrases');
      await page.waitForSelector('.w3k-card');

      await page.selectOption('#words3000ExampleCountSel', '3');
      await page.locator('.w3k-card .w3k-front').first().click();
      await expect(page.locator('.w3k-card.revealed .w3k-ex-one')).toHaveCount(3);
      await page.locator('.w3k-card .w3k-front').first().click();

      await page.selectOption('#words3000ExampleCountSel', '1');
      await page.locator('.w3k-card .w3k-front').first().click();
      await expect(page.locator('.w3k-card.revealed .w3k-ex-one')).toHaveCount(1);

      // and the choice is remembered
      await page.reload();
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#words3000ExampleCountSel')).toHaveValue('1');
    });

    test('the example-count setting only appears where the set actually has several examples', async ({ page }) => {
      // 英単語3000は全3000件が例文1つなので、3を選んでも1つしか出ない。選ばせると
      // 「設定が効かない」と見える（実機で報告された）ので、行ごと出さない。
      await page.goto('/words3000.html?set=phrases');
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#words3000ExampleCountRow')).toBeVisible();
      await expect(page.locator('#words3000ExampleCountSel option')).toHaveCount(3);

      await page.selectOption('#words3000ExampleCountSel', '3');
      await page.locator('.w3k-card .w3k-front').first().click();
      await expect(page.locator('.w3k-card.revealed .w3k-ex-one')).toHaveCount(3);
      await page.locator('.w3k-card .w3k-front').first().click();

      // 単語の側へ切り替えると消え、戻すとまた出る
      await page.click('.w3k-set-btn[data-set="words"]');
      await expect(page.locator('#words3000ExampleCountRow')).toBeHidden();
      await page.locator('.w3k-card .w3k-front').first().click();
      await expect(page.locator('.w3k-card.revealed .w3k-ex-one')).toHaveCount(1);
      await page.click('.w3k-set-btn[data-set="phrases"]');
      await expect(page.locator('#words3000ExampleCountRow')).toBeVisible();

      // 直接ひらいた場合も同じ
      await page.goto('/words3000.html?set=words');
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#words3000ExampleCountRow')).toBeHidden();
    });

    test('playback reads as many examples as the setting says', async ({ page }) => {
      // Kept apart from the display test on purpose: tapping a card speaks the word, so doing
      // both in one test let a stray utterance land in the middle of the recorded sequence.
      await mockGoogleTTS(page, { seconds: 0.15 });
      await page.addInitScript(() => {
        localStorage.setItem('phrasebook-words3000-prefs', JSON.stringify({
          activeSet: 'phrases', exampleCount: 2, readExample: true, readOrder: 'en',
        }));
      });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');

      // Record what the app decides to speak, not the network requests: WebKit fetches the
      // same audio twice for one utterance, so counting requests overcounts on that engine.
      await page.evaluate(() => {
        window.__spoken = [];
        const original = speakRaw;
        speakRaw = function (text, ...rest) { window.__spoken.push(text); return original(text, ...rest); };
        listenGap = 30;
      });
      await page.click('#words3000ListenBtn');
      await expect.poll(() => page.evaluate(() => window.__spoken.length), { timeout: 15000 })
        .toBeGreaterThanOrEqual(5);
      await page.click('#words3000ListenBtn');

      const spoken = await page.evaluate(() => window.__spoken);
      expect(spoken.slice(0, 5)).toEqual([
        'I want to ~',                    // the pattern itself; "~" is dropped at speak time
        'I want to go there.', 'そこに行きたいです。',
        'I want to change my seat.', '席を替えたいです。',
      ]);
    });

    test('how many times each example is read is a setting, and the repeats stay together', async ({ page }) => {
      await mockGoogleTTS(page, { seconds: 0.15 });
      await page.addInitScript(() => {
        localStorage.setItem('phrasebook-words3000-prefs', JSON.stringify({
          activeSet: 'phrases', exampleCount: 2, exampleReps: 2, readExample: true, readOrder: 'en',
        }));
      });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#words3000ExampleRepsSel')).toHaveValue('2');

      await page.evaluate(() => {
        window.__spoken = [];
        const original = speakRaw;
        speakRaw = function (text, ...rest) { window.__spoken.push(text); return original(text, ...rest); };
        listenGap = 30;
      });
      await page.click('#words3000ListenBtn');
      // 9 utterances - longer than the sibling tests need, so give it room on webkit
      await expect.poll(() => page.evaluate(() => window.__spoken.length), { timeout: 30000 })
        .toBeGreaterThanOrEqual(9);
      await page.click('#words3000ListenBtn');

      const spoken = await page.evaluate(() => window.__spoken);
      expect(spoken.slice(0, 9)).toEqual([
        'I want to ~',
        // the first example twice in a row, THEN the second - not the two alternating
        'I want to go there.', 'そこに行きたいです。',
        'I want to go there.', 'そこに行きたいです。',
        'I want to change my seat.', '席を替えたいです。',
        'I want to change my seat.', '席を替えたいです。',
      ]);
    });

    test('examples can be read at their own speed, separately from the word', async ({ page }) => {
      await mockGoogleTTS(page, { seconds: 0.15 });
      await page.addInitScript(() => {
        localStorage.setItem('phrasebook-words3000-prefs', JSON.stringify({
          activeSet: 'phrases', exampleCount: 1, readExample: true, readOrder: 'en', exampleRate: 0.6,
        }));
      });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#words3000ExampleRateSel')).toHaveValue('0.6');

      await page.evaluate(() => {
        window.__spoken = [];
        rate = 1.5; // the word speed, set apart from the example speed on purpose
        const original = speakRaw;
        speakRaw = function (text, speechLang, btn, onDone, rateOverride) {
          window.__spoken.push([text, rateOverride || rate]);
          return original(text, speechLang, btn, onDone, rateOverride);
        };
        listenGap = 30;
      });
      await page.click('#words3000ListenBtn');
      await expect.poll(() => page.evaluate(() => window.__spoken.length), { timeout: 15000 })
        .toBeGreaterThanOrEqual(3);
      await page.click('#words3000ListenBtn');

      const spoken = await page.evaluate(() => window.__spoken);
      expect(spoken.slice(0, 3)).toEqual([
        ['I want to ~', 1.5],                       // the pattern keeps the word speed
        ['I want to go there.', 0.6], ['そこに行きたいです。', 0.6], // both example lines slow down
      ]);
    });

    test('the example speed reaches the audio element, and "単語と同じ" means no override', async ({ page }) => {
      await mockGoogleTTS(page, { seconds: 2 });
      await page.goto('/words3000.html?set=phrases');
      await page.waitForSelector('.w3k-card');
      await page.evaluate(() => { rate = 1.5; });

      await page.selectOption('#words3000ExampleRateSel', '0.6');
      await page.locator('.w3k-card .w3k-front').first().click(); // opens the card, speaks the word
      await expect.poll(() => page.evaluate(() => currentTTSAudio && currentTTSAudio.playbackRate))
        .toBe(1.5);
      await page.locator('.w3k-card.revealed [data-role="speak-ex"]').first().click();
      await expect.poll(() => page.evaluate(() => currentTTSAudio && currentTTSAudio.playbackRate))
        .toBe(0.6);

      // back to the default: the example follows the word speed again
      await page.selectOption('#words3000ExampleRateSel', '0');
      await page.locator('.w3k-card.revealed [data-role="speak-ex"]').first().click();
      await expect.poll(() => page.evaluate(() => currentTTSAudio && currentTTSAudio.playbackRate))
        .toBe(1.5);

      await page.reload();
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#words3000ExampleRateSel')).toHaveValue('0');
    });

    test('the tools menu opens straight into the phrase set', async ({ page }) => {
      await page.goto('/index.html');
      await page.waitForSelector('#deck .ticket');
      await page.click('#toolsBtn');
      await expect(page.locator('#menuPhrases100')).toHaveAttribute('href', 'words3000.html?set=phrases');

      await page.goto('/words3000.html?set=phrases');
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#w3kTitle')).toHaveText(/フレーズ100/);
    });

    test('the learning machinery works on phrases too, and the two sets keep separate counts', async ({ page }) => {
      await page.goto('/words3000.html?set=phrases');
      await page.waitForSelector('.w3k-card');

      await page.locator('.w3k-card').first().locator('[data-role="learn"]').click();
      await expect(page.locator('.w3k-card').first()).toHaveClass(/learned/);
      const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('phrasebook-words-learned')));
      expect(stored['I want to ~']).toBeTruthy(); // shares the synced store, no key collision

      // the word set must not show the phrase as one of its own
      await page.click('.w3k-set-btn[data-set="words"]');
      await expect(page.locator('#words3000Progress')).toHaveText(/覚えた 0 \/ 500/);
    });

    test('a phrase test asks in the same formats the word test does', async ({ page }) => {
      await page.goto('/words3000.html?set=phrases');
      await page.waitForSelector('.w3k-card');
      await page.selectOption('#words3000TestFormatSel', 'choice');
      await page.click('#words3000TestModeBtn');
      await page.waitForSelector('.w3k-choice');

      await expect(page.locator('.w3k-testword')).toHaveText('I want to ~');
      await expect(page.locator('.w3k-choice')).toHaveCount(4);
      await expect(page.locator('#words3000TestCount')).toHaveText('1 / 25');
    });
  });

  test.describe('スリープタイマー（寝る前の聞き流し）', () => {
    test('playback stops once the deadline passes, and keeps the place for next time', async ({ page }) => {
      // Deliberately driven by wall-clock, not by setTimeout firing: with the screen off the
      // timer is throttled, so the deadline is checked as each word comes round instead.
      await mockGoogleTTS(page, { seconds: 0.12 });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.selectOption('#words3000SleepSel', '30');
      await page.evaluate(() => { listenGap = 30; });

      await page.click('#words3000ListenBtn');
      await expect(page.locator('#words3000Progress')).toContainText('💤 あと30分');
      await expect.poll(() => page.evaluate(() => words3000ListenState.index)).toBeGreaterThan(0);

      // move the deadline into the past WITHOUT letting the 30-minute setTimeout fire
      await page.evaluate(() => { sleepDeadline = Date.now() - 1000; });
      await expect.poll(() => page.evaluate(() => words3000ListenState.active), { timeout: 10000 }).toBe(false);

      const after = await page.evaluate(() => ({
        resumePoint: words3000PausedState ? words3000PausedState.index : null,
        keepAlive: keepAliveAudio,
        deadline: sleepDeadline,
      }));
      expect(after.resumePoint).toBeGreaterThan(0); // falling asleep should not lose your place
      expect(after.keepAlive).toBeNull();
      expect(after.deadline).toBeNull();
      await expect(page.locator('#words3000Progress')).not.toContainText('💤');

      // and the next ▶ carries on from where it stopped
      await page.click('#words3000ListenBtn');
      expect(await page.evaluate(() => words3000ListenState.index)).toBe(after.resumePoint);
    });

    test('no timer set means playback is never cut short, and the choice is remembered', async ({ page }) => {
      await mockGoogleTTS(page, { seconds: 0.12 });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#words3000SleepSel')).toHaveValue('0');

      await page.click('#words3000ListenBtn');
      await expect.poll(() => page.evaluate(() => words3000ListenState.index)).toBeGreaterThan(0);
      expect(await page.evaluate(() => sleepDeadline)).toBeNull();
      await expect(page.locator('#words3000Progress')).not.toContainText('💤');
      await page.click('#words3000ListenBtn');

      await page.selectOption('#words3000SleepSel', '45');
      await page.reload();
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#words3000SleepSel')).toHaveValue('45');
    });
  });

  test.describe('バックグラウンド再生（画面ロック中・他アプリ使用中）', () => {
    // A web page cannot play anything once the browser is actually closed - there is no audio
    // API in a service worker and the page's process is gone. What these cover is the part
    // that IS achievable: surviving a locked screen or a switch to another app.
    test('auto-play holds a silent looping element so the page is not suspended, and releases it on stop', async ({ page }) => {
      await mockGoogleTTS(page, { seconds: 0.3 });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');

      await page.click('#words3000ListenBtn');
      await expect.poll(() => page.evaluate(() => !!keepAliveAudio && !keepAliveAudio.paused)).toBe(true);
      const alive = await page.evaluate(() => ({
        loop: keepAliveAudio.loop,
        volume: keepAliveAudio.volume,
        muted: keepAliveAudio.muted,
      }));
      expect(alive.loop).toBe(true);   // must never run out, or the page goes to sleep
      // deliberately NOT muted or volume 0: the data itself is silence, and a muted element
      // risks the OS deciding the page is not playing anything and dropping the audio session
      expect(alive.volume).toBe(1);
      expect(alive.muted).toBe(false);

      await page.click('#words3000ListenBtn');
      await expect.poll(() => page.evaluate(() => keepAliveAudio)).toBeNull();
    });

    test('the lock screen shows the current word and its controls move through the list', async ({ page }) => {
      await mockGoogleTTS(page, { seconds: 0.3 });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.click('#words3000ListenBtn');

      await expect.poll(() => page.evaluate(() => navigator.mediaSession.playbackState)).toBe('playing');
      expect(await page.evaluate(() => navigator.mediaSession.metadata.title)).toBe('the');

      // "next track" on the lock screen / headphones
      await page.evaluate(() => skipWords3000(1));
      await expect.poll(() => page.evaluate(() => words3000ListenState.index)).toBe(1);
      await page.evaluate(() => skipWords3000(-1));
      await expect.poll(() => page.evaluate(() => words3000ListenState.index)).toBe(0);
      // and it cannot be driven off either end of the list
      await page.evaluate(() => skipWords3000(-1));
      expect(await page.evaluate(() => words3000ListenState.index)).toBe(0);

      await page.click('#words3000ListenBtn');
      await expect.poll(() => page.evaluate(() => navigator.mediaSession.playbackState)).toBe('paused');
    });

    test('one audio element is reused for every word, not a new one each time', async ({ page }) => {
      // Reported from a real iPhone: playback stopped partway with the screen off. iOS ties
      // permission to play to a user gesture, so an element CREATED while backgrounded can
      // never start - only the first word played. Swapping src on the one element that was
      // already unlocked by the tap keeps working.
      await mockGoogleTTS(page, { seconds: 0.25 });
      await page.addInitScript(() => {
        window.__audioCount = 0;
        const Original = window.Audio;
        window.Audio = function (...args) { window.__audioCount++; return new Original(...args); };
        window.Audio.prototype = Original.prototype;
      });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.evaluate(() => { listenGap = 50; });

      await page.click('#words3000ListenBtn');
      await expect.poll(() => page.evaluate(() => words3000ListenState.index), { timeout: 15000 })
        .toBeGreaterThanOrEqual(3);

      const state = await page.evaluate(() => ({
        created: window.__audioCount,
        reused: currentTTSAudio === sharedTTSAudio,
      }));
      // the silent keep-alive plus the one shared speech element - and nothing per word
      expect(state.created).toBeLessThanOrEqual(2);
      expect(state.reused).toBe(true);
    });

    test('while the page is hidden the gap between words is skipped, so no timer is on the critical path', async ({ page }) => {
      // setTimeout is throttled or frozen in the background, so waiting out the inter-word gap
      // there would simply end playback after the current word.
      await mockGoogleTTS(page, { seconds: 0.2 });
      await page.addInitScript(() => {
        Object.defineProperty(document, 'hidden', { get: () => true, configurable: true });
      });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      // a gap long enough that reaching word 3 within the timeout is only possible if it is skipped
      await page.evaluate(() => { listenGap = 8000; });

      await page.click('#words3000ListenBtn');
      await expect.poll(() => page.evaluate(() => words3000ListenState.index), { timeout: 6000 })
        .toBeGreaterThanOrEqual(2);
    });
  });

  test.describe('4択クイズ・苦手リスト・継続の記録', () => {
    test('the quiz hides the answer until you pick, then marks both the right one and your mistake', async ({ page }) => {
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.selectOption('#words3000TestFormatSel', 'choice');
      await page.click('#words3000TestModeBtn');
      await page.waitForSelector('.w3k-choice');

      await expect(page.locator('.w3k-choice')).toHaveCount(4);
      await expect(page.locator('.w3k-testanswer')).toHaveCount(0); // no peeking
      // exactly one of the four is the real meaning, and no two options repeat
      const options = await page.locator('.w3k-choice').evaluateAll((els) => els.map((e) => e.dataset.ja));
      expect(new Set(options).size).toBe(4);
      const answer = await page.evaluate(() => WORDS3000.find((x) => x.word === document.querySelector('.w3k-testword').textContent).ja);
      expect(options.filter((o) => o === answer)).toHaveLength(1);

      const wrongIndex = options.findIndex((o) => o !== answer);
      await page.locator('.w3k-choice').nth(wrongIndex).click();

      await expect(page.locator('.w3k-choice.correct')).toHaveCount(1);
      await expect(page.locator('.w3k-choice.correct')).toHaveAttribute('data-ja', answer);
      await expect(page.locator('.w3k-choice.wrong')).toHaveCount(1);
      await expect(page.locator('.w3k-testanswer')).toBeVisible(); // now the example is shown
      await expect(page.locator('.w3k-choice').first()).toBeDisabled(); // no changing your mind

      await page.click('#testContinueBtn');
      await expect(page.locator('.w3k-choice.correct')).toHaveCount(0); // fresh question
      await expect(page.locator('.w3k-testanswer')).toHaveCount(0);
    });

    test('a right answer advances the review schedule, a wrong one sends the word back to unlearned', async ({ page }) => {
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.selectOption('#words3000TestFormatSel', 'choice');
      await page.click('#words3000TestModeBtn');
      await page.waitForSelector('.w3k-choice');

      const answer = await page.evaluate(() => WORDS3000.find((x) => x.word === document.querySelector('.w3k-testword').textContent).ja);
      const word = await page.locator('.w3k-testword').textContent();
      await page.locator(`.w3k-choice[data-ja="${answer.replace(/"/g, '\\"')}"]`).click();

      const state = await page.evaluate((w) => ({
        learned: JSON.parse(localStorage.getItem('phrasebook-words-learned'))[w],
        stats: JSON.parse(localStorage.getItem('phrasebook-word-stats'))[w],
      }), word);
      expect(state.learned).toBeTruthy();          // scheduled for review
      expect(state.stats).toEqual({ miss: 0, ok: 1 });
    });

    test('the weak list holds only words you still get wrong more often than right, hardest first', async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.setItem('phrasebook-word-stats', JSON.stringify({
          water: { miss: 4, ok: 1 },  // score 3
          air: { miss: 2, ok: 0 },    // score 2
          time: { miss: 3, ok: 2 },   // score 1
          the: { miss: 0, ok: 5 },    // mastered - must not appear
          people: { miss: 2, ok: 2 }, // drawn level - must not appear
        }));
      });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');

      await expect(page.locator('#words3000TierSel option[value="weak"]')).toHaveText('⚠️ 苦手な単語（3語）');
      await page.selectOption('#words3000TierSel', 'weak');
      await expect(page.locator('.w3k-word')).toHaveText(['water', 'air', 'time']);
      await expect(page.locator('#words3000Progress')).toContainText('苦手な単語 3語');
    });

    test('getting a weak word right repeatedly drops it off the list', async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.setItem('phrasebook-word-stats', JSON.stringify({ water: { miss: 2, ok: 1 } }));
      });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#words3000TierSel option[value="weak"]')).toHaveText(/1語/);

      await page.evaluate(() => recordAnswer('water', true)); // now 2-2, no longer losing
      await page.evaluate(() => renderWords3000List());
      await expect(page.locator('#words3000TierSel option[value="weak"]')).toHaveText(/0語/);
    });

    test('the streak counts consecutive days and shows today\'s total', async ({ page }) => {
      await page.addInitScript(() => {
        // the app keys by local date, so build these the same way - toISOString() is UTC
        // and made these tests fail when run between midnight and 09:00 JST
        const day = (back) => {
          const d = new Date(); d.setDate(d.getDate() - back);
          const p2 = (n) => String(n).padStart(2, '0');
          return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
        };
        localStorage.setItem('phrasebook-study-log', JSON.stringify({ [day(0)]: 7, [day(1)]: 20, [day(2)]: 12 }));
      });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#words3000Progress')).toContainText('🔥 3日連続');
      await expect(page.locator('#words3000Progress')).toContainText('今日 7語');
    });

    test('a gap breaks the streak, and yesterday-only still counts so the morning does not read as zero', async ({ page }) => {
      await page.addInitScript(() => {
        // the app keys by local date, so build these the same way - toISOString() is UTC
        // and made these tests fail when run between midnight and 09:00 JST
        const day = (back) => {
          const d = new Date(); d.setDate(d.getDate() - back);
          const p2 = (n) => String(n).padStart(2, '0');
          return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
        };
        // studied yesterday and the day before, nothing yet today; the day 4 back is orphaned
        localStorage.setItem('phrasebook-study-log', JSON.stringify({ [day(1)]: 5, [day(2)]: 5, [day(4)]: 5 }));
      });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#words3000Progress')).toContainText('🔥 2日連続');
      await expect(page.locator('#words3000Progress')).not.toContainText('今日');
    });

    test('nothing is shown before the first answer, rather than a discouraging zero', async ({ page }) => {
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#words3000Progress')).not.toContainText('🔥');
      await expect(page.locator('#words3000Progress')).not.toContainText('今日');
    });

    test('the new records survive a sync round trip through either page', async ({ page }) => {
      // index.html pushes with a full-document setDoc (no merge), so anything words3000.html
      // writes has to be part of index.html's syncable state too or it is wiped on the next
      // push from the phrase deck. Both pages also have to merge, not overwrite.
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      const fromWords = await page.evaluate(() => ({
        stats: mergeWordStats({ water: { miss: 5, ok: 0 } }, { water: { miss: 2, ok: 3 }, air: { miss: 1, ok: 0 } }),
        log: mergeStudyLog({ '2026-09-20': 10 }, { '2026-09-20': 4, '2026-09-21': 7 }),
      }));
      expect(fromWords.stats).toEqual({ water: { miss: 5, ok: 3 }, air: { miss: 1, ok: 0 } });
      expect(fromWords.log).toEqual({ '2026-09-20': 10, '2026-09-21': 7 });

      await page.goto('/index.html');
      await page.waitForSelector('#deck .ticket');
      const carried = await page.evaluate(async () => {
        await window.applyCloudState({ wordStats: { air: { miss: 3, ok: 0 } }, studyLog: { '2026-09-19': 2 } });
        const state = window.getSyncableState();
        return { stats: state.wordStats, log: state.studyLog, stored: localStorage.getItem('phrasebook-word-stats') };
      });
      expect(carried.stats).toEqual({ air: { miss: 3, ok: 0 } }); // kept in the phrase deck's state
      expect(carried.log).toEqual({ '2026-09-19': 2 });
      expect(JSON.parse(carried.stored)).toEqual({ air: { miss: 3, ok: 0 } });
    });
  });


  test.describe('ランダム再生（シャッフル）', () => {
    test('the shuffle toggle persists across reload via its own storage key', async ({ page }) => {
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');

      // note: a plain /on/ regex would false-positive on the base "filter-icon" class (contains "icon" → "on")
      await expect(page.locator('#words3000ShuffleBtn')).not.toHaveClass(/\bon\b/);
      await page.click('#words3000ShuffleBtn');
      await expect(page.locator('#words3000ShuffleBtn')).toHaveClass(/on/);

      const prefs = JSON.parse(await page.evaluate(() => localStorage.getItem('phrasebook-words3000-prefs')));
      expect(prefs.shuffleListen).toBe(true);

      await page.reload();
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#words3000ShuffleBtn')).toHaveClass(/on/);
    });
  });

  test.describe('自動再生の読み上げ順', () => {
    // Collapsing consecutive duplicates into "runs" (rather than asserting an exact request
    // count) is deliberate: the mocked <audio> occasionally re-requests the same URL under
    // headless Chromium's autoplay handling, which is an artifact of the mock, not of the
    // app's playback logic. The order of distinct steps is what actually matters here.
    async function playOnceAndCollectOrder(page, order) {
      await page.fill('#words3000Search', 'water'); // exactly one match, so the order is unambiguous
      await page.selectOption('#words3000ReadOrderSel', order);

      const requests = [];
      page.on('request', req => {
        if (req.url().includes('translate_tts')) {
          const u = new URL(req.url());
          requests.push(`${u.searchParams.get('tl')}:${u.searchParams.get('q')}`);
        }
      });

      await page.click('#words3000ListenBtn');
      // only one word in range and loop is off, so playback finishes on its own
      await expect(page.locator('#words3000ListenBtn')).toHaveText('▶', { timeout: 10000 });
      return requests.filter((r, i) => r !== requests[i - 1]);
    }

    test('reads the word in exactly the order picked - batched (英語→英語→日本語)', async ({ page }) => {
      await mockGoogleTTS(page);
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      expect(await playOnceAndCollectOrder(page, 'en,en,ja')).toEqual(['en:water', 'ja:水']);
    });

    test('reads the word in exactly the order picked - alternating (英語→日本語→英語→日本語)', async ({ page }) => {
      await mockGoogleTTS(page);
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      // the point of this option: en/ja alternate rather than being grouped together
      expect(await playOnceAndCollectOrder(page, 'en,ja,en,ja')).toEqual(['en:water', 'ja:水', 'en:water', 'ja:水']);
    });

    test('reads the word in exactly the order picked - Japanese first (日本語→英語)', async ({ page }) => {
      await mockGoogleTTS(page);
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      expect(await playOnceAndCollectOrder(page, 'ja,en')).toEqual(['ja:水', 'en:water']);
    });

    test('the selected order persists across reload via the words3000-only prefs key', async ({ page }) => {
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');

      await page.selectOption('#words3000ReadOrderSel', 'en,ja,en,ja');
      const prefs = JSON.parse(await page.evaluate(() => localStorage.getItem('phrasebook-words3000-prefs')));
      expect(prefs.readOrder).toBe('en,ja,en,ja');

      await page.reload();
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#words3000ReadOrderSel')).toHaveValue('en,ja,en,ja');
    });

    test('settings saved in the old enReps/jaReps format are carried over to the equivalent order', async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.setItem('phrasebook-words3000-prefs', JSON.stringify({ enReps: 2, jaReps: 1 }));
      });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#words3000ReadOrderSel')).toHaveValue('en,en,ja');
    });

    test('an old combination with no matching order falls back to 英語→日本語 instead of breaking', async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.setItem('phrasebook-words3000-prefs', JSON.stringify({ enReps: 3, jaReps: 2 }));
      });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#words3000ReadOrderSel')).toHaveValue('en,ja');
    });

    test('auto-play keeps going even when a speech callback never arrives', async ({ page }) => {
      // 自動再生は speakRaw の onDone だけで次へ進むので、その1回を失うと止まったまま
      // 戻らない（ボタンは「■」のまま）。iOSでは synth.cancel() 直後の speak() が無言で
      // 落ちて onend も onerror も来ないことがあり、実機で「1単語で止まる」と報告された。
      // デスクトップのChromium/WebKitでは原因そのものを再現できないので、コールバックを
      // 握りつぶして「失われた」状態を作り、番人が先へ進めることを見る。
      await mockGoogleTTS(page, { seconds: 0.5 });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.evaluate(() => {
        window.__spoken = [];
        watchdogMsFor = () => 900;        // 番人をテスト用に短くする
        const original = speakRaw;
        speakRaw = function (text, lang, btn, onDone, rateOverride) {
          window.__spoken.push(text);
          const drop = window.__spoken.length === 2;   // 2語目のコールバックだけ失う
          return original(text, lang, btn, drop ? null : onDone, rateOverride);
        };
        listenGap = 30;
      });

      await page.click('#words3000ListenBtn');
      await expect.poll(() => page.evaluate(() => window.__spoken.length), { timeout: 30000 })
        .toBeGreaterThanOrEqual(5);
      await page.click('#words3000ListenBtn');

      const spoken = await page.evaluate(() => window.__spoken);
      // 握りつぶした2語目でも止まらず、かつ番人と本物のコールバックが二重に進めていない
      expect(new Set(spoken).size).toBe(spoken.length);
    });

    test('the "例文も読む" toggle appends the example sentence (English then Japanese) after the word, and persists', async ({ page }) => {
      await mockGoogleTTS(page);
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.fill('#words3000Search', 'water'); // exactly one match

      await page.check('#words3000ExampleToggle');
      const prefs = JSON.parse(await page.evaluate(() => localStorage.getItem('phrasebook-words3000-prefs')));
      expect(prefs.readExample).toBe(true);

      const requests = [];
      page.on('request', req => {
        if (req.url().includes('translate_tts')) {
          const u = new URL(req.url());
          requests.push(`${u.searchParams.get('tl')}:${u.searchParams.get('q')}`);
        }
      });

      await page.click('#words3000ListenBtn');
      // 3発話ぶん待つ。空いているマシンでも実測7.9〜8.8秒かかるので、10秒では余裕が
      // 1〜2秒しかなく、全体実行の並列＋他セッションの負荷で超える（2026-11-09と11-29に
      // 実際に落ちた。どちらも単独では通る）。例文の回数のテストと同じく30秒にしてある。
      await expect(page.locator('#words3000ListenBtn')).toHaveText('▶', { timeout: 30000 });

      const runs = [];
      for (const r of requests) { if (runs.length === 0 || runs[runs.length - 1] !== r) runs.push(r); }
      expect(runs).toEqual(['en:water', 'en:Can I have some water, please?', 'ja:お水をいただけますか？']);

      await page.reload();
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#words3000ExampleToggle')).toBeChecked();
    });
  });

  test.describe('間隔反復（忘れかけた頃に復習する）', () => {
    // wordsLearnedは元々`{単語: true}`だったが、復習スケジュールを持たせるため
    // `{単語: {step, due}}`も入るようにした。どちらもtruthyなので「覚えたかどうか」を見る
    // 既存の判定や端末間同期はそのまま動く、というのがこの設計の肝。
    test('marking a word learned schedules its first review for the next day (not today)', async ({ page }) => {
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.locator('.w3k-card[data-word="the"] [data-role="learn"]').click();

      const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('phrasebook-words-learned')));
      expect(stored.the.step).toBe(0);
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const pad = n => String(n).padStart(2, '0');
      expect(stored.the.due).toBe(`${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}`);
      // just learned, so it is not part of today's review batch yet
      await expect(page.locator('#words3000TierSel option[value="review"]')).toHaveText('🔁 今日の復習（0語）');
    });

    test('the review range collects only words whose due date has arrived (legacy true entries count as due)', async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.setItem('phrasebook-words-learned', JSON.stringify({
          water: { step: 1, due: '2020-01-01' },   // overdue
          people: true,                             // old-format entry: treated as due
          time: { step: 2, due: '2099-01-01' },     // not due yet
        }));
      });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#words3000TierSel option[value="review"]')).toHaveText('🔁 今日の復習（2語）');

      await page.selectOption('#words3000TierSel', 'review');
      await expect(page.locator('.w3k-card')).toHaveCount(2);
      const shown = await page.locator('.w3k-word').allTextContents();
      expect(shown.sort()).toEqual(['people', 'water']);
      await expect(page.locator('#words3000Progress')).toHaveText('今日の復習 2語');
    });

    test('answering ✓ in the review batch pushes the next review further out, and ❌ drops it back to unlearned', async ({ page }) => {
      await mockGoogleTTS(page);
      await page.addInitScript(() => {
        localStorage.setItem('phrasebook-words-learned', JSON.stringify({ water: { step: 1, due: '2020-01-01' } }));
      });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.selectOption('#words3000TierSel', 'review');
      await page.click('#words3000TestModeBtn');

      await page.click('#testShowBtn');
      await page.click('#testRightBtn');
      let stored = JSON.parse(await page.evaluate(() => localStorage.getItem('phrasebook-words-learned')));
      expect(stored.water.step).toBe(2); // 1 -> 2, i.e. next review in 7 days instead of 3
      expect(stored.water.due > new Date().toISOString().slice(0, 10)).toBeTruthy();
      await expect(page.locator('#words3000TierSel option[value="review"]')).toHaveText('🔁 今日の復習（0語）');

      // getting it wrong on a later review clears the ✓ entirely, so it returns to the 未習得 pool
      await page.evaluate(() => localStorage.setItem('phrasebook-words-learned', JSON.stringify({ water: { step: 3, due: '2020-01-01' } })));
      await page.reload();
      await page.waitForSelector('.w3k-card');
      await page.selectOption('#words3000TierSel', 'review');
      await page.click('#words3000TestModeBtn');
      await page.click('#testShowBtn');
      await page.click('#testWrongBtn');
      stored = JSON.parse(await page.evaluate(() => localStorage.getItem('phrasebook-words-learned')));
      expect(stored.water).toBeUndefined();
    });

    test('✓ in the review list pushes the next review out instead of un-learning the word', async ({ page }) => {
      // The reported bug: "the same words show up every day". In the review range the plain
      // list ✓ was still the learned/not-learned toggle, so tapping it on an already-learned
      // word DELETED the entry instead of advancing the schedule - nothing moved forward
      // unless you went through テストモード, which nothing told you to do.
      await page.addInitScript(() => {
        localStorage.setItem('phrasebook-words-learned', JSON.stringify({
          water: { step: 1, due: '2020-01-01' },
          air: { step: 0, due: '2020-01-01' },
        }));
      });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.selectOption('#words3000TierSel', 'review');
      await expect(page.locator('.w3k-card')).toHaveCount(2);

      await page.locator('.w3k-card[data-word="water"] [data-role="learn"]').click();

      const after = await page.evaluate(() => JSON.parse(localStorage.getItem('phrasebook-words-learned')));
      expect(after.water, 'the word must stay learned').toBeTruthy();
      expect(after.water.step).toBe(2);                    // advanced, not reset
      expect(after.water.due > new Date().toISOString().slice(0, 10)).toBe(true); // not due again today
      // done words leave today's batch, so the list shrinks as you work through it
      await expect(page.locator('.w3k-card')).toHaveCount(1);
      await expect(page.locator('#words3000TierSel option[value="review"]')).toHaveText(/1語/);
    });

    test('↺ in the review list drops a shaky word back to unlearned', async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.setItem('phrasebook-words-learned', JSON.stringify({ water: { step: 3, due: '2020-01-01' } }));
      });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.selectOption('#words3000TierSel', 'review');

      await page.locator('.w3k-card[data-word="water"] [data-role="forget"]').click();
      const after = await page.evaluate(() => JSON.parse(localStorage.getItem('phrasebook-words-learned')));
      expect(after.water).toBeUndefined();
    });

    test('outside the review range ✓ is still the plain learned/not-learned toggle', async ({ page }) => {
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      const card = page.locator('.w3k-card').first();
      await expect(card.locator('[data-role="forget"]')).toHaveCount(0);

      await card.locator('[data-role="learn"]').click();
      await expect(card).toHaveClass(/learned/);
      await card.locator('[data-role="learn"]').click();
      await expect(card).not.toHaveClass(/learned/);
    });

    test('syncing keeps whichever device has the more advanced review schedule', async ({ page }) => {
      // The other half of "the same words every day": a plain local-wins union merge let a
      // stale entry on this device overwrite a schedule another device had already pushed
      // forward, so the word kept coming due. Reviews only ever move forward, so the later
      // due date is the newer one.
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');

      const result = await page.evaluate(() => {
        const cloud = { the: { step: 2, due: '2030-01-01' }, cat: { step: 0, due: '2020-01-02' } };
        const local = { the: { step: 0, due: '2020-01-01' }, cat: { step: 1, due: '2030-06-01' }, own: true };
        const merged = mergeWordsLearned(cloud, local);
        return {
          cloudAhead: merged.the,
          localAhead: merged.cat,
          localOnlyKept: merged.own,
          pushNeeded: wordsLearnedDiffers(merged, cloud),
          noPushWhenSame: wordsLearnedDiffers(cloud, cloud),
        };
      });

      expect(result.cloudAhead).toEqual({ step: 2, due: '2030-01-01' });
      expect(result.localAhead).toEqual({ step: 1, due: '2030-06-01' });
      expect(result.localOnlyKept).toBe(true);
      expect(result.pushNeeded).toBe(true);
      expect(result.noPushWhenSame).toBe(false);
    });

    test('the review range ignores 未習得のみ and the auto-play skip, which would otherwise empty it (review words are all learned)', async ({ page }) => {
      await mockGoogleTTS(page);
      await page.addInitScript(() => {
        localStorage.setItem('phrasebook-words-learned', JSON.stringify({ water: { step: 1, due: '2020-01-01' } }));
        localStorage.setItem('phrasebook-words3000-prefs', JSON.stringify({ unlearnedOnly: true }));
      });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.selectOption('#words3000TierSel', 'review');
      await expect(page.locator('.w3k-card')).toHaveCount(1); // 未習得のみ is on, but ignored here

      const ttsRequest = page.waitForRequest(req => req.url().includes('translate_tts'), { timeout: 15000 });
      await page.click('#words3000ListenBtn');
      expect(new URL((await ttsRequest).url()).searchParams.get('q')).toBe('water');
    });

    test('a prompt appears when reviews are due and switches to the review batch when tapped', async ({ page }) => {
      // the count inside the 範囲 selector is invisible while another range is selected, so due
      // reviews would otherwise go unnoticed - this prompt is what makes the feature discoverable
      await page.addInitScript(() => {
        localStorage.setItem('phrasebook-words-learned', JSON.stringify({ water: { step: 1, due: '2020-01-01' } }));
      });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');

      const prompt = page.locator('#words3000ReviewPrompt');
      await expect(prompt).toBeVisible();
      await expect(prompt).toHaveText('🔁 今日の復習が1語あります → まとめて復習する');

      await prompt.click();
      await expect(page.locator('#words3000TierSel')).toHaveValue('review');
      await expect(page.locator('.w3k-card')).toHaveCount(1);
      await expect(prompt).toBeHidden(); // already in the review batch, so the nudge goes away
    });

    test('no prompt is shown when nothing is due', async ({ page }) => {
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#words3000ReviewPrompt')).toBeHidden();
    });

    test('an empty review batch shows a "done for today" message rather than a generic empty state', async ({ page }) => {
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.selectOption('#words3000TierSel', 'review');
      await expect(page.locator('#words3000List')).toContainText('今日の復習は完了しています');
    });
  });

  test.describe('自動再生は覚えた単語を飛ばす', () => {
    test('already-learned words are skipped entirely during auto-play, not just played anyway', async ({ page }) => {
      await mockGoogleTTS(page);
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.fill('#words3000Search', 'can'); // matches "can" then "cancel", in that rank order
      await page.locator('.w3k-card[data-word="can"] [data-role="learn"]').click();

      const ttsRequest = page.waitForRequest(req => req.url().includes('translate_tts'), { timeout: 15000 });
      await page.click('#words3000ListenBtn');
      const req = await ttsRequest;
      // "can" is already learned, so playback jumps straight to "cancel" instead of playing "can" first
      expect(new URL(req.url()).searchParams.get('q')).toBe('cancel');
      await expect(page.locator('.w3k-card.now-playing')).toHaveAttribute('data-word', 'cancel');
    });
  });

  test.describe('詳細設定の折りたたみ（上部パネルの表示量を自分で調整できる）', () => {
    test('collapsing hides 品詞・くり返し回数・検索など, while 範囲 and the playback buttons stay visible', async ({ page }) => {
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');

      await expect(page.locator('#words3000CollapsibleControls')).toBeVisible();
      await expect(page.locator('#words3000PosSel')).toBeVisible();

      await page.click('#words3000CollapseToggle');
      await expect(page.locator('#words3000CollapsibleControls')).toBeHidden();
      // 範囲・自動再生ボタンはパネル折りたたみの影響を受けず常に見える
      await expect(page.locator('#words3000TierSel')).toBeVisible();
      await expect(page.locator('#words3000ListenBtn')).toBeVisible();
      await expect(page.locator('#words3000RateBtn')).toBeVisible();

      await page.click('#words3000CollapseToggle');
      await expect(page.locator('#words3000CollapsibleControls')).toBeVisible();
    });

    test('the collapsed state is remembered, so the panel does not eat the screen again on every visit', async ({ page }) => {
      // on a phone the expanded panel covers ~60% of the viewport, leaving barely two cards
      // visible - having to collapse it again on every visit defeats the point
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.click('#words3000CollapseToggle');

      const prefs = JSON.parse(await page.evaluate(() => localStorage.getItem('phrasebook-words3000-prefs')));
      expect(prefs.controlsCollapsed).toBe(true);

      await page.reload();
      await page.waitForSelector('.w3k-card');
      await expect(page.locator('#words3000CollapsibleControls')).toBeHidden();
      await expect(page.locator('#words3000CollapseToggle')).toHaveText('詳細設定 ▸');
    });
  });

  test.describe('テストモードのスクロール位置', () => {
    test('advancing to the next question brings the card back below the sticky panel, not behind it', async ({ page }) => {
      // the sticky panel covers the top of the screen; on a phone one question is nearly a
      // full screen tall, so after scrolling down to press ✓ the next word would otherwise
      // render hidden behind the panel
      await mockGoogleTTS(page);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.click('#words3000TestModeBtn');
      await page.click('#testShowBtn');
      await page.click('#testRightBtn'); // advance to the next question
      await page.waitForTimeout(800);    // let the smooth scroll settle

      const word = await page.locator('.w3k-testword').boundingBox();
      const stickyBottom = await page.locator('.w3k-sticky').evaluate(el => el.getBoundingClientRect().bottom);
      expect(word.y).toBeGreaterThan(stickyBottom);
    });
  });

  test.describe('テストモード（意味を隠して自己採点するフラッシュカード）', () => {
    test('shows the word without its meaning until "こたえを見る" is tapped', async ({ page }) => {
      await mockGoogleTTS(page);
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.fill('#words3000Search', 'water'); // exactly one match, keeps the test fast/deterministic

      await page.click('#words3000TestModeBtn');
      await expect(page.locator('#words3000TestModeBtn')).toHaveClass(/on/);
      await expect(page.locator('#words3000List')).toBeHidden();
      await expect(page.locator('.w3k-testword')).toHaveText('water');
      await expect(page.locator('.w3k-testanswer')).toHaveCount(0);
      await expect(page.locator('#testShowBtn')).toBeVisible();

      await page.click('#testShowBtn');
      await expect(page.locator('.w3k-ja')).toHaveText('水');
      await expect(page.locator('.w3k-ex-en')).toHaveText('Can I have some water, please?');
      await expect(page.locator('.w3k-ex-gloss .gloss-line')).toHaveText('🔤 Can(〜できる) I(私は) have(持っている) some(いくつかの) water(水), please(喜ばせる)?');
      await expect(page.locator('#testShowBtn')).toHaveCount(0);
      await expect(page.locator('#testWrongBtn')).toBeVisible();
      await expect(page.locator('#testRightBtn')).toBeVisible();
    });

    test('"✓ わかった" marks the word learned and advances; "❌ もう一度" does not mark it learned', async ({ page }) => {
      await mockGoogleTTS(page);
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      // "can" matches exactly two words in tier 1 (rank order: can, then cancel)
      await page.fill('#words3000Search', 'can');
      await page.click('#words3000TestModeBtn');

      await expect(page.locator('.w3k-testword')).toHaveText('can');
      await page.click('#testShowBtn');
      await page.click('#testRightBtn');

      let stored = JSON.parse(await page.evaluate(() => localStorage.getItem('phrasebook-words-learned')));
      expect(stored.can).toBeTruthy(); // value is the {step, due} review schedule
      await expect(page.locator('.w3k-testword')).toHaveText('cancel');

      await page.click('#testShowBtn');
      await page.click('#testWrongBtn');
      stored = JSON.parse(await page.evaluate(() => localStorage.getItem('phrasebook-words-learned')));
      expect(stored.cancel).toBeFalsy();
    });

    test('finishing every word in the set shows a completion message with a restart button', async ({ page }) => {
      await mockGoogleTTS(page);
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.fill('#words3000Search', 'water'); // exactly one match
      await page.click('#words3000TestModeBtn');

      await page.click('#testShowBtn');
      await page.click('#testRightBtn');
      await expect(page.locator('.w3k-test-done')).toContainText('テストが終わりました');
      await expect(page.locator('#testRestartBtn')).toBeVisible();

      await page.click('#testRestartBtn');
      await expect(page.locator('.w3k-testword')).toHaveText('water');
    });

    test('switching back to list mode restores the card list', async ({ page }) => {
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.click('#words3000TestModeBtn');
      await expect(page.locator('#words3000List')).toBeHidden();

      // the 📝テストモード toggle is part of the setup panel, which is folded away while a
      // test is running - the way out is the exit button in the test bar
      await page.click('#words3000TestExitBtn');
      await expect(page.locator('#words3000TestModeBtn')).not.toHaveClass(/on/);
      await expect(page.locator('#words3000List')).toBeVisible();
      await expect(page.locator('.w3k-card')).toHaveCount(500);
    });

    test('the setup controls fold away during a test, so the question fits on one phone screen', async ({ page }) => {
      // Reported as "the test screen is hard to read". 範囲・再生ボタン・品詞・読み上げ順・
      // 出題形式 are all decided *before* a test and are useless while answering one, but they
      // took ~460px of a 664px phone viewport - the question sat below the fold.
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.selectOption('#words3000TestFormatSel', 'choice');
      await page.click('#words3000TestModeBtn');
      await page.waitForSelector('.w3k-choice');
      await page.waitForTimeout(700); // let the scroll-below-sticky settle

      await expect(page.locator('#words3000TestBar')).toBeVisible();
      await expect(page.locator('#words3000TestCount')).toHaveText('1 / 500');
      await expect(page.locator('#words3000PosSel')).toBeHidden();
      await expect(page.locator('#words3000TierSel')).toBeHidden();
      await expect(page.locator('#words3000ListenBtn')).toBeHidden();
      await expect(page.locator('.w3k-testbar-back')).toBeVisible(); // still a way back out

      const fits = await page.evaluate(() => {
        const sticky = document.querySelector('.w3k-sticky').getBoundingClientRect();
        const card = document.querySelector('.w3k-testcard').getBoundingClientRect();
        const nav = document.querySelector('.w3k-testnav').getBoundingClientRect();
        return {
          panel: Math.round(sticky.height),
          questionHidden: Math.max(0, Math.round(sticky.bottom - card.top)),
          bottomBeyondScreen: Math.max(0, Math.round(nav.bottom - window.innerHeight)),
        };
      });
      expect(fits.panel).toBeLessThan(120);        // was 461
      expect(fits.questionHidden).toBe(0);
      expect(fits.bottomBeyondScreen).toBe(0);     // word + all four choices on one screen
    });

    test('answering a quiz question does not shove the choices up the page', async ({ page }) => {
      // the explanation used to be inserted *above* the choices, so the moment you tapped an
      // option everything jumped several hundred px and the result appeared off-screen
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.selectOption('#words3000TestFormatSel', 'choice');
      await page.click('#words3000TestModeBtn');
      await page.waitForSelector('.w3k-choice');
      await page.waitForTimeout(700);

      const before = await page.locator('.w3k-choices').boundingBox();
      await page.locator('.w3k-choice').first().click();
      await expect(page.locator('.w3k-answercard')).toBeVisible();
      const after = await page.locator('.w3k-choices').boundingBox();

      expect(Math.abs(after.y - before.y)).toBeLessThan(40);
      // and the explanation lands below the choices, where the eye already is
      const answerBox = await page.locator('.w3k-answercard').boundingBox();
      expect(answerBox.y).toBeGreaterThan(after.y);
    });
  });

  test.describe('端末間同期（「覚えた」状態のみ、このページ単独で完結）', () => {
    // 本物のサインインが必要な経路（クラウドへのpull/pushそのもの）はCIでは再現できない
    // （tests/sync.spec.jsのファイル冒頭コメントと同じ理由）。ここでは、このページ用に
    // 追加したFirebaseモジュール（words3000.htmlはindex.html本体の保存関数を一切経由しない
    // ため、単独でpushできる仕組みを別途持たせた）が、未サインイン状態で読み込まれても
    // クラッシュしないことと、let宣言のwordsLearnedを直接読み書きするための橋渡し関数
    // （getWordsLearnedSnapshot/applyCloudWordsLearned）が正しく動くことを確認する。
    test('the sync module loads without errors while signed out', async ({ page }) => {
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', msg => { if (msg.type() === 'error' && !msg.text().includes('favicon')) errors.push(msg.text()); });

      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.waitForTimeout(1000); // let the module script's dynamic Firebase imports resolve

      expect(errors).toEqual([]);
    });

    test('getWordsLearnedSnapshot/applyCloudWordsLearned bridge functions merge (not overwrite) and report local-only entries', async ({ page }) => {
      await page.goto('/words3000.html');
      await page.waitForSelector('.w3k-card');
      await page.locator('.w3k-card').first().locator('[data-role="learn"]').click(); // learns "the" locally
      expect(Object.keys(await page.evaluate(() => window.getWordsLearnedSnapshot()))).toEqual(['the']);

      // the cloud copy may still hold old-format `true` values; merging must keep both sides
      const hadLocalOnly1 = await page.evaluate(() => window.applyCloudWordsLearned({ water: true }));
      expect(hadLocalOnly1).toBe(true); // "the" isn't in the cloud snapshot yet
      expect(Object.keys(await page.evaluate(() => window.getWordsLearnedSnapshot())).sort()).toEqual(['the', 'water']);
      const stored = JSON.parse(await page.evaluate(() => localStorage.getItem('phrasebook-words-learned')));
      expect(Object.keys(stored).sort()).toEqual(['the', 'water']); // merged result also persisted locally
      expect(stored.the).toBeTruthy();
      expect(stored.water).toBeTruthy();

      // Both sides now know "the", but the local entry carries a real review schedule while the
      // cloud still holds the legacy `true`, which means "due every day". That difference is
      // worth pushing, so this is true rather than false.
      const hadLocalOnly2 = await page.evaluate(() => window.applyCloudWordsLearned({ water: true, the: true }));
      expect(hadLocalOnly2).toBe(true);

      // once the cloud holds exactly what this device holds, there is nothing left to push
      const hadLocalOnly3 = await page.evaluate(() => window.applyCloudWordsLearned(window.getWordsLearnedSnapshot()));
      expect(hadLocalOnly3).toBe(false);
    });
  });
});
