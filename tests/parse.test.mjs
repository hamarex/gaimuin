import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderInline, parseChapter, applySupplement, bundleLessons, splitPage, plainLen } from '../tools/parse.mjs';

test('renderInline', () => {
  assert.equal(renderInline('**12時間**'), '<b class="key">12時間</b>');
  assert.ok(!renderInline('<script>').includes('<script>'));
  assert.equal(renderInline('a<!-- x -->b'), 'ab');
  assert.equal(renderInline('【ひっかけ】免許制→×'), '<span class="trap">免許制→×</span>');
});

test('parseChapter 第2章', () => {
  const r = (f) => readFileSync(new URL('../chapters/' + f, import.meta.url), 'utf8');
  const ch = parseChapter(r('02_fiea.md'), r('02b_choice.md'), 2);
  assert.equal(ch.ox.length, 169);
  assert.equal(ch.mc.length, 16);
  assert.equal(ch.ox[0].answer, true);
  assert.equal(ch.ox[4].id, 'c02-ox-05');
  assert.equal(ch.mc[2].id, 'c02-mc-03');
  assert.equal(ch.lessons[0].id, 'c02-l01');
  assert.equal(ch.mc[0].answer, 2);
  assert.equal(ch.mc[0].items.length, 4);
  assert.equal(ch.mc[0].choices.length, 5);
});

test('bundleLessons', () => {
  const s = (t, n) => ({ title: t, md: 'あ'.repeat(n) });
  const ls = bundleLessons([s('a', 1000), s('b', 1000), s('big', 5000), s('c', 1000), s('d', 3500)], 4000);
  assert.deepEqual(ls.map((l) => l.sections), [['a', 'b'], ['big'], ['c'], ['d']]);
  const solo = bundleLessons([s('a', 10)]).concat(bundleLessons([{ ...s('x', 10), solo: true }]));
  assert.equal(solo.length, 2);
});

test('splitPage: 長いページは最上位の箇条書きの境目で（続き）に分ける', () => {
  const item = (i) => `- 項目${i}\n  - ` + 'あ'.repeat(500);
  const md = '#### 見出し\n' + [1, 2, 3, 4, 5, 6].map(item).join('\n');
  const ps = splitPage({ title: '見出し', names: ['見出し'], md });
  assert.ok(ps.length >= 2);
  assert.equal(ps[0].title, '見出し');
  assert.equal(ps[1].title, '見出し（続き）');
  assert.deepEqual(ps.map((p) => p.cont), ps.map((_, i) => i > 0));
  assert.ok(ps.every((p) => plainLen(p.html) <= 1800));
  assert.ok(!ps[0].html.includes('<h4>見出し'));
  assert.equal(splitPage({ title: 'x', names: [], md: '- a\n- b' }).length, 1);
});

test('parseChapter: 「答え：2・4」は昇順の2要素配列、分野タグを読む', () => {
  const choice = '- 問20. <!-- field: fiea --> 正しいものを2つ選べ。\n  ' +
    [1, 2, 3, 4, 5].map((n) => `  - ${n}. x${n}`).join('\n') + '\n  - 答えと解説\n    - 答え：**4・2**\n    - 1：×';
  const ch = parseChapter('## 第1章 t\n', choice, 1);
  assert.deepEqual(ch.mc[0].answer, [2, 4]);
  assert.equal(ch.mc[0].field, 'fiea');
  assert.ok(!ch.mc[0].stem.includes('field'));
  assert.throws(() => parseChapter('## 第1章 t\n', choice.replace('4・2', '2・2'), 1));
});

test('applySupplement: 既存ページへの追記とページ追加（既存IDは変えない）', () => {
  const ch = parseChapter('## 第1章 t\n### 1. 本文\n#### A\n- あ\n#### B\n- い\n', '', 1);
  const before = ch.lessons[0].pages.map((p) => p.id);
  applySupplement(ch, '## append c01-l01-p01\n- 追記\n- Q301. 問\n  - 答え：○\n  - 解説：e\n## page c01-l01 新ページ <!-- field: kiso -->\n- 本文\n- Q302. 問2\n  - 答え：×\n');
  const pages = ch.lessons[0].pages;
  assert.deepEqual(pages.slice(0, before.length).map((p) => p.id), before);
  assert.ok(pages[0].html.includes('追記') && !pages[0].html.includes('Q301'));
  assert.equal(pages.at(-1).title, '新ページ');
  assert.deepEqual(pages[0].oxIds, ['c01-ox-301']);
  assert.deepEqual(pages.at(-1).oxIds, ['c01-ox-302']);
  assert.equal(ch.ox.at(-1).field, 'kiso');
  assert.equal(ch.ox.at(-1).lesson, 'c01-l01');
  assert.throws(() => applySupplement(ch, '## append c01-l09-p01\n- x'));
});
