/* ============================================================
 * コース: 数学II 学年末(第6章 微分法と積分法:微分係数・導関数・接線・増減と極値・最大最小・方程式・不定積分・定積分・面積)
 * 書き方の説明は docs/course-format.md。型の一覧は先生の承認ずみ(2026-11-30)。
 * 学年末考査は 昨年度と同じ型で 数値だけ変わる見込み。昨年度の考査・対策プリントの数値(NG_…)は 出さない。
 * 数は 答えから逆算して作る(極値・交点・端の値が 整数になる 関数を 係数から作る)。検算は 数値微分・数値積分・代入で 別に計算する。
 * 式の答えは 係数の空欄(2つ目からは 符号の空欄 + 数の空欄)。同じ式になる 別の入れ方(+ と −3 など)も accept で 正解にする。
 * 微分の森(d-)・接線の洞窟(t-)・極値の塔(z-)の 型は 重さを 分けてある: opt なし = 1手 / boss = ボスの 2〜3手 / paper = 計算用紙(魔王の城)。
 * 積分の神殿(s-)は opt なし = 神殿のザコの 1手 / paper = 計算用紙(神殿と 魔王の城。s-indef・s-ddx は 1手だけ)。草原・隠しの 重さは 直していない。
 * 魔王の第2形態は 昨年度の 大問9型(放物線と直線で 囲まれた 部分の面積)を、並べかえ・穴うめ・計算に 分けたもの。
 * 授業で扱っていない内容(1/6 の公式・文字定数・絶対値・接線と囲む面積 など)は 隠しダンジョン。
 * ============================================================ */
(function () {
'use strict';
const M = (typeof MathRPG !== 'undefined') ? MathRPG : require('../engine.js');
const U = M.util;
const TX = String.raw;          // 公式カードの 文面(KaTeX の 書き方。\ を そのまま 書ける)

/* ---------- 小さな道具 ---------- */
function pickUntil(make, ok, fallback) { for (let i = 0; i < 200; i++) { const v = make(); if (ok(v)) return v; } return fallback; }
function N(x) { return String(x); }
function close(a, b) { return Math.abs(a - b) < 1e-7 * Math.max(1, Math.abs(a), Math.abs(b)); }
function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { const t = a % b; a = b; b = t; } return a || 1; }
/* 有理数 { n, d } */
function Q(n, d) { d = d === undefined ? 1 : d; if (d < 0) { n = -n; d = -d; } const g = gcd(n, d); return { n: n / g, d: d / g }; }
function qa(x, y) { return Q(x.n * y.d + y.n * x.d, x.d * y.d); }
function qm(x, y) { return Q(x.n * y.n, x.d * y.d); }
function qneg(x) { return Q(-x.n, x.d); }
function qs(x) { return U.fracStr(x.n, x.d); }                               // '5/2'・'-3'
function qv(x) { return x.n / x.d; }
function qq(x) { return typeof x === 'number' ? Q(x) : x; }
function mk(s) { return U.am(typeof s === 'string' ? s : qs(s)); }          // 数の表示用マークアップ
function pm(x) { return qv(x) < 0 ? '(' + mk(x) + ')' : mk(x); }          // 負の数は かっこ
/* 多項式: 係数の配列(添え字 = 次数、有理数) */
function Pl(desc) { return desc.slice().reverse().map(qq); }                // 次数の高い順の 整数 → 多項式
function pev(p, x) { let s = 0; for (let k = p.length - 1; k >= 0; k--) s = s * x + qv(p[k]); return s; }
function pevq(p, x) { x = qq(x); let s = Q(0); for (let k = p.length - 1; k >= 0; k--) s = qa(qm(s, x), p[k]); return s; }
function pder(p) { return p.slice(1).map(function (c, k) { return qm(c, Q(k + 1)); }); }
function pint(p) { return [Q(0)].concat(p.map(function (c, k) { return qm(c, Q(1, k + 1)); })); }
function padd(p, q) { const r = []; for (let k = 0; k < Math.max(p.length, q.length); k++) r.push(qa(p[k] || Q(0), q[k] || Q(0))); return r; }
function pmul(p, q) { const r = []; for (let i = 0; i < p.length; i++) for (let j = 0; j < q.length; j++) r[i + j] = qa(r[i + j] || Q(0), qm(p[i], q[j])); return r; }
function pscale(p, c) { return p.map(function (x) { return qm(x, qq(c)); }); }
function deg(p) { for (let k = p.length - 1; k >= 0; k--) if (p[k].n) return k; return -1; }
function mono(k, v) { return k === 0 ? '' : k === 1 ? v : v + '^' + k; }
/* 多項式の表示(マークアップ)。3x^2 - {5/2}x + 1 */
function pstr(p, v) {
  v = v || 'x'; let s = '';
  for (let k = p.length - 1; k >= 0; k--) {
    const c = p[k]; if (!c || !c.n) continue;
    const a = Q(Math.abs(c.n), c.d), body = (k > 0 && a.n === 1 && a.d === 1) ? '' : mk(a);
    s += (s ? (c.n < 0 ? ' - ' : ' + ') : (c.n < 0 ? '-' : '')) + body + mono(k, v);
  }
  return s || '0';
}
/* 答えの形: 1つ目の項は 符号つきの数、2つ目からは 符号の空欄 + 数の空欄。lay は 読み直すための 項の並び */
function pform(p, v, plusC) {
  v = v || 'x'; let form = ''; const ans = [], lay = [];
  for (let k = p.length - 1; k >= 0; k--) {
    const c = p[k]; if (!c || !c.n) continue;
    if (!lay.length) { form += '□' + mono(k, v); ans.push(qs(c)); lay.push({ k: k, sign: false }); }
    else { form += ' □ □' + mono(k, v); ans.push(c.n < 0 ? '-' : '+', qs(Q(Math.abs(c.n), c.d))); lay.push({ k: k, sign: true }); }
  }
  if (!lay.length) { form = '□'; ans.push('0'); lay.push({ k: 0, sign: false }); }
  if (plusC) form += ' + C';
  return { form: form, answers: ans, lay: lay };
}
/* 入力(数値・入力そのまま)から 係数を 読み直す */
function pread(lay, vals, raws, off) {
  const co = {}; let j = off || 0;
  lay.forEach(function (t) {
    if (t.sign) { const s = raws[j] === '-' ? -1 : raws[j] === '+' ? 1 : NaN; co[t.k] = s * vals[j + 1]; j += 2; }
    else { co[t.k] = vals[j]; j += 1; }
  });
  return co;
}
/* 同じ並びで 書いた 別の多項式の答え(並びが ちがうなら null) */
function pans(lay, p) {
  const keys = lay.map(function (t) { return t.k; });
  for (let k = 0; k < p.length; k++) if (p[k].n && keys.indexOf(k) < 0) return null;
  const out = [];
  for (let i = 0; i < lay.length; i++) {
    const c = p[lay[i].k] || Q(0);
    if (!c.n) return null;
    if (lay[i].sign) out.push(c.n < 0 ? '-' : '+', qs(Q(Math.abs(c.n), c.d))); else out.push(qs(c));
  }
  return out;
}
/* 読み直した係数が 目的の関数 target(x) と 同じ多項式か(数値で 6点) */
function sameFn(co, target) {
  return [-2.3, -1.1, 0, 0.7, 1.9, 3.2].every(function (x) {
    let s = 0; Object.keys(co).forEach(function (k) { s += co[k] * Math.pow(x, +k); });
    return isFinite(s) && close(s, target(x));
  });
}
function polyAccept(lay, target, off) { return function (vals, raws) { return sameFn(pread(lay, vals, raws, off), target); }; }
/* 数値微分(5点。3次までの多項式は ほぼ正確)・数値積分(シンプソン。3次までの 多項式なら 分け方に よらず 正確なので 20 等分) */
function nder(f, x) { const h = 1e-3; return (-f(x + 2 * h) + 8 * f(x + h) - 8 * f(x - h) + f(x - 2 * h)) / (12 * h); }
function nint(f, a, b) { const n = 20, h = (b - a) / n; let s = f(a) + f(b); for (let k = 1; k < n; k++) s += (k % 2 ? 4 : 2) * f(a + k * h); return s * h / 3; }
function nabs(f, a, b) {                                                     // |f| の積分(符号が かわる 所で 区間を 分けて シンプソン)
  const cuts = [a], n = 300, h = (b - a) / n;
  for (let k = 0; k < n; k++) {
    const x0 = a + k * h, x1 = x0 + h, y0 = f(x0), y1 = f(x1);
    if (y0 === 0 && k > 0) cuts.push(x0);
    else if (y0 * y1 < 0) { let lo = x0, hi = x1; for (let j = 0; j < 60; j++) { const m = (lo + hi) / 2; if (f(lo) * f(m) <= 0) hi = m; else lo = m; } cuts.push((lo + hi) / 2); }
  }
  cuts.push(b); let s = 0; for (let i = 0; i + 1 < cuts.length; i++) s += Math.abs(nint(f, cuts[i], cuts[i + 1])); return s;
}
/* 3次関数 f(x) = k x^3 + … で、f′(x) = 3k(x - p)(x - q)、定数 c */
function cubic(k, p, q, c) { return padd(pscale(pint(Pl([3 * k, -3 * k * (p + q), 3 * k * p * q])), 1), [Q(c)]); }

/* ---------- グラフの図 ---------- */
/* o: { fns: [{ p: 多項式 か f: 関数, color }], x: [左, 右], y: [下, 上], shade: { f, g, a, b }, pts: [{ p: [x, y], label, pos }], xt: [x の目盛り], yt: [y の目盛り], vx: [縦の線] }
   縦は 見やすいように 縮める(ky)。文字は ふつうの文字 */
function graph(o) {
  /* 原点(y 軸)と 印を つける 点が かならず 枠に 入るように 広げる */
  const pys = (o.pts || []).map(function (P) { return P.p[1]; }), pxs = (o.pts || []).map(function (P) { return P.p[0]; });
  const x0 = Math.min(o.x[0], -0.6, Math.min.apply(null, pxs.concat([0])) - 0.8), x1 = Math.max(o.x[1], 0.6, Math.max.apply(null, pxs.concat([0])) + 0.8);
  const y0 = Math.min(o.y[0], 0, Math.min.apply(null, pys.concat([0])) - 1.5), y1 = Math.max(o.y[1], 0, Math.max.apply(null, pys.concat([0])) + 1.5), ky = Math.min(1, 0.85 * (x1 - x0) / (y1 - y0)), Y = function (y) { return y * ky; };
  const items = [{ t: 'axis', x: [x0, x1], y: [Y(y0), Y(y1)] }];
  const fnOf = function (F) { return F.f || function (x) { return pev(F.p, x); }; };
  if (o.shade) {
    const f = fnOf(o.shade.f), g = o.shade.g ? fnOf(o.shade.g) : function () { return 0; }, pts = [];
    for (let i = 0; i <= 40; i++) { const x = o.shade.a + (o.shade.b - o.shade.a) * i / 40; pts.push([x, Y(f(x))]); }
    for (let i = 40; i >= 0; i--) { const x = o.shade.a + (o.shade.b - o.shade.a) * i / 40; pts.push([x, Y(g(x))]); }
    items.push({ t: 'poly', pts: pts, fill: true, color: 'dim' });
  }
  (o.vx || []).forEach(function (x) { items.push({ t: 'seg', a: [x, Y(y0)], b: [x, Y(y1)], color: 'dim', dash: true }); });
  (o.fns || []).forEach(function (F) {
    const f = fnOf(F); let seg = [];
    const flush = function () { if (seg.length > 1) items.push({ t: 'curve', pts: seg, color: F.color || 'acc' }); seg = []; };
    for (let i = 0; i <= 80; i++) { const x = x0 + (x1 - x0) * i / 80, y = f(x); if (y >= y0 - 1e-9 && y <= y1 + 1e-9) seg.push([x, Y(y)]); else flush(); }
    flush();
  });
  (o.xt || []).forEach(function (x) { if (x) items.push({ t: 'text', p: [x, Y(0) - 0.09 * (x1 - x0)], s: N(x).replace('-', '−') }); });
  (o.yt || []).forEach(function (y) { if (y) items.push({ t: 'text', p: [-0.07 * (x1 - x0), Y(y)], s: N(y).replace('-', '−') }); });
  (o.pts || []).forEach(function (P) { items.push({ t: 'point', p: [P.p[0], Y(P.p[1])], label: P.label, pos: P.pos || 'n' }); });
  return { type: 'geo', view: [x0, Y(y0), x1, Y(y1)], items: items };
}
/* ---------- 公式カードの 図(cards の figs。2026-12-19 先生の承認ずみ:公式の 上・小、図の 文字は 全部 KaTeX)----------
   問題の図と 同じく 縦を 縮める(k)。曲線は 黄(acc)、接線・減少は 青(acc2)。
   KaTeX の 文字は 後ろに 四角が あるので、線・点・ほかの 文字に かからない 位置に 置く(tests/layout.js の M.cardCheck が 調べる) */
function cardText(p, s, tex, o) { const it = { t: 'text', p: p, s: s, tex: tex }; Object.keys(o || {}).forEach(function (k) { it[k] = o[k]; }); return it; }
function cardCurve(f, a, b, k) { const pts = []; for (let i = 0; i <= 60; i++) { const x = a + (b - a) * i / 60; pts.push([x, f(x) * k]); } return pts; }
const CARD_AXIS_TEX = { x: 'x', y: 'y', O: TX`\mathrm{O}` };
/* ② 接線:y = x^2 上の 点 (1, 1) の 接線 y = 2x − 1(カードの 例と 同じ)と 傾きの 三角形(右へ 1、上へ 2) */
function cardFigCave() {
  const k = 0.5, Y = function (y) { return y * k; }, f = function (x) { return x * x; };
  return [{ type: 'geo', pad: 14, maxH: 128, view: [-2.0, Y(-0.9), 3.06, Y(3.6)], items: [
    { t: 'axis', x: [-2.0, 2.75], y: [Y(-0.85), Y(3.0)], tex: CARD_AXIS_TEX },
    { t: 'curve', pts: cardCurve(f, -1.82, 1.82, k), color: 'acc' },
    { t: 'seg', a: [0.05, Y(2 * 0.05 - 1)], b: [2.15, Y(2 * 2.15 - 1)], color: 'acc2', w: 2.2 },
    { t: 'seg', a: [1, Y(1)], b: [2, Y(1)], dash: true, color: 'dim' }, { t: 'seg', a: [2, Y(1)], b: [2, Y(3)], dash: true, color: 'dim' },
    { t: 'point', p: [1, Y(f(1))], name: 'P' },
    cardText([1.62, Y(0.5)], '(1, 1)', TX`(1,\ 1)`, { size: 12 }),
    cardText([1.62, Y(1.35)], '1', '1', { size: 11 }), cardText([2.2, Y(2)], '2', '2', { size: 12 }),
    cardText([-0.95, Y(2.75)], 'y = x²', 'y = x^2', { color: 'acc' }),
    cardText([-1.2, Y(-0.5)], 'y = 2x − 1', 'y = 2x - 1', { color: 'acc2' }),
    cardText([1.9, Y(-0.6)], "傾き f'(1) = 2", TX`\text{傾き}\ f'(1) = 2`, { size: 12 })] }];
}
/* ③ 増減:f(x) = x^3 − 3x(カードの 例と 同じ)の グラフ(極大値 2・極小値 −2)と 増減表。
   見出しは 関数が f(x) = … なので f'(x)・f(x)(y = … なら y'・y。授業プリントの 決まり。2026-12-19 先生の指示) */
function cardFigTower() {
  const k = 0.42, Y = function (y) { return y * k; }, f = function (x) { return x * x * x - 3 * x; };
  const graphFig = { type: 'geo', pad: 14, maxH: 128, view: [-2.9, Y(-3.4), 2.9, Y(3.9)], items: [
    { t: 'axis', x: [-2.5, 2.5], y: [Y(-3.2), Y(2.9)], tex: CARD_AXIS_TEX },
    { t: 'seg', a: [-1, Y(f(-1))], b: [-1, 0], dash: true, color: 'dim' }, { t: 'seg', a: [1, Y(f(1))], b: [1, 0], dash: true, color: 'dim' },
    { t: 'curve', pts: cardCurve(f, -2.05, 2.05, k), color: 'acc' },
    { t: 'point', p: [-1, Y(f(-1))], name: 'max' }, { t: 'point', p: [1, Y(f(1))], name: 'min' },
    cardText([-1, Y(2.75)], '極大値 2', TX`\text{極大値}\ 2`, { size: 12 }), cardText([1, Y(-2.75)], '極小値 −2', TX`\text{極小値}\ {-2}`, { size: 12 }),
    cardText([-1, Y(-0.5)], '−1', '-1', { size: 12 }), cardText([1, Y(0.5)], '1', '1', { size: 12 }),
    cardText([1.3, Y(3.25)], 'y = x³ − 3x', 'y = x^3 - 3x', { color: 'acc', size: 12 })] };
  /* 増減表(3行 × 6列)。線と 文字で かく */
  const c = [0, 2.3, 3.6, 5.0, 6.3, 7.8, 9.1], r = [3.3, 2.3, 1.3, 0], items = [];
  r.forEach(function (y) { items.push({ t: 'seg', a: [0, y], b: [9.1, y], color: 'dim', w: 1.2 }); });
  [0, 2.3, 9.1].forEach(function (x) { items.push({ t: 'seg', a: [x, 0], b: [x, 3.3], color: 'dim', w: 1.2 }); });
  const mid = function (i) { return (c[i] + c[i + 1]) / 2; };
  const row = function (y, cells) { cells.forEach(function (s, i) { if (s) items.push(cardText([mid(i), y], s[0], s[1], s[2])); }); };
  const up = ['↗', TX`\nearrow`, { color: 'acc' }], dn = ['↘', TX`\searrow`, { color: 'acc2' }], dots = ['…', TX`\cdots`];
  row(2.8, [['x', 'x'], dots, ['−1', '-1'], dots, ['1', '1'], dots]);
  row(1.8, [["f'(x)", "f'(x)"], ['+', '+', { color: 'acc' }], ['0', '0'], ['−', '-', { color: 'acc2' }], ['0', '0'], ['+', '+', { color: 'acc' }]]);
  row(0.65, [['f(x)', 'f(x)'], up, null, dn, null, up]);
  items.push(cardText([mid(2), 0.95], '極大', TX`\text{極大}`, { size: 10 }), cardText([mid(2), 0.38], '2', '2'),
    cardText([mid(4), 0.95], '極小', TX`\text{極小}`, { size: 10 }), cardText([mid(4), 0.38], '−2', '-2'));
  return [graphFig, { type: 'geo', pad: 6, maxH: 112, view: [0, 0, 9.1, 3.3], items: items }];
}
/* 区間の中の 関数の値の 範囲(図の 縦の はばを 決める) */
function yrange(fs, a, b) { let lo = 0, hi = 0; fs.forEach(function (f) { for (let i = 0; i <= 60; i++) { const y = f(a + (b - a) * i / 60); lo = Math.min(lo, y); hi = Math.max(hi, y); } }); const m = (hi - lo) * 0.15 + 0.5; return [lo - m, hi + m]; }

/* ---------- 昨年度(R7)の考査・対策プリントの数値(出さない) ---------- */
const NG_POLY = ['x^2|2|3', 'x^2|1|2'];                                     // 平均変化率
const NG_LIM = ['4|-2|3', '6|-5|2'];                                        // lim(c + bh + ah^2)
const NG_TAN = ['1,2,3|0', '-1,2,1|2'];                                     // 接線(係数 a,b,c|x 座標)
const NG_FROM = ['-1,1,-3|1,1', '1,3,4|0,0'];                               // 外の点から引いた接線(係数|点)
const NG_CUBIC = ['-1,3,9,-11', '1,-3,0,2'];                                // 大問8 の 3次関数
const NG_COEF = ['-1,2|1', '1,-3,7|-1'];                                    // 大問7(係数の一部|x)
const NG_LINE = ['-1,1,6|1,-3', '1,0,-1|-1,1'];                             // 大問9(放物線|直線)
const NG_DIFF = ['-3,0,0,0', '5,-3,0', '3,-5,0'];                           // 微分する 関数
const NG_FA = ['1,-3,4,-1'];                                                // f'(a) の 関数
const NG_PROD = ['1,4,2,-1', '1,3,2,-3'], NG_SQ = ['2,-1', '3,-2'];         // 積 (ax + b)(cx + d)・2乗 (ax + b)^2
const NG_T = ['-3,2,1', '-2,3,2'];                                          // t の 関数
const NG_INDEF = ['2', '5', '12,0,0', '15,0,0', '3,-4,2', '6,-2,3', '3,2,-1', '3,5,-2'];      // 不定積分(積は 展開した 係数)
/* 定積分(係数|下端,上端)。区間を つなぐ 問題は、2つの 区間と つないだ 区間の どちらも */
const NG_DEF = ['2,0|1,3', '3,-4,1|-1,2', '1,-1,-2|-1,2', '1,-5,-2|-3,-3', '1,0,1|0,2', '1,0,1|2,3', '1,0,1|0,3', '1,0,0|-1,1', '1,-1,1|1,3', '1,1,-2|-2,1', '3,-6,-12|4,4', '3,0,-1|0,1', '3,0,-1|1,2', '3,0,-1|0,2'];
const NG_PRIM = ['3,4,0|3,4', '6,-2,1|1,5'];                                // F'(x)|x,F(x)
const NG_AREA = ['1,0,2|1,2', '1,0,1|-1,0', '-1,2,3|-1,3', '-1,-3,0|-3,0', '1,-3,0|-1,3', '1,-4,3|1,4'];     // x 軸との 面積(係数|左はし,右はし)
function key(arr) { return arr.join(','); }
/* 多項式 → 表と 同じ 書き方(次数の 高い順。いちばん上の 0 は 書かない。[1, -1, 0] の ような 直線も '-1,1' に そろう) */
function pkey(p) { return key(p.slice(0, Math.max(deg(p), 0) + 1).reverse().map(qv)); }
/* 昨年度に 出た 関数か(1手と ボス用の 問題では、x の 値や 点が ちがっても 出さない) */
const PAST_FN = [].concat(NG_TAN, NG_FROM, NG_CUBIC, NG_LINE, NG_FA, NG_DIFF, NG_T).map(function (s) { return s.split('|')[0]; });
function isPast(p) { const k = pkey(p); return PAST_FN.indexOf(k) >= 0 || ngCoef(p); }
/* 3次関数の 係数が NG_COEF と 同じか(表に ある 係数だけを くらべる。x を わたすと、その x で 極値を とる = 昨年度と 同じ 関数の ときだけ) */
function ngCoef(p, x) { return deg(p) === 3 && NG_COEF.some(function (s) { const z = s.split('|'), c = z[0].split(',').map(Number); return (x === undefined || (+z[1] === x && pev(pder(p), x) === 0)) && qv(p[3]) === c[0] && qv(p[2]) === c[1] && (c.length < 3 || qv(p[0]) === c[2]); }); }
/* 積分の 問題: 昨年度に 出た 関数か(1手の 問題と 不定積分では、区間が ちがっても 出さない)・x 軸との 面積に 出た 放物線か・同じ 定積分か(上端と 下端が 逆でも)・同じ 値の 定積分か(式を 見せない 問題) */
const PAST_INT = [].concat(NG_INDEF, NG_DEF, NG_PRIM, NG_AREA).map(function (s) { return s.split('|')[0]; });
function isPastInt(p) { return PAST_INT.indexOf(pkey(p)) >= 0; }
function isPastArea(p) { const k = pkey(p); return NG_AREA.some(function (s) { return s.split('|')[0] === k; }); }
function isPastDef(p, a, b) { return NG_DEF.indexOf(pkey(p) + '|' + Math.min(a, b) + ',' + Math.max(a, b)) >= 0; }
function isPastVal(a, b, v) { return NG_DEF.some(function (s) { const z = s.split('|'), I = pint(Pl(z[0].split(',').map(Number))), r = z[1].split(',').map(Number); return r[0] === a && r[1] === b && close(pev(I, b) - pev(I, a), v); }); }
/* 昨年度の「外の点から 引いた 接線」の 接点の x 座標の 組(表の 関数と 点から 計算する) */
const PAST_AL = NG_FROM.map(function (s) { const z = s.split('|'), c = z[0].split(',').map(Number), q = z[1].split(',').map(Number), m = q[0], r = Math.sqrt(m * m + (c[1] * m + c[2] - q[1]) / c[0]); return key([m - r, m + r]); });

/* ---------- 重さ(2026-12-25 先生の承認ずみ)----------
   opt なし = ザコ用の 1手 / boss = ボス用の 2〜3手 / paper = 計算用紙の 問題(神殿と 魔王の城。前からの 問題の まま) */
function paper(opt) { return !!(opt && opt.paper); }
function boss(opt) { return !!(opt && opt.boss); }
function m1(v, tag, msg) { return { answers: [N(v)], tag: tag, msg: msg }; }
function mp(F, p, tag, msg) { const a = pans(F.lay, p); return a ? { answers: a, tag: tag, msg: msg } : null; }
const NZ = function (a, b) { const o = []; for (let k = a; k <= b; k++) if (k) o.push(k); return o; };                  // a から b まで(0 を のぞく)
const SAY = { div: 'f(x) の 増えた量を、x の 増えた量で わったか 見直そう', order: '分子と 分母で、引く 順番が そろって いるか 見直そう', pow: '指数を 前に 出して かけたか 見直そう', cst: '定数項を 微分すると どうなるか 見直そう', val: "f(x) と f'(x) の どちらに 代入したか 見直そう" };
/* 3x^2 - 4x に x = 2 → '3 × 2^2 - 4 × 2' */
function pput(p, x) {
  let s = ''; for (let k = p.length - 1; k >= 0; k--) { const c = p[k].n; if (!c) continue; s += (s ? (c < 0 ? ' - ' : ' + ') : (c < 0 ? '-' : '')) + Math.abs(c) + (k ? ' × ' + mono(k, pm(Q(x))) : ''); }
  return s;
}
/* 点 (a, b)、傾き m の 直線:y + 3 = 2(x - 1) */
function lineEq(a, b, m) { return pstr(Pl([1, -b]), 'y') + ' = ' + (a ? (m === 1 ? '' : m === -1 ? '-' : m) + '(' + pstr(Pl([1, -a])) + ')' : pstr(Pl([m, 0]))); }
/* x は 3 増え、f(x) は 6 減る */
function moved(d, e) { return 'x は ' + d + ' 増え、f(x) は ' + Math.abs(e) + (e < 0 ? ' 減る' : ' 増える') + (d === 1 ? 'ので、平均変化率は ' + e : 'ので、{' + e + '/' + d + '} = ' + e / d); }

const types = {};

/* ---------- 草原(2026-12-25 先生の承認ずみ): 公式を 1回 使えば できる、いちばん 基本の 問題。問題にも 答えにも、負の 数と 分数を 出さない ---------- */
const TOP = function (k, n) { return Pl([k].concat(new Array(n).fill(0))); };                                           // kx^n
const LOOK = { minus1: '指数を 1 へらしたか 見直そう', mul: 'x の 前の 数と 代入した 数を かけたか 見直そう', last: '最後の 数まで 足したか 見直そう', twice: 'もう 1回 微分して いないか 見直そう',
  div: 'x の 前の 数を、新しい 指数で わったか 見直そう', plus1: '指数を 1 ふやしたか 見直そう', which: '微分と 積分の どちらを したか 見直そう', first: '代入する 前に 積分したか 見直そう', top: '上端の 数を 代入したか 見直そう' };

/* ==================== 東の草原(微分の超基本) ==================== */
types['g-pow'] = {
  name: 'xⁿ・kxⁿ の 微分', level: 0,
  gen: function (R) {
    const kind = R.int(1, 3), v = pickUntil(function () { return kind === 1 ? [1, R.int(2, 5), 0] : kind === 2 ? [R.int(2, 5), R.int(2, 3), 0] : [R.int(1, 5), R.int(2, 3), R.int(1, 9)]; }, function (v) { const p = TOP(v[0], v[1]); p[0] = Q(v[2]); return !isPast(p); }   /* 昨年度の 問題は 出さない */, [2, 3, 0]);
    const k = v[0], n = v[1], c = k * n, p = TOP(k, n), one = n === 2, ans = one ? [N(c)] : [N(c), N(n - 1)]; p[0] = Q(v[2]);      // 答えが 6x の ときは 指数の 空欄を 出さない
    return {
      text: 'つぎの 関数を 微分せよ。', expr: 'y = ' + pstr(p), form: one ? "y' = □x" : "y' = □x^{□}", answers: ans, keys: [],
      verify: function (w) { return [0.7, 1.3, 2.1].every(function (x) { return close(w[0] * Math.pow(x, one ? 1 : w[1]), nder(function (t) { return pev(p, t); }, x)); }); },
      hint: '指数を 前に 出して かけ、指数を 1 へらす' + (v[2] ? '。定数の 微分は 0' : ''),
      explain: ["(x^n)' = nx^{n - 1}" + (v[2] ? '、定数の 微分は 0' : ''), "y' = " + (k > 1 ? k + ' × ' : '') + n + 'x^{' + n + ' - 1} = ' + pstr(TOP(c, n - 1))],
      mistakes: U.mistakes(ans, [{ answers: one ? [N(k)] : [N(k), N(n - 1)], tag: 'pow-coef', msg: SAY.pow }].concat(one ? [] : [{ answers: [N(c), N(n)], tag: 'pow-minus1', msg: LOOK.minus1 }]))
    };
  }
};
types['g-fa'] = {
  name: "f'(x) に 代入", level: 0,
  gen: function (R) {
    const v = pickUntil(function () { return [R.pick([2, 4, 6]), R.int(1, 9), R.int(1, 5)]; }, function (v) { return v[0] * v[2] + v[1] <= 30; }, [2, 1, 3]), m = v[0], b = v[1], a = v[2], p = Pl([m, b]), d = pev(p, a);
    return {
      text: "f'(x) = " + pstr(p) + " のとき、f'(" + a + ') を 求めよ。', form: "f'(" + a + ') = □', answers: [N(d)], keys: [],
      num: [nder(function (x) { return m * x * x / 2 + b * x; }, a)], hint: "f'(x) の x に " + a + ' を 代入',
      explain: ['x に ' + a + ' を 代入する。', "f'(" + a + ') = ' + m + ' × ' + a + ' + ' + b + ' = ' + d],
      mistakes: U.mistakes([N(d)], [{ answers: [N(10 * m + a + b)], tag: 'fa-mul', msg: LOOK.mul }, { answers: [N(m * a)], tag: 'fa-last', msg: LOOK.last }, { answers: [N(m)], tag: 'fa-twice', msg: LOOK.twice }])
    };
  }
};
/* ==================== 西の草原(積分の超基本) ==================== */
const INDEF_G = [[2, 1], [4, 1], [6, 1], [8, 1], [10, 1], [3, 2], [6, 2], [9, 2], [4, 3], [8, 3], [12, 3], [16, 3], [5, 4], [10, 4], [3, 0], [4, 0]];      // 積分する kx^n の [k, n]。定数の 2 と 5 は 昨年度の 問題なので 入れない
types['g-int'] = {
  name: 'kxⁿ・定数の 不定積分', level: 0,
  gen: function (R) {
    const z = pickUntil(function () { return R.pick(INDEF_G); }, function (z) { return NG_INDEF.indexOf(pkey(TOP(z[0], z[1]))) < 0; }   /* 昨年度の 問題は 出さない */, [6, 2]), k = z[0], n = z[1], m = k / (n + 1), e = pstr(TOP(k, n)), F = pstr(TOP(m, n + 1));
    const ans = n === 0 ? [N(m)] : m === 1 ? [N(n + 1)] : [N(m), N(n + 1)], put = function (c, x) { return m === 1 ? [N(x)] : [N(c), N(x)]; };      // 係数が 1 の ときは 1 を 書かせない
    return {
      text: 'つぎの 不定積分を 求めよ。C は 積分定数とする。', expr: '∫' + e + ' dx', form: n === 0 ? '□x + C' : m === 1 ? 'x^{□} + C' : '□x^{□} + C', answers: ans, keys: [],
      verify: function (w) { return [0.7, 1.3, 2.1].every(function (x) { return close(nder(function (t) { return n === 0 ? w[0] * t : m === 1 ? Math.pow(t, w[0]) : w[0] * Math.pow(t, w[1]); }, x), k * Math.pow(x, n)); }); },
      hint: n ? '指数を 1 ふやして、新しい 指数で わる' : '微分すると ' + k + ' に なる 関数を 考えよう',
      explain: n ? ['∫x^n dx = {1/n + 1}x^{n + 1} + C', '∫' + e + ' dx = ' + k + ' × {1/' + (n + 1) + '}x^' + (n + 1) + ' + C = ' + F + ' + C'] : ['∫k dx = kx + C(k は 定数)', '∫' + e + ' dx = ' + F + ' + C'],
      mistakes: U.mistakes(ans, n === 0 ? [{ answers: ['0'], tag: 'int-diff', msg: LOOK.which }] : (m === 1 ? [] : [{ answers: put(k, n + 1), tag: 'int-div', msg: LOOK.div }]).concat([{ answers: put(m, n), tag: 'int-plus1', msg: LOOK.plus1 }], n > 1 ? [{ answers: put(k * n, n - 1), tag: 'int-diff', msg: LOOK.which }] : []))
    };
  }
};
types['g-def'] = {
  name: '0 から a までの 定積分', level: 0,
  gen: function (R) {
    const z = pickUntil(function () { const n = R.pick([0, 0, 1, 1, 2, 2, 3]); return [n ? (n + 1) * R.int(1, n === 1 ? 3 : n === 2 ? 2 : 1) : R.pick([3, 4, 6]), n, R.int(1, 3)]; }, function (z) { return z[0] / (z[1] + 1) * Math.pow(z[2], z[1] + 1) <= 30 && !isPastDef(TOP(z[0], z[1]), 0, z[2]); }   /* 昨年度の 問題は 出さない */, [3, 2, 2]), k = z[0], n = z[1], a = z[2], m = k / (n + 1), v = m * Math.pow(a, n + 1), e = pstr(TOP(k, n));
    return {
      text: 'つぎの 定積分を 求めよ。', expr: '∫_{0}^{' + a + '} ' + e + ' dx', form: '□', answers: [N(v)], keys: [],
      num: [nint(function (x) { return k * Math.pow(x, n); }, 0, a)], hint: '積分してから、上端の 値 - 下端の 値',
      explain: ['∫_{0}^{' + a + '} ' + e + ' dx = [' + pstr(TOP(m, n + 1)) + ']_{0}^{' + a + '}', '= ' + (m > 1 ? m + ' × ' : '') + a + (n ? '^' + (n + 1) : '') + ' - 0 = ' + v],
      mistakes: U.mistakes([N(v)], n ? [{ answers: [N(k * Math.pow(a, n + 1))], tag: 'int-div', msg: LOOK.div }, { answers: [N(k * Math.pow(a, n))], tag: 'def-first', msg: LOOK.first }] : [{ answers: [N(k)], tag: 'def-top', msg: LOOK.top }, { answers: ['0'], tag: 'int-diff', msg: LOOK.which }])
    };
  }
};

/* ==================== ① 微分の森(大問1・2・3(1)(2)) ==================== */
types['d-rate'] = {
  name: '平均変化率', level: 1,
  gen: function (R, opt) {
    if (!paper(opt)) return boss(opt) ? rateBoss(R) : rateOne(R);
    const v = pickUntil(function () { return [R.pick([1, 2, 3, -1, -2]), R.int(-3, 3), R.int(-2, 4), R.int(-3, 2), R.int(1, 3)]; },
      function (v) { return NG_POLY.indexOf((v[0] === 1 && !v[1] && !v[2] ? 'x^2' : '') + '|' + v[3] + '|' + (v[3] + v[4])) < 0; }, [1, 1, 0, 1, 3]);
    const p = Pl([v[0], v[1], v[2]]), a = v[3], b = v[3] + v[4], fa = pev(p, a), fb = pev(p, b), r = (fb - fa) / (b - a);
    const mis = [{ answers: [N(-r)], tag: 'rate-order', msg: '{f(b) - f(a)/b - a} の 引く順を そろえよう' }];
    if (b - a > 1) mis.push({ answers: [N(fb - fa)], tag: 'rate-div', msg: 'x の 変化量 b - a で わるのを 忘れて いないかな' });
    return {
      text: '関数 f(x) = ' + pstr(p) + ' で、x が ' + a + ' から ' + b + ' まで 変化するときの 平均変化率を 求めよ。', form: '□', answers: [N(r)], keys: [],
      num: [(pev(p, b) - pev(p, a)) / (b - a)], hint: '平均変化率 = {f(b) - f(a)/b - a}',
      explain: ['f(' + b + ') = ' + fb + '、f(' + a + ') = ' + fa, '{' + fb + ' - ' + pm(Q(fa)) + '/' + b + ' - ' + pm(Q(a)) + '} = ' + r],
      mistakes: U.mistakes([N(r)], mis)
    };
  }
};
/* 1手: f(a) と f(b) の 値を 見て 求める(x の 増えた量は 2 以上) */
function rateOne(R) {
  const v = pickUntil(function () { return [R.int(-2, 4), R.int(2, 5), R.int(-6, 9), R.pick(NZ(-4, 5))]; }, function (v) { return v[0] + v[1] <= 6 && Math.abs(v[2] + v[1] * v[3]) <= 20 && !(v[0] < 0 && v[2] < 0); }, [1, 3, 2, 4]);
  const a = v[0], d = v[1], b = a + d, fa = v[2], r = v[3], fb = fa + d * r;
  return {
    text: '関数 f(x) は f(' + a + ') = ' + fa + '、f(' + b + ') = ' + fb + ' である。x が ' + a + ' から ' + b + ' まで 変化するときの 平均変化率を 求めよ。', form: '□', answers: [N(r)], keys: [],
    num: [(fb - fa) / (b - a)], hint: 'f(x) の 増えた量を、x の 増えた量で わる',
    explain: ['平均変化率 = {f(b) - f(a)/b - a}', moved(d, fb - fa)],
    mistakes: U.mistakes([N(r)], [m1(-r, 'rate-order', SAY.order), m1(fb - fa, 'rate-div', SAY.div)])
  };
}
/* ボス: 簡単な 2次関数で、f(a) と f(b) も 自分で 求める */
function rateBoss(R) {
  const v = pickUntil(function () { return [R.pick([[1, 0, 0], [2, 0, 0], [1, 1, 0], [1, -1, 0], [1, 2, 0], [1, -2, 0], [1, 0, 1], [1, 0, 2], [1, 0, -2]]), R.int(-3, 3), R.int(1, 3)]; },
    function (v) { const b = v[1] + v[2], p = Pl(v[0]); return b <= 4 && NG_POLY.indexOf(pstr(p) + '|' + v[1] + '|' + b) < 0 && pev(p, b) !== pev(p, v[1]); }, [[1, 1, 0], 1, 2]);
  const p = Pl(v[0]), a = v[1], d = v[2], b = a + d, fa = pev(p, a), fb = pev(p, b), r = (fb - fa) / d;
  return {
    text: '関数 f(x) = ' + pstr(p) + ' で、x が ' + a + ' から ' + b + ' まで 変化するときの 平均変化率を 求めよ。', form: '□', answers: [N(r)], keys: [],
    num: [v[0][0] * (a + b) + v[0][1]], hint: 'f(' + a + ') と f(' + b + ') を 求めて、f(x) の 増えた量を x の 増えた量で わる',
    explain: ['平均変化率 = {f(b) - f(a)/b - a}', 'f(' + a + ') = ' + fa + '、f(' + b + ') = ' + fb, moved(d, fb - fa)],
    mistakes: U.mistakes([N(r)], [m1(-r, 'rate-order', SAY.order), d > 1 ? m1(fb - fa, 'rate-div', SAY.div) : null])
  };
}
types['d-lim'] = {
  name: '極限値', level: 1,
  gen: function (R) {
    const v = pickUntil(function () { return [R.int(-5, 9), R.pick([-6, -5, -4, -3, -2, 2, 3, 4, 5, 6]), R.pick([-3, -2, -1, 1, 2, 3])]; },
      function (v) { return NG_LIM.indexOf(v.join('|')) < 0 && v[0] + v[1] + v[2] !== v[0]; }, [5, 3, 1]);
    const c = v[0], b = v[1], a = v[2], div = R.chance(0.35);
    /* 教科書の 形(定数項から 書く): 4 - 2h + 3h^2 */
    const asc = function () { let s = N(c); [[b, 'h'], [a, 'h^2']].forEach(function (z) { const m = Math.abs(z[0]); s += (z[0] < 0 ? ' - ' : ' + ') + (m === 1 ? '' : m) + z[1]; }); return s; };
    const e = div ? '{' + pstr(Pl([a, b, 0]), 'h') + '/h}' : '(' + asc() + ')';
    const ans = div ? b : c;
    return {
      text: 'つぎの 極限値を 求めよ。', expr: 'lim_{h→0} ' + e, form: '□', answers: [N(ans)], keys: [],
      num: [div ? (a * 1e-12 * 1e-12 + b * 1e-12) / 1e-12 : c + b * 1e-12 + a * 1e-24], hint: div ? 'h ≠ 0 なので、分子と 分母を h で わってから h を 0 に 近づける' : 'h を 0 に 近づけると、h を ふくむ項は 0 に 近づく',
      explain: div ? ['分子と 分母を h で わると ' + pstr(Pl([a, b]), 'h'), 'h → 0 のとき ' + pstr(Pl([a, b]), 'h') + ' → ' + b] : ['h → 0 のとき ' + pstr(Pl([b, 0]), 'h') + ' → 0、' + pstr(Pl([a, 0, 0]), 'h') + ' → 0', '極限値は ' + c],
      mistakes: U.mistakes([N(ans)], [{ answers: [N(div ? a + b : a + b + c)], tag: 'lim-h1', msg: 'h に 1 を 代入するのでは なく、h を 0 に 近づける' }])
    };
  }
};
types['d-diff'] = {
  name: '多項式の 微分', level: 2,
  gen: function (R, opt) {
    if (!paper(opt)) return boss(opt) ? diffBoss(R) : diffOne(R);
    const kind = R.pick(['poly', 'prod', 'sq']); let p, show, mis = [];
    if (kind === 'poly') {
      const c = pickUntil(function () { return [R.pick([1, 2, -1, -2, 3]), R.int(-4, 4), R.int(-6, 6), R.int(-5, 5)]; }, function (c) { return c[1] && c[2] && NG_DIFF.indexOf(key(c)) < 0; }, [2, -3, 4, 1]);
      p = Pl(c); show = pstr(p);
    } else if (kind === 'prod') {
      const v = pickUntil(function () { return [R.pick([1, 2, 3]), R.pick([-4, -3, -2, -1, 1, 2, 3, 4, 5]), R.pick([1, 2]), R.pick([-4, -3, -2, -1, 1, 2, 3, 5])]; },
        function (v) { return NG_PROD.indexOf(key(v)) < 0 && NG_PROD.indexOf(key([v[2], v[3], v[0], v[1]])) < 0 && !(v[0] === v[2] && v[1] === v[3] && NG_SQ.indexOf(key([v[0], v[1]])) >= 0) && v[0] * v[3] + v[1] * v[2] !== 0; }, [2, 1, 1, -3]);
      p = pmul(Pl([v[0], v[1]]), Pl([v[2], v[3]])); show = '(' + pstr(Pl([v[0], v[1]])) + ')(' + pstr(Pl([v[2], v[3]])) + ')';
    } else {
      const v = pickUntil(function () { return [R.pick([1, 2, 3, 4]), R.pick([-5, -4, -3, -2, -1, 1, 2, 3, 4])]; }, function (v) { return NG_SQ.indexOf(key(v)) < 0; }, [3, -1]);
      p = pmul(Pl(v), Pl(v)); show = '(' + pstr(Pl(v)) + ')^2';
      mis.push({ p: pscale(Pl(v), 2), tag: 'chain-sq', msg: '(ax + b)^2 は 展開してから 微分しよう' });
    }
    const d = pder(p), F = pform(d, 'x'), target = function (x) { return nder(function (t) { return pev(p, t); }, x); };
    if (kind === 'poly') mis.push({ p: d.map(function (c, k) { return k === 1 ? qm(c, Q(1, 2)) : c; }), tag: 'pow-coef', msg: '指数を 前に 出して かけよう' });
    return {
      text: 'つぎの 関数を 微分せよ。', expr: 'y = ' + show, form: "y' = " + F.form, answers: F.answers, keys: ['+'],
      verify: function (vals, raws) { return sameFn(pread(F.lay, vals, raws), target); }, accept: polyAccept(F.lay, target),
      hint: kind === 'poly' ? "(x^n)' = nx^{n - 1} を 項ごとに" : 'まず 展開してから 微分する',
      explain: kind === 'poly' ? ["(x^n)' = nx^{n - 1} を 項ごとに 使う", "y' = " + pstr(d)] : ['展開すると y = ' + pstr(p), "y' = " + pstr(d)],
      mistakes: U.mistakes(F.answers, mis.map(function (m) { const a = pans(F.lay, m.p); return a ? { answers: a, tag: m.tag, msg: m.msg } : null; }))
    };
  }
};
/* 微分の 問題(1手と ボス)。mis(F) = 誤答の 候補 */
function diffQ(p, show, hint, explain, mis) {
  const d = pder(p), F = pform(d), target = function (x) { return nder(function (t) { return pev(p, t); }, x); };
  return {
    text: 'つぎの 関数を 微分せよ。', expr: 'y = ' + show, form: "y' = " + F.form, answers: F.answers, keys: ['+'],
    verify: function (vals, raws) { return sameFn(pread(F.lay, vals, raws), target); }, accept: polyAccept(F.lay, target),
    hint: hint, explain: explain.concat("y' = " + pstr(d)), mistakes: U.mistakes(F.answers, [mp(F, p.slice(1), 'pow-coef', SAY.pow)].concat(mis(F, d)))
  };
}
/* 1手: 展開の いらない 2次式・3次式(微分すると 2つの 項) */
function diffOne(R) {
  const p = pickUntil(function () { const c = R.int(-5, 5); return Pl(R.chance(0.5) ? [R.pick([1, 2, 3, -1, -2]), R.pick(NZ(-6, 6)), c] : R.chance(0.5) ? [R.pick([1, 2, -1]), R.pick(NZ(-4, 4)), 0, c] : [R.pick([1, 2, -1]), 0, R.pick(NZ(-6, 6)), c]); }, function (p) { return !isPast(p); }, Pl([1, 4, 1]));
  return diffQ(p, pstr(p), "(x^n)' = nx^{n - 1} を 項ごとに", ["(x^n)' = nx^{n - 1} を 項ごとに 使う"], function (F, d) { return [mp(F, padd(d, [p[0]]), 'const-left', SAY.cst)]; });
}
/* ボス: (x + a)(x + b) か (x + a)^2 を 展開して 微分する */
function diffBoss(R) {
  const sq = R.chance(0.4), v = pickUntil(function () { const a = R.pick(NZ(-6, 6)); return [a, sq ? a : R.pick(NZ(-5, 5))]; }, function (v) { return v[0] + v[1] !== 0 && (sq || v[0] !== v[1]) && !isPast(pmul(Pl([1, v[0]]), Pl([1, v[1]]))); }, sq ? [3, 3] : [2, 3]);
  const a = v[0], b = v[1], p = pmul(Pl([1, a]), Pl([1, b])), bin = function (k) { return '(' + pstr(Pl([1, k])) + ')'; };
  return diffQ(p, sq ? bin(a) + '^2' : bin(a) + bin(b), 'まず 展開してから 微分する', ['展開すると y = ' + pstr(p)], function (F, d) {
    return [mp(F, [Q(sq ? a : a * b), Q(2)], 'expand-x', '展開したときの x の 係数を 見直そう'), mp(F, padd(d, [p[0]]), 'const-left', SAY.cst)];
  });
}
types['d-t'] = {
  name: 'x 以外の 文字で 微分', level: 1,
  gen: function (R) {
    const c = pickUntil(function () { return [R.pick([-3, -2, 2, 3, 4, -4, 5]), R.pick([-5, -4, -3, -2, 2, 3, 4, 5, 6]), R.int(-4, 4)]; }, function (c) { return NG_T.indexOf(key(c)) < 0; }, [-2, 5, 1]);
    const p = Pl(c), d = pder(p), F = pform(d, 't'), target = function (t) { return nder(function (u) { return pev(p, u); }, t); };
    return {
      text: 'つぎの 関数を t で 微分せよ。', expr: 's = ' + pstr(p, 't'), form: "s' = " + F.form, answers: F.answers, keys: ['+'],
      verify: function (vals, raws) { return sameFn(pread(F.lay, vals, raws), target); }, accept: polyAccept(F.lay, target),
      hint: 't を x と 同じように 扱って 微分する',
      explain: ['t で 微分するので、t を x と 同じように 扱う', "s' = " + pstr(d, 't')],
      mistakes: U.mistakes(F.answers, [pans(F.lay, [d[0], Q(c[0])]) && { answers: pans(F.lay, [d[0], Q(c[0])]), tag: 'pow-coef', msg: '指数を 前に 出して かけよう' }])
    };
  }
};
types['d-fa'] = {
  name: "微分係数 f'(a)", level: 2,
  gen: function (R, opt) {
    if (!paper(opt)) return boss(opt) ? faBoss(R) : faOne(R);
    const c = pickUntil(function () { return [R.pick([1, 2, -1]), R.int(-4, 4), R.int(-5, 5), R.int(-3, 3), R.pick([-2, -1, 1, 2, 3])]; }, function (c) { const k = key(c.slice(0, 4)); return NG_FA.indexOf(k) < 0 && NG_CUBIC.indexOf(k) < 0 && !ngCoef(Pl(c.slice(0, 4)), c[4]); }   /* 昨年度の 関数は どの x でも 出さない */, [1, -2, 1, 0, 2]);
    const p = Pl(c.slice(0, 4)), a = c[4], d = pder(p), v = pev(d, a);
    return {
      text: 'f(x) = ' + pstr(p) + " のとき、f'(" + a + ') を 求めよ。', form: "f'(" + a + ') = □', answers: [N(v)], keys: [],
      num: [nder(function (x) { return pev(p, x); }, a)], hint: "f'(x) を 求めて、x = " + a + ' を 代入',
      explain: ["f'(x) = " + pstr(d), "f'(" + a + ') = ' + v],
      mistakes: U.mistakes([N(v)], [{ answers: [N(pev(p, a))], tag: 'fa-value', msg: "f(" + a + ') ではなく、微分した f\'(x) に 代入しよう' }])
    };
  }
};
/* 1手: f'(x) の 式に 代入するだけ */
function faOne(R) {
  const z = pickUntil(function () { return [R.pick([2, 3, 4, 6, -2, -3, -4]), R.pick(NZ(-6, 6)), R.pick(NZ(-3, 4))]; }, function (z) { return Math.abs(z[0] * z[2] + z[1]) <= 20; }, [2, 3, 2]), k = z[0], b = z[1], a = z[2], d = Pl([k, b]), v = pev(d, a), F = pint(d);
  return {
    text: "f'(x) = " + pstr(d) + " のとき、f'(" + a + ') を 求めよ。', form: "f'(" + a + ') = □', answers: [N(v)], keys: [],
    num: [nder(function (x) { return pev(F, x); }, a)], hint: "f'(x) の 式の x に " + a + ' を 代入する',
    explain: ["f'(x) = " + pstr(d) + ' に x = ' + a + ' を 代入する', "f'(" + a + ') = ' + pput(d, a) + ' = ' + v],
    mistakes: U.mistakes([N(v)], [m1(k, 'fa-again', "問題の 式が f(x) か f'(x) か 見直そう"), a < 0 || k < 0 ? m1(b - k * a, 'fa-sign', '負の数の かけ算の 符号を 見直そう') : null, m1(k * a, 'fa-const', '最後の 定数の 項まで 計算したか 見直そう')])
  };
}
/* ボス: 2次関数か 簡単な 3次関数を 微分して 代入する */
function faBoss(R) {
  const v = pickUntil(function () { const c = R.int(-3, 3); return [R.chance(0.6) ? [R.pick([1, 1, 2, -1]), R.pick(NZ(-4, 4)), c] : R.chance(0.5) ? [1, 0, R.pick(NZ(-5, 5)), c] : [1, R.pick([-2, -1, 1, 2]), 0, c], R.pick([-2, -1, 1, 2])]; }, function (v) { const p = Pl(v[0]); return !isPast(p) && pev(p, v[1]) !== pev(pder(p), v[1]); }, [[1, 3, 1], 2]);
  const p = Pl(v[0]), a = v[1], d = pder(p), ans = pev(d, a), c = qv(p[0]);
  return {
    text: 'f(x) = ' + pstr(p) + " のとき、f'(" + a + ') を 求めよ。', form: "f'(" + a + ') = □', answers: [N(ans)], keys: [],
    num: [nder(function (x) { return pev(p, x); }, a)], hint: "f'(x) を 求めて、x = " + a + ' を 代入',
    explain: ["f'(x) = " + pstr(d), "f'(" + a + ') = ' + pput(d, a) + ' = ' + ans],
    mistakes: U.mistakes([N(ans)], [m1(pev(p, a), 'fa-value', SAY.val), m1(pev(p.slice(1), a), 'pow-coef', SAY.pow), c ? m1(ans + c, 'const-left', SAY.cst) : null])
  };
}
types['d-def'] = {
  name: '定義による 微分係数', level: 2,
  gen: function (R, opt) {
    if (!paper(opt) && !boss(opt)) return defOne(R);
    const z = boss(opt) ? defBossPick(R) : null, a = z ? z[0] : R.pick([1, 2, 3, -1, -2]), b = z ? z[1] : R.int(-3, 3), p = z ? z[2] : R.pick([1, 2, 3, -1, -2]), f = Pl([a, b, 0]), c1 = 2 * a * p + b;
    return {
      text: 'f(x) = ' + pstr(f) + " の x = " + p + ' における 微分係数を、定義に したがって 求める。空欄に 入る数を 答えよ。',
      expr: "f'(" + p + ') = lim_{h→0} {f(' + p + ' + h) - f(' + p + ')/h}', form: 'f(' + p + ' + h) - f(' + p + ') = □h + □h^2\n' + "f'(" + p + ') = □',
      answers: [N(c1), N(a), N(c1)], keys: [],
      num: [c1, a, nder(function (x) { return pev(f, x); }, p)], hint: 'f(' + p + ' + h) を 展開して、f(' + p + ') を 引く',
      explain: (z ? ['f(' + p + ' + h) = ' + pstr(Pl([a, c1, pev(f, p)]), 'h') + '、f(' + p + ') = ' + pev(f, p)] : []).concat(['f(' + p + ' + h) - f(' + p + ') = ' + pstr(Pl([a, c1, 0]), 'h'), "f'(" + p + ') = lim_{h→0}(' + pstr(Pl([a, c1]), 'h') + ') = ' + c1]),
      mistakes: U.mistakes([N(c1), N(a), N(c1)], z ? [{ answers: [N(c1), N(a), N(c1 + a)], tag: 'lim-h1', msg: '最後に h を 0 に 近づけたか 見直そう' }, { answers: [N(b), N(a), N(b)], tag: 'def-expand', msg: '2乗を 展開したときの まん中の 項を 見直そう' }] : [{ answers: [N(c1), N(a), N(c1 + a)], tag: 'lim-h1', msg: 'h を 0 に 近づける。h = 1 では ない' }])
    };
  }
};

/* 1手: 定義の 計算の 最後の 式(h を 0 に 近づけるだけ) */
function defOne(R) {
  const a = R.pick([1, 1, 2, 3, -1, -2]), c = R.pick(NZ(-9, 9)), p = R.pick([1, 2, 3, -1, -2]), e = pstr(Pl([a, c]), 'h');
  return {
    text: '関数 f(x) の x = ' + p + ' における 微分係数を 定義に したがって 計算すると、最後の 式が 次のように なった。' + "f'(" + p + ') を 求めよ。', expr: "f'(" + p + ') = lim_{h→0} (' + e + ')', form: "f'(" + p + ') = □', answers: [N(c)], keys: [],
    num: [c + a * 1e-12], hint: 'h を 0 に 近づけると、h を ふくむ項が どうなるかを 考える',
    explain: ['h → 0 のとき ' + pstr(Pl([a, 0]), 'h') + ' → 0', "f'(" + p + ') = lim_{h→0}(' + e + ') = ' + c],
    mistakes: U.mistakes([N(c)], [m1(a + c, 'lim-h1', 'h を どんな 数に 近づけるのか 見直そう'), m1(a, 'lim-coef', '0 に 近づくのは どちらの 項か 見直そう'), m1(0, 'lim-zero', 'h を ふくまない項が どうなるか 見直そう')])
  };
}
/* ボス: 小さい 数の 2次関数(f'(p) は 0 と ±1 に しない) */
function defBossPick(R) { return pickUntil(function () { return R.pick([[1, 0], [2, 0], [1, 1], [1, -1], [1, 2], [1, -2], [1, 3], [2, 1]]).concat(R.pick([1, 2, 3, -1, -2])); }, function (z) { return Math.abs(2 * z[0] * z[2] + z[1]) >= 2; }, [1, 1, 2]); }

/* ==================== ② 接線の洞窟(大問3(3)(4)) ==================== */
function tanFig(p, a, lines, ext) {
  const xs = [a].concat(ext ? [ext[0]] : []), lo = Math.min.apply(null, xs) - 2.5, hi = Math.max.apply(null, xs) + 2.5;
  const fs = [function (x) { return pev(p, x); }].concat(lines.map(function (L) { return function (x) { return L[0] * x + L[1]; }; }));
  const yr = yrange([fs[0]], lo, hi);
  return graph({ x: [lo, hi], y: yr, fns: [{ p: p }].concat(lines.map(function (L) { return { f: function (x) { return L[0] * x + L[1]; }, color: 'acc2' }; })),
    pts: (ext ? [{ p: ext, label: '(' + ext[0] + ', ' + ext[1] + ')'.replace(/-/g, '−'), pos: 's' }] : []).concat(ext ? [] : [{ p: [a, pev(p, a)], label: '(' + a + ', ' + pev(p, a) + ')', pos: 'nw' }]).map(function (P) { P.label = P.label.replace(/-/g, '−'); return P; }) });
}
types['t-on'] = {
  name: '曲線上の点における 接線', level: 1,
  gen: function (R, opt) {
    if (!paper(opt)) return boss(opt) ? onBoss(R) : R.chance(0.5) ? onSlope(R) : onRest(R);
    const v = pickUntil(function () { return [R.pick([1, -1, 2]), R.int(-4, 4), R.int(-3, 4), R.int(-2, 3), R.chance(0.25)]; }, function (v) {
      const p = v[4] ? Pl([1, 0, v[1] > 0 ? -3 : 0, 0]) : Pl([v[0], v[1], v[2]]), m = pev(pder(p), v[3]), n = pev(p, v[3]) - m * v[3];
      return m !== 0 && n !== 0 && NG_TAN.indexOf(key([v[0], v[1], v[2]]) + '|' + v[3]) < 0;
    }, [1, -3, 0, 1, false]);
    const p = v[4] ? Pl([1, 0, v[1] > 0 ? -3 : 0, 0]) : Pl([v[0], v[1], v[2]]), a = v[3], b = pev(p, a), m = pev(pder(p), a), n = b - m * a;
    const L = [Q(n), Q(m)], F = pform(L, 'x'), target = function (x) { return nder(function (t) { return pev(p, t); }, a) * (x - a) + pev(p, a); };
    const wrong1 = pans(F.lay, [Q(b + m * a), Q(m)]), wrong2 = pans(F.lay, [Q(m - b * a), Q(b)]);
    return {
      text: '曲線 y = ' + pstr(p) + ' 上の 点 (' + a + ', ' + b + ') における 接線の 方程式を 求めよ。', fig: tanFig(p, a, []),
      form: 'y = ' + F.form, answers: F.answers, keys: ['+'],
      verify: function (vals, raws) { return sameFn(pread(F.lay, vals, raws), target); }, accept: polyAccept(F.lay, target),
      hint: 'f(x) = ' + pstr(p) + " と すると、傾きは f'(" + a + ')。y - b = m(x - a) の 形に',
      explain: ['f(x) = ' + pstr(p) + ' と すると', "f'(x) = " + pstr(pder(p)) + " だから 傾きは f'(" + a + ') = ' + m, lineEq(a, b, m) + ' より y = ' + pstr(L)],
      mistakes: U.mistakes(F.answers, [wrong1 && { answers: wrong1, tag: 'tan-sign', msg: 'y - b = m(x - a)。x - a の 符号に 注意' }, wrong2 && { answers: wrong2, tag: 'tan-slope', msg: "傾きは f(a) ではなく f'(a)" }])
    };
  }
};
/* 簡単な 放物線 y = x^2 + bx + c と 接点の x 座標 a(傾きは ±lo より 大きいか 等しい。切片は 0 に しない) */
function onPick(R, lo) { return pickUntil(function () { return [R.int(-4, 4), R.int(-3, 4), R.int(-2, 3)]; }, function (v) { return Math.abs(2 * v[2] + v[0]) >= lo && v[1] !== v[2] * v[2] && (v[2] || v[0] !== v[1]) && !isPast(Pl([1, v[0], v[1]])); }, [-1, 0, 2]); }
/* 1手 ①: 接点での 傾きだけ */
function onSlope(R) {
  const v = onPick(R, 1), p = Pl([1, v[0], v[1]]), a = v[2], b = pev(p, a), d = pder(p), m = pev(d, a), fx = 'f(x) = ' + pstr(p) + ' と すると';
  return {
    text: '曲線 y = ' + pstr(p) + ' 上の 点 (' + a + ', ' + b + ') における 接線の 傾きを 求めよ。', fig: tanFig(p, a, []), form: '傾き □', answers: [N(m)], keys: [],
    num: [nder(function (x) { return pev(p, x); }, a)], hint: fx + "、傾きは f'(" + a + ')',
    explain: [fx, "f'(x) = " + pstr(d) + " だから、傾きは f'(" + a + ') = ' + pput(d, a) + ' = ' + m],
    mistakes: U.mistakes([N(m)], [m1(b, 'tan-slope', SAY.val), v[0] ? m1(2 * a, 'tan-b', 'x の 項も 微分したか 見直そう') : m1(a, 'pow-coef', SAY.pow), v[1] ? m1(m + v[1], 'const-left', SAY.cst) : null])
  };
}
/* 1手 ②: 接点と 傾きを 見て、y = mx □ □ の 残りだけ */
function onRest(R) {
  const past = function (a, b, m) { return NG_TAN.some(function (s) { const z = s.split('|'), p = Pl(z[0].split(',').map(Number)); return a === +z[1] && b === pev(p, a) && m === pev(pder(p), a); }); };
  const v = pickUntil(function () { return [R.pick(NZ(-3, 3)), R.int(-6, 9), R.pick(NZ(-4, 5))]; }, function (v) { const n = v[1] - v[2] * v[0]; return n !== 0 && Math.abs(n) <= 12 && !past(v[0], v[1], v[2]); }, [2, 5, 4]);
  const a = v[0], b = v[1], m = v[2], n = b - m * a, lay = [{ k: 0, sign: true }], F = { lay: lay }, ans = pans(lay, [Q(n)]), eq = pstr(Pl([m, n]));
  return {
    text: '点 (' + a + ', ' + b + ') を 接点と する 接線の 傾きは ' + m + ' である。この 接線の 方程式を 求めよ。', form: 'y = ' + pstr(Pl([m, 0])) + ' □ □', answers: ans, keys: ['+'],
    verify: function (vals, raws) { return close(m * a + pread(lay, vals, raws)[0], b); }, accept: polyAccept(lay, function () { return n; }),
    hint: '点 (a, b) を 通り、傾きが m の 直線は y - b = m(x - a)', explain: ['点 (a, b) を 通り、傾きが m の 直線は y - b = m(x - a)', lineEq(a, b, m) + ' より y = ' + eq],
    mistakes: U.mistakes(ans, [mp(F, [Q(b + m * a)], 'tan-sign', '接点の x 座標を 入れたときの 符号を 見直そう'), mp(F, [Q(b)], 'tan-yb', '接点の y 座標を そのまま 書いて いないか 見直そう'), b + m * a !== -n && -n !== b ? mp(F, [Q(-n)], 'tan-move', '移項したときの 符号を 見直そう') : null])
  };
}
/* ボス: 接線の 方程式を 全部 */
function onBoss(R) {
  const v = onPick(R, 2), p = Pl([1, v[0], v[1]]), a = v[2], b = pev(p, a), d = pder(p), m = pev(d, a), L = Pl([m, b - m * a]), F = pform(L), fx = 'f(x) = ' + pstr(p) + ' と すると';
  const target = function (x) { const f = function (t) { return pev(p, t); }; return nder(f, a) * (x - a) + f(a); };
  return {
    text: '曲線 y = ' + pstr(p) + ' 上の 点 (' + a + ', ' + b + ') における 接線の 方程式を 求めよ。', fig: tanFig(p, a, []), form: 'y = ' + F.form, answers: F.answers, keys: ['+'],
    verify: function (vals, raws) { return sameFn(pread(F.lay, vals, raws), target); }, accept: polyAccept(F.lay, target),
    hint: fx + "、傾きは f'(" + a + ')。y - b = m(x - a) の 形に',
    explain: [fx, "f'(x) = " + pstr(d) + " だから、傾きは f'(" + a + ') = ' + m, lineEq(a, b, m) + ' より y = ' + pstr(L)],
    mistakes: U.mistakes(F.answers, [mp(F, Pl([m, b + m * a]), 'tan-sign', '接点の x 座標を 入れたときの 符号を 見直そう'), mp(F, Pl([m, b]), 'tan-yb', '接点の y 座標を そのまま 書いて いないか 見直そう'), mp(F, Pl([b, b - b * a]), 'tan-slope', SAY.val)])
  };
}
/* 外の点 (s, t) から 放物線 y = x^2 + bx + c に引いた 接線。接点の x 座標 α1, α2(α1 + α2 が 偶数)から 逆算 */
function fromPick(R) {
  return pickUntil(function () { const a1 = R.int(-3, 2), a2 = a1 + 2 * R.int(1, 3), b = R.int(-3, 3), c = R.int(-3, 4); return [a1, a2, b, c]; }, function (v) {
    const s = (v[0] + v[1]) / 2, t = v[0] * v[1] + v[2] * s + v[3];
    /* 2本とも 傾き・切片が 0 でない(答えの形が そろい、ヒントに ならない) */
    const okLine = function (al) { return 2 * al + v[2] !== 0 && v[3] - al * al !== 0; };
    return NG_FROM.indexOf('1,' + v[2] + ',' + v[3] + '|' + s + ',' + t) < 0 && Math.abs(t) <= 12 && okLine(v[0]) && okLine(v[1]);
  }, [-1, 3, 0, 2]);
}
function fromData(v) {
  const a1 = v[0], a2 = v[1], b = v[2], c = v[3], s = (a1 + a2) / 2, t = a1 * a2 + b * s + c, p = Pl([1, b, c]);
  const L = [a1, a2].map(function (al) { const m = 2 * al + b; return [m, pev(p, al) - m * al]; });
  return { p: p, s: s, t: t, al: [a1, a2], L: L };
}
/* y = x^2 の 接点の x 座標 2つ(1手と ボス)。どちらも 偶数か、どちらも 奇数 → 外の点の x 座標が 整数。昨年度の 組は 出さない */
function alPick(R, ok) {
  return pickUntil(function () { const a1 = R.int(-6, 4); return [a1, a1 + 2 * R.int(1, 4)]; }, function (v) { return v[1] <= 6 && Math.abs(v[0] * v[1]) <= 15 && PAST_AL.indexOf(key(v)) < 0 && ok(v); }, [1, 3]);
}
types['t-from-a'] = {
  name: '曲線外の点から 引いた 接線の 接点', level: 2,
  gen: function (R, opt) {
    if (!paper(opt)) return fromAlight(R, boss(opt));
    const D = fromData(fromPick(R)), ans = D.al.map(N);
    return {
      text: '点 (' + D.s + ', ' + D.t + ') から 放物線 y = ' + pstr(D.p) + ' に 引いた 接線の 接点の x 座標を すべて 求めよ。', fig: tanFig(D.p, D.s, [], [D.s, D.t]),
      form: 'x = □, □', answers: ans, unordered: [[0, 1]], keys: [], partialMsg: '接線は 2本 引ける',
      verify: function (x) { return x.length === 2 && x[0] !== x[1] && x.every(function (al) { const m = nder(function (u) { return pev(D.p, u); }, al); return close(m * (D.s - al) + pev(D.p, al), D.t); }); },
      hint: 'f(x) = ' + pstr(D.p) + ' と すると、接点を (a, f(a)) と おいて 接線の 式を 作り、点 (' + D.s + ', ' + D.t + ') を 通る 条件',
      explain: ['f(x) = ' + pstr(D.p) + ' と すると', '接点 (a, ' + pstr(D.p, 'a') + ') での 接線が 点 (' + D.s + ', ' + D.t + ') を 通る', pstr(Pl([1, -2 * D.s, D.al[0] * D.al[1]]), 'a') + ' = 0 より a = ' + D.al[0] + '、' + D.al[1]],
      mistakes: U.mistakes(ans, [{ answers: [N(-D.al[0]), N(-D.al[1])], tag: 'from-sign', msg: '接線の 式の 符号を 確かめよう', unordered: [[0, 1]] },
        { answers: [N(D.s), '*'], tag: 'from-point', msg: '接線が 通る点と 接点は 別の点なので、接点の x 座標を a と おいたか 見直そう', unordered: [[0, 1]] }], [[0, 1]])
    };
  }
};
/* 1手: a の 2次方程式を 見て 解く / ボス: y = x^2 で、方程式も 自分で 立てる */
function fromAlight(R, big) {
  const v = alPick(R, function (v) { return v[0] + v[1] !== 0; }), s = (v[0] + v[1]) / 2, t = v[0] * v[1], ans = v.map(N), eq = pstr(Pl([1, -2 * s, t]), 'a') + ' = 0', pt = '(' + s + ', ' + t + ')', X2 = Pl([1, 0, 0]);
  const fac = function (r) { return r ? '(' + pstr(Pl([1, -r]), 'a') + ')' : 'a'; }, prod = (v[1] ? fac(v[0]) + fac(v[1]) : fac(v[1]) + fac(v[0])) + ' = 0', flip = { answers: [N(-v[0]), N(-v[1])], tag: 'from-sign', msg: '因数分解した 式の 符号と、答えの 符号を 見直そう', unordered: [[0, 1]] };
  if (!big) return {
    text: '点 ' + pt + ' から 放物線 y = x^2 に 引いた 接線の 接点の x 座標を a と すると、次の 方程式に なった。a の 値を すべて 求めよ。', expr: eq, form: 'a = □, □', answers: ans, unordered: [[0, 1]], keys: [], partialMsg: 'a の 値は 2つ ある',
    verify: function (x) { return x.length === 2 && x[0] !== x[1] && x.every(function (a) { return close(a * a - 2 * s * a + t, 0); }); },
    hint: '左辺を 因数分解する', explain: ['左辺を 因数分解すると ' + prod, 'a = ' + v[0] + '、' + v[1]], mistakes: U.mistakes(ans, [flip], [[0, 1]])
  };
  return {
    text: '点 ' + pt + ' から 放物線 y = x^2 に 引いた 接線の 接点の x 座標を すべて 求めよ。', fig: tanFig(X2, s, [], [s, t]), form: 'x = □, □', answers: ans, unordered: [[0, 1]], keys: [], partialMsg: '接線は 2本 引ける',
    verify: function (x) { return x.length === 2 && x[0] !== x[1] && x.every(function (al) { return close(nder(function (u) { return u * u; }, al) * (s - al) + al * al, t); }); },
    hint: 'f(x) = x^2 と すると、接点 (a, f(a)) での 接線は y = 2ax - a^2。これが 点 ' + pt + ' を 通る 条件を 式に する',
    explain: ['f(x) = x^2 と すると', '接点 (a, a^2) での 接線 y = 2ax - a^2 が 点 ' + pt + ' を 通るので ' + eq, prod + ' より a = ' + v[0] + '、' + v[1]],
    mistakes: U.mistakes(ans, [flip, { answers: [N(s), '*'], tag: 'from-point', msg: '通る点の x 座標と、接点の x 座標を 取りちがえて いないか 見直そう', unordered: [[0, 1]] }], [[0, 1]])
  };
}
types['t-from'] = {
  name: '曲線外の点から 引いた 接線の 方程式', level: 3,
  gen: function (R, opt) {
    if (!paper(opt) && !boss(opt)) return fromOne(R);
    const big = boss(opt), D = fromData(big ? alPick(R, function (v) { return v[0] && v[1]; }).concat(0, 0) : fromPick(R)), L1 = [Q(D.L[0][1]), Q(D.L[0][0])], L2 = [Q(D.L[1][1]), Q(D.L[1][0])], F1 = pform(L1), F2 = pform(L2);
    const ans = F1.answers.concat(F2.answers), n1 = F1.answers.length;
    const tl = function (al) { const m = nder(function (u) { return pev(D.p, u); }, al); return function (x) { return m * (x - al) + pev(D.p, al); }; };
    const okBoth = function (vals, raws) {
      const A = pread(F1.lay, vals, raws), B = pread(F2.lay, vals, raws, n1);
      return (sameFn(A, tl(D.al[0])) && sameFn(B, tl(D.al[1])));
    };
    /* 2本の 順は 問わない(1本目と 2本目を 入れかえた 書き方も 正解) */
    const swapped = pform(L2).answers.concat(pform(L1).answers), F2a = pform(L2), F1b = pform(L1);
    const accept = function (vals, raws) {
      if (okBoth(vals, raws)) return true;
      if (F2a.answers.length !== n1) return false;
      return sameFn(pread(F2a.lay, vals, raws), tl(D.al[1])) && sameFn(pread(F1b.lay, vals, raws, n1), tl(D.al[0]));
    };
    const w = pans(F1.lay, [Q(D.L[0][1] + 2 * D.L[0][0] * D.al[0]), Q(D.L[0][0])]);
    if (big) return {
      text: '点 (' + D.s + ', ' + D.t + ') から 放物線 y = x^2 に 引いた 2本の 接線の 接点の x 座標は ' + D.al[0] + ' と ' + D.al[1] + ' である。2本の 接線の 方程式を 求めよ。(接点の x 座標の 小さい順)',      /* 接点を 問題文で 見せるので、図は 出さない */
      form: 'y = ' + F1.form + '\ny = ' + F2.form, answers: ans, keys: ['+'], verify: okBoth, accept: accept,
      hint: 'f(x) = x^2 と すると、接点 (a, f(a)) での 接線の 傾きは f\'(a)。y - f(a) = f\'(a)(x - a) に 2つの a を 代入する',
      explain: ['f(x) = x^2 と すると', "f'(x) = 2x だから、傾きは f'(" + D.al[0] + ') = ' + D.L[0][0] + "、f'(" + D.al[1] + ') = ' + D.L[1][0], '接線の 式に 代入して y = ' + pstr(L1) + '、y = ' + pstr(L2)],
      mistakes: U.mistakes(ans, [{ answers: pans(F1.lay, [Q(-D.L[0][1]), L1[1]]).concat(pans(F2.lay, [Q(-D.L[1][1]), L2[1]])), tag: 'tan-sign', msg: '式を 整理したときの 定数項の 符号を 見直そう' }, { answers: pans(F1.lay, [L1[0], Q(D.al[0])]).concat(pans(F2.lay, [L2[0], Q(D.al[1])])), tag: 'tan-slope', msg: '傾きを 求めるときに 微分したか 見直そう' }])
    };
    return {
      text: '点 (' + D.s + ', ' + D.t + ') から 放物線 y = ' + pstr(D.p) + ' に 引いた 2本の 接線の 方程式を 求めよ。(接点の x 座標の 小さい順)', fig: tanFig(D.p, D.s, [], [D.s, D.t]),
      form: 'y = ' + F1.form + '\ny = ' + F2.form, answers: ans, keys: ['+'],
      verify: function (vals, raws) { return okBoth(vals, raws); }, accept: accept,
      hint: 'f(x) = ' + pstr(D.p) + ' と すると、接点 (a, f(a)) での 接線 y - f(a) = f\'(a)(x - a) が 点を 通る 条件から a を 求める',
      explain: ['f(x) = ' + pstr(D.p) + ' と すると', '接点の x 座標は ' + D.al[0] + '、' + D.al[1], 'y = ' + pstr(L1) + '、y = ' + pstr(L2)],
      mistakes: U.mistakes(ans, [w && { answers: w.concat(F2.answers), tag: 'tan-sign', msg: 'y - f(a) = f\'(a)(x - a) の 符号に 注意' }, swapped.length === ans.length && false,
        (function () { const m = 2 * D.s + qv(D.p[1]), z = pans(F1.lay, [Q(D.t - m * D.s), Q(m)]); return z && { answers: z.concat(F2.answers.map(function () { return '*'; })), tag: 'from-point', msg: '接線が 通る点と 接点は 別の点なので、傾きを 求める x 座標を 見直そう' }; })()])
    };
  }
};

/* 1手: y = 2ax - a^2 に a の 値を 入れる */
function fromOne(R) {
  const a = R.pick(NZ(-8, 8)), L = Pl([2 * a, -a * a]), F = pform(L), target = function (x) { const f = function (u) { return u * u; }; return nder(f, a) * (x - a) + f(a); };
  return {
    text: '放物線 y = x^2 の、接点の x 座標が a の 接線は y = 2ax - a^2 である。a = ' + a + ' のときの 接線の 方程式を 求めよ。', form: 'y = ' + F.form, answers: F.answers, keys: ['+'],
    verify: function (vals, raws) { return sameFn(pread(F.lay, vals, raws), target); }, accept: polyAccept(F.lay, target),
    hint: 'y = 2ax - a^2 の a に ' + a + ' を 代入する', explain: ['2a = 2 × ' + pm(Q(a)) + ' = ' + 2 * a + '、a^2 = ' + a * a, 'y = 2ax - a^2 に 代入して y = ' + pstr(L)],
    mistakes: U.mistakes(F.answers, [mp(F, Pl([2 * a, a * a]), 'tan-sign', 'a^2 の 前の 符号を 見直そう'), mp(F, Pl([a, -a * a]), 'from-two', 'x の 係数を 見直そう'), mp(F, Pl([2 * a, -2 * Math.abs(a)]), 'from-sq', '2乗と 2倍を 取りちがえて いないか 見直そう')])
  };
}

/* ==================== ③ 極値の塔(大問7・8) ==================== */
/* 3次関数: f'(x) = 3k(x - p)(x - q)、係数が 整数になる 組(k(p + q) が 偶数)。計算用紙の 問題で 使う。c0: 定数項を あとで 決めなおす とき */
function cubicPick(R, opt) {
  return pickUntil(function () { const k = R.pick(opt && opt.k1 ? [1, -1] : [1, -1, 1, -1, 2]), p = R.int(-3, 2), q = p + R.int(1, 4), c = R.int(-6, 8); return [k, p, q, c]; }, function (v) {
    if ((v[0] * (v[1] + v[2])) % 2) return false;
    const f = cubic(v[0], v[1], v[2], v[3]);
    return !(opt && opt.c0 ? NG_CUBIC.indexOf(pkey(f)) >= 0 : isPastCubic(f)) && Math.abs(pev(f, v[1])) <= 40 && Math.abs(pev(f, v[2])) <= 40;
  }, [1, -1, 1, 2]);
}
/* marks: true = 極値の点に 座標を 書く / 'dot' = 点だけ(座標は 書かない) */
function cubicFig(f, p, q, marks) {
  const lo = p - 1.6, hi = q + 1.6, fn = function (x) { return pev(f, x); }, yr = yrange([fn], p - 0.6, q + 0.6), lab = function (x) { return marks === 'dot' ? '' : ('(' + x + ', ' + fn(x) + ')').replace(/-/g, '−'); };
  return graph({ x: [lo, hi], y: [yr[0] - 2, yr[1] + 2], fns: [{ p: f }], pts: marks ? [{ p: [p, fn(p)], label: lab(p), pos: fn(p) > fn(q) ? 'n' : 's' }, { p: [q, fn(q)], label: lab(q), pos: fn(q) > fn(p) ? 'n' : 's' }] : [] });
}
/* 昨年度の 3次関数(大問7 は a の 値を 計算して もとの 関数に もどす)。PAST_D = その 導関数、PAST_EXT = その 極大値と 極小値 */
const PAST_3 = NG_CUBIC.map(function (s) { return Pl(s.split(',').map(Number)); }), PAST_D = PAST_3.map(function (f) { return pkey(pder(f)); });
NG_COEF.forEach(function (s) { const z = s.split('|'), c = z[0].split(',').map(Number), x = +z[1], a = -(3 * c[0] * x * x + 2 * c[1] * x); PAST_D.push(key([3 * c[0], 2 * c[1], a])); if (c.length > 2) PAST_3.push(Pl([c[0], c[1], a, c[2]])); });
const PAST_EXT = PAST_3.map(function (f) { const d = pder(f), o = []; for (let x = -12; x <= 12; x++) if (pev(d, x) === 0) o.push(pev(f, x)); return key(o.sort(function (a, b) { return b - a; })); });
function isPastCubic(f) { return PAST_3.some(function (g) { return pkey(g) === pkey(f); }); }
function isPastD(k, p, q) { return PAST_D.indexOf(pkey(pder(cubic(k, p, q, 0)))) >= 0; }
/* 3k(x - p)(x - q) を 因数分解した 形で: 3(x + 1)(x - 2)・-3x(x - 2) */
function fac3(k, p, q) { return facK(3 * k, p, q); }
/* c(x - p)(x - q): -(x + 1)(x - 3)・2x(x - 3) */
function facK(c, p, q) { const one = function (r) { return r ? '(' + pstr(Pl([1, -r])) + ')' : 'x'; }; return (c === 1 ? '' : c === -1 ? '-' : c) + (q ? one(p) + one(q) : one(q) + one(p)); }
/* 簡単な 3次関数 [k, p, q, 定数項の 候補]: x^3 の 係数が 1 か -1、極値を とる x が -3〜3、極値が -20〜20。昨年度の 関数は 入れない */
const EASY3 = [];
[1, -1].forEach(function (k) {
  [[-3, -1], [-2, 0], [-1, 1], [0, 2], [1, 3], [-3, 1], [-2, 2], [-1, 3]].forEach(function (z) {
    const m = z[1] - z[0] === 4 ? 15 : 6, cs = [];
    for (let c = -m; c <= m; c++) { const f = cubic(k, z[0], z[1], c); if (Math.abs(pev(f, z[0])) <= 20 && Math.abs(pev(f, z[1])) <= 20 && !isPast(f)) cs.push(c); }
    EASY3.push([k, z[0], z[1], cs]);
  });
});
function easyPick(R, ok, fallback) { return pickUntil(function () { const z = R.pick(EASY3); return [z[0], z[1], z[2], R.pick(z[3])]; }, ok || function () { return true; }, fallback || [1, -1, 1, 3]); }
/* 区間での 最大・最小 [k, p, q, c, A, B]。INTERVALS[0] = どちらも 極値、[1] = 片方だけ 極値、[2] = どちらも 区間の はし。同じ 値が 2か所に 出る ものは 入れない */
const INTERVALS = [[], [], []];
EASY3.forEach(function (z) {
  z[3].forEach(function (c) {
    const f = cubic(z[0], z[1], z[2], c), ext = [z[1], z[2]];
    for (let A = -4; A <= 2; A++) for (let B = A + 2; B <= 4; B++) {
      const inn = ext.filter(function (x) { return x > A && x < B; }); if (!inn.length || ext.indexOf(A) >= 0 || ext.indexOf(B) >= 0) continue;
      const ys = [A].concat(inn, [B]).map(function (x) { return pev(f, x); }), mx = Math.max.apply(null, ys), mn = Math.min.apply(null, ys), one = function (v) { return ys.indexOf(v) === ys.lastIndexOf(v); }, end = function (v) { return v === ys[0] || v === ys[ys.length - 1] ? 1 : 0; };
      if (mx <= 20 && mn >= -20 && one(mx) && one(mn)) INTERVALS[end(mx) + end(mn)].push([z[0], z[1], z[2], c, A, B]);
    }
  });
});
/* 実数解の 個数 → [k, p, q, c] */
const ROOTS = { 1: [], 2: [], 3: [] };
EASY3.forEach(function (z) {
  for (let c = -20; c <= 20; c++) {
    const f = cubic(z[0], z[1], z[2], c), a = pev(f, z[1]), b = pev(f, z[2]); if (Math.abs(a) > 20 || Math.abs(b) > 20 || isPast(f) || (a * b > 0 && Math.min(Math.abs(a), Math.abs(b)) > 6)) continue;
    ROOTS[a * b > 0 ? 1 : a * b < 0 ? 3 : 2].push([z[0], z[1], z[2], c]);
  }
});
/* 検算: 符号が かわる 所を 数え(0 に ごく近い 値は とばす)、x 軸に 接する 所(極値が 0)を 足す */
function rootCount(fn, xs) {
  let cnt = 0, prev = null;
  for (let i = 0; i <= 1000; i++) { const y = fn(-10 + i * 0.02); if (Math.abs(y) < 1e-9) continue; if (prev !== null && prev * y < 0) cnt++; prev = y; }
  xs.forEach(function (x) { if (Math.abs(fn(x)) < 1e-9) cnt++; }); return cnt;
}
const SAYZ = {
  order: '答えを 書く 順番を 見直そう', sign: '因数分解した 式の 符号と、x の 値の 符号を 見直そう', pair: 'どの x の ときの y の 値か、組み合わせを 見直そう',
  swap: "y' の 符号が + から - に 変わるのは どちらの x か 見直そう", xy: '極値が x の 値か y の 値か 見直そう',
  end: '区間の 両はしの 値も くらべたか 見直そう', inner: "y' = 0 と なる x での 値も くらべたか 見直そう", out: '区間の 外の x での 値まで くらべて いないか 見直そう', yval: 'x の 値と y の 値の どちらを 答えるか 見直そう',
  touch: 'グラフが x 軸に 接する ところの 共有点を 何個と 数えたか 見直そう', same: '極大値と 極小値の 符号が 同じか ちがうか 見直そう', ext: '極値の 個数では なく、グラフと x 軸の 共有点の 個数を 数えたか 見直そう',
  move: 'a だけを 左辺に 残すときの 符号を 見直そう', neg: '負の数を 代入した 項の 符号を 見直そう', sq: '2乗するのは どの 数か 見直そう', zero: "f(x) と f'(x) の どちらを 0 と おいたか 見直そう"
};

types['z-table'] = {
  name: "y' = 0 と なる x・増減表の 空欄", level: 1,
  gen: function (R, opt) {
    if (!paper(opt) && !boss(opt)) return tableOne(R);
    const big = boss(opt), v = big ? easyPick(R) : cubicPick(R), f = cubic(v[0], v[1], v[2], v[3]), p = v[1], q = v[2], fp = pev(f, p), fq = pev(f, q), up = v[0] > 0;
    const s1 = up ? '+' : '-', s2 = up ? '-' : '+', ar = function (s) { return s === '+' ? '↗' : '↘'; };
    return {
      text: '関数 y = ' + pstr(f) + ' の 増減表の 空欄を うめよ。', keys: [],
      table: { rows: [['x', '…', { a: N(p) }, '…', { a: N(q) }, '…'], ["y'", s1, '0', s2, '0', s1], ['y', ar(s1), { a: N(fp) }, ar(s2), { a: N(fq) }, ar(s1)]] },
      verify: function (x) { const fn = function (t) { return pev(f, t); }; return close(nder(fn, x[0]), 0) && close(nder(fn, x[1]), 0) && x[0] < x[1] && close(fn(x[0]), x[2]) && close(fn(x[1]), x[3]); },
      hint: "y' = 0 と なる x を 求め、その x での y の 値を 計算",
      explain: ["y' = " + pstr(pder(f)) + ' = ' + fac3(v[0], p, q), 'x = ' + p + ' で y = ' + fp + '、x = ' + q + ' で y = ' + fq],
      mistakes: U.mistakes([N(p), N(q), N(fp), N(fq)], [{ answers: [N(p), N(q), N(fq), N(fp)], tag: 'ext-swap', msg: big ? SAYZ.pair : 'x = ' + p + ' での 値と x = ' + q + ' での 値が 入れかわって いないかな' }, big && p + q !== 0 && { answers: [N(-q), N(-p), '*', '*'], tag: 'ext-sign', msg: SAYZ.sign }])
    };
  }
};
/* 1手: 因数分解した y' から y' = 0 と なる x を 読む(もとの 関数の 定数項は 見せないので、導関数が 昨年度と 同じ ものを 出さない) */
function tableOne(R) {
  const v = pickUntil(function () { const p = R.int(-5, 4); return [R.pick([1, -1, 1, -1, 2]), p, p + R.int(1, 6)]; }, function (v) { return v[2] <= 5 && (v[0] * (v[1] + v[2])) % 2 === 0 && !isPastD(v[0], v[1], v[2]); }, [1, -2, 4]);
  const p = v[1], q = v[2], ans = [N(p), N(q)], g = fac3(v[0], p, q), zero = function (r) { return (r ? pstr(Pl([1, -r])) : 'x') + ' = 0'; };
  return {
    text: "関数 y = f(x) を 微分すると、次の 式に なった。y' = 0 と なる x の 値を、小さい順に 答えよ。", expr: "y' = " + g, form: 'x = □, □', answers: ans, keys: [],
    verify: function (x) { const d = pder(cubic(v[0], p, q, 0)); return x[0] < x[1] && close(pev(d, x[0]), 0) && close(pev(d, x[1]), 0); },
    hint: 'かけ算の 答えが 0 に なるのは、x を ふくむ 因数の どれかが 0 の とき',
    explain: [zero(p) + ' または ' + zero(q), "y' = 0 より x = " + p + '、' + q],
    mistakes: U.mistakes(ans, [{ answers: [N(q), N(p)], tag: 'ext-order', msg: SAYZ.order }, p + q !== 0 && { answers: [N(-q), N(-p)], tag: 'ext-sign', msg: SAYZ.sign, unordered: [[0, 1]] }])
  };
}
/* 増減表(解説) */
function incTable(v, fp, fq) { const up = v[0] > 0; return { head: ['x', '…', N(v[1]), '…', N(v[2]), '…'], rows: [["y'", up ? '+' : '-', '0', up ? '-' : '+', '0', up ? '+' : '-'], ['y', up ? '↗' : '↘', N(fp), up ? '↘' : '↗', N(fq), up ? '↗' : '↘']] }; }
types['z-ext'] = {
  name: '極大・極小と 極値', level: 2,
  gen: function (R, opt) {
    if (!paper(opt) && !boss(opt)) return extOne(R);
    const big = boss(opt), v = big ? easyPick(R) : cubicPick(R), f = cubic(v[0], v[1], v[2], v[3]), p = v[1], q = v[2], fp = pev(f, p), fq = pev(f, q), up = v[0] > 0;
    const xmax = up ? p : q, xmin = up ? q : p, ans = [N(xmax), N(pev(f, xmax)), N(xmin), N(pev(f, xmin))];
    return {
      text: '関数 y = ' + pstr(f) + ' の 極値を 求めよ。', form: 'x = □ で 極大値 □\nx = □ で 極小値 □', answers: ans, keys: [],
      verify: function (x) { const fn = function (t) { return pev(f, t); }; return close(nder(fn, x[0]), 0) && nder(fn, x[0] - 0.01) > 0 && nder(fn, x[0] + 0.01) < 0 && close(fn(x[0]), x[1]) && close(nder(fn, x[2]), 0) && nder(fn, x[2] - 0.01) < 0 && nder(fn, x[2] + 0.01) > 0 && close(fn(x[2]), x[3]); },
      hint: "y' = 0 と なる x を 求め、増減表を かく",
      explain: ["y' = " + pstr(pder(f)) + ' = ' + fac3(v[0], p, q), '増減表より、x = ' + xmax + ' で 極大値 ' + pev(f, xmax) + '、x = ' + xmin + ' で 極小値 ' + pev(f, xmin)],
      exTable: incTable(v, fp, fq),
      mistakes: U.mistakes(ans, big ? [{ answers: [ans[2], ans[3], ans[0], ans[1]], tag: 'ext-swap', msg: SAYZ.swap }, p + q !== 0 && { answers: [N(-xmin), '*', N(-xmax), '*'], tag: 'ext-sign', msg: SAYZ.sign }] : [{ answers: [ans[2], ans[3], ans[0], ans[1]], tag: 'ext-swap', msg: "y' が + から - に かわる ところが 極大" }])
    };
  }
};
/* 1手: 因数分解した y' の 符号の 変わり方から、極大に なる x と 極小に なる x を 見分ける。y の 値は 見せない(見せると、大きいほうを 選ぶだけに なる)。
   もとの 関数の 定数項は 見せないので、導関数が 昨年度と 同じ ものを 出さない */
function extOne(R) {
  const v = pickUntil(function () { const p = R.int(-5, 4); return [R.pick([1, -1, 2, -2]), p, p + R.int(1, 6)]; }, function (v) { return v[2] <= 5 && (v[0] * (v[1] + v[2])) % 2 === 0 && !isPastD(v[0], v[1], v[2]); }, [1, -2, 4]);
  const p = v[1], q = v[2], f = cubic(v[0], p, q, 0), up = v[0] > 0, xmax = up ? p : q, xmin = up ? q : p, ans = [N(xmax), N(xmin)];
  return {
    text: '関数 y = f(x) を 微分すると、次の 式に なった。y が 極大に なる x の 値と、極小に なる x の 値を 求めよ。', expr: "y' = " + fac3(v[0], p, q), form: 'x = □ で 極大\nx = □ で 極小', answers: ans, keys: [],
    verify: function (x) { const y = function (t) { return pev(f, t); }, h = 0.1; return y(x[0]) > y(x[0] - h) && y(x[0]) > y(x[0] + h) && y(x[1]) < y(x[1] - h) && y(x[1]) < y(x[1] + h); },   /* y' では なく、もとの 関数の 値を 両どなりと くらべて 確かめる */
    hint: "y' の 符号が、+ から - に 変わる x で 極大、- から + に 変わる x で 極小",
    explain: ["y' の 符号は、x = " + xmax + ' の 前後で + から - に、x = ' + xmin + ' の 前後で - から + に 変わる', 'x = ' + xmax + ' で 極大、x = ' + xmin + ' で 極小'], exTable: incTable(v, up ? '極大' : '極小', up ? '極小' : '極大'),
    mistakes: U.mistakes(ans, [{ answers: [ans[1], ans[0]], tag: 'ext-swap', msg: SAYZ.swap }, p + q !== 0 && { answers: [N(-xmin), N(-xmax)], tag: 'ext-sign', msg: SAYZ.sign }])
  };
}
types['z-graph'] = {
  name: '3次関数の グラフを 選ぶ', level: 2,
  gen: function (R, opt) {
    if (!paper(opt) && !boss(opt)) return graphOne(R);
    const big = boss(opt), clear = function (v) { const f = cubic(v[0], v[1], v[2], v[3]); return v[1] + v[2] !== 0 && pev(f, v[1]) + pev(f, v[2]) !== 0; };
    const v = big ? easyPick(R, clear, [1, 0, 2, 1]) : pickUntil(function () { return cubicPick(R); }, clear, [1, 0, 2, 1]);
    const f = cubic(v[0], v[1], v[2], v[3]), p = v[1], q = v[2], fp = pev(f, p), fq = pev(f, q);
    const neg = pscale(f, -1), mir = f.map(function (c, k) { return k % 2 ? qneg(c) : c; }), swp = padd(pscale(f, -1), [Q(fp + fq)]);
    const fig = function (g, a, b) { return cubicFig(g, a, b, true); };
    /* ボス: まちがいの 2つは x^3 の 係数の 符号が 正解と 同じ(右はしの 向きだけでは 選べない)。xs = 極値を とる x の 符号の まちがい、ys = 極値の y 座標の まちがい */
    const xs = padd(pscale(mir, -1), [Q(fp + fq)]), ys = padd(f, [Q(-fp - fq)]);
    if (big) return {
      text: '関数 y = ' + pstr(f) + ' の グラフを 選べ。',
      choices: [{ fig: fig(f, p, q), ok: true }, { fig: fig(xs, -q, -p), tag: 'graph-xsign', msg: "y' = 0 と なる x の 値を 見直そう" }, { fig: fig(ys, p, q), tag: 'graph-yval', msg: '極値の y 座標の 計算を 見直そう' }, { fig: fig(swp, p, q), tag: 'graph-swap', msg: 'x^3 の 係数の 符号と、グラフの 右はしの 向きを 見直そう' }],
      cols: 2, verify: function () { const fn = function (t) { return pev(f, t); }; return close(nder(fn, p), 0) && close(nder(fn, q), 0); },
      hint: "y' = 0 と なる x と、そこでの y の 値を 求めて、増減表を かく",
      explain: ["y' = " + pstr(pder(f)) + ' = ' + fac3(v[0], p, q), '点 (' + p + ', ' + fp + ')、(' + q + ', ' + fq + ') で 極値']
    };
    return {
      text: '関数 y = ' + pstr(f) + ' の グラフを 選べ。',
      choices: [{ fig: fig(f, p, q), ok: true }, { fig: fig(neg, p, q), tag: 'graph-flip', msg: '極値の y 座標を 計算して 確かめよう' }, { fig: fig(mir, -q, -p), tag: 'graph-mirror', msg: "y' = 0 と なる x の 値を 確かめよう" }, { fig: fig(swp, p, q), tag: 'graph-swap', msg: 'x^3 の 係数の 符号で、右はしが 上がるか 下がるかが 決まる' }],
      cols: 2, verify: function () { const fn = function (t) { return pev(f, t); }; return close(nder(fn, p), 0) && close(nder(fn, q), 0); },
      hint: "y' = 0 と なる x と、そこでの y の 値を 求めて、増減表を かく",
      explain: ["y' = " + pstr(pder(f)) + ' = ' + fac3(v[0], p, q), '点 (' + p + ', ' + fp + ')、(' + q + ', ' + fq + ') で 極値']
    };
  }
};
/* 1手: 極大に なる 点と 極小に なる 点の 位置から 選ぶ。図には 座標を 書かない(書くと 同じ 数字を さがすだけに なる)。
   極大の点と 極小の点が 原点を はさんで 向かい合うと、原点で 回した 図と 見分けにくいので、x 座標の 符号が 逆の 組は 使わない */
function graphOne(R) {
  const v = easyPick(R, function (v) { const f = cubic(v[0], v[1], v[2], v[3]), a = pev(f, v[1]), b = pev(f, v[2]); return v[1] * v[2] >= 0 && a + b !== 0 && a * b !== 0 && Math.abs(a) <= 8 && Math.abs(b) <= 8; }, [1, 0, 2, 5]);
  const f = cubic(v[0], v[1], v[2], v[3]), p = v[1], q = v[2], fp = pev(f, p), fq = pev(f, q), up = v[0] > 0, H = up ? p : q, L = up ? q : p, fig = function (g, a, b) { return cubicFig(g, a, b, 'dot'); };
  const mir = f.map(function (c, k) { return k % 2 ? qneg(c) : c; }), rot = pscale(mir, -1), swp = padd(pscale(f, -1), [Q(fp + fq)]), at = function (x) { return '点 (' + x + ', ' + pev(f, x) + ')'; };
  return {
    text: '3次関数 y = f(x) は、' + at(H) + ' で 極大、' + at(L) + ' で 極小に なる。この 関数の グラフを 選べ。',
    choices: [{ fig: fig(f, p, q), ok: true }, { fig: fig(swp, p, q), tag: 'graph-swap', msg: '極大の 点と 極小の 点の、左右の 位置を 見直そう' }, { fig: fig(mir, -q, -p), tag: 'graph-mirror', msg: '極大の 点と 極小の 点が、y 軸の 右か 左かを 見直そう' }, { fig: fig(rot, -q, -p), tag: 'graph-rot', msg: '極大の 点と 極小の 点の、x 座標と y 座標の 符号を 見直そう' }],
    cols: 2, verify: function () { const fn = function (t) { return pev(f, t); }; return fn(H) > fn(H - 0.1) && fn(H) > fn(H + 0.1) && fn(L) < fn(L - 0.1) && fn(L) < fn(L + 0.1); },
    hint: '極大は 山の てっぺん、極小は 谷の 底。それぞれ y 軸の 右か 左か、x 軸の 上か 下かを 見る',
    explain: ['山の てっぺんが (' + H + ', ' + pev(f, H) + ')、谷の 底が (' + L + ', ' + pev(f, L) + ')', '極大の 点が、極小の 点の ' + (H < L ? '左' : '右') + 'に ある']
  };
}
types['z-coef'] = {
  name: '極値から 係数 a を 決める', level: 3,
  gen: function (R, opt) {
    if (!paper(opt)) return boss(opt) ? coefBoss(R) : coefOne(R);
    /* f(x) = k x^3 + B x^2 + a x + C(B は 3 の倍数で、もう1つの 極値の x も 整数)。極値は -60〜60(2026-12-25 先生の指示) */
    const v = pickUntil(function () { return [R.pick([1, -1]), 3 * R.pick([-2, -1, 1, 2]), R.int(-2, 2), R.int(-3, 6)]; }, function (v) {
      const k = v[0], B = v[1], p = v[2], q = -2 * B / (3 * k) - p;
      const g = Pl([k, B, -(3 * k * p * p + 2 * B * p), v[3]]); if (Math.abs(pev(g, p)) > 60 || Math.abs(pev(g, q)) > 60) return false;
      return q !== p && p !== 0 && q !== 0 && Number.isInteger(q) && NG_COEF.indexOf(k + ',' + B + '|' + p) < 0 && NG_COEF.indexOf(k + ',' + B + ',' + v[3] + '|' + p) < 0;
    }, [1, -3, -1, 2]);
    const k = v[0], B = v[1], p = v[2], C = v[3], a = -(3 * k * p * p + 2 * B * p), q = -2 * B / (3 * k) - p;
    const f = Pl([k, B, a, C]), fp = pev(f, p), fq = pev(f, q), pIsMax = (k > 0) === (p < q);
    const xmax = pIsMax ? p : q, xmin = pIsMax ? q : p, ans = [N(a), N(pev(f, xmax)), N(pev(f, xmin))];
    const aWrong = -(k * p * p * p + B * p * p + C) / p;
    return {
      text: '関数 f(x) = ' + coefStr(k, B, C) + ' が x = ' + p + ' で 極' + (pIsMax ? '大' : '小') + '値を とるように 定数 a の 値を 定めよ。また、このときの 極値を 求めよ。',
      form: 'a = □\n極大値 □、極小値 □', answers: ans, keys: [],
      verify: function (x) { const g = function (t) { return k * t * t * t + B * t * t + x[0] * t + C; }, xs = [p, q].sort(function (m, n) { return g(n) - g(m); });
        return close(nder(g, p), 0) && close(nder(g, q), 0) && close(g(xs[0]), x[1]) && close(g(xs[1]), x[2]) && (nder(g, p - 0.01) > 0) === pIsMax; },
      hint: "x = " + p + " で 極値を とるから f'(" + p + ') = 0。そのあと 増減表で 確かめる',
      explain: ["f'(x) = " + pstr(Pl([3 * k, 2 * B, 0])) + ' + a、f\'(' + p + ') = 0 より a = ' + a, "このとき f'(x) = " + fac3(k, Math.min(p, q), Math.max(p, q)), '極大値 f(' + xmax + ') = ' + pev(f, xmax) + '、極小値 f(' + xmin + ') = ' + pev(f, xmin)],
      mistakes: U.mistakes(ans, [Number.isInteger(aWrong) && { answers: [N(aWrong), '*', '*'], tag: 'coef-value', msg: "極値を とる 条件は f'(" + p + ') = 0。f(' + p + ') = 0 では ない' }, { answers: [ans[0], ans[2], ans[1]], tag: 'ext-swap', msg: '極大値と 極小値が 入れかわって いないかな' }])
    };
  }
};
/* x^3 - 3x^2 + ax + 2(a は 文字の まま) */
function coefStr(k, B, C) { return pstr(Pl([k, B, 0, 0])) + ' + ax' + (C ? (C < 0 ? ' - ' : ' + ') + Math.abs(C) : ''); }
/* a を 求める ときの まちがい: 移項の 符号・負の数の 代入・(3x)^2 と する */
function coefMiss(k, B, p, a) { return [m1(-a, 'coef-move', SAYZ.move), p < 0 && B ? m1(-(3 * k * p * p - 2 * B * p), 'coef-neg', SAYZ.neg) : null, Math.abs(p) > 1 ? m1(-(9 * k * p * p + 2 * B * p), 'coef-sq', SAYZ.sq) : null]; }
/* 1手: f'(x) の 式に x を 代入して 0 と おく。定数項は 関係ないので、導関数が 昨年度と 同じ ものを 出さない */
function coefOne(R) {
  const v = pickUntil(function () { return [R.pick([1, -1]), R.pick([-6, -4, -2, 2, 4, 6]), R.pick(NZ(-3, 3))]; }, function (v) { const q = v[1] - v[2]; return q !== 0 && q !== v[2] && Math.abs(v[2] * q) <= 8 && !isPastD(v[0], Math.min(v[2], q), Math.max(v[2], q)); }, [1, 4, 1]);
  const k = v[0], p = v[2], q = v[1] - p, B = -3 * k * v[1] / 2, a = 3 * k * p * q, h = Pl([3 * k, 2 * B, 0]), d = pstr(h) + ' + a';
  return {
    text: '関数 f(x) を 微分すると、次の 式に なった。f(x) が x = ' + p + ' で 極値を とるとき、定数 a の 値を 求めよ。', expr: "f'(x) = " + d, form: 'a = □', answers: [N(a)], keys: [],
    num: [-nder(function (x) { return k * x * x * x + B * x * x; }, p)], hint: "極値を とる x では f'(x) = 0。x = " + p + ' を 代入して 0 と おく',
    explain: ['x = ' + p + ' を 代入すると ' + pput(h, p) + ' + a = ' + (-a) + ' + a', "f'(" + p + ') = 0 より a = ' + a],
    mistakes: U.mistakes([N(a)], coefMiss(k, B, p, a))
  };
}
/* ボス: 微分して f'(x) = 0 から a だけを 求める(極値は きかない) */
function coefBoss(R) {
  const v = easyPick(R, function (v) { return v[1] * v[2] !== 0 && !isPastD(v[0], v[1], v[2]); }, [1, 1, 3, 2]), k = v[0], first = R.chance(0.5), p = first ? v[1] : v[2], B = -3 * k * (v[1] + v[2]) / 2, C = v[3], a = 3 * k * v[1] * v[2], h = Pl([3 * k, 2 * B, 0]);
  const aWrong = -(k * p * p * p + B * p * p + C) / p, miss = coefMiss(k, B, p, a);
  return {
    text: '関数 f(x) = ' + coefStr(k, B, C) + ' が x = ' + p + ' で 極値を とるように、定数 a の 値を 定めよ。', form: 'a = □', answers: [N(a)], keys: [],
    num: [-nder(function (x) { return k * x * x * x + B * x * x + C; }, p)], hint: "f'(x) を 求めて、f'(" + p + ') = 0 と おく',
    explain: ["f'(x) = " + pstr(h) + ' + a', 'x = ' + p + ' を 代入すると ' + pput(h, p) + ' + a = ' + (-a) + ' + a', "f'(" + p + ') = 0 より a = ' + a],
    mistakes: U.mistakes([N(a)], [miss[0], Number.isInteger(aWrong) ? m1(aWrong, 'coef-value', SAYZ.zero) : null, miss[1] || miss[2]])
  };
}
types['z-max'] = {
  name: '区間での 最大値・最小値', level: 2,
  gen: function (R, opt) {
    if (!paper(opt) && !boss(opt)) return maxOne(R);
    const big = boss(opt), v = big ? R.pick(INTERVALS[R.int(0, 2)]) : cubicPick(R, { k1: true }), f = cubic(v[0], v[1], v[2], v[3]), p = v[1], q = v[2], A = big ? v[4] : p - R.int(1, 2), B = big ? v[5] : q + R.int(0, 2);
    const fn = function (x) { return pev(f, x); }, xs = [A, p, q, B].filter(function (x, i, s) { return s.indexOf(x) === i && x >= A && x <= B; }), ys = xs.map(fn);
    const mx = Math.max.apply(null, ys), mn = Math.min.apply(null, ys), ext = [fn(p), fn(q)], ans = [N(mx), N(mn)], out = [p, q].filter(function (x) { return x < A || x > B; });
    return {
      text: '関数 y = ' + pstr(f) + ' (' + A + ' ≦ x ≦ ' + B + ')の 最大値と 最小値を 求めよ。', form: '最大値 □、最小値 □', answers: ans, keys: [],
      verify: function (x) { const n = (B - A) * 840; let hi = -Infinity, lo = Infinity; for (let i = 0; i <= n; i++) { const y = fn(A + i / 840); hi = Math.max(hi, y); lo = Math.min(lo, y); } return close(hi, x[0]) && close(lo, x[1]); },   /* 1/840 きざみ(整数の 点を 必ず 通る) */
      hint: '極値と 区間の 両はしの 値を くらべる',
      explain: ["y' = " + fac3(v[0], p, q) + (out.length ? '、x = ' + out[0] + ' は 区間に 入らない' : ''), xs.map(function (x) { return 'x = ' + x + ' のとき y = ' + fn(x); }).join('、'), '最大値 ' + mx + '、最小値 ' + mn],
      mistakes: U.mistakes(ans, [out.length ? { answers: [N(Math.max(mx, fn(out[0]))), N(Math.min(mn, fn(out[0])))], tag: 'max-out', msg: SAYZ.out } : { answers: [N(Math.max(ext[0], ext[1])), N(Math.min(ext[0], ext[1]))], tag: 'max-end', msg: big ? SAYZ.end : '区間の 両はしの 値も くらべよう' },
        { answers: [N(Math.max(fn(A), fn(B))), N(Math.min(fn(A), fn(B)))], tag: 'max-inner', msg: big ? SAYZ.inner : "区間の 両はしだけで なく、y' = 0 と なる x での 値も くらべたか 見直そう" }])
    };
  }
};
/* 1手: 表に 出ている 値を くらべる(どちらも 極値・片方だけ 極値・どちらも 区間の はし を 同じくらい 出す) */
function maxOne(R) {
  const v = R.pick(INTERVALS[R.int(0, 2)]), f = cubic(v[0], v[1], v[2], v[3]), A = v[4], B = v[5], fn = function (x) { return pev(f, x); }, inn = [v[1], v[2]].filter(function (x) { return x > A && x < B; }), xs = [A].concat(inn, [B]), ys = xs.map(fn), ei = inn.map(fn);
  const mx = Math.max.apply(null, ys), mn = Math.min.apply(null, ys), ans = [N(mx), N(mn)], where = function (y) { return inn.indexOf(xs[ys.indexOf(y)]) >= 0 ? '極値' : '区間の はしの 値'; };
  return {
    text: '関数 y = f(x) (' + A + ' ≦ x ≦ ' + B + ")について、区間の 両はしと、y' = 0 と なる x での y の 値は、表の とおりである。最大値と 最小値を 求めよ。", fig: { type: 'table', head: ['x'].concat(xs.map(N)), rows: [["y'"].concat(xs.map(function (x) { return inn.indexOf(x) >= 0 ? '0' : ''; })), ['y'].concat(ys.map(N))] },
    form: '最大値 □、最小値 □', answers: ans, keys: [],
    verify: function (x) { let hi = -Infinity, lo = Infinity; for (let i = 0; i <= (B - A) * 60; i++) { const y = fn(A + i / 60); hi = Math.max(hi, y); lo = Math.min(lo, y); } return close(hi, x[0]) && close(lo, x[1]); },   /* 表では なく、もとの 関数を 細かく 調べて 確かめる */
    hint: '表の y の 値を 全部 くらべて、いちばん 大きい ものと いちばん 小さい ものを えらぶ',
    explain: ['y の 値は ' + ys.join('、'), '最大値は ' + mx + '(' + where(mx) + ')、最小値は ' + mn + '(' + where(mn) + ')'],
    mistakes: U.mistakes(ans, [ei.length === 2 && { answers: [N(Math.max(ei[0], ei[1])), N(Math.min(ei[0], ei[1]))], tag: 'max-end', msg: SAYZ.end }, { answers: [N(Math.max(ys[0], ys[ys.length - 1])), N(Math.min(ys[0], ys[ys.length - 1]))], tag: 'max-inner', msg: SAYZ.inner },
      { answers: [N(xs[ys.indexOf(mx)]), N(xs[ys.indexOf(mn)])], tag: 'max-x', msg: SAYZ.yval }])
  };
}
types['z-root'] = {
  name: '3次方程式の 実数解の 個数', level: 1,
  gen: function (R, opt) {
    /* 答え(個数)を 先に 決め、定数項を 極値から 逆算する。昨年度の 大問8(3)・対策の 方程式は 出さない */
    const want = R.pick([1, 2, 3]), big = boss(opt); if (!paper(opt) && !big) return rootOne(R, want);
    const pick = big ? null : pickUntil(function () {
      const v = cubicPick(R, { k1: true, c0: true }), f0 = cubic(v[0], v[1], v[2], 0), e1 = pev(f0, v[1]), e2 = pev(f0, v[2]), hi = Math.max(e1, e2), lo = Math.min(e1, e2);
      const c = want === 3 ? -R.int(lo + 1, hi - 1) : want === 2 ? -(R.chance(0.5) ? hi : lo) : (R.chance(0.5) ? -(hi + R.int(1, 4)) : -(lo - R.int(1, 4)));
      return [v, c];
    }, function (w) { return !isPastCubic(cubic(w[0][0], w[0][1], w[0][2], w[1])); }, [[1, -1, 1, 0], want === 3 ? 0 : want === 2 ? -2 : -5]);
    const v = big ? R.pick(ROOTS[want]) : pick[0], f = cubic(v[0], v[1], v[2], big ? v[3] : pick[1]), n = rootCount(function (x) { return pev(f, x); }, [v[1], v[2]]);
    return {
      text: '3次方程式 ' + pstr(f) + ' = 0 の 異なる 実数解の 個数を 求めよ。', form: '□ 個', answers: [N(want)], keys: [],
      num: [n], hint: 'y = ' + pstr(f) + ' の グラフと x 軸の 共有点の 個数を 考える',
      explain: ["y' = " + fac3(v[0], v[1], v[2]) + '、極値は ' + pev(f, v[1]) + ' と ' + pev(f, v[2]), want === 3 ? '極大値 > 0、極小値 < 0 だから 3個' : want === 2 ? '極値の 1つが 0 だから 2個' : '極大値と 極小値が 同じ符号だから 1個'],
      mistakes: big ? rootMiss(want) : U.mistakes([N(want)], [want === 2 ? { answers: ['3'], tag: 'root-touch', msg: 'グラフが x 軸に 接する ところの 共有点を 何個と 数えたか 見直そう' } : { answers: ['3'], tag: 'root-3', msg: '3次方程式でも 実数解が 3個とは かぎらない。極値の 符号を 調べよう' },
        { answers: ['2'], tag: 'root-ext', msg: '解の 個数は、極値の 個数では なく、極大値と 極小値の 符号から 考えよう' }])
    };
  }
};
function rootMiss(want) { return U.mistakes([N(want)], want === 2 ? [m1(3, 'root-touch', SAYZ.touch), m1(1, 'root-touch', SAYZ.touch)] : [m1(2, 'root-ext', SAYZ.ext), m1(want === 1 ? 3 : 1, 'root-same', SAYZ.same)]); }
/* 1手: 極大値と 極小値の 符号から 個数を きめる(昨年度の 関数と 極値の 組が 同じ ものは 出さない) */
function rootOne(R, want) {
  const v = pickUntil(function () { const a = R.int(1, 12), b = R.int(1, 12), up = R.chance(0.5); return want === 3 ? [a, -b] : want === 2 ? (up ? [a, 0] : [0, -a]) : up ? [Math.max(a, b), Math.min(a, b)] : [-Math.min(a, b), -Math.max(a, b)]; }, function (v) { return v[0] > v[1] && PAST_EXT.indexOf(key(v)) < 0; }, want === 3 ? [5, -3] : want === 2 ? [4, 0] : [6, 2]);
  const M1 = v[0], m = v[1], sg = function (y) { return y > 0 ? '正' : y < 0 ? '負' : '0'; };
  return {
    text: '3次関数 y = f(x) の 極大値は ' + M1 + '、極小値は ' + (m || '0') + ' である。方程式 f(x) = 0 の 異なる 実数解の 個数を 求めよ。', form: '□ 個', answers: [N(want)], keys: [],
    num: [rootCount(function (x) { return (M1 - m) / 4 * (x * x * x - 3 * x) + (M1 + m) / 2; }, [-1, 1])],   /* その 極値を もつ 3次関数を 1つ 作って、解を 数える */
    hint: '方程式 f(x) = 0 の 実数解は、グラフと x 軸の 共有点の x 座標。極大値と 極小値が x 軸の 上か 下かを 見る',
    explain: ['極大値は ' + sg(M1) + '、極小値は ' + sg(m) + (want === 2 ? ' だから、グラフは x 軸に 接して、ほかの 1点で 交わる' : want === 3 ? ' だから、グラフは x 軸と 3点で 交わる' : ' だから、グラフは x 軸と 1点だけで 交わる'), '異なる 実数解は ' + want + ' 個'],
    mistakes: rootMiss(want)
  };
}

/* ==================== ④ 積分の神殿(大問4・5・6) ==================== */
types['s-indef'] = {
  name: '不定積分(展開してから)', level: 1,
  gen: function (R) {
    let p, show;
    if (R.chance(0.45)) {
      const v = pickUntil(function () { return [R.pick([1, 2, 3]), R.pick([-3, -2, -1, 1, 2, 3]), R.pick([1, 2, 3]), R.pick([-3, -2, -1, 1, 2])]; }, function (v) { return !isPastInt(pmul(Pl([v[0], v[1]]), Pl([v[2], v[3]]))); }, [1, -2, 3, 1]);
      p = pmul(Pl([v[0], v[1]]), Pl([v[2], v[3]])); show = '(' + pstr(Pl([v[0], v[1]])) + ')(' + pstr(Pl([v[2], v[3]])) + ')';
    } else {
      const c = pickUntil(function () { return [R.pick([3, 6, 9, -3, 1, 2]), R.pick([-6, -4, -2, 2, 4, 3, -1, 1]), R.int(-5, 5)]; }, function (c) { return c[2] !== 0 && !isPastInt(Pl(c)); }, [3, -4, 1]);
      p = Pl(c); show = '(' + pstr(p) + ')';
    }
    const I = pint(p), F = pform(I, 'x', true), target = function (x) { return nint(function (t) { return pev(p, t); }, 0, x); };
    const w = pans(F.lay, [Q(0)].concat(p));
    return {
      text: 'つぎの 不定積分を 求めよ。C は 積分定数とする。', expr: '∫' + show + ' dx', form: F.form, answers: F.answers, keys: ['+', '分数'],
      verify: function (vals, raws) { return sameFn(pread(F.lay, vals, raws), target); }, accept: polyAccept(F.lay, target),
      hint: '展開してから、∫x^n dx = {1/n + 1}x^{n + 1} + C を 項ごとに',
      explain: show.charAt(1) === '(' || /\)\(/.test(show) ? ['展開すると ' + pstr(p), '∫(' + pstr(p) + ') dx = ' + pstr(I) + ' + C'] : ['∫x^n dx = {1/n + 1}x^{n + 1} + C を 項ごとに 使う', '∫' + show + ' dx = ' + pstr(I) + ' + C'],
      mistakes: U.mistakes(F.answers, [w && { answers: w, tag: 'int-div', msg: 'n + 1 で わるのを 忘れて いないかな' }])
    };
  }
};
types['s-F'] = {
  name: '条件から F(x) を 求める', level: 2,
  gen: function (R, opt) {
    if (!paper(opt)) return primOne(R);
    const c = pickUntil(function () { return [R.pick([3, 6, -3, 2]), R.pick([-4, -2, 2, 4, 1, -1]), R.int(-4, 4), R.int(-2, 2), R.int(-3, 6)]; }, function (c) { const k = pkey(Pl(c.slice(0, 3))); return !NG_PRIM.some(function (s) { return s.split('|')[0] === k; }); }, [3, -2, 1, 1, 4]);
    const f = Pl(c.slice(0, 3)), a = c[3], b = c[4], I = pint(f), C0 = qa(Q(b), qneg(pevq(I, a))), Fx = padd(I, [C0]), F = pform(Fx);
    const target = function (x) { return b + nint(function (t) { return pev(f, t); }, a, x); };
    const w = C0.n !== 0 ? pans(F.lay, padd(I, [Q(b)])) : null;
    return {
      text: "つぎの 2つの 条件を ともに 満たす 関数 F(x) を 求めよ。\n[1] F'(x) = " + pstr(f) + '  [2] F(' + a + ') = ' + b, form: 'F(x) = ' + F.form, answers: F.answers, keys: ['+', '分数'],
      verify: function (vals, raws) { return sameFn(pread(F.lay, vals, raws), target); }, accept: polyAccept(F.lay, target),
      hint: 'F(x) = ∫f(x) dx = … + C とおき、F(' + a + ') = ' + b + ' から C を 求める',
      explain: ['F(x) = ' + pstr(I) + ' + C', 'F(' + a + ') = ' + mk(pevq(I, a)) + ' + C = ' + b + ' より C = ' + mk(C0) + '、F(x) = ' + pstr(Fx)],
      mistakes: U.mistakes(F.answers, [w && { answers: w, tag: 'F-const', msg: 'C は F(' + a + ') = ' + b + ' に 代入して 求める' }])
    };
  }
};
/* 1手の 問題で 使う 2つの 項の 式 [x^3, x^2, x の 係数]: x^3 + x^2・x^3 - 4x・2x^2 - 3x など */
function primPick(R) { return R.pick([function () { return [R.pick([1, -1]), R.pick(NZ(-3, 3)), 0]; }, function () { return [R.pick([1, -1]), 0, R.pick(NZ(-5, 5))]; }, function () { return [0, R.pick([1, 2, 3, -1, -2]), R.pick(NZ(-5, 5))]; }])(); }
/* x^3 - 2x^2 に x = 2 → '2^3 - 2 × 2^2'(係数の 1 は 書かない) */
function pputs(p, x) {
  let s = ''; for (let k = p.length - 1; k >= 0; k--) { const c = p[k].n; if (!c) continue; s += (s ? (c < 0 ? ' - ' : ' + ') : (c < 0 ? '-' : '')) + (k && Math.abs(c) === 1 ? '' : Math.abs(c) + (k ? ' × ' : '')) + (k ? mono(k, pm(Q(x))) : ''); }
  return s;
}
/* 1手: C の ついた F(x) と F(a) の 値から C を 求める */
function primOne(R) {
  const z = pickUntil(function () { return primPick(R).concat(R.pick([1, 2, 2, -1, -2, 3]), R.pick(NZ(-9, 9))); }, function (z) { const F = Pl(z.slice(0, 3).concat(0)), v = pev(F, z[3]); return v !== 0 && Math.abs(v) <= 12 && Math.abs(v + z[4]) <= 15 && !isPastInt(pder(F)); }, [1, -2, 0, 1, 4]);
  const F = Pl(z.slice(0, 3).concat(0)), f = pder(F), a = z[3], C = z[4], v = pev(F, a), b = v + C;
  return {
    text: 'F(x) = ' + pstr(F) + ' + C で、F(' + a + ') = ' + b + ' である。積分定数 C の 値を 求めよ。', form: 'C = □', answers: [N(C)], keys: [],
    num: [b - nint(function (t) { return pev(f, t); }, 0, a)], hint: 'F(x) の 式の x に ' + a + ' を 代入した ものが ' + b + ' に 等しい',   /* 検算: F(0) = F(a) - ∫_0^a F'(x) dx */
    explain: ['x = ' + a + ' を 代入すると F(' + a + ') = ' + pputs(F, a) + ' + C = ' + v + ' + C', v + ' + C = ' + b + ' より C = ' + C],
    mistakes: U.mistakes([N(C)], [m1(b, 'F-const', 'x を ふくむ 項の 値も 計算に 入れたか 見直そう'), m1(b + v, 'F-move', '移項した ときの 符号を 見直そう'), a < 0 ? m1(b - pev(F, -a), 'F-neg', SAYZ.neg) : null])
  };
}
function defPick(R) {
  return pickUntil(function () { const c = [R.pick([3, 1, 6, -3, 2]), R.pick([-4, -2, 2, 4, 0, 1]), R.int(-3, 3)], a = R.int(-2, 1); return c.concat([a, a + R.int(1, 3)]); },
    function (v) { return !isPastDef(Pl(v.slice(0, 3)), v[3], v[4]); }, [3, -2, 1, 0, 2]);
}
types['s-def'] = {
  name: '定積分', level: 1,
  gen: function (R, opt) {
    if (!paper(opt)) return defOneI(R);
    const v = defPick(R), p = Pl(v.slice(0, 3)), a = v[3], b = v[4], I = pint(p), Fa = pevq(I, a), Fb = pevq(I, b), val = qa(Fb, qneg(Fa)), ans = qs(val);
    return {
      text: 'つぎの 定積分を 求めよ。', expr: '∫_{' + a + '}^{' + b + '} (' + pstr(p) + ') dx', form: '□', answers: [ans], keys: ['分数'],
      num: [nint(function (x) { return pev(p, x); }, a, b)], hint: '[F(x)]_{a}^{b} = F(b) - F(a)',
      explain: ['= [' + pstr(I) + ']_{' + a + '}^{' + b + '}', '= ' + pm(Fb) + ' - ' + pm(Fa) + ' = ' + mk(val)],
      mistakes: U.mistakes([ans], [{ answers: [qs(qneg(val))], tag: 'def-order', msg: 'F(b) - F(a)。上端の 値から 下端の 値を 引く' }])
    };
  }
};
/* 1手: [F(x)] の 形から、上端の 値 - 下端の 値を 計算する。下端は 0 が 多い(ほかは 1 か -1) */
function defOneI(R) {
  const z = pickUntil(function () { const a = R.pick([0, 0, 0, 1, -1]); return primPick(R).concat(a, a + R.int(1, 3)); }, function (z) {
    const F = Pl(z.slice(0, 3).concat(0)), A = pev(F, z[3]), B = pev(F, z[4]); return z[4] >= 1 && z[4] <= 3 && A !== B && Math.abs(B) <= 30 && Math.abs(B - A) <= 30 && !isPastInt(pder(F));
  }, [1, 1, 0, 0, 2]);
  const F = Pl(z.slice(0, 3).concat(0)), f = pder(F), a = z[3], b = z[4], A = pev(F, a), B = pev(F, b), flat = function (x) { return 3 * z[0] * x + 2 * z[1] * x + z[2] * x; };
  return {
    text: '定積分を 計算して、次の 式に なった。この 式の 値を 求めよ。', expr: '[' + pstr(F) + ']_{' + a + '}^{' + b + '}', form: '□', answers: [N(B - A)], keys: [],
    num: [nint(function (x) { return pev(f, x); }, a, b)], hint: '上端の 値を 代入した ものから、下端の 値を 代入した ものを 引く',   /* 検算: 微分して もとの 関数に もどし、数値で 積分する */
    explain: ['x = ' + b + ' を 代入すると ' + pputs(F, b) + ' = ' + B + '、x = ' + a + ' を 代入すると ' + (a ? pputs(F, a) + ' = ' : '') + A, B + ' - ' + pm(Q(A)) + ' = ' + (B - A)],
    mistakes: U.mistakes([N(B - A)], [m1(A - B, 'def-order', '上端の 値と 下端の 値の、引く 順番を 見直そう'), A ? m1(B, 'def-lower', '下端の 値も 引いたか 見直そう') : null, m1(flat(b) - flat(a), 'def-pow', '累乗を、ただの かけ算で 計算して いないか 見直そう')])
  };
}
types['s-prop'] = {
  name: '定積分の 性質', level: 2,
  gen: function (R, opt) {
    if (!paper(opt)) return propOne(R);
    /* m: join の 右はし、g: same の 2つめの 式。昨年度の 定積分は、つないだ 区間・まとめた 式も ふくめて 出さない */
    const z = pickUntil(function () { const kind = R.pick(['join', 'join', 'same', 'swap', 'zero']), v = defPick(R); return { kind: kind, v: v, m: kind === 'join' ? v[4] + R.int(1, 2) : 0, g: kind === 'same' ? Pl([R.pick([3, -3, 6]), R.pick([-2, 2, 4]), R.int(-2, 2)]) : null }; }, function (z) {
      const p = Pl(z.v.slice(0, 3)), a = z.v[3], c = z.v[4]; return z.kind === 'join' ? !isPastDef(p, c, z.m) && !isPastDef(p, a, z.m) : z.kind === 'same' ? !isPastDef(z.g, a, c) && !isPastDef(padd(p, z.g), a, c) : z.kind === 'zero' ? !isPastDef(p, a, a) : true;
    }, { kind: 'swap', v: [3, -2, 1, 0, 2], m: 0, g: null });
    const kind = z.kind, v = z.v, p = Pl(v.slice(0, 3)), I = pint(p), e = '(' + pstr(p) + ')';
    const F = function (x) { return pevq(I, x); }, D = function (a, b) { return qa(F(b), qneg(F(a))); };
    let expr, val, ex, mis = [], fn = function (x) { return pev(p, x); }, chk;
    if (kind === 'join') { const a = v[3], c = v[4], b = z.m; expr = '∫_{' + a + '}^{' + c + '} ' + e + ' dx + ∫_{' + c + '}^{' + b + '} ' + e + ' dx'; val = D(a, b); chk = nint(fn, a, c) + nint(fn, c, b);
      ex = ['区間を つなぐと ∫_{' + a + '}^{' + b + '} ' + e + ' dx', '= [' + pstr(I) + ']_{' + a + '}^{' + b + '} = ' + mk(val)]; mis.push({ answers: [qs(D(a, c))], tag: 'prop-join', msg: '2つの 定積分を どちらも 計算して 足そう(区間を つなげる)' }); }
    else if (kind === 'same') { const a = v[3], b = v[4], g = z.g, s = padd(p, g), Is = pint(s); expr = '∫_{' + a + '}^{' + b + '} ' + e + ' dx + ∫_{' + a + '}^{' + b + '} (' + pstr(g) + ') dx';
      val = qa(pevq(Is, b), qneg(pevq(Is, a))); chk = nint(fn, a, b) + nint(function (x) { return pev(g, x); }, a, b);
      ex = ['区間が 同じなので まとめて ∫_{' + a + '}^{' + b + '} (' + pstr(s) + ') dx', '= [' + pstr(Is) + ']_{' + a + '}^{' + b + '} = ' + mk(val)]; mis.push({ answers: [qs(D(a, b))], tag: 'prop-same', msg: '2つめの 定積分も 足そう' }); }
    else if (kind === 'swap') { const a = v[3], b = v[4]; expr = '∫_{' + b + '}^{' + a + '} ' + e + ' dx'; val = D(b, a); chk = -nint(fn, a, b);
      ex = ['= [' + pstr(I) + ']_{' + b + '}^{' + a + '}', '= ' + pm(F(a)) + ' - ' + pm(F(b)) + ' = ' + mk(val)]; mis.push({ answers: [qs(qneg(val))], tag: 'def-order', msg: '上端が ' + a + '、下端が ' + b + '。F(上端) - F(下端)' }); }
    else { const a = v[3]; expr = '∫_{' + a + '}^{' + a + '} ' + e + ' dx'; val = Q(0); chk = 0;
      ex = ['上端と 下端が 同じ 定積分は 0', '∫_{' + a + '}^{' + a + '} ' + e + ' dx = 0']; mis.push({ answers: [qs(F(a))], tag: 'prop-zero', msg: 'F(a) - F(a) = 0' }); }
    return {
      text: 'つぎの 計算を せよ。', expr: expr, form: '□', answers: [qs(val)], keys: ['分数'], num: [chk], hint: '∫_{a}^{c} + ∫_{c}^{b} = ∫_{a}^{b}、∫_{a}^{a} = 0、∫_{b}^{a} = -∫_{a}^{b}',
      explain: ex, mistakes: U.mistakes([qs(val)], mis)
    };
  }
};
/* 1手: 定積分の 値から、性質だけで 答える(区間を つなぐ・上端と 下端を 入れかえる・上端と 下端が 同じ) */
function propOne(R) {
  const z = pickUntil(function () { const a = R.int(-3, 2), c = a + R.int(1, 3); return [R.pick(['join', 'join', 'swap', 'swap', 'zero']), a, c, c + R.int(1, 3), R.pick(NZ(-9, 12)), R.pick(NZ(-9, 12))]; }, function (z) {
    return z[0] === 'join' ? z[4] + z[5] !== 0 && !isPastVal(z[1], z[2], z[4]) && !isPastVal(z[2], z[3], z[5]) && !isPastVal(z[1], z[3], z[4] + z[5]) : !isPastVal(z[1], z[2], z[4]);
  }, ['join', 0, 2, 3, 5, 4]);
  const kind = z[0], a = z[1], c = z[2], b = z[3], u = z[4], w = z[5], S = function (l, r) { return '∫_{' + l + '}^{' + r + '} f(x) dx'; };
  const same = kind === 'zero' && z[5] % 2 ? a : c, lo = kind === 'join' ? a : kind === 'swap' ? c : same, hi = kind === 'join' ? b : kind === 'swap' ? a : same, val = kind === 'join' ? u + w : kind === 'swap' ? -u : 0;
  /* 検算: 見せた 値に なる 1次関数 f(x) = rx + s を 作り、きかれた 区間で 数値積分する */
  const ya = u / (c - a), yb = kind === 'join' ? w / (b - c) : ya, r = kind === 'join' ? (yb - ya) / ((b - a) / 2) : 0, f = function (x) { return ya + r * (x - (a + c) / 2); };
  return {
    text: S(a, c) + ' = ' + u + (kind === 'join' ? '、' + S(c, b) + ' = ' + w : '') + ' のとき、次の 定積分の 値を 求めよ。', expr: S(lo, hi), form: '□', answers: [N(val)], keys: [],
    num: [nint(f, lo, hi)], hint: '∫_{a}^{c} + ∫_{c}^{b} = ∫_{a}^{b}、∫_{a}^{a} = 0、∫_{b}^{a} = -∫_{a}^{b}',
    explain: kind === 'join' ? ['区間を つなぐと ' + S(a, c) + ' + ' + S(c, b) + ' = ' + S(a, b), S(a, b) + ' = ' + u + ' + ' + pm(Q(w)) + ' = ' + val] : kind === 'swap' ? ['上端と 下端を 入れかえると、定積分の 符号が 変わる', S(c, a) + ' = -' + S(a, c) + ' = ' + (u < 0 ? '-(' + u + ') = ' : '') + val] : ['上端と 下端が 同じ 定積分は 0', S(same, same) + ' = 0'],
    mistakes: U.mistakes([N(val)], kind === 'join' ? [m1(u, 'prop-join', '積分する 区間の 左はしから 右はしまで、全部 入れたか 見直そう'), m1(u - w, 'prop-sub', '定積分の 値どうしを、足すのか 引くのか 見直そう')] : kind === 'swap' ? [m1(u, 'prop-swap', '上端と 下端が 入れかわった ときの 符号を 見直そう')] : [m1(u, 'prop-zero', 'きかれた 定積分の、上端と 下端の 数を 見直そう'), m1(-u, 'prop-zero', 'きかれた 定積分の、上端と 下端の 数を 見直そう')])
  };
}
types['s-ddx'] = {
  name: '定積分と 微分法', level: 1,
  gen: function (R) {
    const c = pickUntil(function () { return [R.pick([1, 3, 2, -1]), R.pick([-4, -2, 2, 3, 5]), R.int(-5, 5).toString() === '0' ? 1 : R.int(-5, 5)]; }, function (c) { return !isPastInt(Pl(c)); }   /* 昨年度の 関数は 出さない */, [1, 3, 4]), a = R.int(-1, 2), p = Pl(c), F = pform(p);
    const target = function (x) { return nder(function (u) { return nint(function (t) { return pev(p, t); }, a, u); }, x); };
    const w = pans(F.lay, padd(p, [Q(-pev(p, a))]));
    return {
      text: 'つぎの 関数を x で 微分せよ。', expr: '∫_{' + a + '}^{x} (' + pstr(p, 't') + ') dt', form: F.form, answers: F.answers, keys: ['+'],
      verify: function (vals, raws) { return sameFn(pread(F.lay, vals, raws), target); }, accept: polyAccept(F.lay, target),
      hint: '{d/dx}∫_{a}^{x} f(t) dt = f(x)',
      explain: ['{d/dx}∫_{a}^{x} f(t) dt = f(x)', 't を x に かえて ' + pstr(p)],
      mistakes: U.mistakes(F.answers, [w && { answers: w, tag: 'ddx-lower', msg: '下端の a を 代入して 引く 必要は ない。t を x に かえるだけ' }])
    };
  }
};
/* 放物線と x 軸の 面積 */
types['s-area'] = {
  name: '放物線と x 軸の間の 面積', level: 2,
  gen: function (R, opt) {
    if (!paper(opt)) return areaOne(R);
    const kind = R.pick(['roots', 'roots', 'lines']);
    let p, a, b, txt;
    if (kind === 'roots') {
      const v = pickUntil(function () { const r1 = R.int(-3, 2), r2 = r1 + R.int(1, 4), k = R.pick([1, -1, -1, 2, -2]); return [k, r1, r2]; }, function (v) { return !isPastArea(Pl([v[0], -v[0] * (v[1] + v[2]), v[0] * v[1] * v[2]])); }, [-1, 0, 3]);
      p = Pl([v[0], -v[0] * (v[1] + v[2]), v[0] * v[1] * v[2]]); a = v[1]; b = v[2]; txt = '放物線 y = ' + pstr(p) + ' と x 軸で 囲まれた 部分の 面積 S を 求めよ。';
    } else {
      const v = pickUntil(function () { return [R.pick([1, 3]), R.int(-2, 2), R.int(1, 4), R.int(-2, 1), R.int(1, 3)]; }, function (v) { return !isPastArea(Pl(v.slice(0, 3))) && v[2] > 0; }, [1, 0, 2, 0, 2]);
      p = Pl([v[0], v[1], v[2]]); a = v[3]; b = v[3] + v[4];
      if (Math.min(pev(p, a), pev(p, b), pev(p, -v[1] / (2 * v[0]))) <= 0) p = Pl([v[0], 0, 3]);
      txt = '放物線 y = ' + pstr(p) + ' と x 軸、2直線 x = ' + a + '、x = ' + b + ' で 囲まれた 部分の 面積 S を 求めよ。';
    }
    const I = pint(p), raw = qa(pevq(I, b), qneg(pevq(I, a))), below = qv(raw) < 0, S = below ? qneg(raw) : raw, ans = qs(S), fn = function (x) { return pev(p, x); };
    const yr = yrange([fn], a - 0.8, b + 0.8);
    return {
      text: txt, fig: graph({ x: [Math.min(a - 1, -0.6), Math.max(b + 1, 0.6)], y: yr, fns: [{ p: p }], shade: { f: { p: p }, a: a, b: b }, xt: [a, b], vx: kind === 'lines' ? [a, b] : [] }),
      form: 'S = □', answers: [ans], keys: ['分数'], num: [nabs(fn, a, b)], hint: below ? 'x 軸より 下に ある 部分は S = -∫_{a}^{b} f(x) dx' : 'S = ∫_{a}^{b} f(x) dx',
      explain: [(below ? 'S = -∫_{' + a + '}^{' + b + '} (' : 'S = ∫_{' + a + '}^{' + b + '} (') + pstr(p) + ') dx', '= ' + (below ? '-' : '') + '[' + pstr(I) + ']_{' + a + '}^{' + b + '} = ' + mk(S)],
      mistakes: U.mistakes([ans], [below ? { answers: [qs(raw)], tag: 'area-sign', msg: '面積は 正。x 軸より 下の 部分は - を つける' } : null])
    };
  }
};
/* 1手: 因数分解した 式から、積分する 区間(x 軸との 交点の x 座標)を 読む */
function areaOne(R) {
  const v = pickUntil(function () { const p = R.int(-5, 4); return [R.pick([1, -1, 2, -2]), p, p + R.int(1, 6)]; }, function (v) { return v[2] <= 5 && !isPastInt(Pl([v[0], -v[0] * (v[1] + v[2]), v[0] * v[1] * v[2]])); }, [1, -2, 4]);
  const p = v[1], q = v[2], g = Pl([v[0], -v[0] * (p + q), v[0] * p * q]), ans = [N(p), N(q)], zero = function (r) { return (r ? pstr(Pl([1, -r])) : 'x') + ' = 0'; };
  return {
    text: '次の 放物線と x 軸で 囲まれた 部分の 面積を、定積分で 求める。積分する 区間の 下端と 上端を 答えよ。', expr: 'y = ' + facK(v[0], p, q), form: '下端 □、上端 □', answers: ans, keys: [],
    verify: function (x) { return x[0] < x[1] && close(pev(g, x[0]), 0) && close(pev(g, x[1]), 0); },   /* 展開した 式に 代入して 0 に なるか */
    hint: '放物線と x 軸の 交点では y = 0',
    explain: ['y = 0 と すると ' + zero(p) + ' または ' + zero(q), '交点の x 座標は ' + p + ' と ' + q + '。小さい ほうが 下端、大きい ほうが 上端'],
    mistakes: U.mistakes(ans, [{ answers: [N(q), N(p)], tag: 'area-ends', msg: '下端と 上端を 書く 順番を 見直そう' }, p + q !== 0 && { answers: [N(-q), N(-p)], tag: 'ext-sign', msg: SAYZ.sign, unordered: [[0, 1]] }])
  };
}
types['s-area2'] = {
  name: '2つの 部分の 面積の 和', level: 2,
  gen: function (R, opt) {
    if (!paper(opt)) return area2One(R);
    const v = pickUntil(function () { return [R.pick([1, -1]), R.int(1, 4), R.pick([-1, -2, 1, 2])]; }, function (v) { return !isPastArea(Pl([v[0], -v[0] * v[1], 0])) && key(v) !== '1,4,1'; }, [1, 2, 1]);
    /* y = k x(x - r) と x 軸、直線 x = r + e(e > 0)または x = e(e < 0) */
    const k = v[0], r = v[1], e = v[2], p = Pl([k, -k * r, 0]), lo = e < 0 ? e : 0, hi = e < 0 ? r : r + e, cut = e < 0 ? 0 : r;
    const I = pint(p), Fv = function (x) { return pevq(I, x); }, s1 = qa(Fv(cut), qneg(Fv(lo))), s2 = qa(Fv(hi), qneg(Fv(cut)));
    const S = qa(Q(Math.abs(s1.n), s1.d), Q(Math.abs(s2.n), s2.d)), ans = qs(S), raw = qa(s1, s2), fn = function (x) { return pev(p, x); };
    return {
      text: '放物線 y = ' + pstr(p) + ' と x 軸、および 直線 x = ' + (e < 0 ? e : r + e) + ' で 囲まれた 2つの 部分の 面積の 和 S を 求めよ。',
      fig: graph({ x: [lo - 1, hi + 1], y: yrange([fn], lo - 0.5, hi + 0.5), fns: [{ p: p }], shade: { f: { p: p }, a: lo, b: hi }, xt: [lo, cut, hi].filter(function (x) { return x; }), vx: [e < 0 ? e : r + e] }),
      form: 'S = □', answers: [ans], keys: ['分数'], num: [nabs(fn, lo, hi)], hint: 'x 軸の 上と 下で 区間を 分けて、下の 部分には - を つける',
      explain: ['S = ' + (qv(s1) < 0 ? '-' : '') + '∫_{' + lo + '}^{' + cut + '} (' + pstr(p) + ') dx ' + (qv(s2) < 0 ? '-' : '+') + ' ∫_{' + cut + '}^{' + hi + '} (' + pstr(p) + ') dx', '= ' + mk(Q(Math.abs(s1.n), s1.d)) + ' + ' + mk(Q(Math.abs(s2.n), s2.d)) + ' = ' + mk(S)],
      mistakes: U.mistakes([ans], [{ answers: [qs(raw)], tag: 'area-split', msg: 'x 軸の 下の 部分を そのまま 積分すると 負に なる。区間を 分けよう' }, { answers: [qs(qv(raw) < 0 ? qneg(raw) : raw)], tag: 'area-split', msg: 'x 軸の 下の 部分を そのまま 積分すると 負に なる。区間を 分けよう' }])
    };
  }
};
/* 1手: 2つの 区間の 定積分の 値(片方は 負)から、面積の 和を 求める */
function area2One(R) {
  const v = pickUntil(function () { const a = R.int(-3, 1), c = a + R.int(1, 3), up = R.chance(0.5) ? 1 : -1; return [a, c, c + R.int(1, 3), up * R.int(2, 15), -up * R.int(2, 15)]; }, function (v) { return v[3] + v[4] !== 0 && !isPastVal(v[0], v[1], v[3]) && !isPastVal(v[1], v[2], v[4]); }, [0, 2, 3, -4, 7]);
  const a = v[0], c = v[1], b = v[2], s1 = v[3], s2 = v[4], S = Math.abs(s1) + Math.abs(s2), raw = s1 + s2, I = function (l, r) { return '∫_{' + l + '}^{' + r + '} f(x) dx'; }, neg = s1 < 0 ? [a, c, s1] : [c, b, s2];
  /* 検算: 見せた 値に なる 曲線(区間ごとの 放物線)を 作り、|f(x)| を 数値積分する */
  const arch = function (l, r, s, x) { return 6 * s / Math.pow(r - l, 3) * (x - l) * (r - x); };
  return {
    text: '曲線 y = f(x) と x 軸で 囲まれた 部分が、x 軸の 上側と 下側に 1つずつ ある。' + I(a, c) + ' = ' + s1 + '、' + I(c, b) + ' = ' + s2 + ' のとき、2つの 部分の 面積の 和 S を 求めよ。', form: 'S = □', answers: [N(S)], keys: [],
    num: [nabs(function (x) { return arch(a, c, s1, x); }, a, c) + nabs(function (x) { return arch(c, b, s2, x); }, c, b)], hint: '面積は いつも 正の 数。x 軸の 下側の 部分は、定積分の 値の 符号を 変える',
    explain: [I(neg[0], neg[1]) + ' = ' + neg[2] + ' だから、この 部分は x 軸の 下側に あり、面積は ' + (-neg[2]), 'S = ' + Math.abs(s1) + ' + ' + Math.abs(s2) + ' = ' + S],
    mistakes: U.mistakes([N(S)], [m1(raw, 'area-split', 'x 軸の 下側の 部分の、定積分の 値と 面積の ちがいを 見直そう'), raw < 0 ? m1(-raw, 'area-sub', '上側と 下側の 面積を、足すのか 引くのか 見直そう') : null])
  };
}

/* ==================== 魔王の城(授業で扱い、昨年度の考査に なかった型) ==================== */
/* 昨年度に 出た 放物線と 直線の 組か(上下が 逆でも)。直線 y = 0 は x 軸なので、x 軸との 面積の 表も 見る */
function isPastPair(p, q) { const a = pkey(p), b = pkey(q); return NG_LINE.indexOf(a + '|' + b) >= 0 || NG_LINE.indexOf(b + '|' + a) >= 0 || (deg(q) < 0 && isPastArea(p)) || (deg(p) < 0 && isPastArea(q)); }
/* 放物線と 直線(または 放物線)で 囲まれた 部分: 交点 α < β、上 - 下 = k(β - x)(x - α) */
function curvesPick(R, opt) {
  return pickUntil(function () {
    const al = R.int(-3, 1), be = al + R.int(2, opt && opt.big ? 6 : 4), k = R.pick(opt && opt.line ? [1] : [1, 1, 2]), m = R.int(-2, 2), n = R.int(-2, 4), par = !(opt && opt.line) && R.chance(0.35);
    return [al, be, k, m, n, par ? 1 : 0];
  }, function (v) {
    const D = curvesData(v); return !isPastPair(D.top, D.bot);
  }, [-1, 2, 1, 1, 1, 0]);
}
function curvesData(v) {
  const al = v[0], be = v[1], k = v[2], m = v[3], n = v[4], par = v[5];
  const diff = pscale(pmul(Pl([-1, be]), Pl([1, -al])), k);                 // 上 - 下 = k(β - x)(x - α)
  const bot = par ? Pl([1, m, n]) : Pl([m, n]), top = padd(bot, diff);       // 直線(または 上に開く 放物線)が 下
  const I = pint(diff), S = qa(pevq(I, be), qneg(pevq(I, al)));
  return { al: al, be: be, k: k, top: top, bot: bot, diff: diff, I: I, S: S, par: par };
}
function curvesFig(D) {
  const ft = function (x) { return pev(D.top, x); }, fb = function (x) { return pev(D.bot, x); }, lo = Math.min(D.al - 1.2, -0.6), hi = Math.max(D.be + 1.2, 0.6);
  return graph({ x: [lo, hi], y: yrange([ft, fb], D.al - 0.6, D.be + 0.6), fns: [{ p: D.top }, { p: D.bot, color: 'acc2' }], shade: { f: { p: D.top }, g: { p: D.bot }, a: D.al, b: D.be }, xt: [D.al, D.be] });
}
function curvesText(D) { return (deg(D.top) === 2 ? '放物線 y = ' : '直線 y = ') + pstr(D.top) + ' と ' + (D.par ? '放物線 y = ' : '直線 y = ') + pstr(D.bot); }
types['c-curves'] = {
  name: '2つの グラフで 囲まれた 部分の 面積', level: 4,
  gen: function (R) {
    const D = curvesData(curvesPick(R)), ans = qs(D.S), ft = function (x) { return pev(D.top, x) - pev(D.bot, x); };
    return {
      text: curvesText(D) + ' で 囲まれた 部分の 面積 S を 求めよ。', fig: curvesFig(D), form: 'S = □', answers: [ans], keys: ['分数'],
      num: [nabs(ft, D.al, D.be)], hint: '交点の x 座標を 求め、S = ∫(上の式 - 下の式) dx',
      explain: ['交点の x 座標は ' + D.al + '、' + D.be, 'S = ∫_{' + D.al + '}^{' + D.be + '} (' + pstr(D.diff) + ') dx = ' + mk(D.S)],
      mistakes: U.mistakes([ans], [{ answers: [qs(qneg(D.S))], tag: 'area-order', msg: '上の式 - 下の式 を 積分する' }])
    };
  }
};
types['c-box'] = {
  name: '箱の 容積の 最大(例題8)', level: 4,
  gen: function (R) {
    const L = 6 * R.int(1, 5), x = L / 6, V = x * (L - 2 * x) * (L - 2 * x), ans = [N(x), N(V)];
    return {
      text: '1辺が ' + L + ' cm の 正方形の 厚紙の 四すみから、同じ 大きさの 正方形を 切り取り、ふたの ない 箱を 作る。切り取る 正方形の 1辺を x cm と するとき、容積 V の 最大値と そのときの x を 求めよ。',
      form: 'x = □ のとき 最大値 □', answers: ans, keys: [],
      verify: function (v) { const f = function (t) { return t * (L - 2 * t) * (L - 2 * t); }; let best = 0, bx = 0; for (let i = 1; i < 6000; i++) { const t = (L / 2) * i / 6000, y = f(t); if (y > best) { best = y; bx = t; } } return Math.abs(bx - v[0]) < 0.01 && close(f(v[0]), v[1]) && close(best, v[1]); },
      hint: 'V = x(' + L + ' - 2x)^2(0 < x < ' + L / 2 + ')を 微分して 増減表',
      explain: ['V = x(' + L + ' - 2x)^2、V\' = 12x^2 - ' + 8 * L + 'x + ' + L * L + ' = 12(x - ' + x + ')(x - ' + L / 2 + ')', '0 < x < ' + L / 2 + ' で、x = ' + x + ' のとき 最大値 ' + V],
      mistakes: U.mistakes(ans, [{ answers: [N(L / 2), '0'], tag: 'box-range', msg: 'x の 範囲(0 < x < ' + L / 2 + ')を 考えよう' }])
    };
  }
};
const RECT = [[3, 1, '4', '2'], [12, 2, '32', '16'], [27, 3, '108', '54'], [9, null, '12√3', '6√3'], [48, 4, '256', '128']];
types['c-rect'] = {
  name: '放物線に 内接する 長方形の 面積の 最大(節末10)', level: 4,
  gen: function (R) {
    const r = R.pick(RECT), K = r[0], t = r[1] === null ? '√3' : N(r[1]), ans = [t, r[2]], half = Math.sqrt(K);
    return {
      text: '放物線 y = ' + K + ' - x^2 と x 軸で 囲まれた 部分に、辺 BC が x 軸上に ある 長方形 ABCD を 内接させる。点 C の x 座標を t(0 < t < ' + mk(K === 3 ? '√3' : K === 12 ? '2√3' : K === 27 ? '3√3' : K === 48 ? '4√3' : '3') + ')とするとき、面積 S の 最大値と そのときの t を 求めよ。',
      form: 't = □ のとき 最大値 □', answers: ans, keys: ['√'],
      verify: function (v) { const f = function (x) { return 2 * x * (K - x * x); }; let best = 0, bx = 0; for (let i = 1; i < 8000; i++) { const x = half * i / 8000, y = f(x); if (y > best) { best = y; bx = x; } } return Math.abs(bx - v[0]) < 0.01 && close(f(v[0]), v[1]) && close(best, v[1]); },
      hint: 'S = 2t(' + K + ' - t^2)を t で 微分して 増減表',
      explain: ['S = 2t(' + K + ' - t^2) = -2t^3 + ' + 2 * K + 't、S\' = -6t^2 + ' + 2 * K, 'S\' = 0 より t = ' + mk(t) + '、このとき 最大値 ' + mk(r[2])],
      mistakes: U.mistakes(ans, [{ answers: [t, r[3]], tag: 'rect-double', msg: '横の 長さは 2t。S = 2t(' + K + ' - t^2)' }])
    };
  }
};
types['c-ineq'] = {
  name: '不等式の 証明の 手順(例題10)', level: 4,
  gen: function (R) {
    const p = R.int(1, 4), a = 2 * p * p * p, b = 3 * p * p;
    return {
      text: 'x ≧ 0 のとき、不等式 x^3 + ' + a + ' ≧ ' + b + 'x を 証明する。手順を 正しい順に 並べよ。',
      order: ['f(x) = x^3 + ' + a + ' - ' + b + 'x とおく', "f'(x) = 3(x + " + p + ')(x - ' + p + ') を 求める', 'x ≧ 0 での 増減表を かく', '最小値 f(' + p + ') = 0 だから f(x) ≧ 0', '等号は x = ' + p + ' のとき'],
      verify: function () { const f = function (x) { return x * x * x + a - b * x; }; for (let i = 0; i <= 4000; i++) if (f(10 * i / 4000) < -1e-9) return false; return close(f(p), 0); },
      hint: '(左辺) - (右辺) を f(x) とおき、その 最小値が 0 以上を 示す',
      explain: ['(左辺) - (右辺) = f(x) とおき、増減表で 最小値を 調べる', 'x ≧ 0 で 最小値 f(' + p + ') = 0 だから f(x) ≧ 0'],
      mistakes: [{ order: [1, 0, 2, 3, 4], tag: 'ineq-start', msg: 'まず 左辺 - 右辺 を f(x) と おく' }, { order: [0, 1, 3, 2, 4], tag: 'ineq-table', msg: '最小値は 増減表を かいてから わかる' }]
    };
  }
};
types['c-dint'] = {
  name: '定積分で 表された 関数(例題14)', level: 4,
  gen: function (R) {
    const r1 = R.int(-3, 2), r2 = r1 + R.int(1, 4), b = -(r1 + r2), c = r1 * r2, g = Pl([1, b, c]), f = pder(g), F = pform(f), n = F.answers.length;
    const ans = F.answers.concat([N(r1), N(r2)]);
    return {
      text: '等式 ∫_{a}^{x} f(t) dt = ' + pstr(g) + ' を 満たす 関数 f(x) と 定数 a の 値を 求めよ。', form: 'f(x) = ' + F.form + '\na = □, □', answers: ans, unordered: [[n, n + 1]], keys: ['+'],
      verify: function (vals, raws) { const co = pread(F.lay, vals, raws), fx = function (x) { let s = 0; Object.keys(co).forEach(function (k) { s += co[k] * Math.pow(x, +k); }); return s; };
        return sameFn(co, function (x) { return nder(function (t) { return pev(g, t); }, x); }) && [vals[n], vals[n + 1]].every(function (a) { return close(pev(g, a), 0) && close(nint(fx, a, 1.5), pev(g, 1.5)); }) && vals[n] !== vals[n + 1]; },
      accept: function (vals, raws) { return sameFn(pread(F.lay, vals, raws), function (x) { return pev(f, x); }) && [vals[n], vals[n + 1]].every(function (a) { return close(pev(g, a), 0); }) && vals[n] !== vals[n + 1]; },
      partialMsg: 'a は 2つ ある', hint: '両辺を x で 微分すると f(x)、x = a を 代入すると 左辺は 0',
      explain: ['両辺を x で 微分して f(x) = ' + pstr(f), 'x = a を 代入して 0 = ' + pstr(g, 'a') + '、a = ' + r1 + '、' + r2],
      mistakes: U.mistakes(ans, [{ answers: F.answers.concat([N(-r1), N(-r2)]), tag: 'dint-a', msg: 'a は ' + pstr(g, 'a') + ' = 0 の 解', unordered: [[n, n + 1]] }], [[n, n + 1]])
    };
  }
};
types['c-cubic'] = {
  name: '3次関数の グラフと x 軸で 囲まれた 部分(研究)', level: 4,
  gen: function (R) {
    const a = R.int(-2, 0), b = a + R.int(1, 2), c = b + R.int(1, 2), k = R.pick([1, -1]), p = pscale(pmul(pmul(Pl([1, -a]), Pl([1, -b])), Pl([1, -c])), k), I = pint(p);
    const s1 = qa(pevq(I, b), qneg(pevq(I, a))), s2 = qa(pevq(I, c), qneg(pevq(I, b))), S = qa(Q(Math.abs(s1.n), s1.d), Q(Math.abs(s2.n), s2.d)), ans = qs(S), fn = function (x) { return pev(p, x); };
    return {
      text: '曲線 y = ' + pstr(p) + ' と x 軸で 囲まれた 2つの 部分の 面積の 和 S を 求めよ。',
      fig: graph({ x: [Math.min(a - 0.8, -0.6), c + 0.8], y: yrange([fn], a, c), fns: [{ p: p }], shade: { f: { p: p }, a: a, b: c }, xt: [a, b, c] }),
      form: 'S = □', answers: [ans], keys: ['分数'], num: [nabs(fn, a, c)], hint: 'x 軸との 交点で 区間を 分け、下の 部分には - を つける',
      explain: ['x 軸との 交点は x = ' + a + '、' + b + '、' + c, 'S = ' + mk(Q(Math.abs(s1.n), s1.d)) + ' + ' + mk(Q(Math.abs(s2.n), s2.d)) + ' = ' + mk(S)],
      mistakes: U.mistakes([ans], [{ answers: [qs(qa(s1, s2))], tag: 'area-split', msg: 'x 軸の 下の 部分を そのまま 積分すると 負に なる。区間を 分けよう' }])
    };
  }
};

/* ==================== 魔王 第2形態(昨年度の 大問9型:放物線と 直線で 囲まれた 部分の面積) ==================== */
function w9Data(R) {
  /* 上に 凸の 放物線 y = -x^2 + bx + c と 直線(大問9と 同じ 形) */
  const v = pickUntil(function () { return [R.int(-3, 0), R.int(2, 4), R.int(-2, 2), R.int(-4, 2)]; }, function (v) {
    const al = v[0], be = v[0] + v[1] + 1, m = v[2], n = v[3], top = padd(Pl([m, n]), pmul(Pl([-1, be]), Pl([1, -al])));
    return !isPastPair(top, Pl([m, n])) && Math.abs(qv(top[0])) <= 12;
  }, [-2, 4, 1, -1]);
  const al = v[0], be = v[0] + v[1] + 1, m = v[2], n = v[3], line = Pl([m, n]), diff = pmul(Pl([-1, be]), Pl([1, -al])), top = padd(line, diff), I = pint(diff);
  return { al: al, be: be, line: line, top: top, diff: diff, I: I, S: qa(pevq(I, be), qneg(pevq(I, al))), Fb: pevq(I, be), Fa: pevq(I, al) };
}
function w9Text(D) { return '放物線 y = ' + pstr(D.top) + ' と 直線 y = ' + pstr(D.line) + ' で 囲まれた 部分の 面積 S'; }
function w9Fig(D) { return curvesFig({ al: D.al, be: D.be, top: D.top, bot: D.line }); }
types['w9-order'] = {
  name: '面積を 求める 手順の 並べ替え(大問9)', level: 4,
  gen: function (R) {
    const D = w9Data(R);
    return {
      text: w9Text(D) + ' を 求める。手順を 正しい順に 並べよ。',
      order: ['2つの 式を 等しいと おいて 交点の x 座標を 求める', '交点の 間で どちらが 上に あるかを 調べる', 'S = ∫(上の式 - 下の式) dx の 式を 立てる', '不定積分を 求め、上端と 下端の 値を 代入して 計算する'],
      verify: function () { return close(nder(function (x) { return 0; }, 0), 0) && pev(D.top, (D.al + D.be) / 2) > pev(D.line, (D.al + D.be) / 2); },
      hint: '積分する 区間(交点)が わからないと、式が 立たない',
      explain: ['交点 → 上下の 関係 → S の 式 → 計算 の 順', '交点の x 座標は ' + D.al + '、' + D.be],
      mistakes: [{ order: [2, 0, 1, 3], tag: 'w9-order', msg: '積分する 区間(交点)を 先に 求める' }, { order: [0, 2, 1, 3], tag: 'w9-updown', msg: 'S の 式を 立てる 前に どちらが 上かを 調べる' }]
    };
  }
};
types['w9-set'] = {
  name: '交点と 積分する 式(大問9)', level: 4,
  gen: function (R) {
    const D = w9Data(R), F = pform(D.diff), ans = [N(D.al), N(D.be)].concat(F.answers);
    const target = function (x) { return pev(D.top, x) - pev(D.line, x); };
    const accept = function (vals, raws) { const xs = [vals[0], vals[1]].sort(function (a, b) { return a - b; }); return xs[0] === D.al && xs[1] === D.be && sameFn(pread(F.lay, vals, raws, 2), target); };
    const w = pans(F.lay, pscale(D.diff, -1));
    return {
      text: w9Text(D) + ' を 求める。交点の x 座標と、積分する 式を 答えよ。', fig: w9Fig(D),
      form: '交点 x = □, □\nS = ∫(' + F.form + ') dx', answers: ans, unordered: [[0, 1]], keys: ['+'],
      verify: function (vals, raws) { return accept(vals, raws) && [vals[0], vals[1]].every(function (x) { return close(pev(D.top, x), pev(D.line, x)); }); }, accept: accept,
      partialMsg: '交点は 2つ', hint: '(放物線の 式) = (直線の 式) を 解く。上の式 - 下の式 を 積分する',
      explain: [pstr(D.top) + ' = ' + pstr(D.line) + ' を 解くと x = ' + D.al + '、' + D.be, 'S = ∫_{' + D.al + '}^{' + D.be + '} (' + pstr(D.diff) + ') dx'],
      mistakes: U.mistakes(ans, [w && { answers: [N(D.al), N(D.be)].concat(w), tag: 'area-order', msg: '上に ある 放物線の 式から 直線の 式を 引く', unordered: [[0, 1]] }], [[0, 1]])
    };
  }
};
types['w9-calc'] = {
  name: '放物線と 直線で 囲まれた 部分の 面積(大問9)', level: 4,
  gen: function (R) {
    const D = w9Data(R), ans = qs(D.S);
    return {
      text: w9Text(D) + ' を 求めよ。', fig: w9Fig(D), form: 'S = □', answers: [ans], keys: ['分数'],
      num: [nabs(function (x) { return pev(D.top, x) - pev(D.line, x); }, D.al, D.be)], hint: '交点の x 座標を 求め、S = ∫(上の式 - 下の式) dx',
      explain: ['S = ∫_{' + D.al + '}^{' + D.be + '} (' + pstr(D.diff) + ') dx', '= [' + pstr(D.I) + ']_{' + D.al + '}^{' + D.be + '} = ' + pm(D.Fb) + ' - ' + pm(D.Fa) + ' = ' + mk(D.S)],
      mistakes: U.mistakes([ans], [{ answers: [qs(qneg(D.S))], tag: 'area-order', msg: '上の式 - 下の式 を 積分する' }, { answers: [qs(D.Fb)], tag: 'def-lower', msg: '下端の 値を 引くのを 忘れて いないかな' }])
    };
  }
};

/* ==================== 隠しダンジョン(授業で扱っていない 発展) ==================== */
types['hx-sixth'] = {
  name: '[発展] 1/6 の 公式で 面積', level: 5,
  gen: function (R) {
    const D = curvesData(curvesPick(R, { big: true, line: true })), ans = qs(D.S), w = D.be - D.al;
    return {
      text: '[発展] ' + curvesText(D) + ' で 囲まれた 部分の 面積 S を、∫_{α}^{β} (x - α)(x - β) dx = -{1/6}(β - α)^3 を 使って 求めよ。', fig: curvesFig(D),
      form: 'S = □', answers: [ans], keys: ['分数'], num: [nabs(function (x) { return pev(D.top, x) - pev(D.bot, x); }, D.al, D.be)],
      hint: '交点を α、β と すると S = {1/6}(β - α)^3(x^2 の 係数が 1 のとき)',
      explain: ['交点は x = ' + D.al + '、' + D.be, 'S = {1/6}(' + D.be + ' - ' + pm(Q(D.al)) + ')^3 = {1/6} × ' + w * w * w + ' = ' + mk(D.S)],
      mistakes: U.mistakes([ans], [{ answers: [qs(Q(w * w * w, 3))], tag: 'sixth-coef', msg: '{1/6}(β - α)^3。3 で わるのでは ない' }])
    };
  }
};
types['hx-param'] = {
  name: '[発展] 文字定数を ふくむ 3次方程式の 実数解の 個数', level: 5,
  gen: function (R) {
    const p = R.int(1, 3), e = 2 * p * p * p, three = R.chance(0.5), want = three ? 3 : 1;
    return {
      text: '[発展] 3次方程式 x^3 - ' + 3 * p * p + 'x - a = 0 が ' + (three ? '異なる 3個の' : 'ただ 1個の') + ' 実数解を もつ ように、定数 a の 値の 範囲を 求めよ。',
      sol: { kind: three ? 'between' : 'outside', a: N(-e), b: N(e) }, solVar: 'a', keys: [],
      inside: function (a) { const f = function (x) { return x * x * x - 3 * p * p * x - a; }; let n = 0; for (let x = -12; x < 12; x += 0.002) if (f(x) * f(x + 0.002) < 0) n++; [-p, p].forEach(function (x) { if (Math.abs(f(x)) < 1e-9) n++; }); return n === want; },   /* 接する(重解)ときも 1つと 数える */
      hint: 'y = x^3 - ' + 3 * p * p + 'x の グラフと 直線 y = a の 共有点が ' + want + '個',
      explain: ['y = x^3 - ' + 3 * p * p + 'x は x = -' + p + ' で 極大値 ' + e + '、x = ' + p + ' で 極小値 -' + e, three ? '直線 y = a と 3点で 交わるのは -' + e + ' < a < ' + e : '直線 y = a と 1点で 交わるのは a < -' + e + '、' + e + ' < a'],
      mistakes: three ? [{ sol: { kind: 'between', eq: true, a: N(-e), b: N(e) }, tag: 'param-eq', msg: 'a = ±' + e + ' のときは 接するので 2個' }, { sol: { kind: 'outside', a: N(-e), b: N(e) }, tag: 'param-inout', msg: '極大値と 極小値の 間に ある 直線が 3点で 交わる' }]
        : [{ sol: { kind: 'outside', eq: true, a: N(-e), b: N(e) }, tag: 'param-eq', msg: 'a = ±' + e + ' のときは 接するので 2個' }, { sol: { kind: 'between', a: N(-e), b: N(e) }, tag: 'param-inout', msg: '極大値と 極小値の 間では 3点で 交わる' }]
    };
  }
};
types['hx-slope'] = {
  name: '[発展] 傾きが m の 接線', level: 5,
  gen: function (R) {
    const b = R.int(-4, 4), c = R.int(-3, 4), t = R.pick([-2, -1, 1, 2, 3]), p = Pl([1, b, c]), m = 2 * t + b, n = pev(p, t) - m * t;
    const L = [Q(n), Q(m)], F = pform(L), target = function (x) { return m * x + pev(p, t) - m * t; };
    return {
      text: '[発展] 放物線 y = ' + pstr(p) + ' の 接線で、傾きが ' + m + ' の ものを 求めよ。', form: 'y = ' + F.form, answers: F.answers, keys: ['+'],
      verify: function (vals, raws) { const co = pread(F.lay, vals, raws); return sameFn(co, target) && close(nder(function (x) { return pev(p, x); }, t), co[1] || 0); }, accept: polyAccept(F.lay, target),
      hint: 'f(x) = ' + pstr(p) + " と すると、接点の x 座標を a として f'(a) = " + m,
      explain: ['f(x) = ' + pstr(p) + ' と すると', "f'(a) = " + pstr(Pl([2, b]), 'a') + ' = ' + m + ' より a = ' + t + '、接点 (' + t + ', ' + pev(p, t) + ')', 'y = ' + pstr(L)],
      mistakes: U.mistakes(F.answers, [pans(F.lay, [Q(pev(p, t)), Q(m)]) && { answers: pans(F.lay, [Q(pev(p, t)), Q(m)]), tag: 'tan-sign', msg: 'y - f(a) = m(x - a) に 代入しよう' }])
    };
  }
};
types['hx-abs'] = {
  name: '[発展] 絶対値を ふくむ 定積分', level: 5,
  gen: function (R) {
    const d = R.int(1, 3), a = 0, b = d + R.int(1, 3), v = Q((d - a) * (d - a) + (b - d) * (b - d), 2), ans = qs(v);
    return {
      text: '[発展] つぎの 定積分を 求めよ。', expr: '∫_{' + a + '}^{' + b + '} |x - ' + d + '| dx', form: '□', answers: [ans], keys: ['分数'],
      num: [nabs(function (x) { return x - d; }, a, b)], hint: 'x = ' + d + ' で 区間を 分けて、絶対値を はずす',
      explain: ['= ∫_{' + a + '}^{' + d + '} (' + d + ' - x) dx + ∫_{' + d + '}^{' + b + '} (x - ' + d + ') dx', '= ' + mk(Q(d * d, 2)) + ' + ' + mk(Q((b - d) * (b - d), 2)) + ' = ' + mk(v)],
      mistakes: U.mistakes([ans], [{ answers: [qs(Q((b - d) * (b - d) - d * d, 2))], tag: 'abs-split', msg: '絶対値は 区間を 分けて はずす' }])
    };
  }
};
types['hx-tanarea'] = {
  name: '[発展] 放物線と 2本の 接線で 囲まれた 部分', level: 5,
  gen: function (R) {
    const p = R.int(-3, 0), q = p + R.int(2, 4), v = Q((q - p) * (q - p) * (q - p), 12), ans = qs(v), mid = (p + q) / 2;
    const t1 = function (x) { return 2 * p * x - p * p; }, t2 = function (x) { return 2 * q * x - q * q; };
    return {
      text: '[発展] 放物線 y = x^2 上の 2点 (' + p + ', ' + p * p + ')、(' + q + ', ' + q * q + ') に おける 接線と、放物線で 囲まれた 部分の 面積 S を 求めよ。', form: 'S = □', answers: [ans], keys: ['分数'],
      num: [nint(function (x) { return x * x - t1(x); }, p, mid) + nint(function (x) { return x * x - t2(x); }, mid, q)], hint: '2本の 接線の 交点の x 座標は ' + mk(Q(p + q, 2)) + '。そこで 区間を 分ける',
      explain: ['接線は y = ' + pstr(Pl([2 * p, -p * p])) + '、y = ' + pstr(Pl([2 * q, -q * q])) + '、交点の x 座標は ' + mk(Q(p + q, 2)), 'S = ∫(x - ' + pm(Q(p)) + ')^2 dx + ∫(x - ' + pm(Q(q)) + ')^2 dx = ' + mk(v)],
      mistakes: U.mistakes([ans], [{ answers: [qs(Q((q - p) * (q - p) * (q - p), 6))], tag: 'sixth-misuse', msg: '1/6 の 公式は 放物線と 直線 1本の とき。ここでは 区間を 分ける' }])
    };
  }
};
types['hx-cubictan'] = {
  name: '[発展] 3次関数と 接線で 囲まれた 部分', level: 5,
  gen: function (R) {
    const t = R.pick([1, 2, -1]), b = R.pick([0, -3, 3]), p = Pl([1, 0, b, 0]), m = 3 * t * t + b, L = function (x) { return m * (x - t) + pev(p, t); }, s = -2 * t;
    const v = Q(27 * Math.pow(t, 4), 4), ans = qs(v);
    return {
      text: '[発展] 曲線 y = ' + pstr(p) + ' 上の 点 (' + t + ', ' + pev(p, t) + ') における 接線と、この 曲線で 囲まれた 部分の 面積 S を 求めよ。', form: 'S = □', answers: [ans], keys: ['分数'],
      num: [nabs(function (x) { return pev(p, x) - L(x); }, Math.min(t, s), Math.max(t, s))], hint: '接線と 曲線の 共有点は x = ' + t + '(接点)と x = ' + s,
      explain: ['曲線 - 接線 = (x - ' + pm(Q(t)) + ')^2(x - ' + pm(Q(s)) + ')、共有点は x = ' + t + '、' + s, 'S = ' + mk(v)],
      mistakes: U.mistakes([ans], [{ answers: [qs(qneg(v))], tag: 'area-sign', msg: '面積は 正。どちらが 上かを 確かめよう' }])
    };
  }
};

/* ==================== 絵(数学I 学年末コースと 同じ ドット絵を 使う) ==================== */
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
function OP(id, k) { const o = {}; o[k] = 1; return { type: id, opt: o }; }                      // 重さを えらぶ(boss = ボス用 / paper = 計算用紙)
const enemies = {
  // 東の草原(微分の超基本)
  dokoro: zako('どうかんすうコロコロ', 'koro', ['g-pow'], { swap: { C: 'L', B: 'd' } }),
  kemogu: zako('けいすうモグラ', 'mogura', ['g-fa']),
  shikani: zako('しすうガニ', 'kani', ['g-pow', 'g-fa']),
  // 西の草原(積分の超基本)
  sehari: zako('せきぶんハリネズミ', 'hari', ['g-int']),
  tefuku: zako('ていせきフクロウ', 'mimizuku', ['g-def']),
  jodice: zako('じょうたんダイス', 'dice', ['g-int', 'g-def']),
  // 微分の森
  m_pira: zako('へいきんピラミン', 'pira', ['d-rate', 'd-lim'], { level: 3, hp: 1, atk: 1 }),
  m_kumo: zako('どうかんグモ', 'kumo', ['d-diff', 'd-t', 'd-fa'], { level: 4, hp: 1.2, atk: 1, swap: { v: 'd', V: 'L' } }),
  m_boss: { name: '森の主ビブンジュ', sprite: 'b_ryu', boss: true, level: 6, hp: 6, atk: 1.2, line: '森の主ビブンジュ。指数を 前に 出し、1 へらす。その 呼吸を 忘れた者は 森から 出られぬぞ!', swap: { l: 'n', L: 'N', d: 'K' },
    types: [OP('d-rate', 'boss'), 'd-lim', OP('d-diff', 'boss'), 'd-t', OP('d-fa', 'boss'), OP('d-def', 'boss')] },
  // 接線の洞窟
  c_kani: zako('せっせんガニ', 'kani', ['t-on'], { level: 5, hp: 1, atk: 1, swap: { R: 'O', r: 'N' } }),
  c_golem: zako('せってんゴーレム', 'golem', ['t-on', 't-from-a'], { level: 6, hp: 1.2, atk: 1 }),
  c_robo: zako('せっせんロボ', 'robo', ['t-from-a', 't-from', 't-on'], { level: 7, hp: 1.3, atk: 1, swap: { G: 'N', g: 'n', B: 'R' } }),
  c_boss: { name: '洞窟の親方セッセンドウ', sprite: 'b_oyakata', boss: true, level: 8, hp: 6, atk: 1.2, line: 'わしは 洞窟の親方セッセンドウ。傾きは f\'(a)、通る点は (a, f(a))。それさえ わかれば 接線は 引けるのじゃ!',
    types: [OP('t-on', 'boss'), OP('t-from-a', 'boss'), OP('t-from', 'boss'), OP('d-fa', 'boss'), OP('d-def', 'boss')] },
  // 極値の塔
  t_ring: zako('ぞうげんリング', 'ring', ['z-table', 'z-root'], { level: 8, hp: 1, atk: 1, swap: { Y: 'T' } }),
  t_knight: zako('きょくちナイト', 'knight', ['z-ext', 'z-graph', 'z-table'], { level: 9, hp: 1.2, atk: 1 }),
  t_gar: zako('さいだいガーゴイル', 'gargoyle', ['z-max', 'z-ext', 'z-root'], { level: 10, hp: 1.3, atk: 1 }),
  t_boss: { name: '塔の王キョクチダイショウ', sprite: 'b_twin', boss: true, level: 11, hp: 6, atk: 1.2, line: '塔の王キョクチダイショウ。山と 谷を 見ぬけ。はしの 値を 忘れた者から 落ちていくのだ!', swap: { Y: 'T', B: 'V', b: 'v' },
    types: [OP('z-table', 'boss'), OP('z-ext', 'boss'), OP('z-graph', 'boss'), OP('z-coef', 'boss'), OP('z-max', 'boss'), OP('z-root', 'boss')] },
  // 積分の神殿(1手の 問題と、計算用紙で 解く 問題。2026-12-25 先生の承認ずみ)
  s_rei: zako('せきぶんレイス', 'rei', ['s-indef', 's-ddx', 's-def'], { level: 10, hp: 1, atk: 1 }),
  s_madou: zako('ていせき魔道士', 'madoushi', ['s-F', 's-prop', OP('s-def', 'paper'), OP('s-F', 'paper')], { level: 11, hp: 1.2, atk: 1 }),
  s_knight: zako('めんせき騎士', 'knight', ['s-area', 's-area2', OP('s-prop', 'paper'), OP('s-area', 'paper')], { level: 12, hp: 1.3, atk: 1, swap: { C: 'T', W: 'W', G: 'C', g: 'B' } }),
  s_boss: { name: '神殿の主インテグラ', sprite: 'b_poly', boss: true, level: 14, hp: 7, atk: 1.2, line: 'われは 神殿の主インテグラ。積分定数 C を 忘れるな。面積は つねに 正だ!', swap: { T: 'P', t: 'p' },
    types: [OP('s-F', 'paper'), OP('s-def', 'paper'), OP('s-prop', 'paper'), OP('s-area', 'paper'), OP('s-area2', 'paper')] },
  // 魔王の城
  g_bat: zako('城の衛兵・ブラッドバット', 'komori', ['c-curves', OP('d-rate', 'paper'), OP('d-diff', 'paper'), OP('d-fa', 'paper'), OP('t-from', 'paper')], { level: 20, hp: 1.2, atk: 1, swap: { r: 'v', R: 'p' } }),
  g_golem: zako('城の衛兵・アイアンゴーレム', 'golem', ['c-box', OP('z-max', 'paper'), OP('s-area2', 'paper'), OP('s-def', 'paper')], { level: 20, hp: 1.3, atk: 1, swap: { G: 'B', g: 'b' } }),
  g_ring: zako('城の衛兵・ダークリング', 'ring', ['c-ineq', OP('z-coef', 'paper'), OP('z-root', 'paper'), OP('s-F', 'paper')], { level: 21, hp: 1.3, atk: 1, swap: { Y: 'R' } }),
  g_madou: zako('城の衛兵・シャドウ魔道士', 'madoushi', ['c-dint', 'c-cubic', 'c-rect', 'c-curves'], { level: 21, hp: 1.4, atk: 1, swap: { B: 'K', b: 'G' } }),
  maou: { name: '微積魔王ビセキガルド', sprite: 'b_maou', boss: true, level: 23, hp: 8, atk: 1.2, line: 'われこそは 微積魔王ビセキガルド。傾きも 面積も……すべて 計算しつくしてやろう!', swap: { v: 'n', V: 'N' },
    /* 第1形態: 軽い 問題(1手)と 考査の 流れの 問題を 半分ずつ(2026-12-25 先生の承認ずみ) */
    types: ['d-fa', 't-on', 'z-ext', 'z-root', 's-def', 's-prop',
      OP('t-on', 'paper'), OP('t-from', 'paper'), OP('z-ext', 'paper'), OP('z-max', 'paper'), OP('z-coef', 'paper'), OP('s-area', 'paper')],
    phase2: { name: '真・微積魔王ビセキガルド', line: '最後の 試練は 放物線と 直線の あいだ。囲まれた 面積を 求められるか……!', swap: { v: 'r', V: 'R', G: 'g', g: 'K', R: 'Y' }, types: ['w9-order', 'w9-set', 'w9-calc'] } },
  // 隠し
  h_rei: zako('六分の一の霊', 'rei', ['hx-sixth', 'hx-abs'], { level: 25, hp: 1.2, atk: 1, swap: { p: 'v', W: 'R' } }),
  h_ring: zako('文字定数の亡霊', 'ring', ['hx-param', 'hx-slope'], { level: 26, hp: 1.3, atk: 1, swap: { Y: 'p' } }),
  h_madou: zako('接線の語り部', 'madoushi', ['hx-tanarea', 'hx-cubictan', 'hx-sixth'], { level: 26, hp: 1.3, atk: 1 }),
  guard: { name: '失われた微積の番人', sprite: 'b_guard', boss: true, level: 28, hp: 7, atk: 1.2, line: 'わたしは 失われた微積の番人。教科書の 外へ ようこそ。覚悟は あるか。', swap: { b: 'v', B: 'p' },
    types: ['hx-sixth', 'hx-param', 'hx-slope', 'hx-abs', 'hx-tanarea', 'hx-cubictan'] }
};

/* ==================== マップ ==================== */
/* おとも(勝つと 仲間に なる 敵)の 助け: hiso = ひそひそ、tate = たて、teate = てあて。並び順は 記録のことばに 入る。公開したあとは 変えない(敵を 足すときは 末尾に)*/
const otomo = {
  dokoro: 'teate', kemogu: 'hiso', shikani: 'tate', sehari: 'tate', tefuku: 'hiso', jodice: 'teate', m_pira: 'teate', m_kumo: 'hiso',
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
      k: { tile: 'grass', solid: true, npc: { pal: { 1: 'Y', 2: 'B', h: 'N' } }, event: { type: 'talk', lines: ['こども「東の草原は 微分、西の草原は 積分の モンスターが 出るよ!」', 'こども「x^3 を 微分すると 3x^2。指数を 前に 出して、1 へらすんだって」'] } },
      v: { tile: 'grass', solid: true, npc: { pal: { 1: 'p', 2: 'g', h: 'W' } }, event: { type: 'talk', lines: ['長老「面積は 上の式 - 下の式 を 積分する。x 軸の 下では 符号に 気をつけるのじゃ」', '長老「ボスは 目安レベルに 届かぬうちは まず 勝てん。草原で きたえるのじゃ」', '長老「4つの ダンジョンの 主を たおせば、北の 魔王の城の 封印が 解けるという……」'] } },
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
      s: { tile: 'sign', solid: true, event: { type: 'sign', text: '【道しるべ】\n北:魔王の城 / 東:微分の草原(接線の洞窟・極値の塔)\n西:積分の草原(微分の森・積分の神殿)' } } } }
};
const SEAL4 = ['boss:m_boss', 'boss:c_boss', 'boss:t_boss', 'boss:s_boss'];
const dungeons = {
  mori: { name: '微分の森', unit: '平均変化率・極限値・導関数・微分係数', level: 3, theme: 'forest', boss: 'm_boss', floors: [{ enemies: ['m_pira'] }, { enemies: ['m_pira', 'm_kumo'] }] },
  cave: { name: '接線の洞窟', unit: '曲線上の点の接線・曲線外の点から引いた接線', level: 5, theme: 'cave', boss: 'c_boss', floors: [{ enemies: ['c_kani', 'c_golem'] }, { enemies: ['c_golem', 'c_robo'] }],
    hidden: { need: ['boss:maou'], to: 'meikyu', openText: '接線の洞窟の 奥で、封印の扉が ひらく 音がした……。' } },
  tower: { name: '極値の塔', unit: '増減表・極値・最大値と最小値・実数解の個数', level: 8, theme: 'tower', boss: 't_boss', floors: [{ enemies: ['t_ring'] }, { enemies: ['t_ring', 't_knight'] }, { enemies: ['t_knight', 't_gar'] }] },
  shinden: { name: '積分の神殿', unit: '不定積分・定積分・面積', level: 10, theme: 'shinden', paper: true, boss: 's_boss', floors: [{ enemies: ['s_rei'] }, { enemies: ['s_rei', 's_madou'] }, { enemies: ['s_madou', 's_knight'] }] },
  castle: { name: '魔王の城', unit: '全範囲の総合(考査本番レベル。魔王は 放物線と直線の 面積)', level: 20, theme: 'castle', paper: true, boss: 'maou', need: SEAL4,
    needText: '城門は 4つの封印で とざされている。\n4つの ダンジョンの ボスを すべて たおすと ひらくようだ。', openText: '4つの封印が 解けた! 北の 魔王の城の 門が ひらいた!',
    floors: [{ enemies: ['g_bat', 'g_golem'] }, { enemies: ['g_ring', 'g_madou'] }, { enemies: ['g_bat', 'g_golem', 'g_ring', 'g_madou'] }] },
  meikyu: { name: '失われた微積の地下迷宮', unit: '教科書の先(1/6 の公式・文字定数・絶対値・接線と囲む面積 など)', level: 25, theme: 'meikyu', boss: 'guard', extra: true,
    floors: [{ enemies: ['h_rei', 'h_ring'] }, { enemies: ['h_ring', 'h_madou'] }] }
};

M.registerCourse({
  id: 'suu2-3gakki-gakunenmatsu',
  /* 育成ゲーム(pet.js)用: 草原の型が どの単元(ダンジョン)の 基本問題か。RPG では 使わない */
  /* from: すうがくペットの記録を 引き継ぐ 前のコース(はじめて開いたときに 1回だけ。pet.js の migrateSave) */
  pet: { from: 'suu2-2gakki-kimatsu', basic: { 'g-pow': 'mori', 'g-fa': ['mori', 'cave'], 'g-int': 'shinden', 'g-def': 'shinden' } },
  /* 公式の巻物(道具屋で 買い、メニューの「どうぐ」から 読む)。並び順は 記録のことばに 入るので 足すときは 末尾に(5つまで) */
  scrolls: [
    { id: 'mori', name: '微分の巻物', price: 300, lines: ["平均変化率 {f(b) - f(a)/b - a}、f'(a) = lim_{h→0} {f(a + h) - f(a)/h}", "(x^n)' = nx^{n - 1}、(c)' = 0", "(kf(x) + lg(x))' = kf'(x) + lg'(x)"] },
    { id: 'cave', name: '接線の巻物', price: 300, lines: ["点 (a, f(a)) における 接線の 傾きは f'(a)", "接線 y - f(a) = f'(a)(x - a)", '曲線外の 点からは、接点を (a, f(a)) と おいて 通る 条件を 使う'] },
    { id: 'tower', name: '増減の巻物', price: 300, lines: ["f'(x) > 0 なら 増加、f'(x) < 0 なら 減少", "f'(x) が + から - で 極大、- から + で 極小", '最大・最小は 極値と 区間の 両はしの 値を くらべる'] },
    { id: 'shinden', name: '積分の巻物', price: 300, lines: ['∫x^n dx = {1/n + 1}x^{n + 1} + C', '∫_{a}^{b} f(x) dx = F(b) - F(a)', '面積 S = ∫_{a}^{b} ((上の式) - (下の式)) dx'] }],
  /* 公式カード(入力画面の「📖公式」・解説の ボタンで 見る。無料・何度でも)。2026-12-19 先生の承認ずみ。2026-12-22 に 文面を 直した(先生の承認ずみ)。
     カードID = ダンジョンID。ダンジョンと 草原の 型には 自動で 付く(engine.js の cardMap)。城だけの 型は cardOf で 指定。発展(隠しダンジョン)には 付けない。
     文面は KaTeX の 書き方(2026-12-19 先生の承認ずみ):$…$ の 中が 数式、日本語は $ の 外か \text{…} */
  cards: {
    mori: { name: '微分の公式',
      lines: [TX`平均変化率 $\dfrac{f(b) - f(a)}{b - a}$`,
        TX`極限値:$h$ を 0 に 限りなく 近づけたとき、式が 近づいていく 値`,
        TX`微分係数 $f'(a) = \displaystyle\lim_{h \to 0} \dfrac{f(a + h) - f(a)}{h}$`,
        TX`$(x^n)' = nx^{n - 1}$、$(c)' = 0$($c$ は 定数)`,
        TX`$\{kf(x)\}' = kf'(x)$($k$ は 定数)、$\{f(x) \pm g(x)\}' = f'(x) \pm g'(x)$`,
        TX`$f'(a)$ は、$f'(x)$ に $x = a$ を 代入した 値`],
      ex: [TX`$\displaystyle\lim_{h \to 0}(4 + h) = 4$`,
        TX`$(2x^3 - 5x + 1)' = 6x^2 - 5$`,
        TX`$y = (x + 2)(x - 1)$ は、展開して $y = x^2 + x - 2$ と してから $y' = 2x + 1$`,
        TX`$f(x) = x^2 + 3x$ のとき $f'(x) = 2x + 3$、$f'(2) = 7$`] },
    cave: { name: '接線の方程式', figs: cardFigCave(),
      lines: [TX`曲線 $y = f(x)$ 上の 点 $(a,\ f(a))$ における 接線の 傾きは $f'(a)$`,
        TX`接線 $y - f(a) = f'(a)(x - a)$`,
        TX`曲線上に ない 点から 引いた 接線:接点を $(a,\ f(a))$ とおいて 接線の 式を つくり、その点を 通る ことから $a$ を 求める`],
      ex: [TX`$y = x^2$ 上の 点 $(1,\ 1)$:$y' = 2x$ より 傾きは 2`,
        TX`$y - 1 = 2(x - 1)$、$y = 2x - 1$`] },
    tower: { name: '増減と極値・最大と最小', figs: cardFigTower(),
      lines: [TX`$f'(x) > 0$ となる $x$ の 範囲で 増加、$f'(x) < 0$ となる $x$ の 範囲で 減少`,
        TX`$f'(x)$ の 符号が 正から 負に 変わる $x$ で 極大、負から 正に 変わる $x$ で 極小`,
        TX`増減表:$f'(x) = 0$ となる $x$ を 求め、$f'(x)$ の 符号と $f(x)$ の 値を かく`,
        TX`増減表の 見出し:$f(x) = \cdots$ なら $f'(x)$・$f(x)$、$y = \cdots$ なら $y'$・$y$`,
        TX`$x = a$ で 極値を とるなら $f'(a) = 0$。ただし $f'(a) = 0$ でも 極値とは 限らないので、増減表で 確かめる`,
        TX`最大・最小:極値と 定義域の 両はしの 値を くらべる`,
        TX`方程式 $f(x) = 0$ の 異なる 実数解の 個数 $=$ $y = f(x)$ の グラフと $x$ 軸の 共有点の 個数`],
      ex: [TX`$f(x) = x^3 - 3x$:$f'(x) = 3x^2 - 3 = 3(x + 1)(x - 1)$`,
        TX`$x = -1$ で 極大値 2、$x = 1$ で 極小値 $-2$`] },
    shinden: { name: '積分の公式と面積',
      lines: [TX`$\displaystyle\int x^n\,dx = \dfrac{x^{n + 1}}{n + 1} + C$($n$ は 0 以上の 整数、$C$ は 積分定数)`,
        TX`$F'(x)$ と 条件から $F(x)$:積分して $+\,C$ を 付け、条件の 値を 代入して $C$ を 求める`,
        TX`$\displaystyle\int_a^b f(x)\,dx = \Bigl[F(x)\Bigr]_a^b = F(b) - F(a)$`,
        TX`$\displaystyle\int_a^a f(x)\,dx = 0$、$\displaystyle\int_b^a f(x)\,dx = -\int_a^b f(x)\,dx$`,
        TX`$\displaystyle\int_a^c f(x)\,dx + \int_c^b f(x)\,dx = \int_a^b f(x)\,dx$`,
        TX`$\dfrac{d}{dx}\displaystyle\int_a^x f(t)\,dt = f(x)$($t$ を $x$ に かえる)`,
        TX`面積 $S = \displaystyle\int_a^b \bigl\{(\text{上の式}) - (\text{下の式})\bigr\}\,dx$`,
        TX`$x$ 軸より 下の 部分の 面積 $S = \displaystyle\int_a^b \{-f(x)\}\,dx$`],
      ex: [TX`$\displaystyle\int (3x^2 - 4x)\,dx = x^3 - 2x^2 + C$`,
        TX`$\displaystyle\int_0^2 3x^2\,dx = \Bigl[x^3\Bigr]_0^2 = 8$`,
        TX`$y = x^2 - x$ と $x$ 軸で 囲まれた 部分:$S = \displaystyle\int_0^1 \{-(x^2 - x)\}\,dx = \dfrac{1}{6}$`] }
  },
  cardOf: { 'c-curves': 'shinden', 'c-dint': 'shinden', 'c-cubic': 'shinden', 'w9-order': 'shinden', 'w9-set': 'shinden', 'w9-calc': 'shinden', 'c-rect': 'tower', 'c-box': 'tower', 'c-ineq': 'tower' },
  title: '数学II 学年末クエスト',
  subtitle: '微分法と積分法(導関数・接線・極値・最大最小・不定積分・定積分・面積)',
  start: { map: 'town', x: 7, y: 9 },
  intro: ['ここは はじまりの町。', '{n}は 学年末考査という 最後の試練に そなえ、旅に 出ることに した。',
    '町の南から 外に出よう。東の草原は 微分、西の草原は 積分の 修行場だ。\n(歩く:行きたい場所を タップ / 右上の「メニュー」で 十字キーも出せる)'],
  levelCap: { base: 30, extended: 40, extendFlag: 'boss:maou' },
  /* 重い問題(考査と 同じ 流れ)。同じ 戦闘で 3問 続けて 出さない(engine.js の HEAVY) */
  heavy: ['t-from{"paper":1}', 'z-ext{"paper":1}', 'z-max{"paper":1}', 'z-coef{"paper":1}', 's-area{"paper":1}', 's-area2{"paper":1}', 'c-curves', 'c-box', 'c-cubic', 'c-rect', 'w9-calc'],
  noRepeat: true,                                    // 戦闘で 同じ問題(数字まで 同じ)を 2回 続けて 出さない(engine.js の freshQuestion)
  tiles: { i_shrine: { under: 'grass', mirror: true, rows: ['........', '......YY', '....YYYY', '..YYYYYY', '.yyyyyyy', '..WW..WW', '..WW..WW', '..WW..WW', '..WW..WW', '..WW..WW', '..WW..WW', 'gggggggg', 'gGGGGGGG', 'gggggggg', '........', '........'] } },
  themes: { shinden: { id: 'shinden', floor: 'floor_tower', wall: 'wall_castle', swap: { v: 'y', V: 'E' }, bg: ['#1c1400', '#a88400', '#f8d878'] } },
  zones: { east: { enemies: ['dokoro', 'kemogu', 'shikani'] }, west: { enemies: ['sehari', 'tefuku', 'jodice'] } },
  maps: maps, dungeons: dungeons, enemies: enemies, otomo: otomo, sprites: sprites, types: types,
  /* 称号。name は いつでも変えられる(id と 並び順は 公開後に 変えない) */
  titles: {
    level: [{ lv: 1, name: '見習い微分士' }, { lv: 5, name: '導関数の旅人' }, { lv: 10, name: '接線の使い手' }, { lv: 15, name: '増減表の職人' }, { lv: 20, name: '極値の匠' },
      { lv: 25, name: '積分の賢者' }, { lv: 30, name: '微積の勇者' }, { lv: 35, name: '微積を統べる者' }, { lv: 40, name: '伝説の微積マスター' }],
    special: [
      { id: 'mori', name: 'ビブンジュを討ちし者', cond: { boss: 'm_boss' } }, { id: 'cave', name: 'セッセンドウに認められし者', cond: { boss: 'c_boss' } },
      { id: 'tower', name: 'キョクチダイショウを退けし者', cond: { boss: 't_boss' } }, { id: 'shinden', name: 'インテグラを解きし者', cond: { boss: 's_boss' } },
      { id: 'maou', name: '魔王ビセキガルドを破りし覇者', cond: { boss: 'maou' } }, { id: 'meikyu', name: '失われた微積を継ぐ者', cond: { boss: 'guard' } },
      { id: 'combo10', name: '十連撃の達人', cond: { combo: 10 } }, { id: 'streak7', name: '毎日の求道者', cond: { streak: 7 } }]
  }
});
})();
