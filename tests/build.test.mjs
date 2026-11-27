import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { buildData } from '../tools/build.mjs';
import { plainLen } from '../tools/parse.mjs';

const { data, errors } = buildData();
const sum = (f) => data.chapters.reduce((a, c) => a + f(c), 0);

test('件数', () => {
  assert.deepEqual(errors, []);
  assert.equal(data.chapters.length, 10);
  assert.ok(sum((c) => c.ox.length) >= 286); // 元286問 + 新規追加分
  assert.equal(sum((c) => c.mc.length), 150);
  assert.equal(sum((c) => c.mc.filter((q) => Array.isArray(q.answer)).length), 42);
  assert.equal(sum((c) => c.headingCount), 714);
});

test('小項目は必ずどれかのレッスンに入る / ID重複なし', () => {
  const ids = data.chapters.flatMap((c) => [...c.lessons, ...c.ox, ...c.mc].map((x) => x.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(sum((c) => c.lessons.reduce((a, l) => a + l.sections.length, 0)) > 0);
});

test('全Qがレッスンに割り当て済み / 全レッスンに○×が1問以上', () => {
  for (const c of data.chapters) {
    assert.deepEqual(c.ox.filter((q) => !q.lesson).map((q) => q.id), []);
    for (const l of c.lessons) {
      assert.ok(c.ox.some((q) => q.lesson === l.id), `${l.id} に問題なし`);
    }
  }
});

test('ページ: ID形式・小項目数との整合・全Oxが1ページに属する', () => {
  const dir = new URL('../chapters/', import.meta.url);
  const files = readdirSync(dir).filter((f) => /^\d\d_.*\.md$/.test(f) && !f.startsWith('00_'));
  for (const c of data.chapters) {
    // md から独立に「#### の数（### 1〜3 内）＋ #### の無い ### 2,3」を数える
    const f = files.find((x) => x.startsWith(String(c.no).padStart(2, '0')));
    let n = -1, expect = 0; const heads = {};
    for (const l of readFileSync(new URL(f, dir), 'utf8').split('\n')) {
      const b = l.match(/^### (\d+)\./);
      if (b) { n = +b[1]; heads[n] = 0; } else if (/^#### /.test(l) && n >= 1 && n <= 3) { expect++; heads[n]++; }
    }
    expect += [2, 3].filter((k) => k in heads && heads[k] === 0).length;
    const pages = c.lessons.flatMap((l) => l.pages);
    assert.equal(pages.filter((p) => !p.cont && !p.extra).length, expect, `第${c.no}章 ページ数`);
    for (const l of c.lessons) {
      l.pages.forEach((p, i) => assert.equal(p.id, `${l.id}-p${String(i + 1).padStart(2, '0')}`));
    }
    const owned = pages.flatMap((p) => p.oxIds);
    assert.equal(new Set(owned).size, owned.length, '確認クイズの重複参照なし');
    assert.deepEqual([...owned].sort(), c.ox.map((q) => q.id).sort(), `第${c.no}章 Oxはちょうど1ページに属する`);
    for (const q of c.ox) {
      const l = c.lessons.find((x) => x.id === q.lesson);
      assert.ok(l.pages.some((p) => p.oxIds.includes(q.id)), `${q.id} は自レッスン内のページ`);
    }
  }
});

test('ページの文字量は上限付近に収まる', () => {
  const lens = data.chapters.flatMap((c) => c.lessons.flatMap((l) => l.pages.map((p) => plainLen(p.html))));
  assert.ok(Math.max(...lens) <= 2000);
});

test('既存のID（レッスン・ページ・問題）は変わらない', () => {
  const base = JSON.parse(readFileSync(new URL('./fixtures/baseline-ids.json', import.meta.url), 'utf8'));
  const lessons = new Map(data.chapters.flatMap((c) => c.lessons.map((l) => [l.id, l.title])));
  const pages = new Map(data.chapters.flatMap((c) => c.lessons.flatMap((l) => l.pages.map((p) => [p.id, p.title]))));
  for (const [id, title] of Object.entries(base.lessons)) assert.equal(lessons.get(id), title, id);
  assert.equal(lessons.size, Object.keys(base.lessons).length);
  for (const [id, title] of Object.entries(base.pages)) assert.equal(pages.get(id), title, id);
  const ox = new Set(data.chapters.flatMap((c) => c.ox.map((q) => q.id)));
  for (const id of base.ox) assert.ok(ox.has(id), id);
  const mc = new Map(data.chapters.flatMap((c) => c.mc.map((q) => [q.id, q])));
  for (const id of Object.keys(base.mc)) assert.ok(mc.has(id), id);
});

test('問題ID・ページIDの重複なし', () => {
  const ids = data.chapters.flatMap((c) => [...c.ox, ...c.mc, ...c.lessons.flatMap((l) => l.pages)].map((x) => x.id));
  const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
  assert.deepEqual(dup, []);
});

test('五肢: 選択肢5つ、答えは整数か昇順2要素の整数配列', () => {
  for (const q of data.chapters.flatMap((c) => c.mc)) {
    assert.equal(q.choices.length, 5, q.id);
    const a = [].concat(q.answer);
    assert.ok(a.every((n) => Number.isInteger(n) && n >= 1 && n <= 5), q.id);
    if (Array.isArray(q.answer)) {
      assert.equal(q.answer.length, 2, q.id);
      assert.ok(q.answer[0] < q.answer[1], q.id);
      assert.match(q.stem, /2つ/, q.id);
    } else assert.doesNotMatch(q.stem, /2つ(選|マーク)/, q.id);
  }
});

test('分野: 全問に分野があり、総仕上げの配分より多い問題がある', async () => {
  const { createRequire } = await import('node:module');
  const L = createRequire(import.meta.url)('../docs/logic.js');
  const keys = new Set(L.BLUEPRINT.map((f) => f.key));
  const ox = data.chapters.flatMap((c) => c.ox), mc = data.chapters.flatMap((c) => c.mc);
  for (const q of [...ox, ...mc]) assert.ok(keys.has(q.field), `${q.id} ${q.field}`);
  for (const f of L.BLUEPRINT) {
    const have = {
      ox: ox.filter((q) => q.field === f.key).length,
      multi: mc.filter((q) => q.field === f.key && L.isMulti(q)).length,
      single: mc.filter((q) => q.field === f.key && !L.isMulti(q)).length,
    };
    for (const k of ['ox', 'multi', 'single']) {
      // 毎回同じ問題にならないよう、出題数の2倍以上を用意する
      assert.ok(have[k] >= f[k] * 2, `${f.key} ${k}: ${have[k]} < ${f[k] * 2}`);
    }
  }
});

test('docs/data.js は chapters/ から生成した内容と一致する', () => {
  const cur = readFileSync(new URL('../docs/data.js', import.meta.url), 'utf8');
  assert.ok(cur === 'window.DATA = ' + JSON.stringify(data) + ';\n', 'node tools/build.mjs で再生成してください');
});
