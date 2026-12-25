/* ============================================================
 * コース: 数学I 学年末(第4章 図形と計量:三角比・正弦定理・余弦定理・三角形の面積・図形の計量)
 * 書き方の説明は docs/course-format.md。型の一覧は先生の承認ずみ(2026-11-30)。
 * 学年末考査は 昨年度と同じ型で 数値だけ変わる見込み。昨年度の考査の数値(NG_…)は 出さない。
 * 数は 答えから逆算して作る(角は 有名角、辺は 答えが 整数か 簡単な √ になる組)。
 * 答え(answers)は 有理化した形で 書く(テストが 調べる)。生徒は 1/√2 でも √2/2 でも 正解(2026-12-24 先生の決定)。
 * 表示は show():tan 30° は 1/√3 だけ、ほかは「1/√2(= √2/2)」と ならべる。計算の 途中は one() で 1/√2 だけ。
 * 塔までは 暗算、神殿と 城は 計算用紙を 使う(2026-12-24 先生の指示。④の 上の 説明)。
 * 魔王の第2形態は 授業プリントの 正四面体・四面体(ワーク例題7・演習問題7)。昨年度の大問17(直方体・体積を2通り)は 隠しダンジョン(先生の指示)。
 * ============================================================ */
(function () {
'use strict';
const M = (typeof MathRPG !== 'undefined') ? MathRPG : require('../engine.js');
const U = M.util, G = M.geo, RAD = Math.PI / 180;
const TX = String.raw;          // 公式カードの 文面(KaTeX の 書き方。\ を そのまま 書ける)

/* ---------- 小さな道具 ---------- */
function pickUntil(make, ok, fallback) { for (let i = 0; i < 200; i++) { const v = make(); if (ok(v)) return v; } return fallback; }
function N(x) { return String(x); }
function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { const t = a % b; a = b; b = t; } return a; }
function close(a, b) { return Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)); }
/* 数 p√r/q(約分し、√ の中の 平方因数を 外す) */
function V(p, q, r) {
  q = q === undefined ? 1 : q; r = r === undefined ? 1 : r;
  let k = 1; for (let i = 2; i * i <= r; i++) while (r % (i * i) === 0) { r /= i * i; k *= i; }
  p *= k; if (q < 0) { p = -p; q = -q; } if (!p) return { p: 0, q: 1, r: 1 };
  const g = gcd(p, q); return { p: p / g, q: q / g, r: r };
}
function mul(x, y) { return V(x.p * y.p, x.q * y.q, x.r * y.r); }
function inv(x) { return V(x.q * Math.sign(x.p), Math.abs(x.p) * x.r, x.r); }
function div(x, y) { return mul(x, inv(y)); }
function addQ(x, y) { if (x.r !== 1 || y.r !== 1) throw new Error('addQ は 有理数どうし'); return V(x.p * y.q + y.p * x.q, x.q * y.q); }       // 有理数どうしの和
function sqrtQ(x) { return V(1, x.q, x.p * x.q); }                         // 有理数の平方根
function neg(x) { return V(-x.p, x.q, x.r); }
function sq(x) { return mul(x, x); }
function S(x) { if (!x.p) return '0'; const a = Math.abs(x.p); return (x.p < 0 ? '-' : '') + (x.r > 1 ? (a === 1 ? '' : a) + '√' + x.r : N(a)) + (x.q > 1 ? '/' + x.q : ''); }
function P(s) {
  s = String(s); if (s.indexOf('/') >= 0) { const t = s.split('/'); return div(P(t[0]), P(t[1])); }
  const n = s[0] === '-', t = n ? s.slice(1) : s, m = /^(\d*)√(\d+)$/.exec(t), v = m ? V(+(m[1] || 1), 1, +m[2]) : V(+t);
  return n ? neg(v) : v;
}
function num(x) { return x.p * Math.sqrt(x.r) / x.q; }
function mk(x) { return U.am(typeof x === 'string' ? x : S(x)); }        // 表示用のマークアップ
/* 有理化が いる 値の 表示(2026-12-24 先生の決定)。one: 1/√2 だけ(計算の 途中)、show: 1/√2(= √2/2)。tan の √3/3 は 1/√3 だけ(f に 'tan')。
   shows: 答えの 表示(問題の answerShow)。計算に 分母の √ が 出ない 値(bisect・tt-vol・hx-incircle など)は 今までどおり mk */
function unrat(x) { const g = x.r > 1 ? gcd(x.r, x.q) : 1, a = Math.abs(x.p), k = x.q / g, m = x.r / g; return g === 1 ? null : (x.p < 0 ? '-' : '') + '{' + (m > 1 ? (a === 1 ? '' : a) + '√' + m : a) + '/' + (k > 1 ? k : '') + '√' + g + '}'; }
function one(x) { x = typeof x === 'string' ? P(x) : x; return unrat(x) || mk(x); }
function show(x, f) { x = typeof x === 'string' ? P(x) : x; const u = unrat(x); return !u ? mk(x) : f === 'tan' && Math.abs(x.p) === 1 && x.q === 3 && x.r === 3 ? u : u + '(= ' + mk(x) + ')'; }
function shows(ans, fs) { return ans.map(function (a, i) { return show(a, fs && fs[i]); }); }
function sqv(x) { const u = unrat(x); return u ? '(' + u + ')^2' : sqm(S(x)); }               // 2乗の表示(途中なので one と 同じ形)
function sqm(s) { return /[√\/-]/.test(s) ? '(' + mk(s) + ')^2' : s + '^2'; }   // 2乗の表示
/* 半円上の点(授業の図と同じ取り方):角 → [半径, x, y] */
const PT = { 0: ['1', '1', '0'], 30: ['2', '√3', '1'], 45: ['√2', '1', '1'], 60: ['2', '1', '√3'], 90: ['1', '0', '1'], 120: ['2', '-1', '√3'], 135: ['√2', '-1', '1'], 150: ['2', '-√3', '1'], 180: ['1', '-1', '0'] };
function tri(f, d) { const p = PT[d].map(P); return f === 'sin' ? div(p[2], p[0]) : f === 'cos' ? div(p[1], p[0]) : div(p[2], p[1]); }
const FAM = [30, 45, 60, 120, 135, 150];
const RTL = { 30: '30°、60°、90° の 直角三角形の 辺の比は 1 : 2 : √3', 45: '45°、45°、90° の 直角三角形の 辺の比は 1 : 1 : √2' }; RTL[60] = RTL[30];
/* 三角比の表の値(小数第5位を 四捨五入) */
function tab(f, d) { return (Math.round(Math[f](d * RAD) * 1e4) / 1e4).toFixed(4); }
function tabRows(d, n) { let s = d - 1 - (d % 2); s = Math.max(1, Math.min(90 - n, s)); const r = []; for (let k = 0; k < n; k++) r.push(s + k); return r; }
function tabFig(rows) { return { type: 'table', head: ['θ', 'sin θ', 'cos θ', 'tan θ'], rows: rows.map(function (d) { return [d + '°', tab('sin', d), tab('cos', d), tab('tan', d)]; }) }; }
function chOk(text) { return { text: text, ok: true }; }

/* ---------- 図 ---------- */
function cen3(a, b, c) { return [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3]; }
function sideText(p, q, c, s, k) { const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], dx = m[0] - c[0], dy = m[1] - c[1], L = Math.hypot(dx, dy) || 1; return { t: 'text', p: [m[0] + dx / L * k, m[1] + dy / L * k], s: s }; }
function pnt(p, label, c) { return { t: 'point', p: p, label: label, away: c }; }
/* 直角三角形 ABC(∠C = 90°。A が左下、C が右下、B が C の真上)。lab = { a: BC, b: CA, c: AB, A: ∠A の文字 }、red = 赤い辺 */
function rightFig(ang, lab, red) {
  ang = Math.max(15, Math.min(75, ang));
  const A = [0, 0], C = [1, 0], B = [1, Math.tan(ang * RAD)], c = cen3(A, B, C), k = 0.1 * Math.max(1, B[1]), sd = { a: [B, C], b: [C, A], c: [A, B] };
  const items = [{ t: 'poly', pts: [A, B, C] }, { t: 'right', at: C, a: A, b: B }, { t: 'angle', at: A, a: C, b: B, label: lab.A || '' }];
  ['a', 'b', 'c'].forEach(function (s) { if (red === s) items.push({ t: 'seg', a: sd[s][0], b: sd[s][1], color: 'acc', w: 2.6 }); if (lab[s]) items.push(sideText(sd[s][0], sd[s][1], c, lab[s], k)); });
  return { type: 'geo', items: items.concat([pnt(A, 'A', c), pnt(B, 'B', c), pnt(C, 'C', c)]) };
}
/* 三角形 ABC(ang = { A, B } で形を決める。BC が 下)。lab = { a, b, c, A, B, C }、red = 赤くする辺('a'…)か 角('A'…)、circ = 外接円 */
function triFig(ang, lab, red, circ, more) {
  const a = Math.sin(ang.A * RAD), c = Math.sin((180 - ang.A - ang.B) * RAD), B = [0, 0], C = [a, 0], A = [c * Math.cos(ang.B * RAD), c * Math.sin(ang.B * RAD)];
  const ce = cen3(A, B, C), k = 0.09, sd = { a: [B, C], b: [C, A], c: [A, B] }, vx = { A: [A, B, C], B: [B, C, A], C: [C, A, B] }, items = [];
  if (circ) { const cc = G.circum(A, B, C); items.push({ t: 'circle', c: cc.c, r: cc.r, color: 'dim' }); }
  items.push({ t: 'poly', pts: [A, B, C] });
  ['a', 'b', 'c'].forEach(function (s) { if (red === s) items.push({ t: 'seg', a: sd[s][0], b: sd[s][1], color: 'acc', w: 2.6 }); if (lab[s]) items.push(sideText(sd[s][0], sd[s][1], ce, lab[s], k)); });
  ['A', 'B', 'C'].forEach(function (s) { if (lab[s] || red === s) items.push({ t: 'angle', at: vx[s][0], a: vx[s][1], b: vx[s][2], label: lab[s] || '', color: red === s ? 'acc' : undefined }); });
  return { type: 'geo', items: items.concat(more ? more({ A: A, B: B, C: C, c: ce }) : [], [pnt(A, 'A', ce), pnt(B, 'B', ce), pnt(C, 'C', ce)]) };
}
/* 公式カードの 図(cards の figs。2026-12-19 先生の承認ずみ:公式の 上・小)。向きは 問題の図と 同じ
   (直角三角形は rightFig と 同じ A 左下・C 右下が 直角・B は C の 真上、三角形は triFig と 同じ BC が 下)。
   図の 文字は 全部 KaTeX(tex。2026-12-19 先生の承認ずみ):点の 名前は 立てた字(\mathrm)、辺・変数は 斜めの字、日本語は \text(太字)。
   KaTeX の 文字は 後ろに 四角が あるので、線・点・ほかの 文字に かからない 位置に 置く(tests/layout.js の M.cardCheck が 調べる) */
function colored(it, color) { it.color = color; return it; }
function texd(it, tex) { it.tex = tex; return it; }                                     // 図の 部品に KaTeX の 書き方を 付ける
function pntT(p, label, c) { return texd(pnt(p, label, c), '\\mathrm{' + label + '}'); }
function cardFigMori() {
  const A = [0, 0], C = [4, 0], B = [4, 3], c = cen3(A, B, C);
  const big = { type: 'geo', pad: 16, maxH: 128, view: [-0.4, -0.7, 7.4, 3.25], items: [
    { t: 'poly', pts: [A, B, C] }, { t: 'right', at: C, a: A, b: B }, { t: 'angle', at: A, a: C, b: B, label: '' },
    { t: 'seg', a: B, b: C, color: 'acc', w: 2.6 }, { t: 'seg', a: A, b: C, color: 'acc2', w: 2.6 },
    texd(sideText(A, B, c, '斜辺', 0.8), TX`\text{斜辺}`), { t: 'text', p: [5.85, 1.5], s: '対辺(高さ)', color: 'acc', tex: TX`\text{対辺(高さ)}` },
    texd(colored(sideText(A, C, c, '隣辺(底辺)', 0.5), 'acc2'), TX`\text{隣辺(底辺)}`),
    pntT(A, 'A', c), pntT(B, 'B', c), pntT(C, 'C', c)] };
  /* 小さい 2つ(30°・60°・90° と 45°・45°・90°。同じ 向き。辺の比 1 : 2 : √3 と 1 : 1 : √2)。小さいので 角の 文字は 手で 置き、少し 小さくする */
  const s3 = Math.sqrt(3), o = 2.7, a1 = [0, 0], c1 = [s3, 0], b1 = [s3, 1], a2 = [o, 0], c2 = [o + 1.5, 0], b2 = [o + 1.5, 1.5], ts = function (p, s, tex) { return { t: 'text', p: p, s: s, size: 11, tex: tex }; };
  const small = { type: 'geo', pad: 10, maxH: 112, view: [-0.25, -0.42, 4.6, 1.62], items: [
    { t: 'poly', pts: [a1, b1, c1] }, { t: 'right', at: c1, a: a1, b: b1 }, { t: 'angle', at: a1, a: c1, b: b1, r: 15 }, { t: 'angle', at: b1, a: a1, b: c1, r: 9 },
    ts([0.72, 0.15], '30°', TX`30^\circ`), ts([s3 - 0.27, 0.55], '60°', TX`60^\circ`), ts([s3 / 2, -0.25], '√3', TX`\sqrt{3}`), ts([s3 + 0.22, 0.5], '1', '1'), ts([0.7, 0.75], '2', '2'),
    { t: 'poly', pts: [a2, b2, c2] }, { t: 'right', at: c2, a: a2, b: b2 }, { t: 'angle', at: a2, a: c2, b: b2, r: 15 }, { t: 'angle', at: b2, a: a2, b: c2, r: 9 },
    ts([o + 0.62, 0.2], '45°', TX`45^\circ`), ts([o + 1.21, 0.8], '45°', TX`45^\circ`), ts([o + 0.75, -0.25], '1', '1'), ts([o + 1.72, 0.75], '1', '1'), ts([o + 0.5, 1.0], '√2', TX`\sqrt{2}`)] };
  return [big, small];
}
/* 半径 2 の 半円と 点 P(−1, √3)、θ = 120°(カードの 例と 同じ)*/
function cardFigTower() {
  const P = [-1, Math.sqrt(3)], H = [-1, 0], arc = [];
  for (let k = 0; k <= 48; k++) arc.push([2 * Math.cos(Math.PI * k / 48), 2 * Math.sin(Math.PI * k / 48)]);
  return [{ type: 'geo', pad: 14, maxH: 128, view: [-3.7, -0.45, 2.6, 2.6], items: [
    { t: 'axis', x: [-2.3, 2.3], y: [0, 2.2], tex: { x: 'x', y: 'y', O: TX`\mathrm{O}` } }, { t: 'curve', pts: arc },
    { t: 'seg', a: [0, 0], b: P, color: 'acc', w: 2.4 }, { t: 'text', p: [0.55, 1.3], s: 'r = 2', color: 'acc', tex: 'r = 2' },
    { t: 'seg', a: P, b: H, dash: true, color: 'acc2' },
    { t: 'angle', at: [0, 0], a: [2, 0], b: P, label: '', r: 14, color: 'acc' }, { t: 'text', p: [0.92, 0.68], s: 'θ = 120°', size: 12, color: 'acc', tex: TX`\theta = 120^\circ` },
    { t: 'point', p: P, name: 'P' }, { t: 'text', p: [-1.9, 2.02], s: 'P(x, y)', tex: TX`\mathrm{P}(x,\ y)` }, { t: 'point', p: [2, 0], label: 'A', pos: 's', tex: TX`\mathrm{A}` },
    { t: 'text', p: [-1.5, -0.3], s: 'x = −1', color: 'acc2', tex: 'x = -1' }, { t: 'text', p: [-2.9, 0.85], s: 'y = √3', color: 'acc2', tex: TX`y = \sqrt{3}` },
    { t: 'seg', a: [-2.15, 0.85], b: [-1.08, 0.85], color: 'acc2', w: 1 }] }];
}
/* 三角形 ABC(BC が 下)と 辺 a・b・c、外接円(中心 O、半径 R)*/
function cardFigShinden() {
  const aA = 58, aB = 70, a = Math.sin(aA * RAD), c = Math.sin((180 - aA - aB) * RAD), B = [0, 0], C = [a, 0], A = [c * Math.cos(aB * RAD), c * Math.sin(aB * RAD)], ce = cen3(A, B, C), cc = G.circum(A, B, C);
  return [{ type: 'geo', pad: 16, maxH: 128, items: [
    { t: 'circle', c: cc.c, r: cc.r, color: 'dim' }, { t: 'poly', pts: [A, B, C] },
    texd(colored(sideText(B, C, ce, 'a', 0.11), 'acc'), 'a'), texd(colored(sideText(C, A, ce, 'b', 0.1), 'acc'), 'b'), texd(colored(sideText(A, B, ce, 'c', 0.1), 'acc'), 'c'),
    { t: 'seg', a: cc.c, b: A, dash: true, color: 'acc2' }, { t: 'text', p: G.lerp(G.lerp(cc.c, A, 0.5), B, 0.2), s: 'R', color: 'acc2', tex: 'R' },
    { t: 'point', p: cc.c, label: 'O', pos: 's', color: 'acc2', tex: TX`\mathrm{O}` },
    pntT(A, 'A', ce), pntT(B, 'B', ce), pntT(C, 'C', ce)] }];
}
/* 3辺 → 形(∠A, ∠B) */
function shape3(a, b, c) { const g = function (x, y, z) { return Math.acos((y * y + z * z - x * x) / (2 * y * z)) / RAD; }; return { A: g(a, b, c), B: g(b, c, a) }; }

/* ---------- 昨年度の考査の数値(出さない) ---------- */
const SKIP_TAB = [75], SKIP_REV = [7, 39], SKIP_90 = [46, 52, 75];      // 表と 90° − A で 使わない 角(先生の指示)
const NG_TAB = [52, 20, 46], NG_REV = [83, 51, 82], NG_OBT = [130, 175, 115];
function sameSet(x, y) { return x.slice().sort().join() === y.slice().sort().join(); }

const types = {};

/* ==================== 東の草原(鋭角の三角比の超基本) ==================== */
/* 数の めやす(2026-12-24 先生の承認ずみ。草原・森・洞窟・塔の 型):暗算で 解ける 重さに する。ザコは 1問1手、ボスは 2〜3手。
   sin・cos・tan の 分母は 2〜5(その 2乗の 分母は 4・9・16・25。有理化で 出る 分母は のぞく)、小数の かけ算は 10倍・100倍だけ。
   下の 数の 表に ない 値を 足すときは、先に 先生に 確かめる(わざと 入れていない 値が ある)。検査は tests/check.js の「問題の 重さ」 */
function pickMix(R, plain, roots, p) { return R.pick(R.chance(p) ? plain : roots); }      // plain: √ の ない 数の 組、p: それを 出す 割合
/* 直角三角形の [対辺^2, 隣辺^2](斜辺は 2〜5)。両方の 向きを 使う */
const TRI_INT = [[9, 16], [25, 144], [64, 225]], TRI_ROOT = [[1, 3], [1, 8], [4, 5], [1, 15], [1, 24], [4, 21]];
function bothWays(l) { return l.concat(l.map(function (t) { return [t[1], t[0]]; })); }
function sides3(t) { const o = sqrtQ(V(t[0])), a = sqrtQ(V(t[1])), h = sqrtQ(V(t[0] + t[1])); return { o: o, a: a, h: h, sin: div(o, h), cos: div(a, h), tan: div(o, a) }; }
/* 草原の g-ratio だけの 表(2026-12-25 先生の承認ずみ)。√ の ある 三角形は 辺が 1、√3、2 の ものだけ(TRI_ROOT は 森の 型が 使うので 変えない) */
const GR_INT = bothWays(TRI_INT), GR_ROOT = bothWays([[1, 3]]);
types['g-ratio'] = {
  name: '直角三角形の 3辺から sin・cos・tan', level: 0,
  gen: function (R) {
    /* 図を 読むだけ(計算なし)。8割は 3辺が 整数の 三角形。tan は 有理化の いらない(隣辺が 整数の)ときだけ */
    const t = pickMix(R, GR_INT, GR_ROOT, 0.8), s = sides3(t), f = R.pick(s.a.r === 1 ? ['sin', 'cos', 'tan'] : ['sin', 'cos']), ang = Math.atan2(Math.sqrt(t[0]), Math.sqrt(t[1]));
    const a = S(s.o), b = S(s.a), c = S(s.h), ans = S(s[f]);
    const mis = f === 'sin' ? { answers: [S(s.cos)], tag: 'trig-side', msg: 'sin は 対辺 ÷ 斜辺なので、隣辺と 取りちがえて いないか 見直そう' }
      : f === 'cos' ? { answers: [S(s.sin)], tag: 'trig-side', msg: 'cos は 隣辺 ÷ 斜辺なので、対辺と 取りちがえて いないか 見直そう' }
        : { answers: [S(inv(s.tan))], tag: 'tan-recip', msg: 'tan は 対辺 ÷ 隣辺なので、割る 順を 見直そう' };
    return {
      text: '図の 直角三角形 ABC で、' + f + ' A の 値を 求めよ。', fig: rightFig(ang / RAD, { a: a, b: b, c: c }), form: f + ' A = □', answers: [ans], keys: s.o.r === 1 && s.a.r === 1 ? ['分数'] : ['√', '分数'],
      num: [Math[f](ang)],
      // ヒントは きかれている比の 1行だけ(2026-12-19 先生の承認。3つ ならべると ペットの 320×568 で 問題文の部分に 入りきらないため。3つ全部は 公式カード)
      hint: { sin: 'sin A = {対辺(高さ)/斜辺}', cos: 'cos A = {隣辺(底辺)/斜辺}', tan: 'tan A = {対辺(高さ)/隣辺(底辺)}' }[f],
      explain: ['A の 対辺は BC = ' + mk(a) + '、隣辺は CA = ' + mk(b) + '、斜辺は AB = ' + mk(c), f + ' A = ' + { sin: '{対辺/斜辺}', cos: '{隣辺/斜辺}', tan: '{対辺/隣辺}' }[f] + ' = ' + mk(ans)],
      mistakes: U.mistakes([ans], [mis, f === 'tan' ? null : { answers: [S(inv(s[f]))], tag: 'trig-recip', msg: f + ' の 分母に どの辺を 入れるか、分母と 分子を 見直そう' }])
    };
  }
};
types['g-fam'] = {
  name: '30°・45°・60° の sin・cos・tan', level: 0,
  gen: function (R) {
    const d = R.pick([30, 45, 60]), f = R.pick(['sin', 'cos', 'tan']), v = tri(f, d), ans = S(v);
    const mis = f === 'tan' ? [{ answers: [S(inv(v))], tag: 'tan-recip', msg: 'tan は 対辺 ÷ 隣辺。逆に 割って いないかな' }]
      : [{ answers: [S(tri(f === 'sin' ? 'cos' : 'sin', d))], tag: 'sincos-swap', msg: 'sin と cos が 逆に なって いないかな' }];
    return {
      text: 'つぎの 値を 求めよ。', expr: f + ' ' + d + '°', form: '□', answers: [ans], answerShow: [show(v, f)], keys: ['√', '分数'], num: [Math[f](d * RAD)],
      hint: RTL[d], explain: [RTL[d], f + ' ' + d + '° = ' + show(v, f)], mistakes: U.mistakes([ans], mis)
    };
  }
};
/* ==================== 西の草原(0°〜180° と 面積の超基本) ==================== */
types['g-obt'] = {
  name: '0°〜180° の 有名角の sin・cos・tan', level: 0,
  gen: function (R) {
    /* 答えが 0・±1 になる角(0°・90°・180°)は 少なめ(先生の指示) */
    let d = R.chance(0.75) ? R.pick([120, 135, 150]) : R.pick([0, 90, 180]), f = R.pick(['sin', 'cos', 'tan']);
    if (f === 'tan' && d === 90) f = 'sin';
    const v = tri(f, d), ans = S(v), p = PT[d], mis = [];
    if (v.p) mis.push({ answers: [S(neg(v))], tag: 'quadrant-sign', msg: '符号に 注意。' + d + '° の 点の x 座標・y 座標の 符号を 確かめよう' });
    if (f !== 'tan') mis.push({ answers: [S(tri(f === 'sin' ? 'cos' : 'sin', d))], tag: 'sincos-swap', msg: 'sin は y 座標、cos は x 座標(半径で 割る)' });
    if (f === 'tan' && v.p) mis.push({ answers: [S(inv(v))], tag: 'tan-recip', msg: 'tan は y ÷ x なので、割る 順を 見直そう' });
    return {
      text: 'つぎの 値を 求めよ。', expr: f + ' ' + d + '°', form: '□', answers: [ans], answerShow: [show(v, f)], keys: ['√', '分数'], num: [Math.round(Math[f](d * RAD) * 1e12) / 1e12],
      hint: '半径 r の 半円上の 点 (x, y) で、sin θ = {y/r}、cos θ = {x/r}、tan θ = {y/x}',
      explain: ['半径 ' + p[0] + ' の 半円上で、' + d + '° の 点は (' + p[1] + ', ' + p[2] + ')', f + ' ' + d + '° = ' + show(v, f)], mistakes: U.mistakes([ans], mis)
    };
  }
};
types['g-area'] = {
  name: '三角形の面積 {1/2}ab sin C(C は 30°・90°・150°)', level: 0,
  gen: function (R) {
    /* 答えが いつも 整数に なる a と b だけ(2026-12-25 先生の承認ずみ)。C を 先に 決めて、3つの 角を 同じ くらい 出す */
    const C = R.pick([30, 90, 150]), v = pickUntil(function () { return [R.int(2, 9), R.int(2, 9)]; }, function (v) { return v[0] * v[1] % (C === 90 ? 2 : 4) === 0 && !(C === 30 && v[0] * v[1] === 12); }, [6, 4]);
    const a = v[0], b = v[1], ans = U.fracStr(a * b, C === 90 ? 2 : 4), s = C === 90 ? '1' : '1/2';
    return {
      text: '△ABC で a = ' + a + '、b = ' + b + '、C = ' + C + '° のとき、面積 S を 求めよ。', fig: triFig({ A: C === 90 ? 50 : 40, B: C === 90 ? 40 : (C === 30 ? 110 : 15) }, { a: N(a), b: N(b), C: C + '°' }),
      form: 'S = □', answers: [ans], keys: ['分数'], num: [a * b * Math.sin(C * RAD) / 2],
      hint: 'S = {1/2}ab sin C',
      explain: ['S = {1/2}ab sin C', 'S = {1/2} × ' + a + ' × ' + b + ' × ' + mk(s) + ' = ' + mk(ans)],
      mistakes: U.mistakes([ans], [{ answers: [U.fracStr(a * b, C === 90 ? 1 : 2)], tag: 'area-half', msg: '{1/2} を かけ忘れて いないかな' }])
    };
  }
};

/* ==================== ① 鋭角の森 ==================== */
function rootStr(n2) { return S(sqrtQ(V(n2))); }
/* 残りの辺(1手):[対辺^2, 隣辺^2, 残りの辺]。3辺とも 整数か 短い √、きかれない 2辺の どちらかは 整数、斜辺は 5 まで */
const AC_SIDE = (function () {
  const out = [], short = function (n) { const s = sqrtQ(V(n)); return s.r === 1 || (s.p === 1 && s.r <= 7) || (s.p === 2 && s.r <= 3); }, whole = function (n) { return Math.sqrt(n) % 1 === 0; };
  for (let o = 1; o <= 24; o++) for (let a = 1; o + a <= 25; a++) {
    if (o === a || ![o, a, o + a].every(short) || sameSet([o, a], [7, 9]) || sameSet([o, a], [4, 9]) || sameSet([o, a], [2, 7])) continue;
    [['a', a, o + a], ['b', o, o + a], ['c', o, a]].forEach(function (m) { if (whole(m[1]) || whole(m[2])) out.push([o, a, m[0]]); });
  }
  return out;
})();
const SIDE_NAME = { a: 'BC', b: 'CA', c: 'AB' };
/* 残りの辺の 三平方の定理。s: sides3、miss: 'a'(対辺)・'b'(隣辺)・'c'(斜辺) */
function pyth(s, miss) {
  const v = { a: s.o, b: s.a, c: s.h }, nm = SIDE_NAME[miss], x = miss === 'c' ? 'a' : 'c', y = miss === 'b' ? 'a' : 'b', op = miss === 'c' ? ' + ' : ' - ';
  return { nm: nm, val: v[miss], sq: sq(v[miss]).p, formula: nm + '^2 = ' + SIDE_NAME[x] + '^2' + op + SIDE_NAME[y] + '^2', calc: sqm(S(v[x])) + op + sqm(S(v[y])), x: v[x], y: v[y] };
}
types['ac-side'] = {
  name: '直角三角形の 残りの辺(三平方の定理)', level: 1,
  gen: function (R) {
    const v = R.pick(AC_SIDE), s = sides3(v), miss = v[2], p = pyth(s, miss), ans = S(p.val), hyp = miss === 'c';
    const lab = { a: miss === 'a' ? '' : S(s.o), b: miss === 'b' ? '' : S(s.a), c: hyp ? '' : S(s.h) }, x2 = sq(p.x).p, y2 = sq(p.y).p;
    return {
      text: '図の 直角三角形 ABC で、辺 ' + p.nm + ' の 長さを 求めよ。', fig: rightFig(Math.atan2(Math.sqrt(v[0]), Math.sqrt(v[1])) / RAD, lab, miss), form: p.nm + ' = □', answers: [ans], keys: ['√'],
      num: [hyp ? Math.hypot(num(p.x), num(p.y)) : num(p.x) * Math.sin(Math.acos(num(p.y) / num(p.x)))],
      hint: '斜辺は AB。三平方の定理 ' + p.formula,
      explain: ['三平方の定理より ' + p.formula + ' = ' + p.calc, p.nm + '^2 = ' + p.sq + '、' + p.nm + ' > 0 だから ' + p.nm + ' = ' + mk(ans)],
      mistakes: U.mistakes([ans], [{ answers: [N(p.sq)], tag: 'sq-forget', msg: p.nm + '^2 の 値で 止まって いないか 見直そう' },
        hyp ? { answers: [S(sqrtQ(V(Math.abs(x2 - y2))))], tag: 'pyth-minus', msg: '求める辺が 斜辺か どうか、2乗を 足すのか 引くのかを 見直そう' }
          : { answers: [S(sqrtQ(V(x2 + y2)))], tag: 'pyth-plus', msg: '斜辺が どの辺か、2乗を 足すのか 引くのかを 見直そう' },
        p.x.r === 1 && p.y.r === 1 ? { answers: [N(hyp ? p.x.p + p.y.p : p.x.p - p.y.p)], tag: 'pyth-nosq', msg: '辺の 長さを 2乗してから 計算したか 見直そう' } : null])
    };
  }
};
/* 残りの辺 → 三角比(2手)。残りの辺を 使う 三角比だけを 1つ きく */
const AC_RATIO = (function () {
  const out = [];
  bothWays(TRI_ROOT.concat([[9, 16], [1, 4], [1, 2], [4, 12]])).concat([[1, 1], [2, 2], [4, 4]]).forEach(function (t) {
    const s = sides3(t);
    [['a', 'sin'], ['a', 'tan'], ['b', 'cos'], ['b', 'tan'], ['c', 'sin'], ['c', 'cos']].forEach(function (m) { if (s[m[1]].q <= 5 && (m[1] !== 'tan' || lightTan(s.tan))) out.push([t[0], t[1], m[0], m[1]]); });
  });
  return out;
})();
types['ac-ratio'] = {
  name: '直角三角形の 2辺から 三角比(三平方の定理で 残りの辺)', level: 1,
  gen: function (R) {
    const v = R.pick(AC_RATIO), s = sides3(v), miss = v[2], f = v[3], p = pyth(s, miss), ans = S(s[f]), ang = Math.atan2(Math.sqrt(v[0]), Math.sqrt(v[1]));
    const lab = { a: miss === 'a' ? '' : S(s.o), b: miss === 'b' ? '' : S(s.a), c: miss === 'c' ? '' : S(s.h) }, up2 = f === 'cos' ? s.a : s.o, dn = f === 'tan' ? s.a : s.h, raw = '{' + S(up2) + '/' + S(dn) + '}', sh = show(s[f], f);
    return {
      text: '図の 直角三角形 ABC で、' + f + ' A の 値を 求めよ。', fig: rightFig(ang / RAD, lab), form: f + ' A = □', answers: [ans], answerShow: [sh], keys: ['√', '分数'],
      num: [Math[f](ang)],
      hint: 'まず 三平方の定理で 残りの辺を 求める',
      explain: ['三平方の定理より ' + p.nm + '^2 = ' + p.calc + ' = ' + p.sq + '、' + p.nm + ' = ' + mk(p.val),
        f + ' A = ' + { sin: '{BC/AB}', cos: '{CA/AB}', tan: '{BC/CA}' }[f] + (S(dn) === '1' || sh.indexOf(raw) === 0 ? '' : ' = ' + raw) + ' = ' + sh],
      mistakes: U.mistakes([ans], [f === 'tan' ? { answers: [S(inv(s.tan))], tag: 'tan-recip', msg: 'tan は 対辺 ÷ 隣辺なので、割る 順を 見直そう' }
        : { answers: [S(f === 'sin' ? s.cos : s.sin)], tag: 'trig-side', msg: f + ' で 斜辺で 割る 辺が、対辺か 隣辺かを 見直そう' },
        f === 'tan' ? null : { answers: [S(inv(s[f]))], tag: 'trig-recip', msg: f + ' の 分母に どの辺を 入れるか、分母と 分子を 見直そう' }])
    };
  }
};
types['ac-table'] = {
  name: '三角比の表を 使う(値・角)', level: 1,
  gen: function (R) {
    const f = R.pick(['sin', 'cos', 'tan']);
    if (R.chance(0.5)) {
      const d = pickUntil(function () { return R.int(3, 87); }, function (d) { return NG_TAB.concat(SKIP_TAB).indexOf(d) < 0; }, 38), ans = tab(f, d), g = f === 'sin' ? 'cos' : 'sin';
      return {
        text: '三角比の表(図)を 使って、つぎの 値を 求めよ。', expr: f + ' ' + d + '°', fig: tabFig(tabRows(d, 4)), form: f + ' ' + d + '° = □', answers: [ans], keys: ['.'],
        num: [Math.round(Math[f](d * RAD) * 1e4) / 1e4], hint: d + '° の 行の ' + f + ' の 列を 読む',
        explain: ['表の ' + d + '° の 行、' + f + ' θ の 列を 読む', f + ' ' + d + '° = ' + ans],
        mistakes: U.mistakes([ans], [{ answers: [tab(f, d + 1)], tag: 'table-row', msg: '読む 行が ずれて いないかな' }, { answers: [tab(f === 'tan' ? 'sin' : g, d)], tag: 'table-col', msg: '読む 列が ちがうよ。' + f + ' θ の 列を 読もう' }])
      };
    }
    const d = pickUntil(function () { return R.int(3, 87); }, function (d) { return NG_REV.concat(SKIP_REV).indexOf(d) < 0; }, 41), w = tab(f, d);
    return {
      text: '三角比の表(図)を 使って、' + f + ' A = ' + w + ' を 満たす 鋭角 A を 求めよ。', fig: tabFig(tabRows(d, 4)), form: 'A = □°', answers: [N(d)],
      verify: function (x) { return tab(f, x[0]) === w && Math.abs(Math[f](x[0] * RAD) - Number(w)) < 6e-5; }, hint: f + ' θ の 列から ' + w + ' を さがす',
      explain: ['表の ' + f + ' θ の 列で ' + w + ' の 行を さがす', 'A = ' + d + '°'],
      mistakes: U.mistakes([N(d)], [{ answers: [N(d + 1)], tag: 'table-row', msg: '読む 行が ずれて いないかな' }])
    };
  }
};
types['ac-90'] = {
  name: '90° − A の三角比(45° 以下の角で 表す)', level: 1,
  gen: function (R) {
    const v = pickUntil(function () { return [R.int(46, 89), R.pick(['sin', 'cos'])]; }, function (v) { return SKIP_90.indexOf(v[0]) < 0; }, [67, 'sin']);
    const d = v[0], f = v[1], g = f === 'sin' ? 'cos' : 'sin', e = 90 - d;
    return {
      text: f + ' ' + d + '° を 45° 以下の角の 三角比で 表す。空欄に 入る数を 答えよ。', form: f + ' ' + d + '° = ' + g + ' □°', answers: [N(e)],
      verify: function (x) { return close(Math[f](d * RAD), Math[g](x[0] * RAD)) && x[0] <= 45; }, hint: f + '(90° - A) = ' + g + ' A',
      explain: [f + '(90° - A) = ' + g + ' A を 使う', f + ' ' + d + '° = ' + f + '(90° - ' + e + '°) = ' + g + ' ' + e + '°'],
      mistakes: U.mistakes([N(e)], [{ answers: [N(d)], tag: 'ninety', msg: '角も 90° - A に かわるよ' }, { answers: [N(180 - d)], tag: 'ninety-180', msg: 'それは 180° - θ。ここは 90° - A を 使う' }])
    };
  }
};
/* 表の 値を 10倍・100倍するだけ。四捨五入が 表の 値でも 本当の 値でも 同じに なる 数だけを 使う */
function useOk(L, f, d, eye) { const x = (L * Number(tab(f, d)) + eye) * 10, y = (L * Math[f](d * RAD) + eye) * 10; return Math.abs(x - Math.floor(x) - 0.5) > 0.08 && Math.round(x) === Math.round(y); }
function dec1(x) { return (Math.round(x * 10) / 10).toFixed(1); }
function decS(x) { return String(Math.round(x * 1e4) / 1e4); }
types['ac-use'] = {
  name: '三角比の利用(高さ・坂道。表の値を 10倍・100倍して 小数第1位まで)', level: 2,
  gen: function (R, opt) {
    if (opt && opt.boss) {                       // ボス: 10倍・100倍して、目の高さを 足す(2手)
      const v = pickUntil(function () { return [R.pick([10, 100]), R.int(18, 50)]; }, function (v) { return useOk(v[0], 'tan', v[1], 1.5); }, [10, 32]);
      const L = v[0], d = v[1], t = Number(tab('tan', d)), ans = dec1(L * t + 1.5), what = L === 10 ? '木' : 'ビル';
      return {
        text: what + 'から ' + L + ' m 離れた 地点で、' + what + 'の いちばん上を 見上げた角は ' + d + '° だった。目の高さを 1.5 m として、' + what + 'の高さを 小数第1位まで 求めよ(三角比の表を 使う)。',
        fig: tabFig([d - 1, d, d + 1]), form: '□ m', answers: [ans], keys: ['.'], num: [Math.round((L * Math.tan(d * RAD) + 1.5) * 10) / 10],
        hint: '(高さ) = (離れた距離) × tan(見上げた角) + (目の高さ)',
        explain: [L + ' × tan ' + d + '° = ' + L + ' × ' + tab('tan', d) + ' = ' + decS(L * t), '目の高さを 足して ' + decS(L * t) + ' + 1.5 = ' + decS(L * t + 1.5), '小数第2位を 四捨五入して ' + ans + ' m'],
        mistakes: U.mistakes([ans], [{ answers: [dec1(L * t)], tag: 'use-eye', msg: '目の高さを 足したか 見直そう' }, { answers: [dec1(L * Number(tab('sin', d)) + 1.5)], tag: 'use-sintan', msg: '高さと 水平の距離の 比が どの三角比か 見直そう' }])
      };
    }
    if (R.chance(0.5)) {                         // 見上げた角 → 高さ(1手)
      const v = pickUntil(function () { return [R.pick([10, 100]), R.int(18, 50)]; }, function (v) { return useOk(v[0], 'tan', v[1], 0); }, [10, 32]);
      const L = v[0], d = v[1], t = Number(tab('tan', d)), ans = dec1(L * t), what = L === 10 ? '木' : 'ビル';
      return {
        text: what + 'の 真下から ' + L + ' m 離れた 地面の 点で、' + what + 'の いちばん上を 見上げた角は ' + d + '° だった。' + what + 'の高さを 小数第1位まで 求めよ(三角比の表を 使う)。',
        fig: tabFig([d - 1, d, d + 1]), form: '□ m', answers: [ans], keys: ['.'], num: [Math.round(L * Math.tan(d * RAD) * 10) / 10],
        hint: '(高さ) = (離れた距離) × tan(見上げた角)',
        explain: ['(高さ) = ' + L + ' × tan ' + d + '° = ' + L + ' × ' + tab('tan', d), decS(L * t) + ' の 小数第2位を 四捨五入して ' + ans + ' m'],
        mistakes: U.mistakes([ans], [{ answers: [dec1(L * Number(tab('sin', d)))], tag: 'use-sintan', msg: '高さと 水平の距離の 比が どの三角比か 見直そう' }, { answers: [dec1(L === 10 ? 100 * t : 10 * t)], tag: 'dec-shift', msg: '小数点を 動かす けたの 数を 見直そう' }])
      };
    }
    const v = pickUntil(function () { return [R.pick([10, 100]), R.int(4, 25), R.chance(0.5)]; }, function (v) { const f = v[2] ? 'sin' : 'cos'; return useOk(v[0], f, v[1], 0) && dec1(v[0] * Number(tab(f, v[1]))) !== v[0] + '.0'; }, [100, 12, true]);
    const L = v[0], d = v[1], up = v[2], f = up ? 'sin' : 'cos', g = up ? 'cos' : 'sin', t = Number(tab(f, d)), ans = dec1(L * t);
    return {
      text: '傾きの角が ' + d + '° の 坂道を ' + L + ' m 進んだ。' + (up ? '何 m 高くなったか' : '水平方向に 何 m 進んだか') + '、小数第1位まで 求めよ(三角比の表を 使う)。',
      fig: tabFig([d - 1, d, d + 1]), form: '□ m', answers: [ans], keys: ['.'], num: [Math.round(L * Math[f](d * RAD) * 10) / 10],
      hint: up ? '(高さ) = (坂道の長さ) × sin(傾きの角)' : '(水平の距離) = (坂道の長さ) × cos(傾きの角)',
      explain: [(up ? '(高さ)' : '(水平の距離)') + ' = ' + L + ' × ' + f + ' ' + d + '° = ' + L + ' × ' + tab(f, d), decS(L * t) + ' の 小数第2位を 四捨五入して ' + ans + ' m'],
      mistakes: U.mistakes([ans], [{ answers: [dec1(L * Number(tab(g, d)))], tag: 'use-sintan', msg: '坂道の長さが 斜辺なので、求める 長さが 対辺か 隣辺かを 見直そう' }, { answers: [dec1(L === 10 ? 100 * t : 10 * t)], tag: 'dec-shift', msg: '小数点を 動かす けたの 数を 見直そう' }])
    };
  }
};

/* ==================== ② 相互関係の洞窟 ==================== */
/* sin・cos の 値。RA_…: √ の ない 値、RT: √ の 値(その 相手は √ の ない 値)。どれも 分母は 5 まで */
const RA_SIN = ['1/3', '2/3', '1/4', '1/5', '2/5', '3/5', '4/5'], RA_COS = ['1/3', '2/3', '1/4', '1/5', '2/5', '3/5'], RT = ['√5/3', '2√2/3', '√15/4', '√21/5', '2√6/5'];
function other(x) { return sqrtQ(addQ(V(1), neg(sq(x)))); }                // sin → cos、cos → sin(どちらも 正と した 値)
function lightTan(t) { return t.q <= 5 && (t.q <= 2 || t.r <= 5); }        // tan の 答えが 暗算で 書ける 形か
function pairs(sins, coss) { return sins.map(function (v) { return ['sin', v]; }).concat(coss.map(function (v) { return ['cos', v]; })); }
/* sin か cos の 1つから 残り2つ(tan が 重く なる 値は のぞく) */
function scLight(l) { return l.filter(function (v) { const g = P(v[1]), o = other(g); return lightTan(v[0] === 'sin' ? div(g, o) : div(o, g)); }); }
const REL_SC = scLight(pairs(RA_SIN.concat(RT), RA_COS.concat(RT)));
const BIG = ['5/13', '12/13', '8/17', '15/17'], REL_BIG = pairs(BIG, BIG);        // 紙で 計算する 城と 魔王だけ(opt の big)。塔までは 出さない(2026-12-24 先生の指示)
types['rel-sc'] = {
  name: '鋭角 A で、sin(cos)から 残り2つ', level: 1,
  gen: function (R, opt) {
    const v = opt && opt.big ? pickMix(R, REL_BIG, REL_SC, 0.5) : R.pick(REL_SC), f = v[0], g = P(v[1]), o2 = addQ(V(1), neg(sq(g))), o = sqrtQ(o2), si = f === 'sin' ? g : o, co = f === 'sin' ? o : g, ta = div(si, co), of = f === 'sin' ? 'cos' : 'sin';
    const ans = [S(o), S(ta)], ang = f === 'sin' ? Math.asin(num(g)) : Math.acos(num(g));
    return {
      text: 'A は 鋭角とする。' + f + ' A = ' + mk(g) + ' のとき、' + of + ' A と tan A の 値を 求めよ。', form: of + ' A = □, tan A = □', answers: ans, answerShow: shows(ans, [of, 'tan']), keys: ['√', '分数'],
      num: [Math[of](ang), Math.tan(ang)],
      hint: 'sin^2A + cos^2A = 1 を 使う(直角三角形を かいて 三平方の定理でも よい)',
      explain: [of + '^2A = 1 - ' + f + '^2A = 1 - ' + sqm(S(g)) + ' = ' + mk(o2), of + ' A > 0 だから ' + of + ' A = ' + show(o), 'tan A = {sin A/cos A} = ' + show(ta, 'tan')],
      mistakes: U.mistakes(ans, [{ answers: [S(o2), '*'], tag: 'sq-forget', msg: of + '^2A の 値で 止まって いないか 見直そう' }, { answers: ['*', S(inv(ta))], tag: 'tan-recip', msg: 'tan A で、sin A と cos A の どちらを どちらで 割るか 見直そう' }])
    };
  }
};
const TANL = ['2', '1/2', '2√2', '√2', '3/4', '4/3', '√5/2', '√3/3', '√15', '√21/2', '2√6'];
types['rel-tan'] = {
  name: '鋭角 A で、tan から cos と sin(1 + tan^2A = {1/cos^2A})', level: 2,
  gen: function (R) {
    const t = P(R.pick(TANL)), ic = addQ(V(1), sq(t)), c2 = inv(ic), co = sqrtQ(c2), si = mul(t, co), ans = [S(co), S(si)], ang = Math.atan(num(t));
    return {
      text: 'A は 鋭角とする。tan A = ' + show(t, 'tan') + ' のとき、cos A と sin A の 値を 求めよ。', form: 'cos A = □, sin A = □', answers: ans, answerShow: shows(ans), keys: ['√', '分数'],
      num: [Math.cos(ang), Math.sin(ang)],
      hint: '1 + tan^2A = {1/cos^2A} から cos A、sin A = tan A × cos A',
      explain: ['{1/cos^2A} = 1 + ' + sqv(t) + ' = ' + mk(ic) + ' だから cos^2A = ' + mk(c2), 'cos A > 0 だから cos A = ' + show(co), 'sin A = tan A × cos A = ' + show(si)],
      mistakes: U.mistakes(ans, [{ answers: [S(c2), '*'], tag: 'sq-forget', msg: 'cos^2A の 値で 止まって いないか 見直そう' }, { answers: [S(si), S(co)], tag: 'sincos-swap', msg: 'cos A と sin A を 入れる 場所が 逆に なって いないか 見直そう' }])
    };
  }
};
/* 1手の型の もと(鋭角の rel-… と 鈍角の ob-… で 共通)。X: 文字(A / θ)、pre: 角の 範囲の 文 */
const ACUTE = 'A は 鋭角とする。', OBTUSE = '90° < θ < 180° とする。';
/* sin・cos の 一方 → もう一方の 2乗 */
function sqQ(X, pre, f, g, ang) {
  const of = f === 'sin' ? 'cos' : 'sin', a = sq(g), o2 = addQ(V(1), neg(a)), ans = S(o2), t = of + '^2' + X, gt = f + '^2' + X;
  return {
    text: pre + f + ' ' + X + ' = ' + mk(g) + ' のとき、' + t + ' の 値を 求めよ。', form: t + ' = □', answers: [ans], keys: ['√', '分数'],
    num: [Math.pow(Math[of](ang), 2)], hint: 'sin^2' + X + ' + cos^2' + X + ' = 1 から ' + t + ' = 1 - ' + gt,
    explain: [t + ' = 1 - ' + gt + ' = 1 - ' + sqm(S(g)), t + ' = 1 - ' + mk(a) + ' = ' + mk(o2)],
    mistakes: U.mistakes([ans], [g.p < 0 ? { answers: [S(addQ(V(1), a))], tag: 'sq-neg', msg: '負の数を 2乗した ときの 符号を 見直そう' } : g.r === 1 ? { answers: [S(addQ(V(1), neg(g)))], tag: 'sq-skip', msg: f + ' ' + X + ' を 2乗してから 引いたか 見直そう' } : null,
      { answers: [S(a)], tag: 'one-minus', msg: gt + ' を 1 から 引いたか 見直そう' }, { answers: [S(sqrtQ(o2))], tag: 'sq-asked', msg: 'きかれているのが ' + t + ' か ' + of + ' ' + X + ' か、問題文を 見直そう' }])
  };
}
/* sin^2・cos^2 → sin・cos(符号は 角の 範囲で 決める) */
function rootQ(X, pre, f, v, obtuse) {
  const s = sq(v), ans = S(v), t = f + ' ' + X, t2 = f + '^2' + X, why = X + ' は ' + (obtuse ? '鈍角' : '鋭角') + 'だから ' + t + (v.p < 0 ? ' < 0' : ' > 0');
  return {
    text: pre + t2 + ' = ' + mk(s) + ' のとき、' + t + ' の 値を 求めよ。', form: t + ' = □', answers: [ans], keys: ['√', '分数'],
    verify: function (x) { const d = (f === 'sin' ? Math.asin(Math.abs(x[0])) : Math.acos(x[0])) / RAD, a = f === 'sin' && obtuse ? 180 - d : d; return close(Math.pow(Math[f](a * RAD), 2), s.p / s.q) && close(Math[f](a * RAD), x[0]) && (obtuse ? a > 90 && a < 180 : a > 0 && a < 90); },
    hint: t + ' は 2乗すると ' + t2 + ' に なる 数。' + (obtuse ? '鈍角での' : '鋭角での') + ' 符号も 考える',
    explain: [why, t + ' = ' + (v.p < 0 ? '-' : '') + '√{' + mk(s) + '} = ' + mk(v)],
    mistakes: U.mistakes([ans], [{ answers: [S(neg(v))], tag: f === 'sin' && obtuse ? 'sin-neg' : 'quadrant-sign', msg: (obtuse ? '鈍角' : '鋭角') + 'の ときの ' + t + ' の 符号を 見直そう' },
      { answers: [S(s)], tag: 'sq-forget', msg: t2 + ' の 値の まま 答えて いないか 見直そう' }, { answers: [S(div(s, V(2)))], tag: 'sqrt-half', msg: '2 で 割って いないか、2乗すると もとの 数に なるかを 見直そう' }])
  };
}
/* tan = sin ÷ cos。si・co から きく 三角比を 1つ */
function pickQ(X, pre, ask, si, co, ang) {
  const v = { sin: si, cos: co, tan: div(si, co) }, giv = ask === 'tan' ? ['sin', 'cos'] : ask === 'sin' ? ['tan', 'cos'] : ['sin', 'tan'], ans = S(v[ask]), nm = function (f) { return f + ' ' + X; }, a = v[giv[0]], b = v[giv[1]];
  const par = function (x) { return x.p < 0 ? '(' + mk(x) + ')' : mk(x); }, rule = nm('tan') + ' = {' + nm('sin') + '/' + nm('cos') + '}';
  const how = ask === 'sin' ? nm('sin') + ' = ' + nm('tan') + ' × ' + nm('cos') : ask === 'cos' ? nm('cos') + ' = {' + nm('sin') + '/' + nm('tan') + '}' : rule;
  const num1 = { sin: Math.sin(ang), cos: Math.cos(ang), tan: Math.tan(ang) }, mis = [];
  if (ask === 'tan') mis.push({ answers: [S(inv(v.tan))], tag: 'tan-recip', msg: nm('tan') + ' で、' + nm('sin') + ' と ' + nm('cos') + ' の どちらを どちらで 割るか 見直そう' });
  else if (ask === 'sin') mis.push({ answers: [S(div(co, v.tan))], tag: 'tan-recip', msg: nm('sin') + ' を 求める ときに、かけるのか 割るのかを 見直そう' });
  else mis.push({ answers: [S(mul(si, v.tan))], tag: 'tan-recip', msg: nm('cos') + ' を 求める ときに、かけるのか 割るのかを 見直そう' });
  if (co.p < 0) mis.push({ answers: [S(neg(v[ask]))], tag: ask === 'sin' ? 'sin-neg' : 'tan-sign-div', msg: '負の数が いくつ あるか 数えて、答えの 符号を 見直そう' });
  return {
    text: pre + nm(giv[0]) + ' = ' + mk(a) + '、' + nm(giv[1]) + ' = ' + mk(b) + ' のとき、' + nm(ask) + ' の 値を 求めよ。', form: nm(ask) + ' = □', answers: [ans], keys: ['√', '分数'],
    num: [num1[ask]], hint: ask === 'tan' ? rule : rule + ' から ' + how,
    explain: [how, nm(ask) + ' = ' + (ask === 'sin' ? par(a) + ' × ' + par(b) : par(a) + ' ÷ ' + par(b)) + ' = ' + mk(ans)],
    mistakes: U.mistakes([ans], mis)
  };
}
/* pickQ に 出す [きく三角比, sin, cos](どちらも 正と した 値)。√ の ほうは 分母が 同じで 約分だけで すむ 組 */
const PICK_RT = (function () { const o = []; ['1/3', '2/3', '1/4', '1/5', '2/5'].forEach(function (c) { ['tan', 'sin', 'cos'].forEach(function (k) { const si = other(P(c)); if (k === 'cos' || si.p === 1) o.push([k, S(si), c]); }); }); return o; })();
const shortRt = function (s) { return !/\d√/.test(s); };       // ザコの 答えには 2√2・2√6 のように √ の中を 簡単に する形を 出さない(2026-12-24 先生の決定)
const REL_PICK = [['tan', '4/5', '3/5'], ['sin', '4/5', '3/5'], ['cos', '4/5', '3/5'], ['cos', '3/5', '4/5']], OB_PICK = ['tan', 'sin', 'cos'].reduce(function (o, k) { return o.concat([[k, '4/5', '3/5'], [k, '3/5', '4/5']]); }, []);
types['rel-pick'] = {
  name: 'tan A = {sin A/cos A} を 使う', level: 1,
  gen: function (R) { const v = pickMix(R, REL_PICK, PICK_RT, 0.45), si = P(v[1]), co = P(v[2]); return pickQ('A', ACUTE, v[0], si, co, Math.atan2(num(si), num(co))); }
};
const SQ_RA = pairs(RA_SIN, RA_COS), SQ_RT = pairs(RT, RT), ROOT_RT = SQ_RT.filter(function (v) { return shortRt(v[1]); });
types['rel-sq'] = {
  name: '鋭角 A で、sin(cos)から cos^2A(sin^2A)', level: 1,
  gen: function (R) { const v = pickMix(R, SQ_RA, SQ_RT, 0.65), g = P(v[1]); return sqQ('A', ACUTE, v[0], g, v[0] === 'sin' ? Math.asin(num(g)) : Math.acos(num(g))); }
};
types['rel-root'] = {
  name: '鋭角 A で、cos^2A(sin^2A)から cos A(sin A)', level: 1,
  gen: function (R) { const v = pickMix(R, SQ_RA, ROOT_RT, 0.65); return rootQ('A', ACUTE, v[0], P(v[1]), false); }
};
const TAN1_RA = ['2', '3', '4', '5', '1/2', '3/2', '1/3', '2/3', '4/3', '1/4', '3/4'], TAN1_RT = ['√2', '√5', '√6', '2√2', '2√3', '√5/2', '√2/2'];
types['rel-tan1'] = {
  name: '鋭角 A で、tan から {1/cos^2A}(1 + tan^2A = {1/cos^2A})', level: 1,
  gen: function (R) {
    const t = P(pickMix(R, TAN1_RA, TAN1_RT, 0.65)), t2 = sq(t), v = addQ(V(1), t2), ans = S(v), c = Math.cos(Math.atan(num(t)));
    return {
      text: ACUTE + 'tan A = ' + show(t, 'tan') + ' のとき、{1/cos^2A} の 値を 求めよ。', form: '{1/cos^2A} = □', answers: [ans], keys: ['√', '分数'],
      num: [1 / (c * c)], hint: '1 + tan^2A = {1/cos^2A}',
      explain: ['{1/cos^2A} = 1 + tan^2A = 1 + ' + sqv(t), '{1/cos^2A} = 1 + ' + mk(t2) + ' = ' + mk(ans)],
      mistakes: U.mistakes([ans], [{ answers: [S(t2)], tag: 'one-plus', msg: 'tan^2A に 1 を 足したか 見直そう' }, t.r === 1 ? { answers: [S(addQ(V(1), t))], tag: 'sq-skip', msg: 'tan A を 2乗してから 足したか 見直そう' } : null,
        { answers: [S(inv(v))], tag: 'recip-asked', msg: 'きかれているのが {1/cos^2A} か cos^2A か、問題文を 見直そう' }])
    };
  }
};

/* ==================== ③ 拡張の塔 ==================== */
types['ob-value'] = {
  name: '120°・135°・150° の 三角比(2つ)', level: 1,
  gen: function (R) {
    const d = R.pick([120, 135, 150]), pr = pickUntil(function () { return R.pick([['sin', 'cos'], ['cos', 'tan'], ['sin', 'tan']]); }, function (p) { return !(d === 150 && p[0] === 'cos'); }, ['sin', 'tan']);
    const ans = pr.map(function (f) { return S(tri(f, d)); }), p = PT[d];
    return {
      text: 'つぎの 値を 求めよ。', expr: pr[0] + ' ' + d + '°、' + pr[1] + ' ' + d + '°', form: pr[0] + ' ' + d + '° = □, ' + pr[1] + ' ' + d + '° = □', answers: ans, answerShow: shows(ans, pr), keys: ['√', '分数'],
      num: pr.map(function (f) { return Math[f](d * RAD); }),
      hint: '半径 ' + p[0] + ' の 半円上で ' + d + '° の 点は (' + p[1] + ', ' + p[2] + ')',
      explain: ['半径 ' + p[0] + ' の 半円上で ' + d + '° の 点は (' + p[1] + ', ' + p[2] + ')', pr[0] + ' ' + d + '° = ' + show(ans[0], pr[0]) + '、' + pr[1] + ' ' + d + '° = ' + show(ans[1], pr[1])],
      mistakes: U.mistakes(ans, [{ answers: ans.map(function (a, i) { return pr[i] === 'sin' ? a : S(neg(P(a))); }), tag: 'quadrant-sign', msg: '鈍角では cos と tan は 負' },
        pr[0] === 'sin' ? { answers: [S(neg(P(ans[0]))), '*'], tag: 'sin-neg', msg: 'sin は 半円の 点の y 座標から 決まるので、その 符号を 見直そう' }
          : { answers: ['*', S(neg(P(ans[1])))], tag: 'tan-sign-div', msg: 'tan は y ÷ x なので、x 座標の 符号も 入れたか 見直そう' }])
    };
  }
};
types['ob-table'] = {
  name: '鈍角の三角比を 180° − θ と 表で', level: 2,
  gen: function (R) {
    const d = pickUntil(function () { return R.int(93, 177); }, function (d) { return NG_OBT.indexOf(d) < 0 && d !== 90; }, 128), f = R.pick(['sin', 'cos', 'tan']), e = 180 - d, w = tab(f, e), sg = f === 'sin' ? '' : '-', ans = sg + w;
    return {
      text: '三角比の表(図)を 使って、つぎの 値を 求めよ。', expr: f + ' ' + d + '°', fig: tabFig(tabRows(e, 4)), form: f + ' ' + d + '° = □', answers: [ans], keys: ['.'],
      num: [Math.round(Math[f](d * RAD) * 1e4) / 1e4], hint: f + '(180° - θ) = ' + (sg ? '-' : '') + f + ' θ',
      explain: [f + ' ' + d + '° = ' + f + '(180° - ' + e + '°) = ' + sg + f + ' ' + e + '°', '表から ' + f + ' ' + e + '° = ' + w + ' だから ' + f + ' ' + d + '° = ' + ans],
      mistakes: U.mistakes([ans], [{ answers: [sg ? w : '-' + w], tag: 'quadrant-sign', msg: sg ? '鈍角の ' + f + ' は 負' : '鈍角の sin は 正' }])
    };
  }
};
/* [三角比, 値, 解] 昨年度の sin θ = 1/2・cos θ = -1/√2・tan θ = √3 は 入れない */
const EQ = [['sin', '√3/2', [60, 120]], ['sin', '√2/2', [45, 135]], ['cos', '1/2', [60]], ['cos', '√3/2', [30]], ['cos', '-1/2', [120]], ['cos', '-√3/2', [150]], ['cos', '√2/2', [45]],
  ['tan', '√3/3', [30]], ['tan', '-√3', [120]], ['tan', '-√3/3', [150]], ['tan', '-1', [135]], ['sin', '1', [90]], ['sin', '0', [0, 180]], ['cos', '-1', [180]], ['cos', '0', [90]], ['tan', '1', [45]], ['tan', '0', [0, 180]]];
types['ob-eq'] = {
  name: '0° ≦ θ ≦ 180° で 三角比の値から θ', level: 1,
  gen: function (R) {
    /* 0・±1 の式は 少なめ(先生の指示) */
    const e = R.chance(0.75) ? R.pick(EQ.slice(0, 11)) : R.pick(EQ.slice(11)), f = e[0], v = P(e[1]), sol = e[2], two = sol.length === 2, ans = sol.map(N);
    const vv = num(v), mis = [];
    if (two && f === 'sin' && e[1] !== '0') mis.push({ answers: [N(90 - sol[0]), N(90 + sol[0])], tag: 'eq-sincos', msg: 'sin θ は y 座標。cos θ と 取りちがえて いないかな' });
    if (!two && sol[0] !== 90 && sol[0] !== 0 && sol[0] !== 180) mis.push({ answers: [N(180 - sol[0])], tag: 'eq-sign', msg: '符号に 注意。' + f + ' θ が ' + (vv < 0 ? '負なら 鈍角' : '正なら 鋭角') });
    if (f === 'cos' && vv > 0 && sol[0] > 0) mis.push({ answers: [N(90 - sol[0])], tag: 'eq-sincos', msg: 'cos θ は x 座標なので、y 座標を 見て いないか 見直そう' });
    if (f === 'tan' && vv) mis.push({ answers: [N(sol[0] < 90 ? 90 - sol[0] : 270 - sol[0])], tag: 'tan-recip', msg: 'tan θ は y ÷ x なので、半円の 点で 割る 順を 見直そう' });
    return {
      text: '0° ≦ θ ≦ 180° のとき、つぎの 等式を 満たす θ を 求めよ。', expr: f + ' θ = ' + show(v, f), form: two ? 'θ = □°, □°' : 'θ = □°', answers: ans, unordered: two ? [[0, 1]] : [],
      partialMsg: two ? 'もう1つ あるよ' : undefined,
      verify: function (x) { return x.every(function (d) { return d >= 0 && d <= 180 && close(Math[f](d * RAD), vv); }) && new Set(x).size === x.length; },
      hint: '半円上で ' + (f === 'sin' ? 'y 座標' : f === 'cos' ? 'x 座標' : 'y ÷ x') + ' を 考える',
      explain: [f === 'tan' ? 'tan θ = {y/x} が ' + show(v, f) + ' になる 半円上の 点を 考える' : '半円上で ' + (f === 'sin' ? 'y' : 'x') + ' 座標を 半径で 割ると ' + show(v, f) + ' になる 点を 考える', 'θ = ' + sol.map(function (d) { return d + '°'; }).join('、')],
      mistakes: U.mistakes(ans, mis, two ? [[0, 1]] : undefined)
    };
  }
};
const OB_RT = scLight(pairs([], RT).concat(pairs(RT, []))), OB_REL = scLight(pairs(RA_SIN, RA_SIN.concat(['3/4']))).concat(OB_RT, ['2', '1/2', '2√2', '3/4', '4/3', '√3/3', '√5/2', '√15'].map(function (t) { return ['tan', t]; }));
const OB_BIG = REL_BIG.concat(['5/12', '12/5', '8/15', '15/8'].map(function (t) { return ['tan', t]; }));
types['ob-rel'] = {
  name: '鈍角 θ で、sin・cos・tan の1つから 残り2つ', level: 2,
  gen: function (R, opt) {
    const f = R.pick(['sin', 'cos', 'tan']), v = R.pick((opt && opt.big && R.chance(0.5) ? OB_BIG : OB_REL).filter(function (x) { return x[0] === f; })), g = f === 'sin' ? P(v[1]) : neg(P(v[1]));
    let si, co, ic = null, h2;
    if (f === 'sin') { si = g; h2 = addQ(V(1), neg(sq(g))); co = neg(sqrtQ(h2)); }
    else if (f === 'cos') { co = g; h2 = addQ(V(1), neg(sq(g))); si = sqrtQ(h2); }
    else { ic = addQ(V(1), sq(g)); h2 = inv(ic); co = neg(sqrtQ(h2)); si = mul(g, co); }
    const ta = div(si, co), ask = f === 'sin' ? ['cos', 'tan'] : f === 'cos' ? ['sin', 'tan'] : ['cos', 'sin'], vals = { sin: si, cos: co, tan: ta }, ans = ask.map(function (k) { return S(vals[k]); });
    const th = f === 'sin' ? Math.PI - Math.asin(num(g)) : f === 'cos' ? Math.acos(num(g)) : Math.PI + Math.atan(num(g));
    const ex = f === 'tan' ? ['{1/cos^2θ} = 1 + ' + sqv(g) + ' = ' + mk(ic) + '、cos θ < 0 だから cos θ = ' + show(co), 'sin θ = tan θ × cos θ = ' + show(si)]
      : [(f === 'sin' ? 'cos' : 'sin') + '^2θ = 1 - ' + sqm(S(g)) + ' = ' + mk(h2) + (f === 'sin' ? '、cos θ < 0 だから cos θ = ' + show(co) : '、sin θ > 0 だから sin θ = ' + show(si)), 'tan θ = {sin θ/cos θ} = ' + show(ta, 'tan')];
    return {
      text: OBTUSE + f + ' θ = ' + show(g, f) + ' のとき、' + ask[0] + ' θ と ' + ask[1] + ' θ の 値を 求めよ。', form: ask[0] + ' θ = □, ' + ask[1] + ' θ = □', answers: ans, answerShow: shows(ans, ask), keys: ['√', '分数'],
      num: ask.map(function (k) { return Math[k](th); }),
      hint: f === 'tan' ? '1 + tan^2θ = {1/cos^2θ}。鈍角では cos θ < 0' : 'sin^2θ + cos^2θ = 1。鈍角では cos θ < 0、sin θ > 0',
      explain: ex,
      mistakes: U.mistakes(ans, [{ answers: ask.map(function (k) { return k === 'sin' ? S(si) : S(neg(vals[k])); }), tag: 'quadrant-sign', msg: '鈍角の ときの ' + { sin: 'cos θ と tan θ', cos: 'tan θ', tan: 'cos θ' }[f] + ' の 符号を 見直そう' },
        f === 'tan' ? { answers: [S(neg(co)), S(neg(si))], tag: 'quadrant-sign', msg: 'cos^2θ から √ を はずすときに、θ が 鈍角であることを 使って 符号を 見直そう' }
          : f === 'sin' ? { answers: [S(co), S(neg(ta))], tag: 'tan-sign-div', msg: 'tan θ = sin θ ÷ cos θ の 計算で、cos θ の 符号も 入れたか 見直そう' }
            : { answers: [S(neg(si)), S(neg(ta))], tag: 'sin-neg', msg: 'sin θ は 半円の 点の y 座標から 決まるので、その 符号を 見直そう' }])
    };
  }
};
const OBSQ_RA = pairs(RA_SIN, RA_SIN.concat(['3/4']));
function obVal(v) { return v[0] === 'cos' ? neg(P(v[1])) : P(v[1]); }
types['ob-sq'] = {
  name: '鈍角 θ で、sin(cos)から cos^2θ(sin^2θ)', level: 1,
  gen: function (R) { const v = pickMix(R, OBSQ_RA, SQ_RT, 0.65), g = obVal(v); return sqQ('θ', OBTUSE, v[0], g, v[0] === 'sin' ? Math.PI - Math.asin(num(g)) : Math.acos(num(g))); }
};
types['ob-root'] = {
  name: '鈍角 θ で、cos^2θ(sin^2θ)から cos θ(sin θ)。符号に 注意', level: 1,
  gen: function (R) { const v = pickMix(R, OBSQ_RA, ROOT_RT, 0.65); return rootQ('θ', OBTUSE, v[0], obVal(v), true); }
};
types['ob-tan'] = {
  name: '鈍角 θ で、tan θ = {sin θ/cos θ} を 使う', level: 1,
  gen: function (R) { const v = pickMix(R, OB_PICK, PICK_RT, 0.55), si = P(v[1]), co = neg(P(v[2])); return pickQ('θ', OBTUSE, v[0], si, co, Math.atan2(num(si), num(co))); }
};

/* ==================== ④ 正弦・余弦の神殿 ==================== */
/* 神殿から 先は 計算用紙を 使う(2026-12-24 先生の指示)。opt なし = 1手の 問題(にがて特訓・ペットの ごはんにも 出る)、opt の paper = 紙で 解く 問題(式を 自分で 立てる)、
   exam = 魔王だけ(考査と 同じ 流れ)、big = 13・17 の 分母。2乗する 数は 15 まで(17 だけ 例外)、答えの 分母は 5 まで。どれが 重い(3手 以上)かは コースの heavy。
   昨年度の 考査の 数は、紙の 問題でも 1手の 問題でも 出さない(cosPair・SURV_NG・QUADS などの 条件を どちらにも 使う) */
function paper(opt) { return !!(opt && opt.paper); }
function par(x) { return x.p < 0 ? '(' + one(x) + ')' : one(x); }
const LET = ['a', 'b', 'c'];
function up(s) { return s.toUpperCase(); }
types['tr-R'] = {
  name: '正弦定理で 外接円の半径 R', level: 1,
  gen: function (R, opt) {
    if (paper(opt)) return sineRPaper(R);
    const v = pickUntil(function () { return [R.int(1, 8), R.pick(FAM), R.pick(LET)]; }, function (v) { return !(v[0] === 6 && v[1] === 30); }, [5, 150, 'a']);
    const Rr = v[0], d = v[1], k = v[2], side = mul(V(2 * Rr), tri('sin', d)), K = up(k), o = (180 - d) / 2;
    const ang = K === 'A' ? { A: d, B: o } : K === 'B' ? { A: o, B: d } : { A: o, B: o }, lab = {}; lab[k] = S(side); lab[K] = d + '°';
    return {
      text: '△ABC において ' + k + ' = ' + mk(side) + '、' + K + ' = ' + d + '° のとき、外接円の 半径 R を 求めよ。', fig: triFig(ang, lab, null, true), form: 'R = □', answers: [N(Rr)], keys: ['√'],
      num: [num(side) / (2 * Math.sin(d * RAD))], hint: '正弦定理 {' + k + '/sin ' + K + '} = 2R',
      explain: ['正弦定理より 2R = {' + k + '/sin ' + K + '} = ' + mk(side) + ' ÷ ' + one(tri('sin', d)) + ' = ' + (2 * Rr), 'R = ' + Rr],
      mistakes: U.mistakes([N(Rr)], [{ answers: [N(2 * Rr)], tag: 'sine-2R', msg: 'それは 2R。2 で 割ろう' }])
    };
  }
};
/* 紙: 1辺と、その 向かいで ない 2つの角 → 残りの角 → R */
function sineRPaper(R) {
  const v = pickUntil(function () { const d = R.pick(FAM), e = R.pick([15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 75, 80, 100, 105]); return [R.int(2, 10), d, e, R.shuffle(LET.slice())]; },
    function (v) { const z = 180 - v[1] - v[2]; return z >= 15 && z !== v[2] && !(v[0] === 6 && v[1] === 30); }, [5, 60, 75, ['a', 'b', 'c']]);
  const Rr = v[0], d = v[1], e = v[2], z = 180 - d - e, k = v[3][0], K = up(k), E = up(v[3][1]), F = up(v[3][2]), side = mul(V(2 * Rr), tri('sin', d)), angs = {}, lab = {};
  angs[K] = d; angs[E] = e; angs[F] = z; lab[k] = S(side); lab[E] = e + '°'; lab[F] = z + '°';
  const two = [E, F].sort().map(function (X) { return X + ' = ' + angs[X] + '°'; }).join('、');
  return {
    text: '△ABC において ' + k + ' = ' + mk(side) + '、' + two + ' のとき、外接円の 半径 R を 求めよ。', fig: triFig(angs, lab, null, true), form: 'R = □', answers: [N(Rr)], keys: ['√', '分数'],
    num: [num(side) / Math.sin(Math.PI - (e + z) * RAD) / 2], hint: '正弦定理は 向かい合う 辺と 角を 使う。まず ' + K + ' を 求める',
    explain: [K + ' = 180° - (' + [E, F].sort().map(function (X) { return angs[X] + '°'; }).join(' + ') + ') = ' + d + '°', '正弦定理より 2R = {' + k + '/sin ' + K + '} = ' + mk(side) + ' ÷ ' + one(tri('sin', d)) + ' = ' + (2 * Rr), 'R = ' + Rr],
    mistakes: U.mistakes([N(Rr)], [{ answers: [N(2 * Rr)], tag: 'sine-2R', msg: '正弦定理の 右辺が R か 2R かを 見直そう' },
      FAM.indexOf(z) >= 0 || FAM.indexOf(e) >= 0 ? { answers: [S(div(side, mul(V(2), tri('sin', FAM.indexOf(z) >= 0 ? z : e))))], tag: 'sine-pair', msg: k + ' と 組に する 角が、' + k + ' の 向かいの角に なって いるか 見直そう' } : null])
  };
}
const SIDES = ['2', '3', '4', '6', '√2', '√3', '√6', '2√2', '2√3', '3√2', '4√2', '3√3'], SIDES1 = ['2', '3', '4', '5', '7', '√2', '√3', '2√2', '2√3', '3√2', '3√3'];
types['tr-sine'] = {
  name: '正弦定理で 辺の長さ(2つの角と 1辺)', level: 2,
  gen: function (R, opt) {
    /* 1手: 割る ほうの 角は 30°(÷ {1/2} = 2倍)で、√ は 1つだけ か 同じ √。紙: 残りの角から 求める形を 半分、割り算と かけ算 */
    const pp = paper(opt), v = pickUntil(function () {
      const X = pp ? R.pick([30, 45, 60, 120, 135]) : 30, Y = R.pick([30, 45, 60, 120, 135]), ks = R.pick(pp ? SIDES : SIDES1), L = R.shuffle(LET.slice()), third = pp && R.chance(0.5);
      return [X, Y, ks, L, third];
    }, function (v) {
      const sY = tri('sin', v[1]), k = P(v[2]), Z = 180 - v[0] - v[1];
      if (v[0] === v[1] || Z <= 0) return false;
      const a = mul(div(k, tri('sin', v[0])), sY);
      if (a.q !== 1 || num(a) > 12) return false;
      if (v[4] && FAM.concat([75, 90, 105]).indexOf(Z) < 0) return false;
      return pp ? v[4] || v[0] !== 30 : k.r === 1 || k.r === sY.r;
    }, [30, 45, '4', ['b', 'a', 'c'], pp]);
    const X = v[0], Y = v[1], k = v[2], kn = v[3][0], an = v[3][1], tn = v[3][2], Z = 180 - X - Y, ans = S(mul(div(P(k), tri('sin', X)), tri('sin', Y)));
    const angs = {}; angs[up(kn)] = X; angs[up(an)] = Y; angs[up(tn)] = Z;
    const lab = {}; lab[kn] = k; if (v[4]) { lab[up(an)] = Y + '°'; lab[up(tn)] = Z + '°'; } else { lab[up(kn)] = X + '°'; lab[up(an)] = Y + '°'; }
    const two = (v[4] ? [up(an), up(tn)] : [up(kn), up(an)]).sort(), given = two.map(function (x) { return x + ' = ' + angs[x] + '°'; }).join('、');
    const ex = ['正弦定理より {' + an + '/sin ' + Y + '°} = {' + kn + '/sin ' + X + '°}', an + ' = ' + mk(k) + ' ÷ ' + one(tri('sin', X)) + ' × ' + one(tri('sin', Y)) + ' = ' + mk(ans)];
    if (v[4]) ex.unshift(up(kn) + ' = 180° - (' + angs[two[0]] + '° + ' + angs[two[1]] + '°) = ' + X + '°');
    return {
      text: '△ABC において ' + kn + ' = ' + mk(k) + '、' + given + ' のとき、' + an + ' を 求めよ。', fig: triFig({ A: angs.A, B: angs.B }, lab, an), form: an + ' = □', answers: [ans], keys: ['√', '分数'],
      num: [num(P(k)) * Math.sin(Y * RAD) / Math.sin(X * RAD)], hint: v[4] ? 'まず 残りの角 ' + up(kn) + ' を 求め、正弦定理 {a/sin A} = {b/sin B}' : '正弦定理 {' + an + '/sin ' + up(an) + '} = {' + kn + '/sin ' + up(kn) + '}',
      explain: ex.slice(0, 3),
      mistakes: U.mistakes([ans], [{ answers: [S(mul(div(P(k), tri('sin', Y)), tri('sin', X)))], tag: 'sine-inv', msg: '分母と 分子が 逆。{' + an + '/sin ' + up(an) + '} = {' + kn + '/sin ' + up(kn) + '} の 形に しよう' },
        v[4] && Z !== 75 && Z !== 105 ? { answers: [S(mul(div(P(k), tri('sin', Z)), tri('sin', Y)))], tag: 'sine-pair', msg: kn + ' と 組に する 角が、' + kn + ' の 向かいの角に なって いるか 見直そう' } : null])
    };
  }
};
/* 余弦定理の 2辺と間の角(三辺目の 2乗が 整数になる組) */
function cosPair(R) {
  return pickUntil(function () {
    const d = R.pick(FAM), r = d === 45 || d === 135 ? 2 : d === 30 || d === 150 ? 3 : 1;
    const x = r === 1 ? N(R.int(1, 8)) : (R.int(1, 3) === 1 ? '' : R.int(2, 3)) + '√' + r, y = N(R.int(1, 8));
    const L = R.shuffle(LET.slice()), t2 = addQ(addQ(sq(P(x)), sq(P(y))), neg(mul(V(2), mul(mul(P(x), P(y)), tri('cos', d)))));
    return { d: d, x: x.replace(/^1√/, '√'), y: y, L: L, t2: t2 };
  }, function (o) {
    const xs = S(P(o.x)), set = [xs, o.y, S(sqrtQ(o.t2))].sort().join();
    return o.t2.r === 1 && o.t2.q === 1 && o.t2.p > 0 && o.t2.p <= 100 && xs !== o.y && set !== ['3', '5', '7'].sort().join() &&
      !(o.d === 135 && sameSet([xs, o.y], ['5', '2√2'])) && !(o.d === 30 && sameSet([xs, o.y], ['4', '3']));
  }, { d: 60, x: '3', y: '5', L: ['a', 'b', 'c'], t2: V(19) });
}
/* 余弦定理の 1手の 問題で 使う:cosPair に 名前と 図を そろえた もの */
function cosSet(R, ok) {
  const o = ok ? pickUntil(function () { return cosPair(R); }, ok, { d: 60, x: '3', y: '5', L: ['a', 'b', 'c'], t2: V(19) }) : cosPair(R), x = S(P(o.x)), y = o.y, z = sqrtQ(o.t2), lens = {}, sides = {};
  if (o.L[0] > o.L[1]) o.L = [o.L[1], o.L[0], o.L[2]];            // 2bc・2ca の 文字は abc の 順に
  lens[o.L[0]] = num(P(x)); lens[o.L[1]] = Number(y); lens[o.L[2]] = num(z); sides[o.L[0]] = x; sides[o.L[1]] = y; sides[o.L[2]] = S(z);
  return { d: o.d, x: x, y: y, z: z, t2: o.t2, xn: o.L[0], yn: o.L[1], zn: o.L[2], Z: up(o.L[2]), lens: lens, sides: sides, shape: shape3(lens.a, lens.b, lens.c), cs: tri('cos', o.d), mid: mul(V(2), mul(mul(P(x), P(y)), tri('cos', o.d))) };
}
function cosRule(o) { return o.zn + '^2 = ' + o.xn + '^2 + ' + o.yn + '^2 - 2' + o.xn + o.yn + ' cos ' + o.Z; }
function cosAng(o) { return 'cos ' + o.Z + ' = {' + o.xn + '^2 + ' + o.yn + '^2 - ' + o.zn + '^2/2' + o.xn + o.yn + '}'; }
function csideFill(R) {                          // 1手: 余弦定理の 式の 空欄に 数を 入れる
  const o = cosSet(R), x = o.x, y = o.y, d = o.d, whole = P(x).r === 1, kind = R.pick(whole ? ['side', 'ang', 'two'] : ['side', 'ang']), head = o.zn + '^2 = ' + sqm(x) + ' + ' + sqm(y) + ' - ', xy = P(x).p * Number(y);
  const full = head + '2 × ' + mk(x) + ' × ' + y + ' × cos ' + d + '°', lab = {}; lab[o.xn] = x; lab[o.yn] = y; lab[o.Z] = d + '°';
  const z2 = o.lens[o.zn] * o.lens[o.zn], sum = num(P(x)) * num(P(x)) + y * y, ans = kind === 'side' ? y : kind === 'ang' ? N(d) : N(2 * xy);
  return {
    text: '△ABC において ' + o.xn + ' = ' + mk(x) + '、' + o.yn + ' = ' + y + '、' + o.Z + ' = ' + d + '° である。余弦定理で ' + o.zn + ' を 求める 式の 空欄に 入る 数を 答えよ。', fig: triFig(o.shape, lab, o.zn),
    form: kind === 'side' ? head + '2 × ' + mk(x) + ' × □ × cos ' + d + '°' : kind === 'ang' ? head + '2 × ' + mk(x) + ' × ' + y + ' × cos □°' : head + '□ × cos ' + d + '°', answers: [ans], keys: ['√'],
    num: [kind === 'ang' ? Math.round(Math.acos((sum - z2) / (2 * num(P(x)) * y)) / RAD * 1e6) / 1e6 : (sum - z2) / Math.cos(d * RAD) / (kind === 'side' ? 2 * num(P(x)) : 1)], hint: '余弦定理 ' + cosRule(o),
    explain: ['余弦定理 ' + cosRule(o), full],
    mistakes: U.mistakes([ans], [kind === 'side' ? { answers: [x], tag: 'cos-pair', msg: '2 の あとに かける 2つの辺が、' + o.Z + ' を はさむ 2辺に なって いるか 見直そう' }
      : kind === 'ang' ? { answers: [N(180 - d)], tag: 'cos-angle', msg: 'cos の 角が、' + o.zn + ' の 向かいの角に なって いるか 見直そう' }
        : { answers: [N(xy)], tag: 'cos-two', msg: '余弦定理の さいごの 部分に ある 2 を かけたか 見直そう' }])
  };
}
function csideRoot(R) {                          // 1手: c^2 = 4 + 25 - 10 → c
  const o = cosSet(R, function (o) { const z = sqrtQ(o.t2); return o.t2.p <= 50 && (z.r === 1 || z.p === 1); }), a = num(sq(P(o.x))), b = num(sq(P(o.y))), m = o.mid.p, ans = S(o.z), t = Math.round(a) + ' + ' + Math.round(b) + (m > 0 ? ' - ' : ' + ') + Math.abs(m), w = Math.round(a + b + m);
  return {
    text: '△ABC で 余弦定理を 使うと、つぎの 式に なった。' + o.zn + ' の 長さを 求めよ。', expr: o.zn + '^2 = ' + t, form: o.zn + ' = □', answers: [ans], keys: ['√'],
    num: [Math.sqrt(o.lens[o.xn] * o.lens[o.xn] + o.lens[o.yn] * o.lens[o.yn] - 2 * o.lens[o.xn] * o.lens[o.yn] * Math.cos(o.d * RAD))], hint: '右辺を 計算して、2乗すると その数に なる 正の数を 考える',
    explain: [o.zn + '^2 = ' + t + ' = ' + S(o.t2), o.zn + ' > 0 だから ' + o.zn + ' = ' + mk(ans)],
    mistakes: U.mistakes([ans], [{ answers: [S(o.t2)], tag: 'sq-forget', msg: 'きかれているのが ' + o.zn + '^2 か ' + o.zn + ' か、問題文を 見直そう' }, w > 0 ? { answers: [S(sqrtQ(V(w)))], tag: 'cos-sign', msg: '式の さいごの 数を 足すのか 引くのか、符号を 見直そう' } : null])
  };
}
types['tr-cside'] = {
  name: '余弦定理で 辺の長さ(2辺と その間の角)', level: 2,
  gen: function (R, opt) {
    if (!paper(opt)) return R.chance(0.5) ? csideFill(R) : csideRoot(R);
    const o = cosSet(R), d = o.d, x = o.x, y = o.y, zn = o.zn, Z = o.Z, ans = S(o.z), cs = o.cs, mid = o.mid, lab = {}; lab[o.xn] = x; lab[o.yn] = y; lab[Z] = d + '°';
    const wrong = addQ(addQ(sq(P(x)), sq(P(y))), mid);
    return {
      text: '△ABC において ' + o.xn + ' = ' + mk(x) + '、' + o.yn + ' = ' + y + '、' + Z + ' = ' + d + '° のとき、' + zn + ' を 求めよ。', fig: triFig(o.shape, lab, zn), form: zn + ' = □', answers: [ans], keys: ['√'],
      num: [Math.sqrt(o.lens[o.xn] * o.lens[o.xn] + o.lens[o.yn] * o.lens[o.yn] - 2 * o.lens[o.xn] * o.lens[o.yn] * Math.cos(d * RAD))],
      hint: '余弦定理 ' + cosRule(o),
      explain: [zn + '^2 = ' + sqm(x) + ' + ' + sqm(y) + ' - 2 × ' + mk(x) + ' × ' + y + ' × ' + par(cs), zn + '^2 = ' + S(sq(P(x))) + ' + ' + S(sq(P(y))) + (mid.p > 0 ? ' - ' : ' + ') + S(V(Math.abs(mid.p), mid.q, mid.r)) + ' = ' + S(o.t2), zn + ' > 0 だから ' + zn + ' = ' + mk(ans)],
      mistakes: U.mistakes([ans], [wrong.p > 0 && wrong.r === 1 ? { answers: [S(sqrtQ(wrong))], tag: 'cos-sign', msg: '- 2' + o.xn + o.yn + ' cos ' + Z + ' の 符号に 注意(cos ' + d + '° = ' + show(cs) + ')' } : null, { answers: [S(o.t2)], tag: 'sq-forget', msg: 'それは ' + zn + '^2。√ を とろう' }])
    };
  }
};
function cangFill(R) {                           // 1手: cos の 式の 空欄に 数を 入れる
  const o = cosSet(R), whole = P(o.x).r === 1, kind = R.chance(0.5) && whole ? 'two' : 'opp', xy = P(o.x).p * Number(o.y), z = S(o.z), ans = kind === 'opp' ? z : N(2 * xy), s = o.sides, top = sqm(o.x) + ' + ' + sqm(o.y) + ' - ', z2 = o.lens[o.zn] * o.lens[o.zn];
  return {
    text: '△ABC において a = ' + mk(s.a) + '、b = ' + mk(s.b) + '、c = ' + mk(s.c) + ' である。余弦定理で cos ' + o.Z + ' を 求める 式の 空欄に 入る 数を 答えよ。', fig: triFig(o.shape, { a: s.a, b: s.b, c: s.c }, o.Z),
    form: 'cos ' + o.Z + ' = {' + top + (kind === 'opp' ? '□^2/2 × ' + mk(o.x) + ' × ' + o.y : sqm(z) + '/□') + '}', answers: [ans], keys: ['√'],
    num: [kind === 'opp' ? Math.sqrt(z2) : (num(P(o.x)) * num(P(o.x)) + o.y * o.y - z2) / Math.cos(o.d * RAD)], hint: '余弦定理 ' + cosAng(o),
    explain: ['余弦定理 ' + cosAng(o), 'cos ' + o.Z + ' = {' + top + sqm(z) + '/2 × ' + mk(o.x) + ' × ' + o.y + '}'],
    mistakes: U.mistakes([ans], kind === 'opp' ? [{ answers: [o.x], tag: 'cos-pair', msg: '引くのが、' + o.Z + ' の 向かいの辺に なって いるか 見直そう' }, { answers: [S(o.t2)], tag: 'sq-twice', msg: '空欄の 右上に 2乗が ついて いるか 見直そう' }]
      : [{ answers: [N(xy)], tag: 'cos-two', msg: '分母の 2 を かけたか 見直そう' }])
  };
}
/* [2辺, 2辺, 向かいの辺]。cos の 分母は 5 まで */
const CANG = (function () {
  const o = []; for (let x = 2; x <= 9; x++) for (let y = x + 1; y <= 9; y++) for (let z = 2; z <= 10; z++) {
    const c = V(x * x + y * y - z * z, 2 * x * y); if (z >= x + y || z <= y - x || !c.p || c.q > 5 || Math.abs(c.p) + '/' + c.q === '4/5' || sameSet([x, y, z], [3, 5, 7])) continue; o.push([x, y, z]);
  } return o;
})();
function cangVal(R) {                            // 1手: cos C = (4 + 25 - 19)/20 の 値
  const v = R.pick(CANG), K = R.pick(['A', 'B', 'C']), x = v[0], y = v[1], z = v[2], c = V(x * x + y * y - z * z, 2 * x * y), ans = S(c), top = x * x + y * y - z * z;
  return {
    text: '△ABC で 余弦定理を 使うと、つぎの 式に なった。cos ' + K + ' の 値を 求めよ。', expr: 'cos ' + K + ' = {' + x * x + ' + ' + y * y + ' - ' + z * z + '/' + 2 * x * y + '}', form: 'cos ' + K + ' = □', answers: [ans], keys: ['分数'],
    num: [Math.cos(shape3(z, x, y).A * RAD)], hint: '分子を 計算して、約分する。符号に 注意',
    explain: ['分子は ' + x * x + ' + ' + y * y + ' - ' + z * z + ' = ' + top, 'cos ' + K + ' = {' + top + '/' + 2 * x * y + '} = ' + mk(c)].map(function (l) { return l.replace('{-', '-{'); }),
    mistakes: U.mistakes([ans], [{ answers: [S(neg(c))], tag: 'cos-sign', msg: '分子の 計算で、答えが 正か 負かを 見直そう' }, { answers: [N(top)], tag: 'cos-top', msg: '分母で 割ったか 見直そう' }])
  };
}
types['tr-cang'] = {
  name: '余弦定理で 3辺から cos と 角', level: 2,
  gen: function (R, opt) {
    if (!paper(opt)) return R.chance(0.5) ? cangFill(R) : cangVal(R);
    const o = cosSet(R), d = o.d, x = o.x, y = o.y, xn = o.xn, yn = o.yn, zn = o.zn, Z = o.Z, z = S(o.z), cs = o.cs, ans = [S(cs), N(d)], lens = o.lens, sides = o.sides;
    const cv = (lens[xn] * lens[xn] + lens[yn] * lens[yn] - lens[zn] * lens[zn]) / (2 * lens[xn] * lens[yn]);
    const top = addQ(addQ(sq(P(x)), sq(P(y))), neg(o.t2)), bot = mul(V(2), mul(P(x), P(y)));
    return {
      text: '△ABC において a = ' + mk(sides.a) + '、b = ' + mk(sides.b) + '、c = ' + mk(sides.c) + ' のとき、cos ' + Z + ' と ' + Z + ' を 求めよ。', fig: triFig(o.shape, { a: sides.a, b: sides.b, c: sides.c }, Z),
      form: 'cos ' + Z + ' = □, ' + Z + ' = □°', answers: ans, answerShow: [show(cs), null], keys: ['√', '分数'], num: [cv, Math.round(Math.acos(cv) / RAD * 1e6) / 1e6],
      hint: '余弦定理 ' + cosAng(o),
      explain: ['cos ' + Z + ' = {' + sqm(x) + ' + ' + sqm(y) + ' - ' + sqm(z) + '/2 × ' + mk(x) + ' × ' + y + '} = ' + show(div(top, bot)), Z + ' = ' + d + '°'],
      mistakes: U.mistakes(ans, [{ answers: [S(neg(cs)), N(180 - d)], tag: 'cos-sign', msg: '分子は ' + xn + '^2 + ' + yn + '^2 - ' + zn + '^2(求める角の 向かいの辺を 引く)' },
        { answers: [S(cs), N(180 - d)], tag: 'eq-sign', msg: 'cos が 正なら 鋭角、負なら 鈍角に なって いるか、角の ほうを 見直そう' }])
    };
  }
};
types['tr-area'] = {
  name: '三角形の面積 {1/2}bc sin A', level: 1,
  gen: function (R) {
    const o = pickUntil(function () {
      const d = R.pick([30, 45, 60, 120, 135, 150]), r = d === 45 || d === 135 ? 2 : d === 60 || d === 120 ? 3 : 1, x = r === 1 || R.chance(0.5) ? N(R.int(2, 9)) : R.int(1, 3) + '√' + r, y = N(R.int(2, 9));
      return [d, x.replace(/^1√/, '√'), y, R.shuffle(LET.slice())];
    }, function (o) { return !(o[0] === 30 && sameSet([o[1], o[2]], ['4', '3'])) && !(o[0] === 135 && sameSet([o[1], o[2]], ['5', '2√2'])); }, [135, '6', '5', ['b', 'c', 'a']]);
    const d = o[0], x = o[1], y = o[2], xn = o[3][0], yn = o[3][1], K = up(o[3][2]), s = tri('sin', d), ans = S(mul(mul(V(1, 2), mul(P(x), P(y))), s));
    const lab = {}; lab[xn] = x; lab[yn] = y; lab[K] = d + '°';
    const lens = {}; lens[xn] = num(P(x)); lens[yn] = Number(y); lens[o[3][2]] = Math.sqrt(lens[xn] * lens[xn] + lens[yn] * lens[yn] - 2 * lens[xn] * lens[yn] * Math.cos(d * RAD));
    return {
      text: '△ABC において ' + xn + ' = ' + mk(x) + '、' + yn + ' = ' + y + '、' + K + ' = ' + d + '° のとき、面積 S を 求めよ。', fig: triFig(shape3(lens.a, lens.b, lens.c), lab),
      form: 'S = □', answers: [ans], answerShow: [show(ans)], keys: ['√', '分数'], num: [lens[xn] * lens[yn] * Math.sin(d * RAD) / 2],
      hint: 'S = {1/2}' + xn + yn + ' sin ' + K,
      explain: ['S = {1/2}' + xn + yn + ' sin ' + K, 'S = {1/2} × ' + mk(x) + ' × ' + y + ' × ' + one(s) + ' = ' + show(ans)],
      mistakes: U.mistakes([ans], [{ answers: [S(mul(mul(P(x), P(y)), s))], tag: 'area-half', msg: '{1/2} を かけ忘れて いないかな' }, { answers: [S(mul(mul(V(1, 2), mul(P(x), P(y))), mul(tri('cos', d), V(Math.sign(tri('cos', d).p))))) ], tag: 'area-cos', msg: '面積は sin を 使う' }])
    };
  }
};
/* ★面積(角の かわりに sin か cos が 分かっている)。[2辺, 2辺, 値]。面積に 分母が 出ない 組だけ */
function s1List(vals, isCos) {
  const o = [];
  vals.forEach(function (t) {
    const g = P(t), s = isCos ? other(g) : g;
    for (let x = 2; x <= 12; x++) for (let y = x + 1; y <= 12; y++) { const A = mul(V(x * y, 2), s); if (A.q === 1 && num(A) <= 40 && A.p > 1 && A.p <= 24) o.push([x, y, t]); }
  });
  return o;
}
const S1_SIN = s1List(['1/3', '2/3', '1/4', '3/4', '1/5', '2/5', '3/5', '4/5', '√5/3', '√7/4', '√15/4', '√21/5'], false), S1_COS = s1List(['1/3', '2/3', '1/4', '3/4', '1/5', '2/5', '3/5'], true);
types['tr-s1'] = {
  name: '三角形の面積(sin A か cos A が 分かっている)', level: 1,
  gen: function (R, opt) {
    const pp = paper(opt), v = R.pick(pp ? S1_COS : S1_SIN), L = R.shuffle(LET.slice()), swap = R.chance(0.5), x = swap ? v[1] : v[0], y = swap ? v[0] : v[1], xn = L[0] < L[1] ? L[0] : L[1], yn = L[0] < L[1] ? L[1] : L[0], K = up(L[2]);
    const g = pp && R.chance(0.4) ? neg(P(v[2])) : P(v[2]), sn = pp ? other(g) : g, area = mul(V(x * y, 2), sn), ans = S(area), th = pp ? Math.acos(num(g)) : Math.asin(num(g)), lens = {}, lab = {};
    lens[xn] = x; lens[yn] = y; lens[L[2]] = Math.sqrt(x * x + y * y - 2 * x * y * Math.cos(th)); lab[xn] = N(x); lab[yn] = N(y); const co = pp ? V(Math.abs(g.p), g.q, g.r) : other(g);
    const rule = 'S = {1/2}' + xn + yn + ' sin ' + K, calc = 'S = {1/2} × ' + x + ' × ' + y + ' × ' + mk(sn) + ' = ' + mk(ans), s2 = addQ(V(1), neg(sq(sn)));
    return {
      text: '△ABC において ' + xn + ' = ' + x + '、' + yn + ' = ' + y + '、' + (pp ? 'cos ' : 'sin ') + K + ' = ' + mk(g) + ' のとき、面積 S を 求めよ。', fig: triFig(shape3(lens.a, lens.b, lens.c), lab, K), form: 'S = □', answers: [ans], keys: ['√', '分数'],
      num: [x * y * Math.sin(th) / 2], hint: pp ? '面積の 公式に いるのは sin ' + K + '。sin^2' + K + ' + cos^2' + K + ' = 1 から 求める' : rule,
      explain: pp ? ['sin^2' + K + ' = 1 - ' + sqm(S(g)) + ' = ' + mk(sq(sn)), 'sin ' + K + ' > 0 だから sin ' + K + ' = ' + mk(sn), calc] : [rule, calc],
      mistakes: U.mistakes([ans], [{ answers: [S(mul(V(2), area))], tag: 'area-half', msg: '面積の 公式の {1/2} を かけたか 見直そう' },
        pp || s2.p ? { answers: [S(mul(V(x * y, 2), co))], tag: 'area-cos', msg: '面積の 公式で 使うのが sin か cos かを 見直そう' } : null,
        pp ? { answers: [S(mul(V(x * y, 2), sq(sn)))], tag: 'sq-forget', msg: 'sin^2' + K + ' の 値の まま 使って いないか 見直そう' } : null])
    };
  }
};
/* [a, b, c, 使う角]。cos の 分母は 5 まで、面積に 分母が 出ない 組だけ */
const AREA3 = (function () {
  const o = [];
  for (let k = 2; k <= 12; k++) for (let y = 2; y <= 12; y++) for (let z = y; z <= 12; z++) {
    if (k >= y + z || k <= z - y || (k === y && y === z) || sameSet([k, y, z], [3, 5, 7])) continue;
    const c = V(y * y + z * z - k * k, 2 * y * z); if (!c.p || c.q > 5 || Math.abs(c.p) + '/' + c.q === '4/5' || Math.abs(c.p) + '/' + c.q === '1/2') continue;
    const A = mul(V(y * z, 2), other(c)); if (A.q === 1 && A.p <= 24) o.push([k, y, z]);
  }
  return o;
})();
types['tr-area3'] = {
  name: '3辺から cos → sin → 面積', level: 2,
  gen: function (R) {
    const v = R.pick(AREA3), k = R.pick(LET), K = up(k), oth = LET.filter(function (n) { return n !== k; }), sw = R.chance(0.5), y = sw ? v[2] : v[1], z = sw ? v[1] : v[2], sd = {}; sd[k] = v[0]; sd[oth[0]] = y; sd[oth[1]] = z;
    const cs = V(y * y + z * z - sd[k] * sd[k], 2 * y * z), sn = other(cs), area = mul(V(y * z, 2), sn), ans = [S(cs), S(area)];
    const ab = sd.a, bb = sd.b, cb = sd.c, s = (ab + bb + cb) / 2;
    return {
      text: '△ABC において a = ' + ab + '、b = ' + bb + '、c = ' + cb + ' のとき、cos ' + K + ' と 面積 S を 求めよ。', fig: triFig(shape3(ab, bb, cb), { a: N(ab), b: N(bb), c: N(cb) }, K),
      form: 'cos ' + K + ' = □, S = □', answers: ans, keys: ['√', '分数'], num: [(y * y + z * z - sd[k] * sd[k]) / (2 * y * z), Math.sqrt(s * (s - ab) * (s - bb) * (s - cb))],
      hint: '余弦定理で cos ' + K + '、つぎに sin ' + K + '、さいごに 面積の 公式',
      explain: ['cos ' + K + ' = {' + y + '^2 + ' + z + '^2 - ' + sd[k] + '^2/2 × ' + y + ' × ' + z + '} = ' + mk(cs), 'sin^2' + K + ' = 1 - ' + sqm(S(cs)) + ' = ' + mk(sq(sn)) + '、sin ' + K + ' > 0 だから sin ' + K + ' = ' + mk(sn), 'S = {1/2} × ' + y + ' × ' + z + ' × ' + mk(sn) + ' = ' + mk(area)],
      mistakes: U.mistakes(ans, [{ answers: ['*', S(mul(V(y * z, 2), V(Math.abs(cs.p), cs.q))) ], tag: 'area-cos', msg: '面積は sin を 使う。sin^2 + cos^2 = 1 から sin を 求めよう' },
        { answers: ['*', S(mul(V(2), area))], tag: 'area-half', msg: '面積の 公式の {1/2} を かけたか 見直そう' },
        { answers: [S(neg(cs)), '*'], tag: 'cos-sign', msg: '余弦定理の 分子で、求める角の 向かいの辺を 引いて いるか 見直そう' }])
    };
  }
};

/* ==================== 魔王の城(図形の計量) ==================== */
/* 四角形 ABCD(対角線 AC。CD・DA・∠D から AC、AB・BC から ∠B、面積 S)。プログラムの はじめに 組を 探しておく */
const QSIDE = ['1', '2', '3', '4', '5', '6', '7', '8', '√2', '2√2', '3√2', '√3', '2√3', '3√3'];
const QUADS = (function () {
  const by = {};
  [60, 120, 45, 135, 90, 30, 150].forEach(function (d) {
    QSIDE.forEach(function (x) { QSIDE.forEach(function (y) {
      if (x >= y) return;
      const pr = mul(V(2), mul(mul(P(x), P(y)), d === 90 ? V(0) : tri('cos', d)));
      if (pr.r !== 1) return;
      const t2 = addQ(addQ(sq(P(x)), sq(P(y))), neg(pr));
      if (t2.r !== 1 || t2.q !== 1 || t2.p <= 0) return;
      const key = t2.p; (by[key] = by[key] || []).push([x, y, d]);
    }); });
  });
  const out = [];
  Object.keys(by).forEach(function (k) {
    const L = by[k], ac = sqrtQ(V(+k));
    L.forEach(function (dd) { L.forEach(function (bb) {
      if (dd === bb || dd[2] === 90 || bb[2] === 90 || dd[2] === 30 || dd[2] === 150) return;
      const t1 = mul(V(1, 2), mul(mul(P(dd[0]), P(dd[1])), tri('sin', dd[2]))), t2 = mul(V(1, 2), mul(mul(P(bb[0]), P(bb[1])), tri('sin', bb[2])));
      let s = null;
      if (t1.r === t2.r) s = S(mul(V(t1.p * t2.q + t2.p * t1.q, t1.q * t2.q), V(1, 1, t1.r)));
      else if (t1.q === 1 && t2.q === 1) { const a1 = t1.r === 1 ? t1 : t2, a2 = a1 === t1 ? t2 : t1; s = S(a1) + '+' + S(a2); }
      if (!s || !U.parseValue(s) || !U.parseValue(s).simple) return;
      /* 凸になるか(A・C の 両側の角の和が 180° 未満) */
      const ACn = num(ac), ang = function (p, q, opp) { const a = num(P(p)), b = num(P(q)); return [Math.acos((a * a + ACn * ACn - b * b) / (2 * a * ACn)), Math.acos((b * b + ACn * ACn - a * a) / (2 * b * ACn))]; };
      const g1 = ang(dd[1], dd[0]), g2 = ang(bb[0], bb[1]);
      if (!(g1[0] + g2[0] < Math.PI - 0.1 && g1[1] + g2[1] < Math.PI - 0.1)) return;
      const set = [bb[0], bb[1], dd[0], dd[1]].map(function (z) { return S(P(z)); }).sort().join();
      if (set === ['1', '4', '3', '2√2'].sort().join()) return;      // 昨年度の大問16
      out.push({ CD: dd[0], DA: dd[1], D: dd[2], AB: bb[0], BC: bb[1], B: bb[2], AC: S(ac), S: s });
    }); });
  });
  return out;
})();
function quadFig(q, red) {
  const ac = num(P(q.AC)), A = [0, 0], C = [ac, 0];
  const place = function (p, c, sign) { const a = num(P(p)), b = num(P(c)), x = (a * a - b * b + ac * ac) / (2 * ac), y = Math.sqrt(Math.max(0, a * a - x * x)); return [x, sign * y]; };
  const D = place(q.DA, q.CD, 1), B = place(q.AB, q.BC, -1), ce = [(A[0] + B[0] + C[0] + D[0]) / 4, (A[1] + B[1] + C[1] + D[1]) / 4], k = 0.1 * ac;
  return { type: 'geo', items: [{ t: 'poly', pts: [A, B, C, D] }, { t: 'seg', a: A, b: C, color: red === 'AC' ? 'acc' : 'dim', w: red === 'AC' ? 2.4 : 1.2 }, sideText(A, B, ce, q.AB, k), sideText(B, C, ce, q.BC, k), sideText(C, D, ce, q.CD, k), sideText(D, A, ce, q.DA, k),
    { t: 'angle', at: D, a: C, b: A, label: q.D + '°' }, { t: 'angle', at: B, a: A, b: C, label: red === 'B' ? '' : '', color: red === 'B' ? 'acc' : undefined },
    pnt(A, 'A', ce), pnt(B, 'B', ce), pnt(C, 'C', ce), pnt(D, 'D', ce)] };
}
/* 紙で 計算できる 組: AC^2 は 100 まで。魔王の 面積は 1つの 数(和の 形で なく、分母も ない) */
const QUAD_Z = QUADS.filter(function (q) { return sq(P(q.AC)).p <= 100; }), QUAD_M = QUAD_Z.filter(function (q) { return !/[+/]/.test(q.S); });
types['quad'] = {
  name: '四角形の 対角線・角・面積(2つの三角形に 分ける)', level: 4,
  gen: function (R, opt) {
    /* 城の ザコ: 対角線 AC → ∠B。魔王(exam): 対角線 AC → ∠B → 面積の 和(∠B が いる ことは 問題文に 書かない) */
    const ex = !!(opt && opt.exam), q = R.pick(ex ? QUAD_M : QUAD_Z), AB = P(q.AB), BC = P(q.BC), CD = P(q.CD), DA = P(q.DA), ac2 = sq(P(q.AC)), cB = tri('cos', q.B);
    const acv = Math.sqrt(num(CD) ** 2 + num(DA) ** 2 - 2 * num(CD) * num(DA) * Math.cos(q.D * RAD)), Bv = Math.acos((num(AB) ** 2 + num(BC) ** 2 - acv * acv) / (2 * num(AB) * num(BC)));
    const t1 = mul(V(1, 2), mul(mul(AB, BC), tri('sin', q.B))), t2 = mul(V(1, 2), mul(mul(CD, DA), tri('sin', q.D))), w = addQ(mul(V(2), addQ(sq(CD), sq(DA))), neg(ac2));
    const e1 = '△ACD で AC^2 = ' + sqm(S(CD)) + ' + ' + sqm(S(DA)) + ' - 2 × ' + mk(CD) + ' × ' + mk(DA) + ' × cos ' + q.D + '° = ' + S(ac2) + '、AC = ' + mk(q.AC);
    const e2 = '△ABC で cos ∠ABC = {' + sqm(S(AB)) + ' + ' + sqm(S(BC)) + ' - ' + S(ac2) + '/2 × ' + mk(AB) + ' × ' + mk(BC) + '} = ' + show(cB) + '、∠ABC = ' + q.B + '°';
    const text = '図の 四角形 ABCD で、AB = ' + mk(AB) + '、BC = ' + mk(BC) + '、CD = ' + mk(CD) + '、DA = ' + mk(DA) + '、∠D = ' + q.D + '° である。', signB = { answers: ['*', N(180 - q.B)], tag: 'cos-sign', msg: 'cos ∠ABC の 符号と、鋭角か 鈍角かを 見直そう' };
    const m1 = { answers: [S(ac2), '*'], tag: 'sq-forget', msg: 'AC^2 の 値の まま 答えて いないか 見直そう' }, m2 = w.p > 0 ? { answers: [S(sqrtQ(w)), '*'], tag: 'cos-sign', msg: '余弦定理の - 2 × … × cos ' + q.D + '° の 符号を 見直そう' } : null;
    if (!ex) {
      const ans = [q.AC, N(q.B)];
      return { text: text + '対角線 AC の 長さと ∠ABC の 大きさを 求めよ。', fig: quadFig(q, 'AC'), form: 'AC = □, ∠ABC = □°', answers: ans, keys: ['√', '分数'], num: [acv, Math.round(Bv / RAD * 1e6) / 1e6],
        hint: '△ACD で AC、つぎに △ABC で cos ∠ABC(どちらも 余弦定理)', explain: [e1, e2], mistakes: U.mistakes(ans, [signB, m1, m2]) };
    }
    const ans = [q.AC, q.S];
    return { text: text + '対角線 AC の 長さと、四角形 ABCD の 面積 S を 求めよ。', fig: quadFig(q, 'AC'), form: 'AC = □, S = □', answers: ans, keys: ['√', '分数'], num: [acv, num(DA) * num(CD) * Math.sin(q.D * RAD) / 2 + num(AB) * num(BC) * Math.sin(Bv) / 2],
      hint: '対角線で 2つの三角形に 分ける。△ABC の 面積には、∠ABC が いる', explain: [e1, e2, 'S = △ABC + △ACD = ' + mk(t1) + ' + ' + mk(t2) + ' = ' + mk(q.S)],
      mistakes: U.mistakes(ans, [{ answers: ['*', S(t1)], tag: 'quad-half', msg: '2つの三角形の 面積を 両方 足したか 見直そう' }, { answers: ['*', S(mul(V(2), P(q.S)))], tag: 'area-half', msg: '面積の 公式の {1/2} を かけたか 見直そう' }, m1]) };
  }
};
/* 測量:2地点 B、C から A を見る(∠B、∠C、BC)。求める辺の 向かいの角は 有名角 */
const SURV = [[75, 45, 'AB'], [45, 75, 'AC'], [60, 75, 'AC'], [75, 60, 'AB'], [30, 105, 'AC'], [105, 30, 'AB'], [45, 45, 'AB'], [30, 30, 'AB']];
const SURV_NG = ['200,60,75', '100,60,75', '30,45,75', '20,60,45', '600,75,45', '60,45,75'];
types['survey'] = {
  name: '測量(正弦定理で 距離、三角比で 高さ)', level: 4,
  gen: function (R, opt) {
    /* 城の ザコ: 距離(残りの角 → 正弦定理)。魔王(exam): 距離 → 高さ。答えに 分母が 出ない 長さだけ */
    const ex3 = !!(opt && opt.exam), v = pickUntil(function () { return [R.pick([10, 20, 30, 40, 50, 60, 80, 90, 100, 120, 150]), R.pick(SURV), ex3, R.pick([30, 45, 60])]; }, function (v) {
      const s = v[1], d = mul(div(V(v[0]), tri('sin', 180 - s[0] - s[1])), tri('sin', s[2] === 'AB' ? s[1] : s[0]));
      return SURV_NG.indexOf(v[0] + ',' + s[0] + ',' + s[1]) < 0 && d.q === 1 && (!ex3 || mul(d, tri('sin', v[3])).q === 1);
    }, [60, SURV[0], ex3, 30]);
    const L = v[0], Bd = v[1][0], Cd = v[1][1], side = v[1][2], A = 180 - Bd - Cd, opp = side === 'AB' ? Cd : Bd, at = side === 'AB' ? 'B' : 'C';
    const dist = mul(div(V(L), tri('sin', A)), tri('sin', opp)), h = mul(dist, tri('sin', v[3])), ask = v[2];
    const dn = L * Math.sin(opp * RAD) / Math.sin(A * RAD), lab = { a: L + ' m', B: Bd + '°', C: Cd + '°' };
    const ex = ['∠BAC = 180° - (' + Bd + '° + ' + Cd + '°) = ' + A + '°', '正弦定理より ' + side + ' = ' + L + ' × {sin ' + opp + '°/sin ' + A + '°} = ' + show(dist) + ' (m)'];
    if (ask) ex.push('高さ AH = ' + side + ' × sin ' + v[3] + '° = ' + show(h) + ' (m)');
    return {
      text: L + ' m 離れた 2地点 B、C から 山頂 A を 見ると、∠ABC = ' + Bd + '°、∠ACB = ' + Cd + '° であった。' + (ask ? 'また、' + at + ' から A を 見上げた角は ' + v[3] + '° であった。山の高さ AH を 求めよ。' : side[0] + '、' + side[1] + ' 間の 距離を 求めよ。'),
      fig: triFig({ A: A, B: Bd }, lab, side === 'AB' ? 'c' : 'b'), form: (ask ? 'AH' : side) + ' = □ m', answers: [S(ask ? h : dist)], answerShow: [show(ask ? h : dist)], keys: ['√', '分数'],
      num: [ask ? dn * Math.sin(v[3] * RAD) : dn], hint: ask ? 'まず 正弦定理で ' + side + '、つぎに 高さ = ' + side + ' × sin(見上げた角)' : 'まず 残りの角 ∠BAC を 求めて、正弦定理',
      explain: ex,
      mistakes: U.mistakes([S(ask ? h : dist)], [ask ? { answers: [S(dist)], tag: 'survey-height', msg: 'それは ' + side + ' の 長さ。見上げた角の sin を かけて 高さに しよう' } : { answers: [S(mul(div(V(L), tri('sin', opp)), tri('sin', A)))], tag: 'sine-inv', msg: '分母と 分子が 逆。向かい合う 辺と角を 組にしよう' }])
    };
  }
};
types['bisect'] = {
  name: '角の二等分線の長さ AD(面積の和で)', level: 4,
  gen: function (R) {
    const v = pickUntil(function () { return [R.pick([60, 120, 90]), R.int(2, 12), R.int(2, 12)]; }, function (v) { const k = v[0] + ',' + Math.min(v[1], v[2]) + ',' + Math.max(v[1], v[2]); return v[1] !== v[2] && k !== '60,3,4' && k !== '120,3,5' && v[1] * v[2] <= 60 && V(v[1] * v[2], v[1] + v[2]).q <= 5; }, [120, 6, 3]);
    const d = v[0], c = v[1], b = v[2], h = d / 2, ad = mul(V(b * c, b + c), div(tri('sin', d), tri('sin', h))), ans = S(ad);
    const bc = Math.sqrt(b * b + c * c - 2 * b * c * Math.cos(d * RAD)), sh = shape3(bc, b, c);
    return {
      text: '△ABC で、∠A の 二等分線と 辺 BC の 交点を D とする。AB = ' + c + '、AC = ' + b + '、∠A = ' + d + '° のとき、AD の 長さを 求めよ。',
      fig: triFig(sh, { b: N(b), c: N(c), A: d + '°' }, null, false, function (p) { const D = [p.B[0] + (p.C[0] - p.B[0]) * c / (b + c), 0]; return [{ t: 'seg', a: p.A, b: D, color: 'acc', w: 2.4 }, { t: 'point', p: D, label: 'D', pos: 's' }]; }),
      form: 'AD = □', answers: [ans], keys: ['√', '分数'], num: [2 * b * c * Math.cos(h * RAD) / (b + c)],
      hint: '△ABC = △ABD + △ADC を、AD を 使って 表す',
      explain: ['△ABC = △ABD + △ADC より {1/2} × ' + c + ' × ' + b + ' × sin ' + d + '° = {1/2} × ' + c + ' × AD × sin ' + h + '° + {1/2} × ' + b + ' × AD × sin ' + h + '°',
        '両辺を 2倍して ' + c * b + ' × ' + one(tri('sin', d)) + ' = ' + (b + c) + ' × AD × ' + one(tri('sin', h)), 'AD = ' + mk(ans)],
      mistakes: U.mistakes([ans], [{ answers: [U.fracStr(b + c, 2)], tag: 'bisect-avg', msg: 'AB と AC の 平均では ないよ。面積で 考えよう' }, { answers: [S(V(b * c, b + c))], tag: 'bisect-sin', msg: 'sin ' + d + '° と sin ' + h + '° の 比も かけよう' }])
    };
  }
};

/* ==================== 魔王の第2形態:正四面体・四面体(ワーク例題7・演習問題7型) ==================== */
/* 底面 △BCD は 1辺 a の 正三角形、AB = AC = AD = e。H は A から 底面に 下ろした 垂線の足(△BCD の 外接円の 中心) */
const TB = ['3', '6', '2√3', '4√3', '3√2', '6√2', '9'];
function tetPick(R) {
  return pickUntil(function () { const a = R.pick(TB), reg = R.chance(0.5), e = reg ? a : R.pick(['3', '4', '5', '6', '7', '8', '2√3', '3√2', '2√5', '4√2']); return { a: a, e: e, reg: reg }; }, function (o) {
    const bh2 = div(sq(P(o.a)), V(3)), ah2 = addQ(sq(P(o.e)), neg(bh2));
    const t = ah2.p > 0 ? tetData(o) : null; return t && ah2.q === 1 && !/\//.test(t.base + t.vol) && P(t.ah).r <= 15 && P(t.vol).r <= 15 && !(o.reg && o.a === '3') && !(o.a === '6' && o.e === '4') && (o.reg || S(P(o.e)) !== S(P(o.a)));
  }, { a: '6', e: '6', reg: true });
}
function tetData(o) {
  const a = P(o.a), e = P(o.e), bh = sqrtQ(div(sq(a), V(3))), ah = sqrtQ(addQ(sq(e), neg(sq(bh)))), base = mul(V(1, 4), mul(sq(a), V(1, 1, 3))), vol = mul(V(1, 3), mul(base, ah));
  return { a: S(a), e: S(e), bh: S(bh), ah: S(ah), base: S(base), vol: S(vol), an: num(a), en: num(e) };
}
function tetFig(t) {
  const r = t.an / Math.sqrt(3), h = Math.sqrt(t.en * t.en - r * r), v = {};
  v.B = [r * Math.cos(210 * RAD), r * Math.sin(210 * RAD) + r, 0]; v.C = [r * Math.cos(330 * RAD), r * Math.sin(330 * RAD) + r, 0]; v.D = [0, 2 * r, 0]; v.A = [0, r, h]; v.H = [0, r, 0];
  return { type: 'solid', verts: v, edges: ['AB', 'AC', 'AD', 'BC', 'CD', 'DB'], faces: [['B', 'C', 'D'], ['A', 'B', 'C'], ['A', 'C', 'D'], ['A', 'D', 'B']], segs: [{ e: 'AH' }, { e: 'BH' }] };
}
function tetText(t, o) { return (o.reg ? '1辺の 長さが ' + mk(t.a) + ' の 正四面体 ABCD' : 'AB = AC = AD = ' + mk(t.e) + '、BC = CD = DB = ' + mk(t.a) + ' の 四面体 ABCD') + ' がある。頂点 A から 底面 BCD に 下ろした 垂線を AH とする。'; }
types['tt-order'] = {
  name: '四面体の 高さ AH と 体積を 求める 手順の 並べ替え', level: 4,
  gen: function (R) {
    const o = tetPick(R), t = tetData(o);
    return {
      /* 小さい画面(320×568)で 並べ替えの 札が 入るように、図は 付けず、札は 短くする */
      text: tetText(t, o) + '体積 V を 求める 手順を 正しい順に 並べよ。',
      order: ['△ABH、△ACH、△ADH は 合同', 'H は △BCD の 外接円の 中心', '正弦定理で BH を 求める', '三平方の定理で AH を 求める', 'V = {1/3} × △BCD × AH'],
      verify: function () { return close(t.an / Math.sqrt(3), num(P(t.bh))); }, hint: 'まず H が どんな点かを 示し、BH → AH → V の 順に 求める',
      explain: ['H は △BCD の 外接円の 中心(BH = CH = DH)', 'BH(正弦定理)→ AH(三平方の定理)→ V の 順'],
      mistakes: [{ order: [0, 1, 3, 2, 4], tag: 'tet-order', msg: 'AH を 求めるには、先に BH が 必要' }, { order: [2, 0, 1, 3, 4], tag: 'tet-why', msg: 'BH が 外接円の半径に なる 理由(合同)を 先に 示そう' }]
    };
  }
};
types['tt-bh'] = {
  name: '四面体:正弦定理で BH(△BCD の 外接円の半径)', level: 4,
  gen: function (R) {
    const o = tetPick(R), t = tetData(o);
    return {
      text: tetText(t, o) + 'H は △BCD の 外接円の 中心である。BH の 長さを 求めよ。', fig: tetFig(t), form: 'BH = □', answers: [t.bh], keys: ['√', '分数'], num: [t.an / (2 * Math.sin(60 * RAD))],
      hint: '△BCD に 正弦定理 {CD/sin 60°} = 2BH',
      explain: ['△BCD に 正弦定理を 用いて {' + mk(t.a) + '/sin 60°} = 2BH', 'BH = ' + mk(t.a) + ' ÷ (2 × {√3/2}) = ' + mk(t.bh)],
      mistakes: U.mistakes([t.bh], [{ answers: [S(mul(V(2), P(t.bh)))], tag: 'sine-2R', msg: 'それは 2BH(直径)。2 で 割ろう' }, { answers: [S(div(P(t.a), V(2)))], tag: 'tet-half', msg: 'BH は 辺の 半分 では ないよ。正弦定理を 使おう' }])
    };
  }
};
types['tt-ah'] = {
  name: '四面体:三平方の定理で 高さ AH', level: 4,
  gen: function (R) {
    const o = tetPick(R), t = tetData(o), wrong = sqrtQ(addQ(sq(P(t.e)), sq(P(t.bh))));
    return {
      text: tetText(t, o) + 'BH = ' + mk(t.bh) + ' を 使って、AH の 長さを 求めよ。', fig: tetFig(t), form: 'AH = □', answers: [t.ah], keys: ['√', '分数'], num: [Math.sqrt(t.en * t.en - t.an * t.an / 3)],
      hint: '△ABH は ∠AHB = 90° の 直角三角形。AH^2 = AB^2 - BH^2',
      explain: ['△ABH で 三平方の定理より AH^2 = ' + sqm(t.e) + ' - ' + sqm(t.bh) + ' = ' + S(sq(P(t.ah))), 'AH > 0 だから AH = ' + mk(t.ah)],
      mistakes: U.mistakes([t.ah], [{ answers: [S(wrong)], tag: 'pyth-plus', msg: '斜辺は AB。AH^2 = AB^2 - BH^2(引き算)' }, { answers: [S(sq(P(t.ah)))], tag: 'sq-forget', msg: 'それは AH^2。√ を とろう' }])
    };
  }
};
types['tt-vol'] = {
  name: '四面体:体積 V = {1/3} × △BCD × AH', level: 4,
  gen: function (R) {
    const o = tetPick(R), t = tetData(o);
    return {
      text: tetText(t, o) + 'AH = ' + mk(t.ah) + ' を 使って、四面体の 体積 V を 求めよ。', fig: tetFig(t), form: 'V = □', answers: [t.vol], keys: ['√', '分数'], num: [Math.sqrt(3) / 4 * t.an * t.an * Math.sqrt(t.en * t.en - t.an * t.an / 3) / 3],
      hint: '△BCD = {1/2} × ' + mk(t.a) + ' × ' + mk(t.a) + ' × sin 60°',
      explain: ['△BCD = {1/2} × ' + mk(t.a) + ' × ' + mk(t.a) + ' × sin 60° = ' + mk(t.base), 'V = {1/3} × ' + mk(t.base) + ' × ' + mk(t.ah) + ' = ' + mk(t.vol)],
      mistakes: U.mistakes([t.vol], [{ answers: [S(mul(P(t.base), P(t.ah)))], tag: 'vol-third', msg: '錐の 体積は {1/3} を かける' }, { answers: [S(mul(V(1, 3), mul(mul(V(1, 2), sq(P(t.a))), P(t.ah))))], tag: 'vol-base', msg: '底面積は {1/2} × a × a × sin 60°' }])
    };
  }
};

/* ==================== 失われた図形の地下迷宮(発展。考査範囲外) ==================== */
const HERON = [[13, 14, 15], [5, 5, 6], [5, 5, 8], [4, 13, 15], [9, 10, 17], [6, 25, 29], [10, 13, 13], [3, 4, 5], [6, 8, 10], [5, 12, 13], [4, 5, 6], [5, 6, 7], [6, 7, 8], [3, 6, 7], [4, 6, 8]];
function heronArea(a, b, c) { return sqrtQ(V((a + b + c) * (-a + b + c) * (a - b + c) * (a + b - c), 16)); }
types['hx-heron'] = {
  name: '[発展] ヘロンの公式', level: 5,
  gen: function (R) {
    const t = R.pick(HERON), a = t[0], b = t[1], c = t[2], s = V(a + b + c, 2), area = heronArea(a, b, c), ans = S(area);
    return {
      text: '[発展] 3辺の長さが ' + a + '、' + b + '、' + c + ' の 三角形の 面積 S を、ヘロンの公式で 求めよ。', form: 'S = □', answers: [ans], keys: ['√', '分数'],
      num: [(function () { const C = Math.acos((a * a + b * b - c * c) / (2 * a * b)); return a * b * Math.sin(C) / 2; })()],
      hint: 's = {a + b + c/2}、S = √{s(s - a)(s - b)(s - c)}',
      explain: ['s = ' + mk(s), 'S = √{' + mk(s) + '(' + mk(addQ(s, V(-a))) + ')(' + mk(addQ(s, V(-b))) + ')(' + mk(addQ(s, V(-c))) + ')} = ' + mk(ans)],
      mistakes: U.mistakes([ans], [{ answers: [S(sq(area))], tag: 'sq-forget', msg: 'それは S^2。√ を とろう' }])
    };
  }
};
types['hx-incircle'] = {
  name: '[発展] 内接円の半径 r(S = {1/2}r(a + b + c))', level: 5,
  gen: function (R) {
    const t = R.pick(HERON), a = t[0], b = t[1], c = t[2], area = heronArea(a, b, c), r = mul(area, V(2, a + b + c)), ans = S(r);
    return {
      text: '[発展] 3辺の長さが ' + a + '、' + b + '、' + c + '、面積が ' + mk(area) + ' の 三角形の、内接円の 半径 r を 求めよ。', form: 'r = □', answers: [ans], keys: ['√', '分数'], num: [2 * num(area) / (a + b + c)],
      hint: 'S = {1/2}r(a + b + c)',
      explain: ['S = {1/2}r(a + b + c) から ' + mk(area) + ' = {1/2} × r × ' + (a + b + c), 'r = ' + mk(ans)],
      mistakes: U.mistakes([ans], [{ answers: [S(mul(area, V(1, a + b + c)))], tag: 'incircle-half', msg: '{1/2} を 忘れずに。r = {2S/a + b + c}' }])
    };
  }
};
types['hx-ineq'] = {
  name: '[発展] 三角比の 不等式(0° ≦ θ ≦ 180°)', level: 5,
  gen: function (R) {
    const k = R.int(0, 2);
    if (k === 0) {
      const e = R.pick([['1/2', 30], ['√2/2', 45], ['√3/2', 60]]), eq = R.chance(0.5), op = eq ? '≧' : '>', o2 = eq ? '≦' : '<';
      return {
        text: '[発展] 0° ≦ θ ≦ 180° のとき、不等式 sin θ ' + op + ' ' + show(e[0]) + ' を 解け。', form: '□° ' + o2 + ' θ ' + o2 + ' □°', answers: [N(e[1]), N(180 - e[1])],
        verify: function (x) { return close(Math.sin(x[0] * RAD), num(P(e[0]))) && close(Math.sin(x[1] * RAD), num(P(e[0]))) && x[0] < x[1]; },
        hint: '半円上で y 座標が ' + show(e[0]) + ' より 大きい 部分', explain: ['sin θ = ' + show(e[0]) + ' となる θ は ' + e[1] + '°、' + (180 - e[1]) + '°', 'その 間が 解:' + e[1] + '° ' + o2 + ' θ ' + o2 + ' ' + (180 - e[1]) + '°'],
        mistakes: U.mistakes([N(e[1]), N(180 - e[1])], [{ answers: [N(90 - e[1]), N(90 + e[1])], tag: 'eq-sincos', msg: 'sin θ は y 座標。cos と 取りちがえて いないかな' }])
      };
    }
    const e = R.pick([['1/2', 60], ['-1/2', 120], ['√2/2', 45], ['-√2/2', 135], ['√3/2', 30], ['-√3/2', 150]]);
    if (k === 1) {
      return {
        text: '[発展] 0° ≦ θ ≦ 180° のとき、不等式 cos θ > ' + show(e[0]) + ' を 解け。', form: '0° ≦ θ < □°', answers: [N(e[1])], verify: function (x) { return close(Math.cos(x[0] * RAD), num(P(e[0]))); },
        hint: '半円上で x 座標が ' + show(e[0]) + ' より 大きい 部分', explain: ['cos θ = ' + show(e[0]) + ' となる θ は ' + e[1] + '°', 'それより 小さい角:0° ≦ θ < ' + e[1] + '°'],
        mistakes: U.mistakes([N(e[1])], [{ answers: [N(180 - e[1])], tag: 'eq-sign', msg: 'cos の 符号に 注意' }])
      };
    }
    return {
      text: '[発展] 0° ≦ θ ≦ 180° のとき、不等式 cos θ ≦ ' + show(e[0]) + ' を 解け。', form: '□° ≦ θ ≦ 180°', answers: [N(e[1])], verify: function (x) { return close(Math.cos(x[0] * RAD), num(P(e[0]))); },
      hint: '半円上で x 座標が ' + show(e[0]) + ' 以下の 部分', explain: ['cos θ = ' + show(e[0]) + ' となる θ は ' + e[1] + '°', 'それ以上の角:' + e[1] + '° ≦ θ ≦ 180°'],
      mistakes: U.mistakes([N(e[1])], [{ answers: [N(180 - e[1])], tag: 'eq-sign', msg: 'cos の 符号に 注意' }])
    };
  }
};
types['hx-cyclic'] = {
  name: '[発展] 円に 内接する 四角形(cos(180° − B) = −cos B)', level: 5,
  gen: function (R) {
    const v = pickUntil(function () { return [R.int(2, 8), R.int(2, 8), R.int(2, 8), R.int(2, 8)]; }, function (v) {
      const n = v[0] * v[0] + v[1] * v[1] - v[2] * v[2] - v[3] * v[3], d = 2 * (v[0] * v[1] + v[2] * v[3]); return n !== 0 && Math.abs(n) < d && d / gcd(Math.abs(n), d) <= 12 && new Set(v).size >= 3;
    }, [3, 5, 2, 4]);
    const a = v[0], b = v[1], c = v[2], d = v[3], n = a * a + b * b - c * c - d * d, den = 2 * (a * b + c * d), ans = U.fracStr(n, den);
    return {
      text: '[発展] 円に 内接する 四角形 ABCD で、AB = ' + a + '、BC = ' + b + '、CD = ' + c + '、DA = ' + d + ' のとき、cos B の 値を 求めよ。', form: 'cos B = □', answers: [ans], keys: ['分数'],
      num: [n / den], hint: 'D = 180° - B だから cos D = -cos B。AC^2 を 2通りに 表す',
      explain: ['AC^2 = ' + a + '^2 + ' + b + '^2 - 2 × ' + a + ' × ' + b + ' cos B = ' + c + '^2 + ' + d + '^2 + 2 × ' + c + ' × ' + d + ' cos B', 'cos B = ' + mk(ans)],
      mistakes: U.mistakes([ans], [{ answers: [U.fracStr(n, 2 * (a * b - c * d) || 1)], tag: 'cyclic-sign', msg: 'cos D = cos(180° - B) = -cos B' }])
    };
  }
};
types['hx-sym'] = {
  name: '[発展] sin θ + cos θ の 値から sin θ cos θ', level: 5,
  gen: function (R) {
    const t = P(R.pick(['1/2', '1/3', '2/3', '1/4', '3/4', '1/5', '√2/2', '√3/3'])), ans = S(mul(addQ(sq(t), V(-1)), V(1, 2)));
    return {
      text: '[発展] sin θ + cos θ = ' + show(t) + ' のとき、sin θ cos θ の 値を 求めよ。', form: 'sin θ cos θ = □', answers: [ans], keys: ['分数'], num: [(num(t) * num(t) - 1) / 2],
      hint: '両辺を 2乗して sin^2θ + cos^2θ = 1 を 使う',
      explain: ['両辺を 2乗して 1 + 2 sin θ cos θ = ' + mk(sq(t)), 'sin θ cos θ = ' + mk(ans)],
      mistakes: U.mistakes([ans], [{ answers: [S(addQ(sq(t), V(-1)))], tag: 'sym-half', msg: '2 sin θ cos θ の 2 で 割ろう' }])
    };
  }
};
const RATIO = [[7, 8, 13, 'C', 120], [5, 16, 19, 'C', 120], [3, 7, 8, 'B', 60], [5, 7, 8, 'B', 60], [7, 13, 15, 'B', 60], [5, 19, 21, 'B', 60]];
types['hx-ratio'] = {
  name: '[発展] sin A : sin B : sin C から 角', level: 5,
  gen: function (R) {
    const t = R.pick(RATIO), K = t[3], k = K.toLowerCase(), sd = { a: t[0], b: t[1], c: t[2] }, o = LET.filter(function (n) { return n !== k; });
    return {
      text: '[発展] △ABC で sin A : sin B : sin C = ' + t[0] + ' : ' + t[1] + ' : ' + t[2] + ' のとき、' + K + ' を 求めよ。', form: K + ' = □°', answers: [N(t[4])],
      num: [Math.round(Math.acos((sd[o[0]] ** 2 + sd[o[1]] ** 2 - sd[k] ** 2) / (2 * sd[o[0]] * sd[o[1]])) / RAD * 1e6) / 1e6],
      hint: '正弦定理から a : b : c = sin A : sin B : sin C。a = ' + t[0] + 'k などと おく',
      explain: ['a = ' + t[0] + 'k、b = ' + t[1] + 'k、c = ' + t[2] + 'k とおいて 余弦定理', 'cos ' + K + ' = ' + mk(tri('cos', t[4])) + ' だから ' + K + ' = ' + t[4] + '°'],
      mistakes: U.mistakes([N(t[4])], [{ answers: [N(180 - t[4])], tag: 'cos-sign', msg: 'cos の 符号を 確かめよう' }])
    };
  }
};
/* 昨年度の大問17型(直方体の中の △AFM と 垂線 BK)。AE = h、AD = 2m(M は BC の中点)、EF = AB = l */
const BOXES = (function () {
  const out = [];
  for (let h2 = 1; h2 <= 12; h2++) for (let m2 = 1; m2 <= 9; m2++) for (let l2 = 1; l2 <= 16; l2++) {
    const AF2 = l2 + h2, MF2 = m2 + h2, AM2 = l2 + m2, cv = div(V(h2), sqrtQ(V(AF2 * MF2)));
    if (!(cv.r === 1 && cv.p === 1 && cv.q === 2) && !(cv.r === 2 && cv.p === 1 && cv.q === 2) && !(cv.r === 3 && cv.p === 1 && cv.q === 2)) continue;
    if (h2 === 3 && m2 === 1 && l2 === 6) continue;                       // 昨年度の大問17(AE = √3、AD = 2、EF = √6)
    if (AF2 > 40 || MF2 > 30) continue;
    if (AF2 === MF2 && MF2 === AM2) continue;
    if (AM2 === 7 && AF2 * MF2 === 36) continue;                          // 昨年度と 同じ 三角形(3、√7、2)の 入れかえも 使わない                              // 3辺が 同じ長さの 組は 当てずっぽうで 当たるので 使わない
    out.push({ h2: h2, m2: m2, l2: l2, AF2: AF2, MF2: MF2, AM2: AM2, cos: cv });
  }
  return out;
})();
function boxData(b) {
  const h = sqrtQ(V(b.h2)), m = sqrtQ(V(b.m2)), l = sqrtQ(V(b.l2)), AF = sqrtQ(V(b.AF2)), MF = sqrtQ(V(b.MF2)), AM = sqrtQ(V(b.AM2)), sn = sqrtQ(addQ(V(1), neg(sq(b.cos))));
  const area = mul(V(1, 2), mul(mul(AF, MF), sn)), vol = mul(V(1, 3), mul(mul(V(1, 2), mul(l, h)), m)), bk = div(mul(V(3), vol), area);
  return { h: S(h), ad: S(mul(V(2), m)), l: S(l), AF: S(AF), MF: S(MF), AM: S(AM), cos: S(b.cos), sin: S(sn), S: S(area), V: S(vol), BK: S(bk), ang: Math.round(Math.acos(num(b.cos)) / RAD), hn: num(h), mn: num(m), ln: num(l) };
}
function boxFig(d) {
  const f = M.solids.cuboid(d.mn * 2, d.ln, d.hn), v = Object.assign({}, f.verts);
  v.M = [d.mn, 0, d.hn];
  return Object.assign({}, f, { verts: v, segs: [{ e: 'AF', color: 'acc' }, { e: 'AM', color: 'acc' }, { e: 'MF', color: 'acc' }] });
}
function boxText(d) { return '[発展] AE = ' + mk(d.h) + '、AD = ' + mk(d.ad) + '、EF = ' + mk(d.l) + ' の 直方体 ABCD-EFGH で、辺 BC の 中点を M とする。'; }
types['hx-box-tri'] = {
  name: '[発展・昨年度の大問17] 直方体の中の △AFM の 3辺', level: 5,
  gen: function (R) {
    const d = boxData(R.pick(BOXES)), ans = [d.AF, d.AM, d.MF];
    return {
      text: boxText(d) + '△AFM の 3辺の 長さを 求めよ。', fig: boxFig(d), form: 'AF = □, AM = □, MF = □', answers: ans, keys: ['√'],
      num: [Math.hypot(d.ln, d.hn), Math.hypot(d.ln, d.mn), Math.hypot(d.mn, d.hn)], hint: 'それぞれ 直角三角形 ABF・ABM・BMF で 三平方の定理',
      explain: ['AF^2 = AB^2 + BF^2、AM^2 = AB^2 + BM^2、MF^2 = BM^2 + BF^2', 'AF = ' + mk(d.AF) + '、AM = ' + mk(d.AM) + '、MF = ' + mk(d.MF)],
      mistakes: U.mistakes(ans, [{ answers: [d.AM, d.AF, '*'], tag: 'box-swap', msg: 'AF は 面 ABFE の 対角線、AM は 面 ABCD の 上の線分' }])
    };
  }
};
types['hx-box-area'] = {
  name: '[発展・昨年度の大問17] △AFM の cos と 面積', level: 5,
  gen: function (R) {
    const d = boxData(R.pick(BOXES)), ans = [d.cos, d.S];
    return {
      text: boxText(d) + 'AF = ' + mk(d.AF) + '、AM = ' + mk(d.AM) + '、MF = ' + mk(d.MF) + ' である。cos ∠AFM と △AFM の 面積 S を 求めよ。', fig: boxFig(d), form: 'cos ∠AFM = □, S = □', answers: ans, answerShow: [show(d.cos), null], keys: ['√', '分数'],
      num: [num(P(d.cos)), num(P(d.AF)) * num(P(d.MF)) * Math.sin(d.ang * RAD) / 2], hint: '△AFM に 余弦定理、sin を 求めて S = {1/2} × AF × MF × sin ∠AFM',
      explain: ['cos ∠AFM = {' + sqm(d.AF) + ' + ' + sqm(d.MF) + ' - ' + sqm(d.AM) + '/2 × ' + mk(d.AF) + ' × ' + mk(d.MF) + '} = ' + show(d.cos), 'sin ∠AFM = ' + show(d.sin) + '、S = ' + mk(d.S)],
      mistakes: U.mistakes(ans, [{ answers: ['*', S(mul(mul(V(1, 2), mul(P(d.AF), P(d.MF))), P(d.cos)))], tag: 'area-cos', msg: '面積は sin を 使う' }])
    };
  }
};
types['hx-box-order'] = {
  name: '[発展・昨年度の大問17] 垂線 BK を 求める 手順の 並べ替え', level: 5,
  gen: function (R) {
    const d = boxData(R.pick(BOXES));
    return {
      text: boxText(d) + 'B から △AFM に 下ろした 垂線 BK の 長さを 求める 手順を、正しい順に 並べよ。', fig: boxFig(d),
      order: ['四面体 MABF の 体積 V を、△ABF を 底面、MB を 高さとして 求める', '△AFM の 面積 S を 求める', 'V = {1/3} × S × BK とも 表せる', '2つの 式から BK を 求める'],
      verify: function () { return close(3 * num(P(d.V)) / num(P(d.S)), num(P(d.BK))); }, hint: '同じ 四面体の 体積を、底面を かえて 2通りに 表す',
      explain: ['V = {1/3} × △ABF × MB = {1/3} × S × BK', 'BK = {3V/S}'],
      mistakes: [{ order: [2, 0, 1, 3], tag: 'box-order', msg: 'まず 底面 △ABF・高さ MB で 体積を 求めよう' }]
    };
  }
};
types['hx-box-bk'] = {
  name: '[発展・昨年度の大問17] 体積を 2通りに 表して 垂線 BK', level: 5,
  gen: function (R) {
    const d = boxData(R.pick(BOXES)), ans = [d.V, d.BK], bk = P(d.S).r > 1 ? show(d.BK) : mk(d.BK);      // 面積が √ を ふくむ ときだけ 有理化が いる
    return {
      text: boxText(d) + '△AFM の 面積は ' + mk(d.S) + ' である。四面体 MABF の 体積 V と、B から △AFM に 下ろした 垂線 BK の 長さを 求めよ。', fig: boxFig(d), form: 'V = □, BK = □', answers: ans, answerShow: [null, bk], keys: ['√', '分数'],
      num: [d.ln * d.hn / 2 * d.mn / 3, 3 * (d.ln * d.hn / 2 * d.mn / 3) / num(P(d.S))], hint: 'V = {1/3} × △ABF × MB、また V = {1/3} × S × BK',
      explain: ['V = {1/3} × {1/2} × ' + mk(d.l) + ' × ' + mk(d.h) + ' × ' + mk(div(P(d.ad), V(2))) + ' = ' + mk(d.V), 'BK = 3V ÷ S = ' + bk],
      mistakes: U.mistakes(ans, [{ answers: ['*', S(div(P(d.V), P(d.S)))], tag: 'vol-third', msg: 'V = {1/3} × S × BK だから BK = {3V/S}' }])
    };
  }
};

/* ==================== 敵の絵(数学A 学年末コースの絵を 使う。色は 敵ごとに swap で かえる) ==================== */
const sprites = {
  koro: { mirror: true, rows: ['........', '........', '....CCCC', '..CCCCCC', '.CCCWWCC', '.CCCWKCC', 'CCCCCCCC', 'CCCCCCCB', 'CCCCCCBB', 'CCCCCCCC', '.CCCCCCC', '.CCBCCCC', '..CCCCCC', '....CCCC', '........', '........'] },
  mogura: { mirror: true, rows: ['........', '........', '....nnnn', '...nNNNN', '..nNNNNN', '..nNKNNN', '..nNNNNP', '.nNNNNPP', '.nNNNNNN', 'GnNNNNNN', 'GGnNNNEE', 'GnNNNEEE', '..nNNEEE', '..nnNNEE', '...nnnnn', '........'] },
  hari: { mirror: true, rows: ['........', '.n.n.n..', 'n.nnnnn.', '.nnNNNNn', 'nnNNNNNN', '.nNNEEEE', 'nnNEEKEE', '.nNEEEEE', 'nnNEEEEP', '.nNNEEEE', '..nNNNEE', '...nnnNN', '....n..n', '........', '........', '........'] },
  pira: { mirror: true, rows: ['........', '.......Y', '......YY', '......YE', '.....YYE', '.....YEE', '....YYEE', '....YEKE', '...YYEEE', '...YEEEE', '..YYEEER', '..YEEEEE', '.YYEEEEE', '.yyyyyyy', '..y...y.', '........'] },
  kyodai: { mirror: true, rows: ['........', '........', '........', '..LLLL..', '.LLLLLL.', '.LKLLKL.', 'LLLLLLLL', 'LLLLLLLL', 'LLRRRRLL', 'LLLLLLLL', '.LLLLLL.', '..LLLL..', '..l..l..', '........', '........', '........'] },
  kumo: { mirror: true, rows: ['........', 'v......v', '.v....v.', '..v..vVV', '...vvVVV', 'vvvvVKVV', '....vVVV', '.vvvVVVW', 'v...vVVV', '..vvvVVV', '.v...vVV', 'v....vvv', '........', '........', '........', '........'] },
  golem: { mirror: true, rows: ['........', '...ggggg', '...gGGGG', '...gGKGG', '...gGGGG', '.ggggggg', 'gGGgGGGG', 'gGGgGGYG', 'gGGgGGGG', '.gg.gGGG', '....gGGG', '....gg.g', '....gG.g', '...ggg.g', '........', '........'] },
  dice: { mirror: true, rows: ['........', '......tT', '....ttTT', '..ttTTTT', '.tTTTTWT', '.tTTKTTT', '.tTTTTTT', '.tTWTTTW', '.tTTTTTT', '.tTTTTTT', '..ttTTWT', '....ttTT', '......tt', '...t....', '..t.....', '........'] },
  mimizuku: { mirror: true, rows: ['..y...y.', '..yy.yy.', '..yYYYYY', '.yYWWWYY', '.yYWKWYO', '.yYWWWYO', '.yYYYYYY', 'yYYEEEEE', 'yYYEyEEE', 'yYYEEEyE', '.yYEEEEE', '..yYYYYY', '...yy.yy', '...OO.OO', '........', '........'] },
  komori: { mirror: true, rows: ['........', 'r......K', 'rr....KK', 'rrr..KRR', 'rrrr.RRR', 'rrrrrRWK', 'rrrrrRRR', 'rr.rrRRR', 'r...rRRW', '.....RRR', '.....R.R', '........', '........', '........', '........', '........'] },
  knight: { mirror: true, rows: ['.....ggg', '....gGGG', '....gKKG', '....gGGG', '.....ggg', '..CCCgGG', '.CWWCgGG', '.CWCCgGG', '.CCCCgGG', '..CC.gGG', '.....gGG', '.....g.g', '.....g.g', '....gg.g', '........', '........'] },
  ring: { mirror: true, rows: ['........', '........', '..YYYY..', '.YY..YY.', 'YY....YY', 'Y..KK..Y', 'Y......Y', 'YY....YY', '.YY..YY.', '..YYYY..', '........', '...Y....', '..Y.....', '........', '........', '........'] },
  kani: { mirror: true, rows: ['.G......', '.GG.....', '..GG....', '...G.RRR', '...RRRRR', '..RRKRRR', '..RRRRRR', '.RRRRRRR', '.RRRRRWW', '..RRRRRR', '.R.RRRRR', 'R..R.RR.', '...R..R.', '........', '........', '........'] },
  robo: { mirror: true, rows: ['....g...', '....g...', '..gggggg', '.gGGGGGG', '.gGYYGGG', '.gGGGGGG', '.ggggggg', '..gGGGGG', '.gGGBGGB', 'gGGGBGGB', 'gGG.GGGG', '.gg.gggg', '....gG.g', '....gG.g', '...ggg.g', '........'] },
  gargoyle: { mirror: true, rows: ['........', 'g....g..', 'gg...gg.', 'ggg..gGG', 'gggggGKG', '.ggggGGG', '..gggGGR', '...ggGGG', '..gggGGG', '.gg.gGGG', '.g..gGGG', '....gG.G', '....gG.G', '...ggg.g', '........', '........'] },
  rei: { mirror: true, rows: ['........', '....pppp', '..pppppp', '.ppppppp', '.pppWKpp', '.ppppppp', 'pppppppp', 'ppppppKK', 'pppppppp', 'pppppppp', '.ppppppp', '.pp.pppp', '..p..pp.', '........', '........', '........'] },
  madoushi: { mirror: true, rows: ['.......b', '......bb', '.....bBB', '....bBBB', '..bbbbbb', '....SSSS', '....SKSS', '....SSSS', '...BBBBB', '..BBBYBB', '.BBBBBBB', '.BB.BBBB', '....BBBB', '....BBBB', '...bbbbb', '........'] },
  b_ryu: { mirror: true, rows: ['............', '..Y.........', '..YY........', '...YY...llll', '...lYlllLLLL', '....lLLLLLLL', '...lLLWWLLLL', '...lLLWKLLLL', '...lLLLLLLLL', '.ll.lLLLLLKK', 'lddllLLLLLLL', 'ldddllLLWLWL',
    'lddddllLLLLL', 'ldddddllllll', 'lddlddlEEEEE', 'ldl.ldlEEEEE', 'll...lLEEEEE', '....lLLEEEEE', '....lLLLEEEE', '...lLLLLLLLL', '...lLLLllLLL', '..lLLLl..lLL', '..lYYYl..lYY', '..lllll..lll'] },
  b_twin: { mirror: true, rows: ['............', '............', '...YYYY.....', '..YY..YY...Y', '.YY....YY.YY', '.Y......YYY.', '.Y......YY..', '.YY....YYY..', '..YY..YY.YY.', '...YYYY...YY', '............', '....BBBBBBBB',
    '...BBBBBBBBB', '..BBBWWBBBBB', '..BBBWKBBBBB', '..BBBBBBBBBB', '..BBBBBBBRRR', '...BBBBBBBBB', '....BBBBBBBB', '..BB.BBBBBBB', '.BB..BBBBBBB', '.B...BB..BBB', '.....BB..BBB', '....bbb..bbb'] },
  b_oyakata: { mirror: true, rows: ['............', '.....nnnnnnn', '....nNNNNNNN', '....nNNNNNNN', '...nnnnnnnnn', '....KSSSSSSS', '....KSWKSSSS', '....KSSSSSSS', '....KGGSSSGG', '....KGGGGGGG', '.G...KGGGGGG', '.GG.KKKGGGGK',
    '.G.GKOOKKKKO', '.G..KOOOOOOO', 'GG..KOOOYOOO', 'G...SKOOOOOO', '.....KOOOYOO', '.....KOOOOOO', '.....KNNNNNN', '.....KNNNNNN', '.....KNN..NN', '.....KNN..NN', '....KKKK..KK', '............'] },
  b_poly: { mirror: true, rows: ['............', '...........W', '..........WT', '.........WTT', '........WTTT', '.......WTTTT', '......WTTTTT', '.....WTTTTTT', '....WTTTTTTt', '...WTTTTTTtt', '..WTTTTWKttt', '.WTTTTTWKttt',
    'WTTTTTTTtttt', 'tTTTTTTttttt', '.tTTTTtttttt', '..tTTttttKKK', '...tTttttttt', '....tttttttt', '.....ttttttt', '......tttttt', '.......ttttt', '........tttt', '.........ttt', '..........tt'] },
  b_maou: { mirror: true, rows: ['.K..........', '.KK.........', '.KvK....KKKK', '..KvK..KvvvV', '..KvvKKvvVVV', '...KvvvvVVVV', '....KvVRRVVV', '....KvVRYVVV', '....KvVVVVVV', '....KvVVKVKV', '.....KvVVVVV', '..KKKKKvvvvv',
    '.KggggKKvvvG', 'KgGGGGgKKKGG', 'KgGGGGGgGGGY', 'KgGgGGGGGGGY', '.KgKgGGGYYYY', '.KvKKgGGGGGY', '.KvK.KgGGGGY', '.KRK.KgGGGGG', '.....KvvVVVV', '....KvvVKKVV', '...KvvVK..KV', '...KKKKK..KK'] },
  b_guard: { mirror: true, rows: ['...........b', '..........bb', '.........bBB', '........bBBB', '.......bBBYB', '......bBBBBB', '.....bBBBBBB', '..bbbbbbbbbb', '.bBBBBBBBBBB', '..bbbbbbbbbb', '....KSSSSSSS', '....KSTKSSSS',
    '....KSSSSSSS', '....KWWWWSSS', '...KKWWWWWWW', '..KbbKWWWWWW', '.KbBBbKWWWWK', 'KbBBBBbKKKKb', 'KbBBYBBBBBBB', 'KbBBBBBBBYBB', 'SKbBBBYBBBBB', '.KbBBBBBBBBB', '.KbBBBBBYBBB', '.KKKKKKKKKKK'] }
};

/* ==================== 敵 ==================== */
const Z = { level: 1, hp: 0.5, atk: 0.6 };
function zako(name, sprite, typesList, o) { return Object.assign({ name: name, sprite: sprite, types: typesList }, Z, o || {}); }
const enemies = {
  // 東の草原(鋭角の三角比)
  henkoro: zako('たいへんコロコロ', 'koro', ['g-ratio'], { swap: { C: 'L', B: 'd' } }),
  yumogu: zako('ゆうめいかくモグラ', 'mogura', ['g-fam']),
  sankani: zako('さんかくガニ', 'kani', ['g-ratio', 'g-fam']),
  // 西の草原(0°〜180°・面積)
  donhari: zako('どんかくハリネズミ', 'hari', ['g-obt']),
  menfuku: zako('めんせきフクロウ', 'mimizuku', ['g-area']),
  handice: zako('はんえんダイス', 'dice', ['g-obt', 'g-area']),
  // 鋭角の森
  m_pira: zako('さんへいほうピラミン', 'pira', ['ac-side', 'ac-table'], { level: 3, hp: 1, atk: 1 }),
  m_kumo: zako('ひょうよみグモ', 'kumo', ['ac-90', 'ac-use', 'ac-table'], { level: 4, hp: 1.2, atk: 1, swap: { v: 'd', V: 'L' } }),
  m_boss: { name: '森の主サインジュ', sprite: 'b_ryu', boss: true, level: 6, hp: 6, atk: 1.2, line: '森の主サインジュ。対辺・隣辺・斜辺を 見分けられぬ者は、この森から 出られぬぞ!', swap: { l: 'n', L: 'N', d: 'K' },
    types: ['ac-ratio', 'ac-table', 'ac-90', { type: 'ac-use', opt: { boss: 1 } }] },
  // 相互関係の洞窟
  c_kani: zako('そうごガニ', 'kani', ['rel-pick', 'rel-sq'], { level: 5, hp: 1, atk: 1, swap: { R: 'O', r: 'N' } }),
  c_golem: zako('にじょうゴーレム', 'golem', ['rel-sq', 'rel-root'], { level: 6, hp: 1.2, atk: 1 }),
  c_robo: zako('タンジェントロボ', 'robo', ['rel-tan1', 'rel-root', 'rel-pick'], { level: 7, hp: 1.3, atk: 1, swap: { G: 'N', g: 'n', B: 'R' } }),
  c_boss: { name: '洞窟の親方ソウゴロウ', sprite: 'b_oyakata', boss: true, level: 8, hp: 6, atk: 1.2, line: 'わしは 洞窟の親方ソウゴロウ。sin が わかれば cos も tan も わかる。2乗して 足せば 1 じゃ!',
    types: ['rel-sc', 'rel-tan', 'ac-ratio', 'ac-90'] },
  // 拡張の塔
  t_ring: zako('かくどリング', 'ring', ['ob-value', 'ob-eq'], { level: 8, hp: 1, atk: 1, swap: { Y: 'T' } }),
  t_knight: zako('どんかくナイト', 'knight', ['ob-table', 'ob-eq', 'ob-value'], { level: 9, hp: 1.2, atk: 1 }),
  t_gar: zako('ふごうガーゴイル', 'gargoyle', ['ob-sq', 'ob-root', 'ob-tan', 'ob-eq'], { level: 10, hp: 1.3, atk: 1 }),
  t_boss: { name: '塔の王カクチョウ', sprite: 'b_twin', boss: true, level: 11, hp: 6, atk: 1.2, line: '塔の王カクチョウ。鈍角の世界では 符号が 命取り。見破れるか!', swap: { Y: 'T', B: 'V', b: 'v' },
    types: ['ob-value', 'ob-table', 'ob-eq', 'ob-rel', 'rel-sc'] },
  // 正弦・余弦の神殿
  s_rei: zako('がいせつレイス', 'rei', ['tr-R', 'tr-area', 'tr-sine', 'tr-s1'], { level: 10, hp: 1, atk: 1 }),
  s_madou: zako('せいげん魔道士', 'madoushi', ['tr-cside', { type: 'tr-sine', opt: { paper: 1 } }, { type: 'tr-cside', opt: { paper: 1 } }, { type: 'tr-s1', opt: { paper: 1 } }], { level: 11, hp: 1.2, atk: 1 }),
  s_knight: zako('よげん騎士', 'knight', ['tr-cang', { type: 'tr-cang', opt: { paper: 1 } }, { type: 'tr-cside', opt: { paper: 1 } }, { type: 'tr-s1', opt: { paper: 1 } }], { level: 12, hp: 1.3, atk: 1, swap: { C: 'T', W: 'W', G: 'C', g: 'B' } }),
  s_boss: { name: '神殿の主セイゲンヨゲン', sprite: 'b_poly', boss: true, level: 14, hp: 7, atk: 1.2, line: 'われは 神殿の主セイゲンヨゲン。辺と角、どちらの 定理で 挑む?', swap: { T: 'P', t: 'p' },
    types: [{ type: 'tr-R', opt: { paper: 1 } }, { type: 'tr-sine', opt: { paper: 1 } }, { type: 'tr-cside', opt: { paper: 1 } }, { type: 'tr-cang', opt: { paper: 1 } }, { type: 'tr-s1', opt: { paper: 1 } }, 'tr-area3'] },
  // 魔王の城(ザコは 紙で 2〜3手。tr- の型が あると、ペットで 城だけの型が「正弦定理・余弦定理・面積」の 応用に 入る)
  g_bat: zako('城の衛兵・ブラッドバット', 'komori', ['quad', { type: 'tr-cside', opt: { paper: 1 } }, 'ac-ratio', { type: 'rel-sc', opt: { big: 1 } }], { level: 20, hp: 1.2, atk: 1, swap: { r: 'v', R: 'p' } }),
  g_golem: zako('城の衛兵・アイアンゴーレム', 'golem', ['survey', { type: 'tr-sine', opt: { paper: 1 } }, { type: 'tr-s1', opt: { paper: 1 } }, { type: 'ob-rel', opt: { big: 1 } }], { level: 20, hp: 1.3, atk: 1, swap: { G: 'B', g: 'b' } }),
  g_ring: zako('城の衛兵・ダークリング', 'ring', ['bisect', { type: 'tr-cang', opt: { paper: 1 } }, { type: 'ob-rel', opt: { big: 1 } }], { level: 21, hp: 1.3, atk: 1, swap: { Y: 'R' } }),
  g_madou: zako('城の衛兵・シャドウ魔道士', 'madoushi', ['quad', 'survey', 'tr-area3', { type: 'tr-sine', opt: { paper: 1 } }], { level: 21, hp: 1.4, atk: 1, swap: { B: 'K', b: 'G' } }),
  maou: { name: '図形魔王ケイリョウガルド', sprite: 'b_maou', boss: true, level: 23, hp: 8, atk: 1.2, line: 'われこそは 図形魔王ケイリョウガルド。辺も 角も 面積も……すべて 測りつくしてやろう!', swap: { v: 'n', V: 'N' },
    types: ['tr-sine', 'tr-cside', 'tr-cang', 'tr-area', 'ac-table', 'ob-eq', { type: 'rel-sc', opt: { big: 1 } }, { type: 'ob-rel', opt: { big: 1 } }, 'tr-area3', { type: 'quad', opt: { exam: 1 } }, { type: 'survey', opt: { exam: 1 } }, 'bisect'],      // 前の 6つ = 軽い(1手)、あとの 6つ = 考査と 同じ 流れ
    phase2: { name: '真・図形魔王ケイリョウガルド', line: '平面の 次は 空間だ。四面体の 高さを 測れるか……ここからが 本当の 学年末考査だ!', swap: { v: 'r', V: 'R', G: 'g', g: 'K', R: 'Y' }, types: ['tt-order', 'tt-bh', 'tt-ah', 'tt-vol'] } },
  // 隠し
  h_rei: zako('ヘロンの霊', 'rei', ['hx-heron', 'hx-incircle'], { level: 25, hp: 1.2, atk: 1, swap: { p: 'v', W: 'R' } }),
  h_ring: zako('不等式の亡霊', 'ring', ['hx-ineq', 'hx-sym', 'hx-ratio'], { level: 26, hp: 1.3, atk: 1, swap: { Y: 'p' } }),
  h_madou: zako('直方体の語り部', 'madoushi', ['hx-cyclic', 'hx-box-tri', 'hx-box-area'], { level: 26, hp: 1.3, atk: 1 }),
  guard: { name: '失われた図形の番人', sprite: 'b_guard', boss: true, level: 28, hp: 7, atk: 1.2, line: 'わたしは 失われた図形の番人。教科書の 外へ ようこそ。覚悟は あるか。', swap: { b: 'v', B: 'p' },
    types: ['hx-heron', 'hx-incircle', 'hx-ineq', 'hx-cyclic', 'hx-sym', 'hx-ratio', 'hx-box-tri', 'hx-box-area', 'hx-box-order', 'hx-box-bk'] }
};

/* ==================== マップ ==================== */
/* おとも(勝つと 仲間に なる 敵)の 助け: hiso = ひそひそ、tate = たて、teate = てあて。並び順は 記録のことばに 入る。公開したあとは 変えない(敵を 足すときは 末尾に)*/
const otomo = {
  henkoro: 'teate', yumogu: 'hiso', sankani: 'tate', donhari: 'tate', menfuku: 'hiso', handice: 'teate', m_pira: 'teate', m_kumo: 'hiso',
  c_kani: 'tate', c_golem: 'hiso', c_robo: 'teate', t_ring: 'teate', t_knight: 'tate', t_gar: 'hiso', s_rei: 'hiso', s_madou: 'teate',
  s_knight: 'tate', g_bat: 'hiso', g_golem: 'tate', g_ring: 'tate', g_madou: 'teate', h_rei: 'hiso', h_ring: 'tate', h_madou: 'teate'
};
const maps = {
  town: { bgm: 'town',
    rows: ['TTTTTTTTTTTTTTT', 'T,hhh.,.hhh.,.T', 'T.hih...hch...T', 'T..=.....=....T', 'T..=======....T', 'T.,....=...hhhT', 'T......=...hphT', 'T.k....=....=.T', 'T......======.T', 'T..v...=...,..T', 'T.,....=......T', 'TTTTTTTxTTTTTTT', 'TTTTTTTTTTTTTTT'],
    legend: {
      i: { tile: 'wood', solid: true, npc: { pal: { 1: 'R', 2: 'N', h: 'y' } }, event: { type: 'inn' } },
      c: { tile: 'wood', solid: true, npc: { pal: { 1: 'W', 2: 'W', h: 'g' } }, event: { type: 'church' } },
      p: { tile: 'wood', solid: true, npc: { pal: { 1: 'l', 2: 'N', h: 'K' } }, event: { type: 'shop' } },
      k: { tile: 'grass', solid: true, npc: { pal: { 1: 'Y', 2: 'B', h: 'N' } }, event: { type: 'talk', lines: ['こども「東の草原は 直角三角形、西の草原は 鈍角と 面積の モンスターが 出るよ!」', 'こども「sin は 対辺 ÷ 斜辺、cos は 隣辺 ÷ 斜辺。tan は 対辺 ÷ 隣辺なんだって」'] } },
      v: { tile: 'grass', solid: true, npc: { pal: { 1: 'p', 2: 'g', h: 'W' } }, event: { type: 'talk', lines: ['長老「鈍角では cos と tan が 負になる。符号を 忘れるでないぞ」', '長老「ボスは 目安レベルに 届かぬうちは まず 勝てん。草原で きたえるのじゃ」', '長老「4つの ダンジョンの 主を たおせば、北の 魔王の城の 封印が 解けるという……」'] } },
      x: { tile: 'road', event: { type: 'map', map: 'world', x: 16, y: 13 } } } },
  world: { bgm: 'field',
    rows: [
      '^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^', '^^wwwwwwww^~~~~~~~~~~~^eeeeeeee^^', '^^Lwwwwwww^~~~~~M~~~~~^eeeeeeeG^^', '^^wwwwwwww^~~~~~=~~~~~^eeeeeeee^^', '^wwwwwwwww^~~~~~=~~~~~^eeeeeeeee^', '^wwwwwwwwww~~~~~=~~~~~eeeeeeeeee^',
      '^wwwwwTwwwwwwwww=eeeeeeeeeTeeeee^', '^wwTwwwwwwwwwwww=eeeeeeeeeeeeTee^', '^wwwwwwwwwTwwwww=eeTeeeeeeeeeeee^', '^wwwwwwwwwwwwwww=eeeeeeeeeeeeeee^', '^wwwwwwwwwwww...=...eeeeeeeeeeee^', '^wwwwwwwwwww...s=....eeeeeeTeeee^',
      '^wwwTwwwwwww....H....eeeeeeeeeee^', '^wwwwwwwwwww....=....eeeeeeeeeee^', '^wwwwwwwwwwww...=...eeeeeeeeeeee^', '^wwwwwwTwwwwwwww=eeeeeeeeTeeeeee^', '^wwwwwwwwwwwwwww=eeeeeeeeeeeeeee^', '^TTTwwwwwwwwwwww.eeeeeeeeeee^^^^^',
      '^TTTTwwwwwwwwwww.eeeeeeeeee^^^^^^', '^TTFwwwwwwwwwwww.eeeeeeeeeeeC^^^^', '^TTTTwwwwwwwwwww.eeeeeeeeee^^^^^^', '^TTTTTwwwwwwwwwTTeeeeeeeee^^^^^^^', '^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^'],
    legend: {
      e: { tile: 'grass', zone: 'east' }, w: { tile: 'grass2', zone: 'west' },
      H: { tile: 'i_town', event: { type: 'map', map: 'town', x: 7, y: 10 } },
      F: { tile: 'i_forest', event: { type: 'dungeon', id: 'mori' } }, C: { tile: 'i_cave', event: { type: 'dungeon', id: 'cave' } },
      G: { tile: 'i_tower', event: { type: 'dungeon', id: 'tower' } }, L: { tile: 'i_shrine', event: { type: 'dungeon', id: 'shinden' } },
      M: { tile: 'i_castle', event: { type: 'dungeon', id: 'castle' } },
      s: { tile: 'sign', solid: true, event: { type: 'sign', text: '【道しるべ】\n北:魔王の城 / 東:直角三角形の草原(相互関係の洞窟・拡張の塔)\n西:鈍角と面積の草原(鋭角の森・正弦余弦の神殿)' } } } }
};
const SEAL4 = ['boss:m_boss', 'boss:c_boss', 'boss:t_boss', 'boss:s_boss'];
const dungeons = {
  mori: { name: '鋭角の森', unit: '鋭角の三角比・三角比の表・三角比の利用', level: 3, theme: 'forest', boss: 'm_boss', floors: [{ enemies: ['m_pira'] }, { enemies: ['m_pira', 'm_kumo'] }] },
  cave: { name: '相互関係の洞窟', unit: '三角比の相互関係(sin・cos・tan)', level: 5, theme: 'cave', boss: 'c_boss', floors: [{ enemies: ['c_kani', 'c_golem'] }, { enemies: ['c_golem', 'c_robo'] }],
    hidden: { need: ['boss:maou'], to: 'meikyu', openText: '相互関係の洞窟の 奥で、封印の扉が ひらく 音がした……。' } },
  tower: { name: '拡張の塔', unit: '0°〜180° の三角比・180° − θ・三角比から角', level: 8, theme: 'tower', boss: 't_boss', floors: [{ enemies: ['t_ring'] }, { enemies: ['t_ring', 't_knight'] }, { enemies: ['t_knight', 't_gar'] }] },
  shinden: { name: '正弦・余弦の神殿', unit: '正弦定理・余弦定理・三角形の面積', level: 10, theme: 'shinden', paper: true, boss: 's_boss', floors: [{ enemies: ['s_rei'] }, { enemies: ['s_rei', 's_madou'] }, { enemies: ['s_madou', 's_knight'] }] },
  castle: { name: '魔王の城', unit: '全範囲の総合(考査本番レベル。魔王は 四面体)', level: 20, theme: 'castle', paper: true, boss: 'maou', need: SEAL4,
    needText: '城門は 4つの封印で とざされている。\n4つの ダンジョンの ボスを すべて たおすと ひらくようだ。', openText: '4つの封印が 解けた! 北の 魔王の城の 門が ひらいた!',
    floors: [{ enemies: ['g_bat', 'g_golem'] }, { enemies: ['g_ring', 'g_madou'] }, { enemies: ['g_bat', 'g_golem', 'g_ring', 'g_madou'] }] },
  meikyu: { name: '失われた図形の地下迷宮', unit: '教科書の先(ヘロンの公式・内接円・三角比の不等式・直方体の垂線 など)', level: 25, theme: 'meikyu', boss: 'guard', extra: true,
    floors: [{ enemies: ['h_rei', 'h_ring'] }, { enemies: ['h_ring', 'h_madou'] }] }
};

M.registerCourse({
  id: 'suu1-3gakki-gakunenmatsu',
  /* 育成ゲーム(pet.js)用: 草原の型が どの単元(ダンジョン)の 基本問題か。RPG では 使わない */
  /* from: すうがくペットの記録を 引き継ぐ 前のコース(はじめて開いたときに 1回だけ。pet.js の migrateSave) */
  pet: { from: 'suu1-2gakki-kimatsu', basic: { 'g-ratio': 'mori', 'g-fam': ['mori', 'cave'], 'g-obt': 'tower', 'g-area': 'shinden' } },
  /* 公式の巻物(道具屋で 買い、メニューの「どうぐ」から 読む)。並び順は 記録のことばに 入るので 足すときは 末尾に(5つまで) */
  scrolls: [
    { id: 'mori', name: '鋭角の三角比の巻物', price: 300, lines: ['sin A = {対辺(高さ)/斜辺}、cos A = {隣辺(底辺)/斜辺}、tan A = {対辺(高さ)/隣辺(底辺)}', '30°・60°・90° の 辺の比は 1 : 2 : √3、45°・45°・90° は 1 : 1 : √2', 'sin(90° - A) = cos A、cos(90° - A) = sin A、tan(90° - A) = {1/tan A}'] },
    { id: 'cave', name: '相互関係の巻物', price: 300, lines: ['tan A = {sin A/cos A}', 'sin^2A + cos^2A = 1', '1 + tan^2A = {1/cos^2A}'] },
    { id: 'tower', name: '拡張の巻物', price: 300, lines: ['半径 r の 半円上の 点 (x, y):sin θ = {y/r}、cos θ = {x/r}、tan θ = {y/x}', 'sin(180° - θ) = sin θ、cos(180° - θ) = -cos θ、tan(180° - θ) = -tan θ', '鈍角では sin は 正、cos と tan は 負'] },
    { id: 'shinden', name: '三角形の巻物', price: 300, lines: ['正弦定理 {a/sin A} = {b/sin B} = {c/sin C} = 2R', '余弦定理 a^2 = b^2 + c^2 - 2bc cos A、cos A = {b^2 + c^2 - a^2/2bc}', '面積 S = {1/2}bc sin A'] }],
  /* 公式カード(入力画面の「📖公式」・解説の ボタンで 見る。無料・何度でも)。2026-12-19 先生の承認ずみ。2026-12-22 に 文面を 直した(先生の承認ずみ)。
     カードID = ダンジョンID。ダンジョンと 草原の 型には 自動で 付く(engine.js の cardMap)。城だけの 型は cardOf で 指定。発展(隠しダンジョン)には 付けない。
     文面は KaTeX の 書き方(2026-12-19 先生の承認ずみ):$…$ の 中が 数式、日本語は $ の 外か \text{…}
     図(figs)は ①③④ だけ(2026-12-19 先生の承認ずみ。cardFigMori など。②には 図を 付けない) */
  cards: {
    mori: { name: '鋭角の三角比', figs: cardFigMori(),
      lines: [TX`$\sin A = \dfrac{\text{対辺(高さ)}}{\text{斜辺}}$、$\cos A = \dfrac{\text{隣辺(底辺)}}{\text{斜辺}}$、$\tan A = \dfrac{\text{対辺(高さ)}}{\text{隣辺(底辺)}}$`,
        TX`辺の長さ:高さ $=$ 斜辺 $\times \sin A$、底辺 $=$ 斜辺 $\times \cos A$、高さ $=$ 底辺 $\times \tan A$`,
        TX`$30^\circ$・$60^\circ$・$90^\circ$ の 直角三角形の 辺の比は $1 : 2 : \sqrt{3}$`,
        TX`$45^\circ$・$45^\circ$・$90^\circ$ の 直角三角形の 辺の比は $1 : 1 : \sqrt{2}$`,
        TX`$\sin(90^\circ - A) = \cos A$、$\cos(90^\circ - A) = \sin A$、$\tan(90^\circ - A) = \dfrac{1}{\tan A}$`,
        TX`三角比の表:角の 行と sin・cos・tan の 列が 交わる ところを 読む`],
      ex: [TX`斜辺 5、対辺(高さ) 3、隣辺(底辺) 4 → $\sin A = \dfrac{3}{5}$、$\cos A = \dfrac{4}{5}$、$\tan A = \dfrac{3}{4}$`,
        TX`$\sin 30^\circ = \dfrac{1}{2}$、$\cos 30^\circ = \dfrac{\sqrt{3}}{2}$、$\tan 30^\circ = \dfrac{1}{\sqrt{3}}$`,
        TX`$\sin 45^\circ = \cos 45^\circ = \dfrac{1}{\sqrt{2}}\left(= \dfrac{\sqrt{2}}{2}\right)$、$\tan 45^\circ = 1$`,
        TX`$\cos 70^\circ = \sin 20^\circ$`] },
    cave: { name: '三角比の相互関係',
      lines: [TX`$\tan A = \dfrac{\sin A}{\cos A}$`,
        TX`$\sin^2 A + \cos^2 A = 1$`,
        TX`$1 + \tan^2 A = \dfrac{1}{\cos^2 A}$`,
        TX`$\tan A$ が わかっているとき:$\cos A$ を 先に 求めて、$\sin A = \tan A \times \cos A$`,
        TX`符号:鋭角では どれも 正。鈍角でも 3つの 式は 使えるが、$\cos$ と $\tan$ は 負`],
      ex: [TX`$\sin A = \dfrac{3}{5}$($A$ は鋭角)→ $\cos^2 A = 1 - \dfrac{9}{25} = \dfrac{16}{25}$、$\cos A = \dfrac{4}{5}$`,
        TX`$\tan A = \dfrac{\sin A}{\cos A} = \dfrac{3}{5} \div \dfrac{4}{5} = \dfrac{3}{4}$`] },
    tower: { name: '0° 〜 180° の三角比', figs: cardFigTower(),
      lines: [TX`半径 $r$ の 半円上の 点 $\mathrm{P}(x,\ y)$、$\angle\mathrm{AOP} = \theta$ のとき $\sin\theta = \dfrac{y}{r}$、$\cos\theta = \dfrac{x}{r}$、$\tan\theta = \dfrac{y}{x}$`,
        TX`$\sin 0^\circ = 0$、$\cos 0^\circ = 1$ / $\sin 90^\circ = 1$、$\cos 90^\circ = 0$($\tan 90^\circ$ は ない) / $\sin 180^\circ = 0$、$\cos 180^\circ = -1$`,
        TX`$\sin(180^\circ - \theta) = \sin\theta$、$\cos(180^\circ - \theta) = -\cos\theta$、$\tan(180^\circ - \theta) = -\tan\theta$`,
        TX`鈍角では $\sin$ は 正、$\cos$ と $\tan$ は 負`,
        TX`角を 求める:半円上に、$\sin$ なら $y$ 座標、$\cos$ なら $x$ 座標が 合う 点 $\mathrm{P}$ を とる。$0 < \sin\theta < 1$ の $\theta$ は 2つ ある`],
      ex: [TX`$120^\circ$:半径 2 の 半円上の 点 $(-1,\ \sqrt{3})$。$\sin 120^\circ = \dfrac{\sqrt{3}}{2}$、$\cos 120^\circ = -\dfrac{1}{2}$、$\tan 120^\circ = -\sqrt{3}$`,
        TX`$\sin\theta = \dfrac{1}{2}$ → $\theta = 30^\circ,\ 150^\circ$`] },
    shinden: { name: '正弦定理・余弦定理・三角形の面積', figs: cardFigShinden(),
      lines: [TX`正弦定理 $\dfrac{a}{\sin A} = \dfrac{b}{\sin B} = \dfrac{c}{\sin C} = 2R$($R$ は 外接円の 半径)`,
        TX`余弦定理 $a^2 = b^2 + c^2 - 2bc\cos A$`,
        TX`$\cos A = \dfrac{b^2 + c^2 - a^2}{2bc}$`,
        TX`面積 $S = \dfrac{1}{2}bc\sin A$(2辺と その間の角)`,
        TX`1辺と 2つの角 → 正弦定理、2辺と その間の角・3辺 → 余弦定理`,
        TX`3辺から 面積:$\cos A$ → $\sin A$ → $S$ の 順に 求める`],
      ex: [TX`$a = 10$、$A = 30^\circ$ → $2R = \dfrac{10}{\sin 30^\circ} = 20$、$R = 10$`,
        TX`$b = 4$、$c = 3$、$A = 60^\circ$ → $a^2 = 4^2 + 3^2 - 2 \times 4 \times 3 \times \dfrac{1}{2} = 13$、$a = \sqrt{13}$`,
        TX`$S = \dfrac{1}{2} \times 4 \times 3 \times \sin 60^\circ = 3\sqrt{3}$`] }
  },
  cardOf: { quad: 'shinden', survey: ['shinden', 'mori'], bisect: 'shinden', 'tt-order': 'shinden', 'tt-bh': 'shinden', 'tt-ah': 'shinden', 'tt-vol': 'shinden' },
  heavy: ['tr-area3', 'quad', 'quad{"exam":1}', 'survey{"exam":1}', 'bisect', 'rel-sc{"big":1}', 'ob-rel{"big":1}'],      // 重い問題(紙で 3手 以上)。同じ 戦闘で 3問 続けて 出さない(engine.js の HEAVY)
  noRepeat: true,                                    // 戦闘で 同じ問題(数字まで 同じ)を 2回 続けて 出さない(engine.js の freshQuestion)
  title: '数学I 学年末クエスト',
  subtitle: '図形と計量(三角比・正弦定理・余弦定理・面積・図形の計量)',
  start: { map: 'town', x: 7, y: 9 },
  intro: ['ここは はじまりの町。', '{n}は 学年末考査という 最後の試練に そなえ、旅に 出ることに した。',
    '町の南から 外に出よう。東の草原は 直角三角形、西の草原は 鈍角と 面積の 修行場だ。\n(歩く:行きたい場所を タップ / 右上の「メニュー」で 十字キーも出せる)'],
  levelCap: { base: 30, extended: 40, extendFlag: 'boss:maou' },
  tiles: { i_shrine: { under: 'grass', mirror: true, rows: ['........', '......YY', '....YYYY', '..YYYYYY', '.yyyyyyy', '..WW..WW', '..WW..WW', '..WW..WW', '..WW..WW', '..WW..WW', '..WW..WW', 'gggggggg', 'gGGGGGGG', 'gggggggg', '........', '........'] } },
  themes: { shinden: { id: 'shinden', floor: 'floor_tower', wall: 'wall_castle', swap: { v: 'y', V: 'E' }, bg: ['#1c1400', '#a88400', '#f8d878'] } },
  zones: { east: { enemies: ['henkoro', 'yumogu', 'sankani'] }, west: { enemies: ['donhari', 'menfuku', 'handice'] } },
  maps: maps, dungeons: dungeons, enemies: enemies, otomo: otomo, sprites: sprites, types: types,
  /* 称号。name は いつでも変えられる(id と 並び順は 公開後に 変えない) */
  titles: {
    level: [{ lv: 1, name: '見習い測量士' }, { lv: 5, name: '三角比の旅人' }, { lv: 10, name: '相互関係の使い手' }, { lv: 15, name: '鈍角の職人' }, { lv: 20, name: '正弦の匠' },
      { lv: 25, name: '余弦の賢者' }, { lv: 30, name: '図形の勇者' }, { lv: 35, name: '図形を統べる者' }, { lv: 40, name: '伝説の測量マスター' }],
    special: [
      { id: 'mori', name: 'サインジュを討ちし者', cond: { boss: 'm_boss' } }, { id: 'cave', name: 'ソウゴロウに認められし者', cond: { boss: 'c_boss' } },
      { id: 'tower', name: 'カクチョウを退けし者', cond: { boss: 't_boss' } }, { id: 'shinden', name: 'セイゲンヨゲンを解きし者', cond: { boss: 's_boss' } },
      { id: 'maou', name: '魔王ケイリョウガルドを破りし覇者', cond: { boss: 'maou' } }, { id: 'meikyu', name: '失われた図形を継ぐ者', cond: { boss: 'guard' } },
      { id: 'combo10', name: '十連撃の達人', cond: { combo: 10 } }, { id: 'streak7', name: '毎日の求道者', cond: { streak: 7 } }]
  }
});
})();
