// 問題の分野（模擬試験の分野区分）を決める。キーは docs/logic.js の BLUEPRINT と対応する。
// 優先順位: 1) 問題文・追補ブロックの <!-- field: x --> タグ  2) 下の個別指定  3) 章の既定値

const CHAPTER_DEFAULT = { 2: 'fiea', 3: 'kanyu', 5: 'kaisha', 6: 'kabu', 7: 'saiken', 8: 'toshin', 10: 'deriv' };

// 1つの章に複数の分野がある第1・4・9章は、○×をページで、五肢を問題IDで振り分ける
const pages = (lesson, from, to = from) => Array.from({ length: to - from + 1 }, (_, i) => `${lesson}-p${String(from + i).padStart(2, '0')}`);
const mcs = (ch, ...nos) => nos.map((n) => `${ch}-mc-${String(n).padStart(2, '0')}`);

const GROUPS = [
  ['kiso', [...pages('c01-l01', 1, 13), ...pages('c01-l04', 5), ...mcs('c01', 1)]],
  ['keizai', [...pages('c01-l01', 14, 22), ...pages('c01-l02', 1, 21), ...pages('c01-l03', 1, 4), ...pages('c01-l04', 1, 4), ...pages('c01-l04', 6), ...mcs('c01', 2, 3, 4, 5, 6, 7, 8)]],
  ['kyokai', [...pages('c04-l01', 1, 24), ...pages('c04-l02', 1, 7), ...pages('c04-l03', 1), ...pages('c04-l03', 3, 4), ...pages('c04-l03', 7), ...pages('c04-l04', 4, 6), ...mcs('c04', 1, 2, 3, 4)]],
  ['torihiki', [...pages('c04-l02', 8, 27), ...pages('c04-l03', 2), ...pages('c04-l03', 5, 6), ...pages('c04-l04', 1, 3), ...mcs('c04', 5, 6, 7, 8)]],
  ['zaimu', [...pages('c09-l01', 1, 19), ...pages('c09-l04', 1), ...pages('c09-l05', 1), ...mcs('c09', 1, 4, 6, 7, 8)]],
  ['zeisei', [...pages('c09-l01', 20), ...pages('c09-l02', 1, 20), ...pages('c09-l03', 1, 3), ...pages('c09-l04', 2), ...pages('c09-l05', 2, 5), ...mcs('c09', 2, 3, 5, 9, 10)]],
  ['fuzui', pages('c09-l03', 4, 7)],
  ['sales', [...pages('c09-l03', 8, 9), ...pages('c09-l04', 3)]],
];

const BY_ID = new Map(GROUPS.flatMap(([field, ids]) => ids.map((id) => [id, field])));

export function assignFields(chapter, errors = []) {
  const pageOf = new Map(chapter.lessons.flatMap((l) => l.pages.flatMap((p) => p.oxIds.map((id) => [id, p.id]))));
  for (const q of [...chapter.ox, ...chapter.mc]) {
    q.field ??= BY_ID.get(pageOf.get(q.id) ?? q.id) ?? CHAPTER_DEFAULT[chapter.no] ?? null;
    if (!q.field) errors.push(`第${chapter.no}章 ${q.id}: 分野が決まりません`);
  }
}
