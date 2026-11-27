// 簡易DOMで docs/index.html のスクリプトを動かし、五肢「2つ選ぶ」の操作と総仕上げを確認する
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (f) => readFileSync(new URL('../docs/' + f, import.meta.url), 'utf8');

function boot() {
  let handler, tick = null, now = 1_000_000;
  const root = { innerHTML: '', addEventListener: (_, h) => (handler = h) };
  const mem = {};
  const progress = { version: 1, position: null, lessonsDone: [], quizResults: {}, wrongLog: [], chapterTest: {}, reports: [], settings: { passRate: 0.7, unlockAll: true } };
  mem['gaimuin.progress.v1'] = JSON.stringify(progress);
  const ctx = {
    document: { getElementById: (id) => (id === 'app' ? root : id === 'timer' ? {} : null) },
    setInterval: (f) => { tick = f; return 1; }, clearInterval: () => { tick = null; },
    Date: class extends Date { static now() { return now; } },
  };
  ctx.window = ctx;
  ctx.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
  ctx.scrollTo = () => {};
  ctx.scrollY = 0;
  vm.createContext(ctx);
  vm.runInContext(read('data.js'), ctx);
  vm.runInContext(read('logic.js'), ctx);
  vm.runInContext(read('index.html').match(/<script>\n([\s\S]*?)<\/script>/)[1], ctx);
  const click = (dataset) => handler({ target: { dataset, parentNode: root } });
  const questions = new Map(ctx.DATA.chapters.flatMap((c) => c.mc.map((q) => [q.id, q])));
  return {
    ctx, root, click, questions,
    html: () => root.innerHTML,
    saved: () => JSON.parse(mem['gaimuin.progress.v1']),
    advance: (ms) => { now += ms; tick?.(); },
  };
}
const selected = (html) => [...html.matchAll(/class="choice sel"[^>]*data-v="(\d)"/g)].map((m) => +m[1]);

test('章末テスト: 2つ選ぶ問題は2つ選んで「回答する」で採点し、部分点が入る', () => {
  const app = boot();
  app.click({ act: 'chapter-test', ch: '6' });
  const chapter = app.ctx.DATA.chapters.find((c) => c.no === 6);
  let points = 0, sawMulti = 0;
  for (const q of chapter.mc) {
    if (Array.isArray(q.answer)) {
      sawMulti++;
      const wrong = [1, 2, 3, 4, 5].filter((n) => !q.answer.includes(n));
      assert.match(app.html(), /2つ選択/);
      assert.match(app.html(), /data-act="run-confirm" disabled/);
      app.click({ act: 'pick', v: String(q.answer[0]) });
      app.click({ act: 'pick', v: String(wrong[1]) });
      app.click({ act: 'pick', v: String(wrong[1]) }); // 解除
      assert.deepEqual(selected(app.html()), [q.answer[0]]);
      app.click({ act: 'run-confirm' }); // 1つだけでは回答できない
      assert.doesNotMatch(app.html(), /data-act="run-next"/);
      app.click({ act: 'pick', v: String(wrong[0]) });
      app.click({ act: 'pick', v: String(wrong[1]) }); // 3つ目は追加されない
      assert.equal(selected(app.html()).length, 2);
      app.click({ act: 'run-confirm' });
      assert.match(app.html(), /部分正解（5\/10点）/);
      assert.equal(app.saved().quizResults[q.id].correct, false);
      assert.ok(app.saved().wrongLog.includes(q.id));
      points += 5;
    } else {
      app.click({ act: 'pick', v: String(q.answer) });
      points += 10;
    }
    app.click({ act: 'run-next' });
  }
  assert.ok(sawMulti > 0);
  assert.match(app.html(), new RegExp(`得点 ${points} / ${chapter.mc.length * 10}点`));
  assert.equal(app.saved().chapterTest[6].score, points / (chapter.mc.length * 10));

  // 復習: 両方正解すると一覧から外れる
  const before = app.saved().wrongLog.length;
  app.click({ act: 'review' });
  const q = app.questions.get(app.saved().wrongLog[0]);
  for (const a of q.answer) app.click({ act: 'pick', v: String(a) });
  app.click({ act: 'run-confirm' });
  assert.equal(app.saved().wrongLog.length, before - 1);
});

function startExam() {
  const app = boot();
  app.click({ act: 'exam' });
  const ids = [...new Set([...app.html().matchAll(/data-id="(c\d\d-(?:ox|mc)-\d+)"/g)].map((m) => m[1]))];
  const all = new Map(app.ctx.DATA.chapters.flatMap((c) => [...c.ox, ...c.mc].map((q) => [q.id, q])));
  return { app, qs: ids.map((id) => all.get(id)) };
}

test('総仕上げ: 100問の構成・制限時間の表示・全問正解で440点', () => {
  const { app, qs } = startExam();
  assert.equal(qs.length, 100);
  assert.equal(qs.filter((q) => Array.isArray(q.answer)).length, 15);
  assert.match(app.html(), /制限時間は2時間40分/);
  assert.doesNotMatch(app.html(), /制限時間は未確認/);
  assert.match(app.html(), /残り時間 <b id="timer">2時間40分00秒/);
  for (const q of qs) for (const a of [].concat(q.answer)) app.click({ act: 'exam-pick', id: q.id, v: String(a) });
  assert.match(app.html(), /回答済み 100 \/ 100/);
  app.click({ act: 'exam-submit' });
  assert.match(app.html(), /440 \/ 440点/);
  assert.match(app.html(), /分野別成績/);
});

test('総仕上げ: 2つ選ぶは1つだけだと未完了扱いで5点、制限時間で自動採点', () => {
  const { app, qs } = startExam();
  const q = qs.find((x) => Array.isArray(x.answer));
  app.click({ act: 'exam-pick', id: q.id, v: String(q.answer[1]) });
  assert.match(app.html(), /回答済み 0 \/ 100/);
  app.advance(160 * 60 * 1000 - 1000);
  assert.doesNotMatch(app.html(), /総仕上げ 結果/);
  app.advance(1000);
  assert.match(app.html(), /総仕上げ 結果/);
  assert.match(app.html(), /自動で採点しました/);
  assert.match(app.html(), /5 \/ 440点/);
});
