// 簡易DOMで目次（任意のページへ直接移動、閲覧のみ）を確認する
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (f) => readFileSync(new URL('../docs/' + f, import.meta.url), 'utf8');

function boot(over = {}) {
  let handler;
  const root = { innerHTML: '', addEventListener: (_, h) => (handler = h) };
  const progress = { version: 1, position: null, lessonsDone: [], quizResults: {}, wrongLog: [], chapterTest: {}, reports: [], settings: { passRate: 0.7, unlockAll: false }, ...over };
  const mem = { 'gaimuin.progress.v1': JSON.stringify(progress) };
  const ctx = { document: { getElementById: (id) => (id === 'app' ? root : null) }, setInterval: () => 1, clearInterval: () => {} };
  ctx.window = ctx;
  ctx.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
  ctx.scrollTo = () => {};
  ctx.scrollY = 0;
  vm.createContext(ctx);
  vm.runInContext(read('data.js'), ctx);
  vm.runInContext(read('logic.js'), ctx);
  vm.runInContext(read('index.html').match(/<script>\n([\s\S]*?)<\/script>/)[1], ctx);
  return {
    ctx,
    html: () => root.innerHTML,
    click: (dataset) => handler({ target: { dataset, parentNode: root } }),
    saved: () => JSON.parse(mem['gaimuin.progress.v1']),
  };
}
const progressOf = (app) => { const { position, lessonsDone, chapterTest } = app.saved(); return { position, lessonsDone, chapterTest }; };
const where = (l, i) => `${l.title} ・ ページ ${i + 1}/${l.pages.length}`;
// 現在ページの確認クイズがあれば最後まで解く
function passQuiz(app, page) {
  if (!page.oxIds.length) return false;
  app.click({ act: 'page-quiz' });
  for (let i = 0; i < page.oxIds.length; i++) {
    app.click({ act: 'pick', v: 'true' });
    app.click({ act: 'quiz-next' });
  }
  return true;
}

test('目次: 全レッスンと全ページが並び、ロック中の章は開けない', () => {
  const app = boot();
  assert.match(app.html(), /data-act="toc">目次</);
  app.click({ act: 'toc' });
  const [first, second] = app.ctx.DATA.chapters;
  const count = (re) => [...app.html().matchAll(re)].length;
  assert.equal(count(/<details/g), first.lessons.length);
  assert.equal(count(/data-act="toc-page"/g), first.lessons.reduce((n, l) => n + l.pages.length, 0));
  assert.equal(count(/<details open/g), 0);
  assert.match(app.html(), new RegExp(`${first.lessons[0].pages.length}ページ`));
  assert.match(app.html(), /前の章の章末テストに合格すると開きます/);
  const before = app.html();
  app.click({ act: 'toc-page', id: second.lessons[0].id, page: '0' });
  assert.equal(app.html(), before);

  const all = boot({ settings: { passRate: 0.7, unlockAll: true }, lessonsDone: [first.lessons[0].id] });
  all.click({ act: 'toc' });
  assert.equal([...all.html().matchAll(/data-act="toc-page"/g)].length,
    all.ctx.DATA.chapters.flatMap((c) => c.lessons.flatMap((l) => l.pages)).length);
  assert.equal([...all.html().matchAll(/<span class="tag done">完了/g)].length, 1);
});

test('目次: ページへ直行し、閲覧では保存位置もレッスン完了も変わらない', () => {
  const probe = boot();
  const chapter = probe.ctx.DATA.chapters[0];
  const lesson = chapter.lessons.find((l) => l.pages.length > 1 && l.pages.some((p) => p.oxIds.length));
  const position = { ch: 1, lessonId: chapter.lessons[0].id, page: 0 };
  const app = boot({ position });
  app.click({ act: 'home' });
  const before = progressOf(app);

  app.click({ act: 'toc' });
  app.click({ act: 'toc-page', id: lesson.id, page: '1' });
  assert.ok(app.html().includes(where(lesson, 1)));
  assert.match(app.html(), /目次から閲覧中/);
  assert.match(app.html(), />ホームへ<\/button>/);
  assert.deepEqual(progressOf(app), before);

  app.click({ act: 'page-prev' });
  assert.ok(app.html().includes(where(lesson, 0)));
  assert.match(app.html(), /目次から閲覧中/);

  app.click({ act: 'toc' });
  assert.match(app.html(), new RegExp(`<details open><summary>`));
  assert.equal([...app.html().matchAll(/<details open/g)].length, 1);

  // 最後のページまで進むと「目次へ戻る」。区切り画面は出ず、クイズの回答だけが記録される
  app.click({ act: 'toc-page', id: lesson.id, page: '0' });
  for (let i = 0; i < lesson.pages.length; i++) {
    assert.ok(app.html().includes(where(lesson, i)));
    assert.match(app.html(), /目次から閲覧中/);
    if (i + 1 === lesson.pages.length && !lesson.pages[i].oxIds.length) assert.match(app.html(), />目次へ戻る</);
    if (!passQuiz(app, lesson.pages[i])) app.click({ act: 'page-next' });
    assert.deepEqual(progressOf(app), before);
  }
  assert.match(app.html(), /<h1>目次<\/h1>/);
  assert.match(app.html(), /<details open/);
  assert.ok(Object.keys(app.saved().quizResults).length > 0);
});

test('目次を使った後も、通常学習は位置の保存とレッスン完了が従来どおり', () => {
  const app = boot();
  const lesson = app.ctx.DATA.chapters[0].lessons[0];
  app.click({ act: 'toc' });
  app.click({ act: 'toc-page', id: lesson.id, page: '0' });
  app.click({ act: 'home' });
  assert.equal(app.saved().position, null);

  app.click({ act: 'continue' });
  assert.doesNotMatch(app.html(), /目次から閲覧中/);
  assert.match(app.html(), /ホームへ（位置は保存済み）/);
  assert.match(app.html(), /data-act="toc">目次へ</);
  assert.deepEqual(app.saved().position, { ch: 1, lessonId: lesson.id, page: 0 });
  for (let i = 0; i < lesson.pages.length; i++) {
    if (!passQuiz(app, lesson.pages[i])) app.click({ act: 'page-next' });
    if (app.html().includes('data-act="break-go"')) app.click({ act: 'break-go' });
  }
  assert.deepEqual(app.saved().lessonsDone, [lesson.id]);
  assert.notEqual(app.saved().position.lessonId, lesson.id);
});
