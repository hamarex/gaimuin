(function (root) {
  'use strict';

  var KEY = 'gaimuin.progress.v1';
  var OX_N = 70, MC_SINGLE_N = 15, MC_MULTI_N = 15, OX_PT = 2, MC_PT = 10, MULTI_HIT_PT = 5, PASS_PT = 308;
  var EXAM_MINUTES = 160;

  // 総仕上げの分野配分（模擬試験の構成）。ox=○×、multi=五肢で2つ選ぶ、single=五肢で1つ選ぶ
  var BLUEPRINT = [
    { key: 'fiea', label: '金融商品取引法', ox: 6, multi: 2, single: 0 },
    { key: 'kanyu', label: '勧誘・販売に関係する法律', ox: 3, multi: 0, single: 0 },
    { key: 'kyokai', label: '協会定款・諸規則', ox: 7, multi: 3, single: 0 },
    { key: 'torihiki', label: '取引所定款・諸規則', ox: 6, multi: 0, single: 0 },
    { key: 'kabu', label: '株式業務', ox: 6, multi: 1, single: 3 },
    { key: 'saiken', label: '債券業務', ox: 5, multi: 0, single: 3 },
    { key: 'toshin', label: '投資信託・投資法人', ox: 7, multi: 0, single: 2 },
    { key: 'fuzui', label: '付随業務', ox: 0, multi: 1, single: 0 },
    { key: 'kaisha', label: '株式会社法', ox: 5, multi: 1, single: 0 },
    { key: 'keizai', label: '経済・金融・財政の常識', ox: 0, multi: 2, single: 0 },
    { key: 'zaimu', label: '財務諸表と企業分析', ox: 5, multi: 0, single: 1 },
    { key: 'zeisei', label: '証券税制', ox: 6, multi: 0, single: 1 },
    { key: 'kiso', label: '証券市場の基礎知識', ox: 1, multi: 0, single: 1 },
    { key: 'sales', label: 'セールス業務', ox: 5, multi: 0, single: 0 },
    { key: 'deriv', label: 'デリバティブ取引', ox: 8, multi: 5, single: 4 }
  ];

  // answer が配列の五肢選択は「2つ選ぶ」形式
  function isMulti(q) { return Array.isArray(q.answer); }

  function result(points, max) { return { correct: points === max, points: points, max: max }; }

  function gradeOx(q, ans) { return result(ans === q.answer ? OX_PT : 0, OX_PT); }

  // 2つ選ぶ形式は正しい肢1つにつき5点。3つ以上の選択や重複は0点
  function gradeMc(q, ans) {
    if (!isMulti(q)) return result(ans === q.answer ? MC_PT : 0, MC_PT);
    var ok = Array.isArray(ans) && ans.length <= q.answer.length &&
      ans.every(function (v, i) { return ans.indexOf(v) === i; });
    var hits = ok ? ans.filter(function (v) { return q.answer.indexOf(v) >= 0; }).length : 0;
    return result(hits * MULTI_HIT_PT, MC_PT);
  }

  function grade(q, ans) { return typeof q.answer === 'boolean' ? gradeOx(q, ans) : gradeMc(q, ans); }

  // 2つ選ぶ形式の選択操作。選択済みなら解除、2つ選んでいれば追加しない
  function togglePick(cur, v) {
    var a = Array.isArray(cur) ? cur.slice() : [];
    var i = a.indexOf(v);
    if (i >= 0) a.splice(i, 1);
    else if (a.length < 2) a.push(v);
    return a.sort(function (x, y) { return x - y; });
  }

  function formatAnswer(q, ans) {
    if (ans === undefined || ans === null || (Array.isArray(ans) && !ans.length)) return '未回答';
    if (typeof q.answer === 'boolean') return ans ? '○' : '×';
    return [].concat(ans).map(function (v) { return v + '番'; }).join('・');
  }

  function chapterTestRate(points, max) { return max ? points / max : 0; }

  function emptyProgress() {
    return {
      version: 1,
      position: null,
      lessonsDone: [],
      quizResults: {},
      wrongLog: [],
      chapterTest: {},
      reports: [],
      settings: { passRate: 0.7, unlockAll: false }
    };
  }

  function isObj(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }
  function isStrArr(x) { return Array.isArray(x) && x.every(function (s) { return typeof s === 'string'; }); }
  function isNum(x) { return typeof x === 'number' && isFinite(x); }

  // 不正なら理由の文字列、正しければ null
  function validate(p) {
    if (!isObj(p)) return '進捗ファイルの形式が正しくありません';
    if (p.version !== 1) return '対応していないバージョンです';
    if (p.position !== null && !(isObj(p.position) && isNum(p.position.ch) && typeof p.position.lessonId === 'string' &&
      (p.position.page === undefined || (typeof p.position.page === 'number' && isFinite(p.position.page) && p.position.page >= 0 && Math.floor(p.position.page) === p.position.page)))) return 'position が不正です';
    if (!isStrArr(p.lessonsDone)) return 'lessonsDone が不正です';
    if (!isObj(p.quizResults) || !Object.keys(p.quizResults).every(function (k) {
      var r = p.quizResults[k]; return isObj(r) && typeof r.correct === 'boolean' && isNum(r.ts);
    })) return 'quizResults が不正です';
    if (!isStrArr(p.wrongLog)) return 'wrongLog が不正です';
    if (!isObj(p.chapterTest) || !Object.keys(p.chapterTest).every(function (k) {
      var r = p.chapterTest[k]; return isObj(r) && isNum(r.score) && typeof r.passed === 'boolean';
    })) return 'chapterTest が不正です';
    if (!Array.isArray(p.reports) || !p.reports.every(function (r) {
      return isObj(r) && typeof r.id === 'string' && typeof r.memo === 'string';
    })) return 'reports が不正です';
    if (!isObj(p.settings) || !isNum(p.settings.passRate) || typeof p.settings.unlockAll !== 'boolean') return 'settings が不正です';
    return null;
  }

  function loadProgress(storage) {
    var raw;
    try { raw = storage.getItem(KEY); } catch (e) { return { progress: emptyProgress(), ok: false }; }
    if (raw === null || raw === undefined) return { progress: emptyProgress(), ok: true };
    try {
      var p = JSON.parse(raw);
      if (validate(p) === null) return { progress: p, ok: true };
    } catch (e) { /* 壊れたJSON */ }
    return { progress: emptyProgress(), ok: false };
  }

  function saveProgress(storage, p) {
    try { storage.setItem(KEY, JSON.stringify(p)); return true; } catch (e) { return false; }
  }

  function importProgress(json, current) {
    var p;
    try { p = JSON.parse(json); } catch (e) { return { progress: current, error: 'JSONとして読めませんでした' }; }
    var err = validate(p);
    if (err) return { progress: current, error: err };
    return { progress: p, error: null };
  }

  function isChapterUnlocked(p, no) {
    if (no <= 1 || p.settings.unlockAll) return true;
    var t = p.chapterTest[no - 1];
    return !!(t && t.passed);
  }

  function examUnlocked(p, data) {
    if (p.settings.unlockAll) return true;
    return data.chapters.every(function (c) { var t = p.chapterTest[c.no]; return !!(t && t.passed); });
  }

  // 章ごとの問題数に比例した配分（最大剰余法、各章の問題数が上限）
  function allocate(sizes, n) {
    var total = sizes.reduce(function (a, b) { return a + b; }, 0);
    n = Math.min(n, total);
    var alloc = sizes.map(function (s) { return total ? Math.min(s, Math.floor(s * n / total)) : 0; });
    var left = n - alloc.reduce(function (a, b) { return a + b; }, 0);
    var order = sizes.map(function (s, i) { return i; }).sort(function (a, b) {
      return (sizes[b] * n / total - alloc[b]) - (sizes[a] * n / total - alloc[a]);
    });
    while (left > 0) {
      var moved = false;
      for (var k = 0; k < order.length && left > 0; k++) {
        var i = order[k];
        if (alloc[i] < sizes[i]) { alloc[i]++; left--; moved = true; }
      }
      if (!moved) break;
    }
    return alloc;
  }

  function sample(arr, k, rng) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a.slice(0, k);
  }

  // 分野配分どおりに選ぶ。分野の問題が足りない分は、同じ形式の残りから章の問題数に比例して補う
  function pickType(data, type, filter, quotaKey, total, rng) {
    var used = {}, out = [];
    var all = data.chapters.map(function (c) { return c[type].filter(filter); });
    BLUEPRINT.forEach(function (f) {
      var pool = [].concat.apply([], all).filter(function (q) { return q.field === f.key; });
      sample(pool, f[quotaKey], rng).forEach(function (q) { used[q.id] = f.key; out.push(q); });
    });
    var rest = all.map(function (qs) { return qs.filter(function (q) { return !used[q.id]; }); });
    var alloc = allocate(rest.map(function (qs) { return qs.length; }), total - out.length);
    rest.forEach(function (qs, i) { out = out.concat(sample(qs, alloc[i], rng)); });
    return out;
  }

  function fieldOrder(q) {
    for (var i = 0; i < BLUEPRINT.length; i++) if (BLUEPRINT[i].key === q.field) return i;
    return BLUEPRINT.length;
  }

  // 分野順に並べる（分野内は rng の順）
  function byFieldOrder(qs, rng) {
    return sample(qs, qs.length, rng).map(function (q, i) { return { q: q, i: i }; })
      .sort(function (a, b) { return fieldOrder(a.q) - fieldOrder(b.q) || a.i - b.i; })
      .map(function (x) { return x.q; });
  }

  function any() { return true; }
  function notMulti(q) { return !isMulti(q); }

  function buildExam(data, rng) {
    rng = rng || Math.random;
    var ox = pickType(data, 'ox', any, 'ox', OX_N, rng);
    var multi = pickType(data, 'mc', isMulti, 'multi', MC_MULTI_N, rng);
    var single = pickType(data, 'mc', notMulti, 'single', MC_SINGLE_N + MC_MULTI_N - multi.length, rng);
    var mc = multi.concat(single);
    // 問題数が少ないデータでは、2つ選ぶ形式の残りで五肢30問を補う
    if (mc.length < MC_SINGLE_N + MC_MULTI_N) {
      var ids = {};
      mc.forEach(function (q) { ids[q.id] = true; });
      var extra = [].concat.apply([], data.chapters.map(function (c) { return c.mc; })).filter(function (q) { return !ids[q.id]; });
      mc = mc.concat(sample(extra, MC_SINGLE_N + MC_MULTI_N - mc.length, rng));
    }
    return { ox: byFieldOrder(ox, rng), mc: byFieldOrder(mc, rng) };
  }

  function chapterOf(id) {
    var m = /^c(\d+)-/.exec(id);
    return m ? parseInt(m[1], 10) : 0;
  }

  // answers: { [問題ID]: boolean(○×) | number(1つ選ぶ) | number[](2つ選ぶ) }。キーが無い問題は未回答で0点。
  function scoreExam(exam, answers) {
    answers = answers || {};
    var points = 0, byChapter = {}, byField = {};
    function add(map, key, g) {
      var b = map[key] || (map[key] = { correct: 0, total: 0, points: 0, max: 0 });
      b.total++; b.max += g.max; b.points += g.points;
      if (g.correct) b.correct++;
    }
    exam.ox.concat(exam.mc).forEach(function (q) {
      var has = Object.prototype.hasOwnProperty.call(answers, q.id) && answers[q.id] !== null && answers[q.id] !== undefined;
      var g = grade(q, has ? answers[q.id] : undefined);
      points += g.points;
      add(byChapter, chapterOf(q.id), g);
      if (q.field) add(byField, q.field, g);
    });
    return { points: points, max: 440, pass: points >= PASS_PT, byChapter: byChapter, byField: byField };
  }

  var api = {
    STORAGE_KEY: KEY,
    gradeOx: gradeOx, gradeMc: gradeMc, grade: grade, isMulti: isMulti, togglePick: togglePick, formatAnswer: formatAnswer,
    chapterTestRate: chapterTestRate, BLUEPRINT: BLUEPRINT, EXAM_MINUTES: EXAM_MINUTES,
    emptyProgress: emptyProgress, loadProgress: loadProgress, saveProgress: saveProgress, importProgress: importProgress,
    isChapterUnlocked: isChapterUnlocked, examUnlocked: examUnlocked,
    buildExam: buildExam, scoreExam: scoreExam
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Logic = api;
})(typeof window !== 'undefined' ? window : globalThis);
