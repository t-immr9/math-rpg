/* ============================================================
 * engine.js — 数学RPG ゲーム本体(コースに依存しない部分)
 *   1. 乱数            2. 答えの値と判定     3. 数式の表示(マークアップ → HTML)
 *   4. ダンジョン生成   5. 強さ・レベルの計算 6. 記録のことば
 *   7. ドット絵データ   8. ブラウザ部(描画・入力・戦闘・セーブ・音)
 * コース(courses/*.js)は MathRPG.registerCourse({...}) で登録する。
 * 1〜7 は Node でも動き、tests/check.js から検査する。
 * ============================================================ */
(function (root) {
'use strict';
const M = { version: 1, courses: {} };
M.registerCourse = function (c) { M.courses[c.id] = c; return c; };

/* ===== 1. 乱数(種から同じ並びを作れる) ===== */
function makeRng(seed) {
  let a = seed >>> 0;
  function next() {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    next: next,
    int: function (lo, hi) { return lo + Math.floor(next() * (hi - lo + 1)); },
    pick: function (arr) { return arr[Math.floor(next() * arr.length)]; },
    chance: function (p) { return next() < p; },
    shuffle: function (arr) {
      const b = arr.slice();
      for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); const t = b[i]; b[i] = b[j]; b[j] = t; }
      return b;
    }
  };
}

/* ===== 2. 答えの値と判定 =====
 * 答えは「-2√3/3」「5π/6」「7」「<」のような文字列で表す。
 *   分子・分母それぞれ  [-][整数][√整数][π]  の形。分母は / のあとに書く。 */
function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { const t = a % b; a = b; b = t; } return a; }
const SYMS = { '+': '+', '-': '-', '<': '<', '>': '>' };
function squareFree(n) { for (let f = 2; f * f <= n; f++) if (n % (f * f) === 0) return false; return true; }
function parsePart(s, signOk) {
  const m = /^(-?)(\d+\.\d+|\d*)(?:√(\d+))?(π?)$/.exec(s);
  if (!m || s === '' || s === '-') return null;
  if (m[1] && !signOk) return null;
  if (m[2] === '' && m[3] === undefined && m[4] === '') return null;
  const dot = m[2].indexOf('.');
  if (dot >= 0 && (m[3] !== undefined || m[4])) return null;            // 小数に √ や π は付けない
  return { neg: !!m[1], digits: m[2], coef: m[2] === '' ? 1 : parseInt(m[2].replace('.', ''), 10), dec: dot < 0 ? 1 : Math.pow(10, m[2].length - dot - 1), hasRad: m[3] !== undefined,
    radDigits: m[3] || '', rad: m[3] === undefined ? 1 : parseInt(m[3], 10), pi: m[4] ? 1 : 0 };
}
function partSimple(p) {
  const ip = p.digits.split('.')[0];
  if (ip.length > 1 && ip[0] === '0') return false;
  if ((p.hasRad || p.pi) && (p.digits === '1' || p.digits === '0')) return false;
  if (p.hasRad && (p.rad < 2 || p.radDigits[0] === '0' || !squareFree(p.rad))) return false;
  return true;
}
/* 和・差の形の値:  2+√7  2-√7  2±√7  (3±√5)/2  ±3  ±√3/2
 *   2つの項(整数 または 整数√整数)を + − ± で つなぐ。分数にするときは 分子を かっこで囲む。
 *   ± の値は { pm: true, nums: [小さいほう, 大きいほう] }(2つの値の組)になる。 */
function hasOp(s) { return /[+±]/.test(s) || s.indexOf('-', 1) > 0; }
function ordVal(n, d, rad) {
  if (n === 0) return { key: '0', num: 0 };
  const g = gcd(n, d); n /= g; d /= g;
  return { key: n + '/' + d + 'r' + rad + 'p0', num: n / d * Math.sqrt(rad) };
}
/* もどり値: 値 / null(書き方の誤り)/ undefined(和・差の形ではない) */
function parseSum(raw) {
  const pw = /^\(±([^()+±]+)\)(\/.+)$/.exec(raw); if (pw) raw = '±' + pw[1] + pw[2];      // 画面の キーで ±√2 を 分子に 入れた 形 (±√2)/2 は ±√2/2 と 同じ
  if (raw[0] === '±' && raw.indexOf('(') < 0) {                 // ±3、±√3/2
    const rest = raw.slice(1); if (rest === '' || rest[0] === '-' || hasOp(rest)) return null;
    const v = parseValue(rest); if (!v || v.sym || v.pm) return null;
    if (v.key === '0') return { key: '0', simple: false, num: 0 };
    return { key: 'pm|0|' + v.key, simple: v.simple, unrat: v.unrat, num: NaN, pm: true, nums: [-v.num, v.num] };
  }
  const pf = /^\((.+)\)\/(.+)$/.exec(raw), body = pf ? pf[1] : raw;
  if (!pf && (raw.indexOf('(') >= 0 || raw.indexOf(')') >= 0)) return null;
  if (!hasOp(body)) return pf ? null : undefined;
  if (!pf && raw.indexOf('/') >= 0) return null;                // 3±√5/2 は あいまいなので (3±√5)/2 と書く
  let i = 1; while (i < body.length && '+-±'.indexOf(body[i]) < 0) i++;
  const op = body[i], L = parsePart(body.slice(0, i), true), Rt = parsePart(body.slice(i + 1), false);
  if (!L || !Rt || L.pi || Rt.pi || L.dec > 1 || Rt.dec > 1) return null;
  let d = 1, dp = null;
  if (pf) { dp = parsePart(pf[2], false); if (!dp || dp.hasRad || dp.pi || dp.dec > 1 || dp.coef < 1) return null; d = dp.coef; }
  const norm = function (pt, sg) {
    let c = sg * pt.coef, r = pt.rad; if (r === 0) c = 0;
    if (c === 0) return [0, 1];
    for (let f = 2; f * f <= r; f++) while (r % (f * f) === 0) { r /= f * f; c *= f; }
    return [c, r];
  };
  const A = norm(L, L.neg ? -1 : 1), B = norm(Rt, op === '-' ? -1 : 1);
  const simple = partSimple(L) && partSimple(Rt) && L.coef !== 0 && Rt.coef !== 0 && (!pf || (partSimple(dp) && d >= 2 && gcd(gcd(L.coef, Rt.coef), d) === 1));
  const plain = function (v) { return { key: v.key, simple: false, num: v.num }; };      // 1つの数に まとまる書き方(2+3、2+√4 など)は「簡単な形ではない」
  if (op === '±') {
    if (B[0] === 0) return plain(ordVal(A[0], d, A[1]));
    if (A[0] !== 0 && A[1] === B[1]) return null;               // 2±3 のような形は 受けつけない
    const a = ordVal(A[0], d, A[1]), b = ordVal(Math.abs(B[0]), d, B[1]);
    return { key: 'pm|' + a.key + '|' + b.key, simple: simple, num: NaN, pm: true, nums: [a.num - b.num, a.num + b.num] };
  }
  if (A[1] === B[1]) return plain(ordVal(A[0] + B[0], d, A[1]));
  if (A[0] === 0) return plain(ordVal(B[0], d, B[1]));
  if (B[0] === 0) return plain(ordVal(A[0], d, A[1]));
  const a = ordVal(A[0], d, A[1]), b = ordVal(B[0], d, B[1]), o = A[1] <= B[1] ? [a, b] : [b, a];
  return { key: 'sum|' + o[0].key + '|' + o[1].key, simple: simple, num: a.num + b.num };
}
/* 文字列 → { key: 値を表す正規形, simple: 最も簡単な形か, unrat: 有理化だけが まだの形か, num: 小数値 }。書き方が不正なら null */
function parseValue(raw) {
  if (typeof raw !== 'string' || raw === '') return null;
  if (SYMS[raw]) return { sym: raw, key: 'sym' + raw, simple: true, num: NaN };
  if (raw === 'α' || raw === 'β') return { key: 'let' + raw, simple: true, num: NaN, letter: raw };      // 文字のまま答える値(不等式の α、β)
  const sv = parseSum(raw); if (sv !== undefined) return sv;
  const parts = raw.split('/');
  if (parts.length > 2) return null;
  const a = parsePart(parts[0], true), b = parts.length === 2 ? parsePart(parts[1], false) : null;
  if (!a || (parts.length === 2 && !b)) return null;
  if (b && (a.dec > 1 || b.dec > 1)) return null;                       // 分数の中に小数は書かない
  let n = (a.neg ? -1 : 1) * a.coef, d = a.dec, rad = a.rad, pi = a.pi;
  if (b) { if (b.coef === 0 || b.rad === 0) return null; d = b.coef * b.rad; rad *= b.rad; pi -= b.pi; }
  if (rad === 0) n = 0;
  let simple = partSimple(a);
  if (b && (b.hasRad || b.pi || b.coef < 2 || !partSimple(b) || gcd(a.coef, b.coef) !== 1)) simple = false;
  /* 有理化だけが まだの形(1/√3、2/√5、√2/√3 など)。2/√2・3/√3・√2/√6 のように まだ 約分できる形は ちがう */
  const unrat = !!(b && b.hasRad && !b.pi && partSimple(a) && partSimple(b) && gcd(a.coef, b.coef) === 1 && gcd(a.coef, b.rad) === 1 && gcd(a.rad, b.rad) === 1);
  if (n === 0) return { key: '0', simple: raw === '0', num: 0 };
  for (let f = 2; f * f <= rad; f++) while (rad % (f * f) === 0) { rad /= f * f; n *= f; }
  const g = gcd(n, d); n /= g; d /= g;
  return { key: n + '/' + d + 'r' + rad + 'p' + pi, simple: simple, unrat: unrat, num: n / d * Math.sqrt(rad) * Math.pow(Math.PI, pi) };
}
/* 順不同グループを考えた、空欄の並べかえ一覧 */
function indexPerms(n, groups) {
  let perms = [Array.from({ length: n }, function (_, i) { return i; })];
  (groups || []).forEach(function (g) {
    const orders = []; (function rec(rest, acc) {
      if (!rest.length) { orders.push(acc); return; }
      rest.forEach(function (x, i) { rec(rest.slice(0, i).concat(rest.slice(i + 1)), acc.concat([x])); });
    })(g, []);
    const out = [];
    perms.forEach(function (p) { orders.forEach(function (o) { const q = p.slice(); g.forEach(function (pos, i) { q[pos] = p[o[i]]; }); out.push(q); }); });
    perms = out;
  });
  return perms;
}
function matchKeys(keys, targetKeys, groups) {
  if (keys.length !== targetKeys.length) return false;
  return indexPerms(keys.length, groups).some(function (p) {
    return targetKeys.every(function (t, i) { return t === '*' || t === keys[p[i]]; });
  });
}
function keysOf(strs) { return strs.map(function (s) { if (s === '*') return '*'; const v = parseValue(s); return v ? v.key : null; }); }
/* 値が 合っている 答えの 形を 見る(2026-12-24 先生の決定。全コースと ペット)。
   ふだんは 有理化していない形(2/√5)も 正解。rat = true(ボス戦、ペットの おやつの 応用、伝説への挑戦)の ときは 入れ直し(rat: true)。
   ただし 1/√2・1/√3(と 負の形)は どこでも 正解(ANYFORM)。約分・√ の中が まだの 空欄が あれば、そちらを 先に 言う。index: 直す 空欄 */
const ANYFORM = /^([-±]?1|\(±1\))\/√[23]$/;
function okForm(v) { return v.simple || v.unrat === true; }
function formResult(vals, raws, rat) {
  const i = vals.findIndex(function (v) { return !okForm(v); });
  if (i >= 0) return { result: 'unsimplified', index: i };
  const k = rat ? vals.findIndex(function (v, j) { return !v.simple && !ANYFORM.test(raws[j]); }) : -1;
  return k >= 0 ? { result: 'unsimplified', rat: true, index: k } : { result: 'correct' };
}
/* 判定: correct / unsimplified(値は合っているが 約分・√ の中の整理が まだ。rat: true なら 有理化が まだ) / wrong(+ mistake) / invalid */
function judge(q, raws, rat) {
  const vals = raws.map(parseValue);
  for (let i = 0; i < vals.length; i++) if (!vals[i]) return { result: 'invalid', index: i };
  const keys = vals.map(function (v) { return v.key; });
  if (matchKeys(keys, keysOf(q.answers), q.unordered)) {
    return formResult(vals, raws, rat);
  }
  /* 正しい答えが 何通りもある問題(1次不定方程式の 整数解・一般解など)は、コースの accept(数値, 入力そのまま)が true なら 正解。
     accept を書かない問題は これまでどおり(answers と同じ値だけが 正解) */
  if (typeof q.accept === 'function') {
    let acc = false;
    try { acc = q.accept(vals.map(function (v) { return v.num; }), raws.slice()) === true; } catch (e) { acc = false; }
    if (acc) return formResult(vals, raws, rat);
  }
  const ms = q.mistakes || [];
  for (let i = 0; i < ms.length; i++) {
    if (matchKeys(keys, keysOf(ms[i].answers), ms[i].unordered || q.unordered)) return { result: 'wrong', mistake: ms[i] };
  }
  return { result: 'wrong' };
}
/* よくある誤答の一覧から、正解と同じ値になるもの・重複・書けないものを取りのぞく */
function cleanMistakes(answers, list, unordered) {
  const ck = keysOf(answers), seen = {}, out = [];
  (list || []).forEach(function (m) {
    if (!m || !m.answers || m.answers.length !== answers.length) return;
    const ks = keysOf(m.answers);
    if (ks.indexOf(null) >= 0) return;
    const full = ks.map(function (k, i) { return k === '*' ? ck[i] : k; });
    if (matchKeys(full, ck, m.unordered || unordered)) return;
    const id = ks.join('|'); if (seen[id]) return; seen[id] = 1;
    out.push(m);
  });
  return out;
}
function fracStr(n, d) {
  if (d === undefined) d = 1;
  if (d < 0) { n = -n; d = -d; }
  const g = gcd(n, d) || 1; n /= g; d /= g;
  return d === 1 ? String(n) : n + '/' + d;
}
function piStr(n, d) {
  if (d === undefined) d = 1;
  if (d < 0) { n = -n; d = -d; }
  if (n === 0) return '0';
  const g = gcd(n, d); n /= g; d /= g;
  return (n < 0 ? '-' : '') + (Math.abs(n) === 1 ? '' : Math.abs(n)) + 'π' + (d === 1 ? '' : '/' + d);
}

/* ===== 3. 数式の表示 =====
 * マークアップ:  {a/b} 分数   ^2 ^{…} 上付き   _2 _{…} 下付き   √3 √{…} 根号   [3]√8 累乗根
 *               □ 空欄      改行は \n          - は自動で − になる */
function parseMarkup(src) {
  const s = String(src); let i = 0;
  function pushText(out, ch) { const last = out[out.length - 1]; if (last && last.t === 'text') last.v += ch; else out.push({ t: 'text', v: ch }); }
  function group() {
    const a = seq(true); let b = null;
    if (s[i] === '/') { i++; b = seq(true); if (s[i] === '/') throw new Error('分数の / が多すぎます: ' + s); }
    if (s[i] !== '}') throw new Error('} が足りません: ' + s);
    i++;
    return b ? { t: 'frac', n: a, d: b } : { t: 'grp', c: a };
  }
  function atom() {
    if (i >= s.length) throw new Error('^ や _ のあとに何もありません: ' + s);
    if (s[i] === '{') { i++; return [group()]; }
    return [{ t: 'text', v: s[i++] }];
  }
  function rootArg() {
    if (s[i] === '{') { i++; return [group()]; }
    if (s[i] === '□') { i++; return [{ t: 'blank' }]; }
    const m = /^(\d+|[a-zA-Zα-ωπ])/.exec(s.slice(i));
    if (!m) return null;                       // 文章の中の「√ は…」は ただの文字として出す
    i += m[0].length; return [{ t: 'text', v: m[0] }];
  }
  function root(out, idx) { const a = rootArg(); if (a) out.push({ t: 'root', idx: idx, c: a }); else pushText(out, '√'); }
  function seq(inBrace) {
    const out = [];
    while (i < s.length) {
      const c = s[i];
      if (c === '}') { if (inBrace) break; throw new Error('} が多すぎます: ' + s); }
      if (c === '/' && inBrace) break;
      if (c === '{') { i++; out.push(group()); continue; }
      /* 下付きのすぐ後に上付きが続く ∫_{1}^{3} は、下端・上端を 縦に重ねる。lim_{h→0} は h→0 を lim の 下に 出す
         (数学II 微分法と積分法。2026-11-30 に足した。この2つの書き方の ときだけ 働き、ほかの 下付き・上付きは 今までどおり) */
      if (c === '_') {
        i++; const b = atom();
        if (s[i] === '^') { i++; out.push({ t: 'subsup', b: b, p: atom() }); continue; }
        const last = out[out.length - 1];
        if (last && last.t === 'text' && /lim$/.test(last.v)) { last.v = last.v.slice(0, -3); if (!last.v) out.pop(); out.push({ t: 'lim', c: b }); continue; }
        out.push({ t: 'sub', c: b }); continue;
      }
      if (c === '^') { i++; out.push({ t: 'sup', c: atom() }); continue; }
      if (c === '√') { i++; root(out, null); continue; }
      if (c === '[') {
        const m = /^\[([^\]\[{}]{1,3})\]√/.exec(s.slice(i));
        if (m) { i += m[0].length; root(out, m[1]); continue; }
      }
      if (c === '□') { i++; out.push({ t: 'blank' }); continue; }
      if (c === '\n') { i++; out.push({ t: 'br' }); continue; }
      pushText(out, c); i++;
    }
    return out;
  }
  return seq(false);
}
function escH(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
/* x̄(文字 + 上につける横棒 U+0304)は 太字の日本語フォントで 横棒が ずれるので、上線(.mbar)で かく。ȳ は 1文字(U+0233)の場合も ある */
function escM(t) { return escH(t).replace(/-/g, '−').replace(/ȳ/g, 'ȳ').replace(/Ȳ/g, 'Ȳ').replace(/([A-Za-z])̄/g, '<span class="mbar">$1</span>'); }
const ROOT_SVG = '<svg class="ms" viewBox="0 0 10 20" preserveAspectRatio="none"><path d="M0.5 12 L2.5 11 L5.5 19 L9.5 1 L10 1"/></svg>';
/* 記号の 大きさを ノートに 書く形に そろえる(2026-12-29 先生の指示。全コースと ペット)。
   ・∫ は 式より 縦に 長く かき、上端・下端は 小さく 上と 下の はしに 置く。
   ・分数や ∫ を 囲む ( ) [ ] | | は、中身の 高さに 合わせて のばす。[F(x)]_{a}^{b} は いつも 高い かっこ。後ろの 指数は かっこの 右上に 付ける。
   ・日本語の 文を 囲む かっこは ふつうの 大きさの まま。書き方(マークアップ)は 変わらない。もとの 文字は 見えない 大きさで 残す(.mh) */
const FENCE = { ')': '(', ']': '[' }, JPTEXT = /[ぁ-んァ-ヶ一-龠、。]/;
const SIGN_SVG = {
  '∫': '<svg class="mis" viewBox="0 0 20 46" preserveAspectRatio="none"><path d="M18 6C17.5 1.5 12.5 1 11.4 8L8.6 38C7.5 45 2.5 44.5 2 40"/></svg>',
  '(': '<svg class="mfs" viewBox="0 0 10 40" preserveAspectRatio="none"><path d="M8 1C1.5 11 1.5 29 8 39"/></svg>',
  ')': '<svg class="mfs" viewBox="0 0 10 40" preserveAspectRatio="none"><path d="M2 1C8.5 11 8.5 29 2 39"/></svg>',
  '[': '<svg class="mfs" viewBox="0 0 10 40" preserveAspectRatio="none"><path d="M8 1H3V39H8"/></svg>',
  ']': '<svg class="mfs" viewBox="0 0 10 40" preserveAspectRatio="none"><path d="M2 1H7V39H2"/></svg>',
  '|': '<svg class="mfs" viewBox="0 0 10 40" preserveAspectRatio="none"><path d="M5 1V39"/></svg>'
};
function signHTML(c) { return '<span class="mh">' + c + '</span>' + SIGN_SVG[c]; }
function isTall(n) {
  if (n.t === 'frac' || n.t === 'int' || n.t === 'fence') return true;
  if (n.t === 'text') return n.v.indexOf('∫') >= 0;
  return (n.t === 'grp' || n.t === 'root') && n.c.some(isTall);
}
function hasJP(n) { return n.t === 'text' ? JPTEXT.test(n.v) : Array.isArray(n.c) && n.c.some(hasJP); }
function balance(nodes) {
  const items = [], st = [{ o: '', c: [] }];
  const top = function () { return st[st.length - 1]; };
  const put = function (list) { const c = top().c; list.forEach(function (n) { const l = c[c.length - 1]; if (n.t === 'text' && l && l.t === 'text') c[c.length - 1] = { t: 'text', v: l.v + n.v }; else c.push(n); }); };
  const flat = function () { const f = st.pop(); put([{ t: 'text', v: f.o }].concat(f.c)); };      // 相手の ない かっこは ただの文字
  nodes.forEach(function (n) { if (n.t === 'text') n.v.split(/([∫()[\]|])/).forEach(function (v) { if (v) items.push({ t: 'text', v: v }); }); else items.push(n); });
  for (let i = 0; i < items.length; i++) {
    const n = items[i], v = n.t === 'text' ? n.v : '', nx = items[i + 1];
    if (v === '∫') { const lim = nx && nx.t === 'subsup' ? nx : null; if (lim) i++; put([{ t: 'int', lim: lim }]); continue; }
    if (v === '(' || v === '[' || (v === '|' && top().o !== '|')) { st.push({ o: v, c: [] }); continue; }
    if (v === ')' || v === ']' || v === '|') {
      const o = FENCE[v] || '|';
      while (top().o === '|' && o !== '|') flat();
      if (top().o !== o) { if (st.length > 1) flat(); put([n]); continue; }
      const f = st.pop(), lim = v === ']' && nx && nx.t === 'subsup' ? nx : null;
      if (lim || (f.c.some(isTall) && !f.c.some(hasJP))) {
        const sup = !lim && nx && nx.t === 'sup' ? nx : null; if (lim || sup) i++;
        put([{ t: 'fence', o: o, e: v, c: f.c, lim: lim, sup: sup }]);
      } else { put([{ t: 'text', v: o }]); put(f.c); put([n]); }
      continue;
    }
    put([n]);
  }
  while (st.length > 1) flat();
  return st[0].c;
}
function limHTML(n, ctx) { return n ? '<span class="mlm"><span>' + nodesHTML(n.p, ctx) + '</span><span>' + nodesHTML(n.b, ctx) + '</span></span>' : ''; }
/* 分数・根号の すぐ前の マイナスと、「(= −{√2/2})」の かっこの 中は、とちゅうで 改行しない(−|1/√2 と 切れて 引き算に 見えるのを ふせぐ) */
function nodesHTML(nodes, ctx) {
  nodes = balance(nodes);
  let out = '', cut = 0;                       // cut: 次の 文字の はじめから もう 出した 数(とじかっこ)
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i], nx = nodes[i + 1], v = n.t === 'text' ? n.v.slice(cut) : '', m = nx && (nx.t === 'frac' || nx.t === 'root' || nx.t === 'fence' || nx.t === 'int') ? /(\(= -?|-)$/.exec(v) : null;
    cut = 0;
    if (n.t !== 'text') { out += nodeHTML(n, ctx); continue; }
    if (!m) { out += escM(v); continue; }
    const af = nodes[i + 2]; if (m[1][0] === '(' && af && af.t === 'text' && af.v[0] === ')') cut = 1;
    out += escM(v.slice(0, m.index)) + '<span style="white-space:nowrap">' + escM(m[1]) + nodeHTML(nx, ctx) + (cut ? ')' : '') + '</span>';
    i++;
  }
  return out;
}
function nodeHTML(n, ctx) {
  switch (n.t) {
    case 'text': return escM(n.v);
    case 'grp': return nodesHTML(n.c, ctx);
    case 'frac': return '<span class="mf"><span class="mn">' + nodesHTML(n.n, ctx) + '</span><span class="md">' + nodesHTML(n.d, ctx) + '</span></span>';
    case 'sup': return '<sup>' + nodesHTML(n.c, ctx) + '</sup>';
    case 'sub': return '<sub>' + nodesHTML(n.c, ctx) + '</sub>';
    case 'subsup': return '<span class="mss" style="display:inline-flex;flex-direction:column;vertical-align:middle;font-size:.62em;line-height:1.15;margin:0 2px 0 1px;text-align:left"><span>' + nodesHTML(n.p, ctx) + '</span><span>' + nodesHTML(n.b, ctx) + '</span></span>';
    case 'lim': return '<span class="mlim">lim<span>' + nodesHTML(n.c, ctx) + '</span></span>';
    case 'int': return '<span class="mint">' + signHTML('∫') + limHTML(n.lim, ctx) + '</span>';
    case 'fence': return '<span class="mfe' + (n.lim ? ' mbl' : '') + '">' + signHTML(n.o) + '<span class="mfc">' + nodesHTML(n.c, ctx) + '</span>' + signHTML(n.e) + limHTML(n.lim, ctx) + (n.sup ? '<span class="msp">' + nodesHTML(n.sup.c, ctx) + '</span>' : '') + '</span>';
    case 'root': return '<span class="mr">' + (n.idx ? '<span class="mi">' + escM(n.idx) + '</span>' : '') + ROOT_SVG + '<span class="mb">' + nodesHTML(n.c, ctx) + '</span></span>';
    case 'blank': return ctx.blanks ? '<span class="blank" data-i="' + (ctx.n++) + '"></span>' : '□';
    case 'br': return '<br>';
  }
  return '';
}
/* withBlanks = true のときだけ □ を「入力できる空欄」にする(答えの形 form 専用)。
   それ以外の文(問題文・ヒント・解説)に □ があっても、ただの文字として出す。 */
function mathHTML(src, withBlanks) { return nodesHTML(parseMarkup(src), { n: 0, blanks: withBlanks === true }); }
function countBlanks(src) { return (String(src).match(/□/g) || []).length; }
/* 答えの文字列 → マークアップ("-√3/2" → "-{√3/2}") */
function spaceOps(s) { return s.length > 1 ? s[0] + s.slice(1).replace(/[+\-±]/, ' $& ') : s; }      // 2±√7 → 2 ± √7
function answerMarkup(raw) {
  raw = String(raw);
  if (SYMS[raw]) return raw;
  if (raw[0] === '±' && raw.indexOf('(') < 0) return '±' + answerMarkup(raw.slice(1));
  const pf = /^\((.+)\)\/(.+)$/.exec(raw);
  if (pf) return '{' + spaceOps(pf[1]) + '/' + pf[2] + '}';
  if (hasOp(raw)) return spaceOps(raw);
  const p = raw.split('/');
  if (p.length === 2) { const neg = p[0][0] === '-'; return (neg ? '-' : '') + '{' + (neg ? p[0].slice(1) : p[0]) + '/' + p[1] + '}'; }
  return raw;
}
/* show: 正解の 表示(マークアップ)を 型が 決めるとき(問題の answerShow。空欄の順。なければ answers の まま) */
function fillForm(form, answers, show) { let k = 0; return String(form).replace(/□/g, function () { const i = k++; return show && show[i] ? show[i] : answerMarkup(answers[i]); }); }

/* 有理化が いる 所(judge の rat)の 表示: 「2/√5(= 2√5/5)」を「2/√5 = 2√5/5」に して、有理化した形を 最後の 答えに する。
   どこでも 正解の 1/√2・1/√3(ANYFORM)は「1/√2(= √2/2)」の まま */
function ratLast(s) { return String(s).replace(/\{1\/√[23]\}\(= [^()]*\)|\(= ([^()]*√[^()]*)\)/g, function (m, x) { return x === undefined ? m : ' = ' + x; }); }

/* ===== 3b. 図(SVG)=====
 * 問題の fig から SVG の文字列を作る。type: geo(円・接線・弦・三角形・グラフ)/ solid(空間図形の見取り図)/
 * boxplot(箱ひげ図)/ scatter(散布図)/ hist(ヒストグラム)/ table(表)。数値から描くので、数値を変えても図が合う。 */
const FIGC = { fg: '#fcfcfc', dim: '#8a8aa8', acc: '#f8d820', acc2: '#3cbcfc', acc3: '#58d854', fill: 'rgba(60,188,252,0.22)' };
function f1(v) { return String(Math.round(v * 10) / 10); }
function figColor(c) { return FIGC[c] || FIGC.fg; }
function figNum(v) { return String(parseFloat(Number(v).toFixed(6))); }
function svgWrap(w, h, body) {
  return '<svg class="fig" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" font-family="sans-serif" font-size="13" fill="none" stroke="' + FIGC.fg +
    '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';
}
function svgText(x, y, str, o) {
  o = o || {};
  return '<text x="' + f1(x) + '" y="' + f1(y) + '" text-anchor="' + (o.anchor || 'middle') + '" dominant-baseline="central" stroke="#000" stroke-width="3" paint-order="stroke" fill="' + figColor(o.color) + '"' + (o.size ? ' font-size="' + o.size + '"' : '') +
    (o.tex ? ' data-tex="' + escH(o.tex) + '"' : '') + '>' + escH(str) + '</text>';      // data-tex: 公式カードの 図だけ(KaTeX を 重ねる。cardTexFigs)
}
function svgAttr(o) { o = o || {}; return (o.dash ? ' stroke-dasharray="4 3"' : '') + (o.color ? ' stroke="' + figColor(o.color) + '"' : '') + (o.w ? ' stroke-width="' + o.w + '"' : ''); }
function svgLine(x1, y1, x2, y2, o) { return '<line x1="' + f1(x1) + '" y1="' + f1(y1) + '" x2="' + f1(x2) + '" y2="' + f1(y2) + '"' + svgAttr(o) + '/>'; }
function svgPts(pts) { return pts.map(function (p) { return f1(p[0]) + ',' + f1(p[1]); }).join(' '); }
/* きりのよい目盛り */
function niceAxis(min, max, target) {
  const range = (max - min) || 1, rough = range / (target || 5), pow = Math.pow(10, Math.floor(Math.log10(rough)));
  const step = [1, 2, 5, 10].filter(function (m) { return m * pow >= rough - 1e-12; })[0] * pow;
  let lo = Math.floor(min / step + 1e-9) * step, hi = Math.ceil(max / step - 1e-9) * step;
  if (hi <= lo) hi = lo + step;
  return axisTicks(lo, hi, step);
}
function axisTicks(lo, hi, step) {
  const n = Math.max(1, Math.min(60, Math.round((hi - lo) / step))), ticks = [];
  for (let i = 0; i <= n; i++) ticks.push(parseFloat((lo + i * step).toFixed(6)));
  return { lo: lo, hi: hi, step: step, ticks: ticks };
}
/* 図形の計算の道具(コースで使う)。点は [x, y]、角は度、y は上向き */
const geo = {
  on: function (c, r, deg) { const t = deg * Math.PI / 180; return [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)]; },
  dist: function (a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); },
  mid: function (a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; },
  lerp: function (a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; },
  /* 円周上の点 p での接線(p から両側へ l1、l2 の長さ) */
  tangentAt: function (c, p, l1, l2) {
    const d = geo.dist(c, p) || 1, u = [-(p[1] - c[1]) / d, (p[0] - c[0]) / d];
    if (l2 === undefined) l2 = l1;
    return [[p[0] - u[0] * l1, p[1] - u[1] * l1], [p[0] + u[0] * l2, p[1] + u[1] * l2]];
  },
  /* 円の外の点 P から引いた 2本の接線の接点(外になければ null) */
  tangentFrom: function (c, r, P) {
    const d = geo.dist(c, P); if (d <= r) return null;
    const a = Math.acos(r / d) * 180 / Math.PI, base = Math.atan2(P[1] - c[1], P[0] - c[0]) * 180 / Math.PI;
    return [geo.on(c, r, base + a), geo.on(c, r, base - a)];
  },
  /* 直線 ab と 直線 cd の交点(平行なら null) */
  meet: function (a, b, c, d) {
    const x1 = b[0] - a[0], y1 = b[1] - a[1], x2 = d[0] - c[0], y2 = d[1] - c[1], den = x1 * y2 - y1 * x2;
    if (Math.abs(den) < 1e-12) return null;
    const t = ((c[0] - a[0]) * y2 - (c[1] - a[1]) * x2) / den;
    return [a[0] + x1 * t, a[1] + y1 * t];
  },
  foot: function (p, a, b) { const x = b[0] - a[0], y = b[1] - a[1], t = ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y); return [a[0] + x * t, a[1] + y * t]; },
  /* 3点を通る円 { c, r }(一直線上なら null) */
  circum: function (a, b, c) {
    const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
    if (Math.abs(d) < 1e-12) return null;
    const A = a[0] * a[0] + a[1] * a[1], B = b[0] * b[0] + b[1] * b[1], C = c[0] * c[0] + c[1] * c[1];
    const o = [(A * (b[1] - c[1]) + B * (c[1] - a[1]) + C * (a[1] - b[1])) / d, (A * (c[0] - b[0]) + B * (a[0] - c[0]) + C * (b[0] - a[0])) / d];
    return { c: o, r: geo.dist(o, a) };
  },
  /* ∠a-at-b の大きさ(0〜180 度) */
  angleDeg: function (at, a, b) {
    const u = [a[0] - at[0], a[1] - at[1]], v = [b[0] - at[0], b[1] - at[1]];
    return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]))))) * 180 / Math.PI;
  },
  /* y = ax² + bx + c のグラフの点の列 */
  parabola: function (a, b, c, x0, x1, n) { const pts = []; n = n || 40; for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n; pts.push([x, a * x * x + b * x + c]); } return pts; }
};
const POSDIR = { e: 0, ne: 45, n: 90, nw: 135, w: 180, sw: 225, s: 270, se: 315 };
function figGeo(f) {
  const items = f.items || [], P = [];
  items.forEach(function (it) {
    if (it.t === 'circle') { P.push([it.c[0] - it.r, it.c[1] - it.r], [it.c[0] + it.r, it.c[1] + it.r]); return; }
    if (it.t === 'axis') { P.push([it.x[0], 0], [it.x[1], 0]); if (it.y) P.push([0, it.y[0]], [0, it.y[1]]); return; }
    if (it.t === 'angle' || it.t === 'right') { P.push(it.at); return; }
    ['a', 'b', 'p'].forEach(function (k) { if (it[k]) P.push(it[k]); });
    (it.pts || []).forEach(function (p) { P.push(p); });
  });
  let v = f.view;
  if (!v) {
    v = P.length ? [Infinity, Infinity, -Infinity, -Infinity] : [0, 0, 1, 1];
    P.forEach(function (p) { v[0] = Math.min(v[0], p[0]); v[1] = Math.min(v[1], p[1]); v[2] = Math.max(v[2], p[0]); v[3] = Math.max(v[3], p[1]); });
  } else v = v.slice();
  if (v[2] - v[0] < 1e-9) { v[0] -= 1; v[2] += 1; }
  if (v[3] - v[1] < 1e-9) { v[1] -= 1; v[3] += 1; }
  const W = 300, m = f.pad === undefined ? 28 : f.pad, maxH = f.maxH || 230;
  let sc = (W - 2 * m) / (v[2] - v[0]);
  if ((v[3] - v[1]) * sc + 2 * m > maxH) sc = (maxH - 2 * m) / (v[3] - v[1]);
  const H = Math.round((v[3] - v[1]) * sc + 2 * m), ox = (W - (v[2] - v[0]) * sc) / 2;
  const X = function (x) { return ox + (x - v[0]) * sc; }, Y = function (y) { return H - m - (y - v[1]) * sc; };
  const cl = function (val, lo, hi) { return Math.max(lo, Math.min(hi, val)); };
  let out = '';
  items.forEach(function (it) {
    if (it.t === 'circle') out += '<circle cx="' + f1(X(it.c[0])) + '" cy="' + f1(Y(it.c[1])) + '" r="' + f1(it.r * sc) + '"' + svgAttr(it) + '/>';
    else if (it.t === 'seg') {
      out += svgLine(X(it.a[0]), Y(it.a[1]), X(it.b[0]), Y(it.b[1]), it);
      if (it.label !== undefined) {
        const mx = (X(it.a[0]) + X(it.b[0])) / 2, my = (Y(it.a[1]) + Y(it.b[1])) / 2, dx = X(it.b[0]) - X(it.a[0]), dy = Y(it.b[1]) - Y(it.a[1]), L = Math.hypot(dx, dy) || 1, sd = (it.side || 1) * 12;
        out += svgText(cl(mx - dy / L * sd, 8, W - 8), cl(my + dx / L * sd, 8, H - 8), String(it.label), { color: it.lcolor || it.color, tex: it.tex });
      }
    } else if (it.t === 'line') {                 // 直線: 図の枠いっぱいまで のばす
      const e = (m - 8) / sc, bx = [v[0] - e, v[2] + e], by = [v[1] - e, v[3] + e], dx = it.b[0] - it.a[0], dy = it.b[1] - it.a[1];
      let t0 = -1e9, t1 = 1e9;
      [[dx, it.a[0], bx], [dy, it.a[1], by]].forEach(function (q) {
        if (Math.abs(q[0]) < 1e-12) return;
        const ta = (q[2][0] - q[1]) / q[0], tb = (q[2][1] - q[1]) / q[0];
        t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb));
      });
      if (t1 > t0 && t0 > -1e8 && t1 < 1e8) out += svgLine(cl(X(it.a[0] + dx * t0), 0, W), cl(Y(it.a[1] + dy * t0), 0, H), cl(X(it.a[0] + dx * t1), 0, W), cl(Y(it.a[1] + dy * t1), 0, H), it);
    } else if (it.t === 'poly') out += '<polygon points="' + svgPts(it.pts.map(function (p) { return [X(p[0]), Y(p[1])]; })) + '"' + (it.fill ? ' fill="' + FIGC.fill + '"' : '') + svgAttr(it) + '/>';
    else if (it.t === 'curve') out += '<polyline points="' + svgPts(it.pts.map(function (p) { return [cl(X(p[0]), 0, W), cl(Y(p[1]), 0, H)]; })) + '"' + svgAttr(it) + '/>';
    else if (it.t === 'point') {
      const x = X(it.p[0]), y = Y(it.p[1]);
      if (it.dot !== false) out += '<circle cx="' + f1(x) + '" cy="' + f1(y) + '" r="2.6" fill="' + figColor(it.color) + '" stroke="none"/>';
      if (it.label !== undefined) {
        let d = it.away ? Math.atan2(it.p[1] - it.away[1], it.p[0] - it.away[0]) : (typeof it.dir === 'number' ? it.dir : POSDIR[it.pos] === undefined ? 90 : POSDIR[it.pos]) * Math.PI / 180;
        out += svgText(cl(x + Math.cos(d) * 13, 8, W - 8), cl(y - Math.sin(d) * 13, 8, H - 8), String(it.label), { color: it.color, tex: it.tex });
      }
    } else if (it.t === 'angle') {                // 角の印(小さい弧)と ラベル
      const a0 = Math.atan2(it.a[1] - it.at[1], it.a[0] - it.at[0]), a1 = Math.atan2(it.b[1] - it.at[1], it.b[0] - it.at[0]);
      let d = a1 - a0; while (d > Math.PI) d -= 2 * Math.PI; while (d <= -Math.PI) d += 2 * Math.PI;
      const R = it.r || 17, cx = X(it.at[0]), cy = Y(it.at[1]), pts = [];
      for (let k = 0; k <= 12; k++) { const t = a0 + d * k / 12; pts.push([cx + R * Math.cos(t), cy - R * Math.sin(t)]); }
      out += '<polyline points="' + svgPts(pts) + '"' + svgAttr(it) + '/>';
      if (it.label !== undefined) { const t = a0 + d / 2; out += svgText(cl(cx + (R + 13) * Math.cos(t), 8, W - 8), cl(cy - (R + 13) * Math.sin(t), 8, H - 8), String(it.label), { color: it.color }); }
    } else if (it.t === 'right') {                // 直角の印
      const cx = X(it.at[0]), cy = Y(it.at[1]);
      const un = function (p) { const dx = X(p[0]) - cx, dy = Y(p[1]) - cy, L = Math.hypot(dx, dy) || 1; return [dx / L * 9, dy / L * 9]; }, u = un(it.a), w = un(it.b);
      out += '<polyline points="' + svgPts([[cx + u[0], cy + u[1]], [cx + u[0] + w[0], cy + u[1] + w[1]], [cx + w[0], cy + w[1]]]) + '"' + svgAttr(it) + '/>';
    } else if (it.t === 'text') out += svgText(cl(X(it.p[0]), 8, W - 8), cl(Y(it.p[1]), 8, H - 8), String(it.s), { color: it.color, size: it.size, tex: it.tex });
    else if (it.t === 'axis') {
      const x0 = X(it.x[0]) - 6, x1 = X(it.x[1]) + 10, y0 = Y(0), tx = it.tex || {};       // tex: { x, y, O }(公式カードの 図だけ)
      out += svgLine(x0, y0, x1, y0, { color: 'dim' }) + '<polyline points="' + svgPts([[x1 - 5, y0 - 3], [x1, y0], [x1 - 5, y0 + 3]]) + '" stroke="' + FIGC.dim + '"/>' + svgText(Math.min(W - 8, x1 + 7), y0, it.xl || 'x', { color: 'dim', size: 12, tex: tx.x });
      if (it.y) {
        const xx = X(0), ya = Y(it.y[0]) + 6, yb = Y(it.y[1]) - 10;
        out += svgLine(xx, ya, xx, yb, { color: 'dim' }) + '<polyline points="' + svgPts([[xx - 3, yb + 5], [xx, yb], [xx + 3, yb + 5]]) + '" stroke="' + FIGC.dim + '"/>' + svgText(xx, Math.max(8, yb - 8), it.yl || 'y', { color: 'dim', size: 12, tex: tx.y }) + svgText(xx - 8, y0 + 9, 'O', { color: 'dim', size: 12, tex: tx.O });
      }
    } else throw new Error('図の部品の種類が ちがいます: ' + it.t);
  });
  return svgWrap(W, H, out);
}
/* 空間図形の見取り図。verts: { A: [x, y, z] }(x 右、y 奥、z 上)、edges: ['AB', …]、faces: [['A','B','C','D'], …](かくれた辺を破線にするのに使う) */
function edgeEnds(e) { return typeof e === 'string' ? [e[0], e[1]] : [e[0], e[1]]; }
function edgeKey(e) { const p = edgeEnds(e); return p[0] < p[1] ? p[0] + p[1] : p[1] + p[0]; }
function figSolid(f) {
  const k = 0.45, ca = Math.cos(35 * Math.PI / 180), sa = Math.sin(35 * Math.PI / 180), names = Object.keys(f.verts), p2 = {};
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const cen = [0, 0, 0];
  names.forEach(function (n) {
    const q = f.verts[n]; p2[n] = [q[0] + k * ca * q[1], q[2] + k * sa * q[1]];
    x0 = Math.min(x0, p2[n][0]); x1 = Math.max(x1, p2[n][0]); y0 = Math.min(y0, p2[n][1]); y1 = Math.max(y1, p2[n][1]);
    cen[0] += q[0] / names.length; cen[1] += q[1] / names.length; cen[2] += q[2] / names.length;
  });
  if (x1 - x0 < 1e-9) x1 = x0 + 1; if (y1 - y0 < 1e-9) y1 = y0 + 1;
  const W = 300, m = 30, maxH = f.maxH || 220;
  let sc = (W - 2 * m) / (x1 - x0); if ((y1 - y0) * sc + 2 * m > maxH) sc = (maxH - 2 * m) / (y1 - y0);
  const H = Math.round((y1 - y0) * sc + 2 * m), ox = (W - (x1 - x0) * sc) / 2;
  const S = function (n) { if (!p2[n]) throw new Error('頂点がありません: ' + n); return [ox + (p2[n][0] - x0) * sc, H - m - (p2[n][1] - y0) * sc]; };
  /* 見える面: 外向きの法線が 手前を向いている面 */
  const seen = {}, inFace = {}, dir = [-k * ca, 1, -k * sa];
  (f.faces || []).forEach(function (face) {
    const nrm = [0, 0, 0], fc = [0, 0, 0];
    face.forEach(function (n, i) {
      const a = f.verts[n], b = f.verts[face[(i + 1) % face.length]];
      nrm[0] += (a[1] - b[1]) * (a[2] + b[2]); nrm[1] += (a[2] - b[2]) * (a[0] + b[0]); nrm[2] += (a[0] - b[0]) * (a[1] + b[1]);
      fc[0] += a[0] / face.length; fc[1] += a[1] / face.length; fc[2] += a[2] / face.length;
    });
    if (nrm[0] * (fc[0] - cen[0]) + nrm[1] * (fc[1] - cen[1]) + nrm[2] * (fc[2] - cen[2]) < 0) { nrm[0] = -nrm[0]; nrm[1] = -nrm[1]; nrm[2] = -nrm[2]; }
    const vis = nrm[0] * dir[0] + nrm[1] * dir[1] + nrm[2] * dir[2] < -1e-9;
    face.forEach(function (n, i) { const key = edgeKey([n, face[(i + 1) % face.length]]); inFace[key] = 1; if (vis) seen[key] = 1; });
  });
  const hidden = function (e) { const key = edgeKey(e); return !!inFace[key] && !seen[key]; };
  const marks = {}; (f.mark || []).forEach(function (e) { marks[edgeKey(e)] = 1; });
  let out = '';
  (f.shade || []).forEach(function (face) { out += '<polygon points="' + svgPts(face.map(S)) + '" fill="' + FIGC.fill + '" stroke="none"/>'; });
  const draw = function (e, o) { const p = edgeEnds(e), a = S(p[0]), b = S(p[1]); return svgLine(a[0], a[1], b[0], b[1], o); };
  (f.edges || []).forEach(function (e) { if (hidden(e) && !marks[edgeKey(e)]) out += draw(e, { dash: true, color: 'dim', w: 1.2 }); });
  (f.edges || []).forEach(function (e) { if (!hidden(e) && !marks[edgeKey(e)]) out += draw(e); });
  (f.segs || []).forEach(function (sg) { const o = Array.isArray(sg) || typeof sg === 'string' ? { e: sg } : sg; out += draw(o.e, { dash: o.dash !== false, color: o.color || 'acc2' }); });
  (f.mark || []).forEach(function (e) { out += draw(e, { color: 'acc', w: 3, dash: hidden(e) }); });
  if (f.labels !== false) {
    /* 頂点の名前: まわり 24 方向のうち、かいてある線(辺・対角線)と ほかの名前から いちばん離れた場所に置く */
    const c2 = [0, 0], lines = [], placed = [];
    names.forEach(function (n) { const q = S(n); c2[0] += q[0] / names.length; c2[1] += q[1] / names.length; });
    (f.edges || []).concat(f.mark || []).concat((f.segs || []).map(function (sg) { return Array.isArray(sg) || typeof sg === 'string' ? sg : sg.e; })).forEach(function (e) { const pe = edgeEnds(e); lines.push([S(pe[0]), S(pe[1])]); });
    const dseg = function (pt, a, b) {
      const vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy, t = L2 ? Math.max(0, Math.min(1, ((pt[0] - a[0]) * vx + (pt[1] - a[1]) * vy) / L2)) : 0;
      return Math.hypot(pt[0] - a[0] - vx * t, pt[1] - a[1] - vy * t);
    };
    names.forEach(function (n) {
      const q = S(n); let best = null, bs = -1;
      [14, 18, 23].forEach(function (rad) {
        for (let k2 = 0; k2 < 36; k2++) {
          const t = k2 * Math.PI / 18, pt = [q[0] + Math.cos(t) * rad, q[1] - Math.sin(t) * rad];
          if (pt[0] < 8 || pt[0] > W - 8 || pt[1] < 9 || pt[1] > H - 9) continue;
          let sc2 = 1e9;
          lines.forEach(function (ln) { sc2 = Math.min(sc2, dseg(pt, ln[0], ln[1])); });
          placed.forEach(function (o) { sc2 = Math.min(sc2, Math.hypot(pt[0] - o[0], pt[1] - o[1]) - 6); });
          names.forEach(function (o) { if (o !== n) { const w = S(o); sc2 = Math.min(sc2, Math.hypot(pt[0] - w[0], pt[1] - w[1])); } });
          /* 10px 離れていれば じゅうぶん。そのうえで 頂点に近く、図の外側にある場所を えらぶ */
          sc2 = Math.min(sc2, 10) - 0.05 * (rad - 14) + 0.001 * Math.hypot(pt[0] - c2[0], pt[1] - c2[1]);
          if (sc2 > bs) { bs = sc2; best = pt; }
        }
      });
      if (!best) best = [Math.max(8, Math.min(W - 8, q[0])), Math.max(9, Math.min(H - 9, q[1] - 14))];
      placed.push(best); out += svgText(best[0], best[1], n);
    });
  }
  return svgWrap(W, H, out);
}
/* 見取り図のもと(頂点・辺・面)を作る。コースで Object.assign して mark などを足す */
const solids = {
  /* 直方体 ABCD-EFGH(ABCD が上の面、A の真下が E) */
  cuboid: function (a, b, c, names) {
    const n = names || 'ABCDEFGH', v = {}, pos = [[0, b, c], [0, 0, c], [a, 0, c], [a, b, c], [0, b, 0], [0, 0, 0], [a, 0, 0], [a, b, 0]];
    pos.forEach(function (p, i) { v[n[i]] = p; });
    const E = function (i, j) { return n[i] + n[j]; }, F = function (l) { return l.map(function (i) { return n[i]; }); };
    return { type: 'solid', verts: v, edges: [E(0, 1), E(1, 2), E(2, 3), E(3, 0), E(4, 5), E(5, 6), E(6, 7), E(7, 4), E(0, 4), E(1, 5), E(2, 6), E(3, 7)],
      faces: [F([0, 1, 2, 3]), F([4, 5, 6, 7]), F([0, 1, 5, 4]), F([1, 2, 6, 5]), F([2, 3, 7, 6]), F([3, 0, 4, 7])] };
  },
  /* 正 n 角柱(上の面の名前が先。例: 三角柱 ABC-DEF) */
  prism: function (n, r, h, names) {
    const nm = names || 'ABCDEFGHIJKL', v = {}, edges = [], faces = [[], []];
    for (let i = 0; i < n; i++) {
      const t = (210 + 360 * i / n) * Math.PI / 180, x = r * Math.cos(t), y = r * Math.sin(t) + r;
      v[nm[i]] = [x, y, h]; v[nm[n + i]] = [x, y, 0];
      edges.push(nm[i] + nm[(i + 1) % n], nm[n + i] + nm[n + (i + 1) % n], nm[i] + nm[n + i]);
      faces[0].push(nm[i]); faces[1].push(nm[n + i]); faces.push([nm[i], nm[(i + 1) % n], nm[n + (i + 1) % n], nm[n + i]]);
    }
    return { type: 'solid', verts: v, edges: edges, faces: faces };
  },
  /* 正 n 角錐(頂点 O、底面 ABC…) */
  pyramid: function (n, r, h, names) {
    const nm = names || 'OABCDEFGH', v = {}, edges = [], faces = [[]];
    v[nm[0]] = [0, r, h];
    for (let i = 0; i < n; i++) {
      const t = (225 + 360 * i / n) * Math.PI / 180;
      v[nm[1 + i]] = [r * Math.cos(t), r * Math.sin(t) + r, 0];
      edges.push(nm[1 + i] + nm[1 + (i + 1) % n], nm[0] + nm[1 + i]);
      faces[0].push(nm[1 + i]); faces.push([nm[0], nm[1 + i], nm[1 + (i + 1) % n]]);
    }
    return { type: 'solid', verts: v, edges: edges, faces: faces };
  }
};
/* 箱ひげ図。rows: [{ label, v: [最小, Q1, 中央, Q3, 最大], out: [外れ値] }]、axis: [左, 右, 目盛りの間隔]、minor: 小さい目盛りの間隔 */
function figBox(f) {
  const rows = f.rows || [], all = [];
  rows.forEach(function (r) { r.v.forEach(function (x) { all.push(x); }); (r.out || []).forEach(function (x) { all.push(x); }); });
  const ax = f.axis ? axisTicks(f.axis[0], f.axis[1], f.axis[2]) : niceAxis(Math.min.apply(null, all), Math.max.apply(null, all), 6);
  const W = 300, left = rows.some(function (r) { return r.label; }) ? 44 : 18, right = 18, rowH = 36, top = 8, H = top + rows.length * rowH + (f.unit ? 44 : 34);
  const X = function (val) { return left + (val - ax.lo) / (ax.hi - ax.lo) * (W - left - right); }, base = top + rows.length * rowH + 4;
  let out = svgLine(left, base, W - right, base, { color: 'dim' });
  if (f.minor) for (let i = 0, n = Math.min(200, Math.round((ax.hi - ax.lo) / f.minor)); i <= n; i++) { const x = X(ax.lo + i * f.minor); out += svgLine(x, base, x, base + 3, { color: 'dim', w: 1 }); }
  ax.ticks.forEach(function (t) { out += svgLine(X(t), base, X(t), base + 6, { color: 'dim' }) + svgText(X(t), base + 16, figNum(t), { color: 'dim', size: 11 }); });
  if (f.unit) out += svgText(W - right, base + 30, f.unit, { color: 'dim', size: 11, anchor: 'end' });
  rows.forEach(function (r, i) {
    const y = top + i * rowH + rowH / 2, hh = 10, q = r.v.map(X);
    out += svgLine(q[0], y, q[1], y) + svgLine(q[3], y, q[4], y) + svgLine(q[0], y - 5, q[0], y + 5) + svgLine(q[4], y - 5, q[4], y + 5) +
      '<rect x="' + f1(q[1]) + '" y="' + f1(y - hh) + '" width="' + f1(Math.max(0, q[3] - q[1])) + '" height="' + (hh * 2) + '" fill="' + FIGC.fill + '"/>' + svgLine(q[2], y - hh, q[2], y + hh, { color: 'acc', w: 2.2 });
    (r.out || []).forEach(function (o) { out += '<circle cx="' + f1(X(o)) + '" cy="' + f1(y) + '" r="3"/>'; });
    if (r.label) out += svgText(left - 8, y, r.label, { anchor: 'end', size: 12 });
  });
  return svgWrap(W, H, out);
}
/* 散布図。pts: [[x, y], …]、xr / yr: [最小, 最大, 目盛り](なければ自動)、xl / yl: 軸の名前 */
function figScatter(f) {
  const xs = f.pts.map(function (p) { return p[0]; }), ys = f.pts.map(function (p) { return p[1]; });
  const ax = f.xr ? axisTicks(f.xr[0], f.xr[1], f.xr[2]) : niceAxis(Math.min.apply(null, xs), Math.max.apply(null, xs), 5), ay = f.yr ? axisTicks(f.yr[0], f.yr[1], f.yr[2]) : niceAxis(Math.min.apply(null, ys), Math.max.apply(null, ys), 5);
  const W = 300, H = 220, l = 40, r = 14, t = 12, b = 34;
  const X = function (v) { return l + (v - ax.lo) / (ax.hi - ax.lo) * (W - l - r); }, Y = function (v) { return H - b - (v - ay.lo) / (ay.hi - ay.lo) * (H - t - b); };
  let out = '<rect x="' + l + '" y="' + t + '" width="' + (W - l - r) + '" height="' + (H - t - b) + '" stroke="' + FIGC.dim + '"/>';
  ax.ticks.forEach(function (v) { out += svgLine(X(v), H - b, X(v), H - b + 5, { color: 'dim' }) + svgText(X(v), H - b + 14, figNum(v), { color: 'dim', size: 11 }); });
  ay.ticks.forEach(function (v) { out += svgLine(l - 5, Y(v), l, Y(v), { color: 'dim' }) + svgText(l - 8, Y(v), figNum(v), { color: 'dim', size: 11, anchor: 'end' }); });
  f.pts.forEach(function (p) { out += '<circle cx="' + f1(X(p[0])) + '" cy="' + f1(Y(p[1])) + '" r="3.2" fill="' + FIGC.acc + '" stroke="none"/>'; });
  out += svgText((l + W - r) / 2, H - 7, f.xl || 'x', { size: 12 }) + svgText(10, t + 6, f.yl || 'y', { size: 12 });
  return svgWrap(W, H, out);
}
/* ヒストグラム。start: 最初の階級の左はし、width: 階級の幅、freqs: 度数の列 */
function figHist(f) {
  const n = f.freqs.length, ay = f.max ? axisTicks(0, f.max, f.max <= 12 ? 2 : 5) : niceAxis(0, Math.max.apply(null, f.freqs.concat([1])), 5), W = 300, H = 200, l = 34, r = 14, t = 14, b = 34;
  const bw = (W - l - r) / n, Y = function (v) { return H - b - v / ay.hi * (H - t - b); };
  let out = '';
  ay.ticks.forEach(function (v) { if (v !== Math.round(v)) return; out += svgLine(l, Y(v), W - r, Y(v), { color: 'dim', w: 0.6, dash: v > 0 }) + svgText(l - 7, Y(v), figNum(v), { color: 'dim', size: 11, anchor: 'end' }); });
  f.freqs.forEach(function (v, i) { out += '<rect x="' + f1(l + i * bw) + '" y="' + f1(Y(v)) + '" width="' + f1(bw) + '" height="' + f1(Y(0) - Y(v)) + '" fill="' + FIGC.fill + '"/>'; });
  const every = n > 8 ? 2 : 1;
  for (let i = 0; i <= n; i += every) out += svgText(l + i * bw, H - b + 12, figNum(f.start + i * f.width), { color: 'dim', size: 11 });
  out += svgLine(l, H - b, W - r, H - b) + svgText(W - r, H - 7, f.xl || '', { size: 12, anchor: 'end' }) + svgText(l, 6, f.yl || '', { size: 12, anchor: 'start' });
  return svgWrap(W, H, out);
}
/* 表(度数分布表など)。head: 見出しの行、rows: [[…], …] */
function figTable(f) {
  const rows = (f.head ? [f.head] : []).concat(f.rows || []), cols = Math.max.apply(null, rows.map(function (r) { return r.length; }).concat([1])), W = 300, rh = 24, cw = (W - 2) / cols, H = rows.length * rh + 2;
  let out = '<rect x="1" y="1" width="' + (W - 2) + '" height="' + (H - 2) + '"/>';
  rows.forEach(function (r, i) {
    if (i) out += svgLine(1, 1 + i * rh, W - 1, 1 + i * rh, { w: f.head && i === 1 ? 1.6 : 0.8 });
    r.forEach(function (c, j) { out += svgText(1 + j * cw + cw / 2, 1 + i * rh + rh / 2, String(c), { color: f.head && i === 0 ? 'acc' : undefined, size: 12 }); });
  });
  for (let j = 1; j < cols; j++) out += svgLine(1 + j * cw, 1, 1 + j * cw, H - 1, { w: 0.8 });
  return svgWrap(W, H, out);
}
function figureSVG(fig) {
  if (!fig || typeof fig !== 'object') throw new Error('図のデータが ありません');
  const fn = { geo: figGeo, solid: figSolid, boxplot: figBox, scatter: figScatter, hist: figHist, table: figTable }[fig.type];
  if (!fn) throw new Error('図の種類が ちがいます: ' + fig.type);
  const svg = fn(fig);
  if (/NaN|Infinity|undefined/.test(svg)) throw new Error('図に 計算できない数が あります(' + fig.type + ')');
  return svg;
}

/* ===== 3c. 入力の種類 =====
 * form(空欄に数を入れる。これまでの形)/ choice(選ぶ)/ order(タップした順に並べる)/ ineq(不等式の形をえらんで 空欄を うめる) */
const KANA = ['ア', 'イ', 'ウ', 'エ', 'オ', 'カ', 'キ', 'ク'], CNUM = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩', '⑪', '⑫'];
const SHAPES = { between: 2, outside: 2, gt: 1, lt: 1, point: 1, except: 1, all: 0, none: 0 };     // 形 → 空欄の数
const SHAPE_ORDER = ['between', 'outside', 'gt', 'lt', 'point', 'except', 'all', 'none'];
/* 不等式の答えのマークアップ。a、b は 入れる文字列(□ や 値) */
function shapeMarkup(kind, eq, v, a, b) {
  const lt = eq ? '≦' : '<', gt = eq ? '≧' : '>';
  switch (kind) {
    case 'between': return a + ' ' + lt + ' ' + v + ' ' + lt + ' ' + b;
    case 'outside': return v + ' ' + lt + ' ' + a + ', ' + b + ' ' + lt + ' ' + v;
    case 'gt': return v + ' ' + gt + ' ' + a;
    case 'lt': return v + ' ' + lt + ' ' + a;
    case 'point': return v + ' = ' + a;
    case 'except': return a + ' 以外の すべての実数';
    case 'all': return 'すべての実数';
    case 'none': return '解なし';
  }
  throw new Error('不等式の形が ちがいます: ' + kind);
}
function solMarkup(sol, v) { return shapeMarkup(sol.kind, !!sol.eq, v || 'x', sol.a === undefined ? '' : answerMarkup(sol.a), sol.b === undefined ? '' : answerMarkup(sol.b)); }
/* x が その答え(範囲)に 入っているか */
/* letters: 答えが 文字(α、β)のときに、検算で使う数値 { α: 1, β: 4 } */
function solNum(raw, letters) { const v = parseValue(raw); return v.letter ? (letters || {})[v.letter] : v.num; }
function solContains(sol, x, letters) {
  const a = sol.a === undefined ? NaN : solNum(sol.a, letters), b = sol.b === undefined ? NaN : solNum(sol.b, letters), e = !!sol.eq;
  switch (sol.kind) {
    case 'between': return e ? (a <= x && x <= b) : (a < x && x < b);
    case 'outside': return e ? (x <= a || b <= x) : (x < a || b < x);
    case 'gt': return e ? x >= a : x > a;
    case 'lt': return e ? x <= a : x < a;
    case 'point': return x === a;
    case 'except': return x !== a;
    case 'all': return true;
    case 'none': return false;
  }
  return false;
}
/* 同じ範囲を表す 別の書き方を そろえる(x<2, 2<x は「2 以外のすべての実数」と同じ、など) */
function solNorm(kind, eq, ka, kb) {
  if (kind === 'all' || kind === 'none') return kind;
  if (kind === 'point' || kind === 'except') return kind + '|' + ka;
  if (kind === 'outside' && ka === kb) return eq ? 'all' : 'except|' + ka;
  if (kind === 'between' && ka === kb) return eq ? 'point|' + ka : 'none';
  return kind + '|' + (eq ? 1 : 0) + '|' + ka + (SHAPES[kind] === 2 ? '|' + kb : '');
}
function judgeSol(q, inp, rat) {
  const n = SHAPES[inp.kind]; if (n === undefined) return { result: 'invalid', index: 0 };
  const vals = (inp.raws || []).slice(0, n).map(parseValue);
  for (let i = 0; i < n; i++) if (!vals[i]) return { result: 'invalid', index: i };
  const keys = vals.map(function (x) { return x.key; }), c = q.sol;
  const ck = [c.a, c.b].map(function (x) { return x === undefined ? '' : parseValue(x).key; });
  if (solNorm(inp.kind, !!inp.eq, keys[0], keys[1]) === solNorm(c.kind, !!c.eq, ck[0], ck[1])) return formResult(vals, inp.raws, rat);
  const ms = q.mistakes || [];
  for (let i = 0; i < ms.length; i++) {
    const sm = ms[i].sol; if (!sm || sm.kind !== inp.kind) continue;
    if (sm.eq !== undefined && SHAPES[sm.kind] > 0 && sm.kind !== 'point' && sm.kind !== 'except' && !!sm.eq !== !!inp.eq) continue;
    if (sm.a !== undefined && sm.a !== '*' && (parseValue(sm.a) || {}).key !== keys[0]) continue;
    if (sm.b !== undefined && sm.b !== '*' && (parseValue(sm.b) || {}).key !== keys[1]) continue;
    return { result: 'wrong', mistake: ms[i] };
  }
  return { result: 'wrong' };
}
/* どの入力の種類でも使える判定。inp は form: 文字列の列 / choice: えらんだ番号の列 / order: タップした順(もとの番号)/ ineq: { kind, eq, raws }。
   rat = true: 有理化が いる 所(formResult) */
function judgeAny(q, inp, rat) {
  const kind = q.input || 'form';
  if (kind === 'form' || kind === 'table') return judge(q, inp, rat);
  if (kind === 'ineq') return judgeSol(q, inp, rat);
  if (kind === 'boxplot' || kind === 'hist' || kind === 'scatter') return judgeDraw(q, inp);
  if (kind === 'order') {
    if (inp.length === q.order.length && inp.every(function (x, i) { return x === i; })) return { result: 'correct' };
    const ms = q.mistakes || [];
    for (let i = 0; i < ms.length; i++) if (ms[i].order && ms[i].order.length === inp.length && ms[i].order.every(function (x, k) { return x === inp[k]; })) return { result: 'wrong', mistake: ms[i] };
    return { result: 'wrong' };
  }
  const pick = inp.slice().sort(function (a, b) { return a - b; }), okIdx = [];
  q.choice.forEach(function (c, i) { if (c.ok) okIdx.push(i); });
  if (pick.length === okIdx.length && pick.every(function (x, i) { return x === okIdx[i]; })) return { result: 'correct' };
  for (let i = 0; i < pick.length; i++) { const c = q.choice[pick[i]]; if (c && !c.ok && c.tag) return { result: 'wrong', mistake: { tag: c.tag, msg: c.msg || '' } }; }
  if (q.multi && pick.length && pick.every(function (x) { return q.choice[x] && q.choice[x].ok; })) return { result: 'wrong', mistake: { tag: 'choice-missing', msg: q.missingMsg || 'えらんだものは 合っている。まだ ほかにも あるよ(数え落としに 注意)' } };
  return { result: 'wrong' };
}
/* 正解の入力・まちがいの入力の例(テストと 動作確認に使う) */
function correctInput(q) {
  const kind = q.input || 'form';
  if (kind === 'form' || kind === 'table') return q.answers.slice();
  if (q.plot) return plotVal(q.plot).map(function (x) { return Array.isArray(x) ? x.slice() : x; });
  if (kind === 'order') return q.order.map(function (_, i) { return i; });
  if (kind === 'ineq') return { kind: q.sol.kind, eq: !!q.sol.eq, raws: [q.sol.a, q.sol.b].filter(function (x) { return x !== undefined; }) };
  const out = []; q.choice.forEach(function (c, i) { if (c.ok) out.push(i); }); return out;
}
function wrongInput(q) {
  const kind = q.input || 'form';
  if (q.plot) { const c = plotVal(q.plot); return q.plot.type === 'scatter' ? c.slice(1) : q.plot.type === 'hist' ? c.map(function (x, i) { return i === 0 ? (x < histMax(q.plot) ? x + 1 : x - 1) : x; }) : c.map(function (x, i) { return i === 2 ? (x - plotStep(q.plot) >= c[1] ? fix6(x - plotStep(q.plot)) : fix6(x + plotStep(q.plot))) : x; }); }
  if (kind === 'form' || kind === 'table') { const m = (q.mistakes || [])[0]; return m ? m.answers.map(function (x, i) { return x === '*' ? q.answers[i] : x; }) : q.answers.map(function () { return '9999'; }); }
  if (kind === 'order') return q.order.map(function (_, i) { return q.order.length - 1 - i; });
  if (kind === 'ineq') return { kind: q.sol.kind === 'none' ? 'all' : 'none', eq: false, raws: [] };
  for (let i = 0; i < q.choice.length; i++) if (!q.choice[i].ok) return [i];
  return [];
}
/* 正解を 表示用のマークアップにする */
function answerText(q) {
  const kind = q.input || 'form';
  if (kind === 'form') return fillForm(q.form, q.answers, q.answerShow);
  if (kind === 'table') return q.answers.map(answerMarkup).join(', ');
  if (kind === 'boxplot') return q.plot.v.map(function (x, i) { return BOXN[i] + ' ' + figNum(x); }).join('、');
  if (kind === 'hist') return '度数 ' + q.plot.freqs.join(', ');
  if (kind === 'scatter') return q.plot.pts.map(function (pt) { return '(' + figNum(pt[0]) + ', ' + figNum(pt[1]) + ')'; }).join(' ');
  if (kind === 'ineq') return solMarkup(q.sol, q.solVar);
  if (kind === 'order') return q.order.map(function (_, i) { return KANA[q.orderShow.indexOf(i)]; }).join(' → ');
  return q.choice.map(function (c, i) { return c.ok ? CNUM[i] + (c.text ? ' ' + c.text : ' の図') : null; }).filter(function (x) { return x; }).join('、 ');
}

/* ===== 3d. 図をかく入力・表の空欄・図を選ぶ4択 =====
 * plot: { type: 'boxplot', axis: [左, 右, 目盛り], step: 置ける間隔, v: [最小, Q1, 中央, Q3, 最大] }
 *       { type: 'hist', start, width, freqs: [度数…], max: たて軸の上限 }
 *       { type: 'scatter', xr: [左, 右, 間隔], yr: [下, 上, 間隔], pts: [[x, y], …] }
 * table: { head: [...], rows: [[...], …] }  空欄のマスは { a: '答え' }
 * 画面上の位置 ⇔ 値 の計算は ここにまとめ、テストからも 同じ関数で 確かめる。 */
const BOXN = ['最小値', '第1四分位数', '中央値', '第3四分位数', '最大値'], BOXS = ['最小', 'Q1', '中央', 'Q3', '最大'];
const DRAW = { box: { W: 300, H: 118, l: 16, r: 16, base: 84 }, hist: { W: 300, H: 236, l: 30, r: 10, t: 18, b: 30 }, sc: { W: 300, H: 300, l: 34, r: 14, t: 14, b: 34 } };
function fix6(v) { return parseFloat(Number(v).toFixed(6)); }
function plotStep(p) { return p.step || p.minor || p.axis[2]; }
function plotVal(p) { return p.type === 'boxplot' ? p.v : p.type === 'hist' ? p.freqs : p.pts; }
function histMax(p) { return p.max || 10; }
function boxX(p, v) { const g = DRAW.box; return g.l + (v - p.axis[0]) / (p.axis[1] - p.axis[0]) * (g.W - g.l - g.r); }
function boxHit(p, fx) {            // タップした横の位置 → いちばん近い 置ける値
  const g = DRAW.box, st = plotStep(p), raw = p.axis[0] + (fx - g.l) / (g.W - g.l - g.r) * (p.axis[1] - p.axis[0]);
  return fix6(Math.max(p.axis[0], Math.min(p.axis[1], p.axis[0] + Math.round((raw - p.axis[0]) / st) * st)));
}
function histPos(p, i, v) { const g = DRAW.hist, bw = (g.W - g.l - g.r) / p.freqs.length; return [g.l + (i + 0.5) * bw, g.H - g.b - v / histMax(p) * (g.H - g.t - g.b)]; }
function histHit(p, fx, fy) {       // タップした位置 → { i: 階級の番号, v: 高さ }
  const g = DRAW.hist, n = p.freqs.length, i = Math.floor((fx - g.l) / ((g.W - g.l - g.r) / n));
  if (i < 0 || i >= n) return null;
  return { i: i, v: Math.max(0, Math.min(histMax(p), Math.round((g.H - g.b - fy) / (g.H - g.t - g.b) * histMax(p)))) };
}
function scPos(p, x, y) { const g = DRAW.sc; return [g.l + (x - p.xr[0]) / (p.xr[1] - p.xr[0]) * (g.W - g.l - g.r), g.H - g.b - (y - p.yr[0]) / (p.yr[1] - p.yr[0]) * (g.H - g.t - g.b)]; }
function scHit(p, fx, fy) {         // タップした位置 → いちばん近い 方眼の交点 [x, y](方眼の外なら null)
  const g = DRAW.sc, nx = Math.round((p.xr[1] - p.xr[0]) / p.xr[2]), ny = Math.round((p.yr[1] - p.yr[0]) / p.yr[2]);
  const i = Math.round((fx - g.l) / (g.W - g.l - g.r) * nx), j = Math.round((g.H - g.b - fy) / (g.H - g.t - g.b) * ny);
  if (i < 0 || i > nx || j < 0 || j > ny) return null;
  return [fix6(p.xr[0] + i * p.xr[2]), fix6(p.yr[0] + j * p.yr[2])];
}
/* かいている途中の図。val: いまの入力、act: えらんでいる値・階級 */
function drawSVG(p, val, act) {
  let out = '';
  if (p.type === 'boxplot') {
    const g = DRAW.box, lo = p.axis[0], hi = p.axis[1], st = plotStep(p), ax = axisTicks(lo, hi, p.axis[2]), nm = Math.round((hi - lo) / st);
    out += svgLine(g.l, g.base, g.W - g.r, g.base, { color: 'dim' });
    if (nm <= 80) for (let i = 0; i <= nm; i++) { const x = boxX(p, lo + i * st); out += svgLine(x, g.base, x, g.base + 4, { color: 'dim', w: 1 }); }
    ax.ticks.forEach(function (t) { out += svgLine(boxX(p, t), g.base, boxX(p, t), g.base + 8, { color: 'dim' }) + svgText(boxX(p, t), g.base + 19, figNum(t), { color: 'dim', size: 11 }); });
    if (p.unit) out += svgText(g.W - g.r, g.base + 30, p.unit, { color: 'dim', size: 11, anchor: 'end' });
    if (val.every(function (v, i) { return v !== null && (i === 0 || v >= val[i - 1]); })) {      // 5つとも置けていて 順番も正しければ、箱を かく
      const q = val.map(function (v) { return boxX(p, v); }), y = g.base - 28;
      out += svgLine(q[0], y, q[1], y) + svgLine(q[3], y, q[4], y) + '<rect x="' + f1(q[1]) + '" y="' + (y - 13) + '" width="' + f1(Math.max(0, q[3] - q[1])) + '" height="26" fill="' + FIGC.fill + '"/>';
    }
    val.forEach(function (v, i) {
      if (v === null) return;
      const x = boxX(p, v), on = i === act;
      out += svgLine(x, g.base - 46, x, g.base - 6, { color: on ? 'acc' : 'acc2', w: on ? 3 : 2 }) + svgText(Math.max(14, Math.min(g.W - 14, x)), g.base - 56 - (i % 2) * 12, BOXS[i], { color: on ? 'acc' : undefined, size: 11 });
    });
    return svgWrap(g.W, g.H, out);
  }
  if (p.type === 'hist') {
    const g = DRAW.hist, n = p.freqs.length, mx = histMax(p), bw = (g.W - g.l - g.r) / n, Y = function (v) { return g.H - g.b - v / mx * (g.H - g.t - g.b); };
    if (act >= 0 && act < n) out += '<rect x="' + f1(g.l + act * bw) + '" y="' + g.t + '" width="' + f1(bw) + '" height="' + (g.H - g.t - g.b) + '" fill="rgba(248,216,32,0.13)" stroke="none"/>';
    for (let v = 0; v <= mx; v++) { out += svgLine(g.l, Y(v), g.W - g.r, Y(v), { color: 'dim', w: v % 5 === 0 ? 1 : 0.4 }); if (mx <= 10 || v % 5 === 0) out += svgText(g.l - 7, Y(v), String(v), { color: 'dim', size: 11, anchor: 'end' }); }
    for (let i = 1; i < n; i++) out += svgLine(g.l + i * bw, g.t, g.l + i * bw, g.H - g.b, { color: 'dim', w: 0.4 });
    val.forEach(function (v, i) { if (v > 0) out += '<rect x="' + f1(g.l + i * bw) + '" y="' + f1(Y(v)) + '" width="' + f1(bw) + '" height="' + f1(Y(0) - Y(v)) + '" fill="' + FIGC.fill + '"/>' + svgText(g.l + (i + 0.5) * bw, Y(v) - 8, String(v), { color: 'acc', size: 13 }); });
    for (let i = 0; i <= n; i += n > 6 ? 2 : 1) out += svgText(g.l + i * bw, g.H - g.b + 12, figNum(p.start + i * p.width), { color: 'dim', size: 11 });
    out += svgLine(g.l, g.H - g.b, g.W - g.r, g.H - g.b) + svgText(g.W - g.r, g.H - 6, p.xl || '', { size: 11, anchor: 'end' }) + svgText(g.l, 7, p.yl || '', { size: 11, anchor: 'start' });
    return svgWrap(g.W, g.H, out);
  }
  const g = DRAW.sc, nx = Math.round((p.xr[1] - p.xr[0]) / p.xr[2]), ny = Math.round((p.yr[1] - p.yr[0]) / p.yr[2]);
  for (let i = 0; i <= nx; i++) { const q = scPos(p, p.xr[0] + i * p.xr[2], p.yr[0]); out += svgLine(q[0], g.t, q[0], g.H - g.b, { color: 'dim', w: 0.5 }) + svgText(q[0], g.H - g.b + 13, figNum(p.xr[0] + i * p.xr[2]), { color: 'dim', size: 11 }); }
  for (let j = 0; j <= ny; j++) { const q = scPos(p, p.xr[0], p.yr[0] + j * p.yr[2]); out += svgLine(g.l, q[1], g.W - g.r, q[1], { color: 'dim', w: 0.5 }) + svgText(g.l - 8, q[1], figNum(p.yr[0] + j * p.yr[2]), { color: 'dim', size: 11, anchor: 'end' }); }
  out += '<rect x="' + g.l + '" y="' + g.t + '" width="' + (g.W - g.l - g.r) + '" height="' + (g.H - g.t - g.b) + '" stroke="' + FIGC.dim + '"/>';
  val.forEach(function (pt) { const q = scPos(p, pt[0], pt[1]); out += '<circle cx="' + f1(q[0]) + '" cy="' + f1(q[1]) + '" r="7" fill="' + FIGC.acc + '" stroke="#000" stroke-width="1.5"/>'; });
  out += svgText((g.l + g.W - g.r) / 2, g.H - 7, p.xl || 'x', { size: 12 }) + svgText(11, g.t + 5, p.yl || 'y', { size: 12 });
  return svgWrap(g.W, g.H, out);
}
/* 値から「できあがった図」のデータを作る(正しい図の表示・図を選ぶ4択に使う) */
function plotFig(p, val) {
  if (p.type === 'boxplot') { const st = plotStep(p); return { type: 'boxplot', rows: [{ v: val }], axis: p.axis, minor: st !== p.axis[2] && (p.axis[1] - p.axis[0]) / st <= 60 ? st : undefined, unit: p.unit }; }
  if (p.type === 'hist') return { type: 'hist', start: p.start, width: p.width, freqs: val, xl: p.xl, yl: p.yl, max: histMax(p) };
  return { type: 'scatter', pts: val, xr: p.xr, yr: p.yr, xl: p.xl, yl: p.yl };
}
function answerFig(q) {
  if (q.plot) return plotFig(q.plot, plotVal(q.plot));
  if (q.input === 'choice' && !q.multi) { const c = q.choice.filter(function (x) { return x.ok; })[0]; return c && c.fig ? c.fig : null; }
  return null;
}
function ptKey(pts) { return pts.map(function (pt) { return fix6(pt[0]) + ',' + fix6(pt[1]); }).sort().join(' '); }
function sameDraw(p, a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (p.type === 'scatter') return ptKey(a) === ptKey(b);
  return a.length === b.length && a.every(function (x, i) { return typeof x === 'number' && Math.abs(x - b[i]) < 1e-9; });
}
/* かいた図の判定。まちがいの種類も 自動で見分ける(コースの mistakes が 先) */
function judgeDraw(q, inp) {
  const p = q.plot, right = plotVal(p), ms = q.mistakes || [];
  if (!Array.isArray(inp)) return { result: 'invalid', index: 0 };
  if (p.type === 'boxplot') { for (let i = 0; i < 5; i++) if (typeof inp[i] !== 'number' || !isFinite(inp[i])) return { result: 'invalid', index: i }; }
  if (p.type === 'hist' && (inp.length !== right.length || inp.some(function (x) { return typeof x !== 'number' || x < 0; }))) return { result: 'invalid', index: 0 };
  if (p.type === 'scatter' && inp.some(function (pt) { return !Array.isArray(pt) || pt.length !== 2; })) return { result: 'invalid', index: 0 };
  if (sameDraw(p, inp, right)) return { result: 'correct' };
  for (let i = 0; i < ms.length; i++) { const mv = ms[i].v || ms[i].freqs || ms[i].pts; if (mv && sameDraw(p, inp, mv)) return { result: 'wrong', mistake: ms[i] }; }
  if (p.type === 'boxplot') {
    if (!inp.every(function (v, i) { return i === 0 || v >= inp[i - 1]; })) return { result: 'wrong', mistake: { tag: 'box-order', msg: '最小値 ≦ 第1四分位数 ≦ 中央値 ≦ 第3四分位数 ≦ 最大値 の順に ならないと おかしいよ' } };
    const bad = []; inp.forEach(function (v, i) { if (Math.abs(v - right[i]) > 1e-9) bad.push(i); });
    return { result: 'wrong', mistake: { tag: 'box-' + ['min', 'q1', 'med', 'q3', 'max'][bad[0]], msg: bad.map(function (i) { return BOXN[i]; }).join('・') + ' の位置が ちがうよ。' +
      (bad.indexOf(1) >= 0 || bad.indexOf(3) >= 0 ? '四分位数は、データを 半分に分けて、それぞれの中央値を とろう' : bad.indexOf(2) >= 0 ? '中央値は、小さい順に並べたときの まん中の値' : 'データを 小さい順に並べて、はしの値を 確かめよう') } };
  }
  if (p.type === 'hist') {
    const n = right.length, tot = right.reduce(function (a, b) { return a + b; }, 0), sum = inp.reduce(function (a, b) { return a + b; }, 0);
    if (n > 1 && (inp.every(function (v, i) { return v === (i === 0 ? 0 : right[i - 1]); }) || inp.every(function (v, i) { return v === (i === n - 1 ? 0 : right[i + 1]); }))) return { result: 'wrong', mistake: { tag: 'hist-shift', msg: '柱が 階級 1つぶん ずれているよ。横軸の目盛りを 確かめよう' } };
    if (sum !== tot) return { result: 'wrong', mistake: { tag: 'hist-total', msg: '柱の高さの合計が ' + sum + ' になっているよ(度数の合計は ' + tot + ')。もう一度 表と 見くらべよう' } };
    const i = inp.findIndex(function (v, k) { return v !== right[k]; });
    return { result: 'wrong', mistake: { tag: 'hist-class', msg: figNum(p.start + i * p.width) + ' 以上 ' + figNum(p.start + (i + 1) * p.width) + ' 未満の階級の高さが ちがうよ' } };
  }
  if (ptKey(inp.map(function (pt) { return [pt[1], pt[0]]; })) === ptKey(right)) return { result: 'wrong', mistake: { tag: 'scatter-swap', msg: 'x と y が 逆だよ。横軸が x、たて軸が y' } };
  if (inp.length !== right.length) return { result: 'wrong', mistake: { tag: 'scatter-count', msg: '点の数が ちがうよ(データは ' + right.length + ' 組、置いた点は ' + inp.length + ' 個)' } };
  const rk = ptKey(right).split(' '), miss = inp.filter(function (pt) { return rk.indexOf(fix6(pt[0]) + ',' + fix6(pt[1])) < 0; }).length;
  return { result: 'wrong', mistake: { tag: 'scatter-point', msg: miss + ' 個の点の位置が ちがうよ。目盛りを 読み直そう' } };
}
/* 図を選ぶ4択の まちがいの図を 自動で作る(コースの mistakes に 図のデータがあれば そちらを先に使う) */
function autoAlts(p, R) {
  const c = plotVal(p), out = [];
  if (p.type === 'boxplot') {
    const st = plotStep(p), add = function (d) { const v = c.map(function (x, i) { return fix6(x + d[i] * st); }); if (v.every(function (x, i) { return x >= p.axis[0] && x <= p.axis[1] && (i === 0 || x >= v[i - 1]); })) out.push(v); };
    [[0, 1, 0, 0, 0], [0, -1, 0, 0, 0], [0, 0, 0, 1, 0], [0, 0, 0, -1, 0], [0, 0, 1, 0, 0], [0, 0, -1, 0, 0], [0, 1, 0, -1, 0], [0, -1, 0, 1, 0], [0, 2, 0, 0, 0], [0, 0, 0, -2, 0], [0, 1, 1, 0, 0], [0, 0, -1, -1, 0]].forEach(add);
  } else if (p.type === 'hist') {
    const n = c.length; out.push([c[n - 1]].concat(c.slice(0, n - 1)), c.slice(1).concat([c[0]]), c.slice().reverse());
    for (let i = 0; i + 1 < n; i++) { if (c[i] !== c[i + 1]) { const v = c.slice(); v[i] = c[i + 1]; v[i + 1] = c[i]; out.push(v); } if (c[i] > 0 && c[i + 1] < histMax(p)) { const v = c.slice(); v[i]--; v[i + 1]++; out.push(v); } }
  } else {
    const inR = function (pts) { return pts.every(function (pt) { return scHitOn(p, pt); }); };
    [c.map(function (pt) { return [pt[1], pt[0]]; }), c.map(function (pt) { return [fix6(p.xr[0] + p.xr[1] - pt[0]), pt[1]]; }), c.map(function (pt) { return [pt[0], fix6(p.yr[0] + p.yr[1] - pt[1])]; }),
      c.map(function (pt) { return [fix6(p.xr[0] + p.xr[1] - pt[0]), fix6(p.yr[0] + p.yr[1] - pt[1])]; }), c.map(function (pt, i) { return i === 0 ? [pt[0], fix6(pt[1] + (pt[1] + p.yr[2] <= p.yr[1] ? p.yr[2] : -p.yr[2]))] : pt; })]
      .forEach(function (v) { if (inR(v) && new Set(ptKey(v).split(' ')).size === v.length) out.push(v); });
  }
  const seen = {}, res = [];
  R.shuffle(out).forEach(function (v) { const k = p.type === 'scatter' ? ptKey(v) : v.join(','); if (!seen[k] && !sameDraw(p, v, c)) { seen[k] = 1; res.push(v); } });
  return res;
}
function scHitOn(p, pt) {           // その点が 方眼の交点の上に あるか
  const i = (pt[0] - p.xr[0]) / p.xr[2], j = (pt[1] - p.yr[0]) / p.yr[2];
  return Math.abs(i - Math.round(i)) < 1e-9 && Math.abs(j - Math.round(j)) < 1e-9 && pt[0] >= p.xr[0] - 1e-9 && pt[0] <= p.xr[1] + 1e-9 && pt[1] >= p.yr[0] - 1e-9 && pt[1] <= p.yr[1] + 1e-9;
}
/* 図をかく問題を「図を選ぶ4択」に 作りかえる(作れなければ null) */
function asFigChoice(q, R) {
  const p = q.plot; if (!p) return null;
  const c = plotVal(p), seen = {}, wrong = [], kf = function (v) { return p.type === 'scatter' ? ptKey(v) : v.join(','); };
  (q.mistakes || []).forEach(function (m) { const v = m.v || m.freqs || m.pts; if (v && !sameDraw(p, v, c) && !seen[kf(v)] && wrong.length < 3) { seen[kf(v)] = 1; wrong.push({ fig: plotFig(p, v), tag: m.tag, msg: m.msg }); } });
  autoAlts(p, R).forEach(function (v) { if (!seen[kf(v)] && wrong.length < 3) { seen[kf(v)] = 1; wrong.push({ fig: plotFig(p, v), tag: 'fig-wrong', msg: 'その図は データと 合わないよ。値を 1つずつ 図と 照らし合わせよう' }); } });
  if (wrong.length < 3) return null;
  const q2 = Object.assign({}, q), items = [{ fig: plotFig(p, c), ok: true }].concat(wrong.map(function (w) { w.ok = false; return w; }));
  delete q2.plot;
  q2.text = q.text + '\n(正しい図を 1つ 選ぼう)'; q2.choice = R.shuffle(items); q2.input = 'choice'; q2.multi = false; q2.cols = p.type === 'boxplot' ? 1 : 2; q2.mistakes = []; q2.fromDraw = true;
  return q2;
}
/* 表(HTML)。mode: 'input' = 空欄を 入力できるマスにする / 'answer' = 正解を入れて表示 */
function tableBlanks(t) { const out = []; (t.rows || []).forEach(function (r) { r.forEach(function (c) { if (c && typeof c === 'object') out.push(String(c.a)); }); }); return out; }
function tableHTML(t, mode) {
  let k = 0;
  const row = function (r, head) {
    return '<tr>' + r.map(function (c) {
      if (c && typeof c === 'object') { const i = k++; return '<td class="tb">' + (mode === 'answer' ? '<b>' + mathHTML(answerMarkup(String(c.a))) + '</b>' : '<span class="blank" data-i="' + i + '"></span>') + '</td>'; }
      return (head ? '<th>' : '<td>') + mathHTML(String(c)) + (head ? '</th>' : '</td>');
    }).join('') + '</tr>';
  };
  return '<table class="tbl">' + (t.head ? row(t.head, true) : '') + t.rows.map(function (r) { return row(r, false); }).join('') + '</table>';
}

/* ===== 4. ダンジョン生成 ===== */
const T = { WALL: 0, FLOOR: 1, NEXT: 2, BACK: 3, CHEST: 4, BOSS: 5, SEAL: 6, HIDDEN: 7, WARP: 8 };
function isSolid(t) { return t === T.WALL || t === T.BOSS || t === T.SEAL; }
function bfs(grid, from) {
  const h = grid.length, w = grid[0].length, dist = grid.map(function (r) { return r.map(function () { return -1; }); });
  const q = [[from.x, from.y]]; dist[from.y][from.x] = 0;
  for (let k = 0; k < q.length; k++) {
    const x = q[k][0], y = q[k][1];
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (dv) {
      const nx = x + dv[0], ny = y + dv[1];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || dist[ny][nx] >= 0 || isSolid(grid[ny][nx])) return;
      dist[ny][nx] = dist[y][x] + 1; q.push([nx, ny]);
    });
  }
  return dist;
}
function tryGenFloor(seed, W, H) {
  const R = makeRng(seed), g = [];
  for (let y = 0; y < H; y++) { g.push([]); for (let x = 0; x < W; x++) g[y].push(T.WALL); }
  const cw = Math.floor(W / 3), ch = Math.floor(H / 3), rooms = [];
  let skipped = 0;
  for (let cy = 0; cy < 3; cy++) for (let cx = 0; cx < 3; cx++) {
    if (skipped < 3 && R.chance(0.2)) { skipped++; continue; }
    const rw = R.int(4, cw - 2), rh = R.int(3, ch - 2);
    const rx = cx * cw + R.int(1, cw - rw - 1), ry = cy * ch + R.int(1, ch - rh - 1);
    for (let y = ry; y < ry + rh; y++) for (let x = rx; x < rx + rw; x++) g[y][x] = T.FLOOR;
    rooms.push({ x: rx, y: ry, w: rw, h: rh, cx: rx + (rw >> 1), cy: ry + (rh >> 1) });
  }
  if (rooms.length < 4) return null;
  function corridor(a, b) {
    let x = a.cx, y = a.cy;
    const hFirst = R.chance(0.5);
    function horiz() { while (x !== b.cx) { x += x < b.cx ? 1 : -1; if (g[y][x] === T.WALL) g[y][x] = T.FLOOR; } }
    function vert() { while (y !== b.cy) { y += y < b.cy ? 1 : -1; if (g[y][x] === T.WALL) g[y][x] = T.FLOOR; } }
    if (hFirst) { horiz(); vert(); } else { vert(); horiz(); }
  }
  const order = R.shuffle(rooms), linked = [order[0]];
  for (let i = 1; i < order.length; i++) {
    let best = linked[0], bd = 1e9;
    linked.forEach(function (r) { const d = Math.abs(r.cx - order[i].cx) + Math.abs(r.cy - order[i].cy); if (d < bd) { bd = d; best = r; } });
    corridor(order[i], best); linked.push(order[i]);
  }
  for (let k = R.int(1, 2); k > 0; k--) { const a = R.pick(rooms), b = R.pick(rooms); if (a !== b) corridor(a, b); }
  const startRoom = order[0], start = { x: startRoom.cx, y: startRoom.cy };
  const dist = bfs(g, start);
  let exitRoom = null, far = -1;
  rooms.forEach(function (r) { if (r !== startRoom && dist[r.cy][r.cx] > far) { far = dist[r.cy][r.cx]; exitRoom = r; } });
  if (!exitRoom || far < 0) return null;
  const exit = { x: exitRoom.cx, y: exitRoom.cy };
  g[start.y][start.x] = T.BACK; g[exit.y][exit.x] = T.NEXT;
  const chests = [], others = rooms.filter(function (r) { return r !== startRoom && r !== exitRoom; });
  const nChest = R.int(1, 2), pool = R.shuffle(others.length ? others : rooms);
  for (let k = 0; k < nChest && k < pool.length; k++) {
    const r = pool[k];
    for (let t = 0; t < 20; t++) {
      const x = r.x + R.int(0, r.w - 1), y = r.y + R.int(0, r.h - 1);
      if (g[y][x] === T.FLOOR) { g[y][x] = T.CHEST; chests.push({ x: x, y: y }); break; }
    }
  }
  if (!chests.length) return null;
  const d2 = bfs(g, start);
  if (d2[exit.y][exit.x] < 0 || chests.some(function (c) { return d2[c.y][c.x] < 0; })) return null;
  return { w: W, h: H, grid: g, start: start, exit: exit, chests: chests, steps: d2[exit.y][exit.x] };
}
/* どうしても作れなかったときの「安全な階」(大きな部屋が1つ) */
function safeFloor(W, H) {
  const g = [];
  for (let y = 0; y < H; y++) { g.push([]); for (let x = 0; x < W; x++) g[y].push(x >= 3 && x <= W - 4 && y >= 3 && y <= H - 4 ? T.FLOOR : T.WALL); }
  const start = { x: 4, y: H >> 1 }, exit = { x: W - 5, y: H >> 1 }, chest = { x: W >> 1, y: 4 };
  g[start.y][start.x] = T.BACK; g[exit.y][exit.x] = T.NEXT; g[chest.y][chest.x] = T.CHEST;
  return { w: W, h: H, grid: g, start: start, exit: exit, chests: [chest], steps: exit.x - start.x, safe: true };
}
/* 作り直しは最大 tries 回(既定 60)。それでもだめなら 安全な階を返す(止まらない・例外を出さない)。 */
function genFloor(seed, opt) {
  opt = opt || {};
  const W = opt.w || 27, H = opt.h || 21, tries = opt.tries === undefined ? 60 : opt.tries;
  for (let k = 0; k < tries; k++) {
    try { const f = tryGenFloor((seed + k * 7919) >>> 0, W, H); if (f) return f; } catch (e) { /* 次の種で作り直す */ }
  }
  return safeFloor(W, H);
}
function floorSeed(entrySeed, floor) { return (Math.imul(entrySeed | 0, 31) + floor * 1013904223 + 12345) >>> 0; }
/* ボス部屋(毎回同じ形)。H=隠し通路 B=ボス O=帰りの魔法陣 S=もどる階段 */
const BOSS_ROOM = [
  '#############', '######H######', '#####...#####', '###.......###', '###...B...###', '###.......###',
  '###.......###', '###...O...###', '####.....####', '######S######', '#############'];
function bossRoom(o) {
  o = o || {};
  const f = { w: 13, h: 11, grid: [], chests: [], boss: null, hidden: null };
  BOSS_ROOM.forEach(function (row, y) {
    f.grid.push(row.split('').map(function (c, x) {
      if (c === '.') return T.FLOOR;
      if (c === 'S') { f.start = { x: x, y: y }; return T.BACK; }
      if (c === 'B') { f.boss = { x: x, y: y }; return o.bossAlive ? T.BOSS : T.FLOOR; }
      if (c === 'O') { f.warp = { x: x, y: y }; return o.bossAlive ? T.FLOOR : T.WARP; }
      if (c === 'H') { f.hidden = { x: x, y: y }; return o.hasHidden ? (o.hiddenOpen ? T.HIDDEN : T.SEAL) : T.WALL; }
      return T.WALL;
    }));
  });
  f.exit = f.start;
  return f;
}

/* タップ移動の道探し(幅優先探索)。
 *   solid(x,y): 通れないマス   avoid(x,y): 階段など「通り道にはしたくない」マス(行き先としては可)
 *   もどり値 { path: 1歩ずつのマスの列(今いるマスは含まない), goal: 着くマス, adjacent: goal がタップしたマスのとなりか }
 *   タップしたマスに行けないときは、いちばん近い(同じ近さなら歩数が少ない)行けるマスを goal にする。 */
function findPath(w, h, solid, from, to, avoid) {
  const tx = Math.max(0, Math.min(w - 1, to.x)), ty = Math.max(0, Math.min(h - 1, to.y));
  function search(av) {
    const dist = new Int32Array(w * h).fill(-1), prev = new Int32Array(w * h).fill(-1), q = [from.y * w + from.x];
    dist[q[0]] = 0;
    for (let k = 0; k < q.length; k++) {
      const c = q[k], x = c % w, y = (c - x) / w;
      if (k > 0 && av && av(x, y)) continue;                 // さけたいマスには入れるが、そこから先へは進まない
      for (let d = 0; d < 4; d++) {
        const nx = x + [1, -1, 0, 0][d], ny = y + [0, 0, 1, -1][d];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || solid(nx, ny)) continue;
        const n = ny * w + nx;
        if (dist[n] < 0) { dist[n] = dist[c] + 1; prev[n] = c; q.push(n); }
      }
    }
    return { dist: dist, prev: prev };
  }
  let r = search(avoid), goal = -1;
  const t = ty * w + tx;
  if (!solid(tx, ty)) {
    if (r.dist[t] >= 0) goal = t;
    else if (avoid) { const r2 = search(null); if (r2.dist[t] >= 0) { r = r2; goal = t; } }
  }
  if (goal < 0) {
    let bm = 1e9, bd = 1e9;
    for (let c = 0; c < w * h; c++) {
      if (r.dist[c] < 0) continue;
      const x = c % w, y = (c - x) / w;
      if (c !== from.y * w + from.x && avoid && avoid(x, y)) continue;
      const m = Math.abs(x - tx) + Math.abs(y - ty);
      if (m < bm || (m === bm && r.dist[c] < bd)) { bm = m; bd = r.dist[c]; goal = c; }
    }
  }
  const path = [], s0 = from.y * w + from.x;
  let c = goal, guard = w * h;                       // たどる回数に上限(万一 道がつながっていなくても 止まらない)
  for (; c !== s0 && c >= 0 && guard > 0; c = r.prev[c], guard--) path.unshift({ x: c % w, y: Math.floor(c / w) });
  if (c !== s0) return { path: [], goal: { x: from.x, y: from.y }, adjacent: false };
  const gx = goal % w, gy = Math.floor(goal / w);
  return { path: path, goal: { x: gx, y: gy }, adjacent: Math.abs(gx - tx) + Math.abs(gy - ty) === 1 };
}

/* ===== 5. 強さ・レベルの計算 ===== */
const MOVE_MS = 280;   // ★移動の速さ: 1マス歩くのにかかる時間(ミリ秒)。小さくすると速くなる
/* ★敵の出現(2026-12 生徒アンケート「敵が出すぎ」を受けて): 草原は field 歩ごと。ダンジョンは dungeon 歩ごとで、
   1つの階で 出会う敵は floorFoes 体まで(その階の のこりの数を 画面に出す。ダンジョンを 出て 入り直すと もどる)。階に 入った直後は floorStart 歩。
   戦闘のあとも この間隔を そのまま使う(前は 戦闘のたびに 4〜9歩に もどっていた) */
const ENCOUNTER = { field: [10, 18], dungeon: [8, 14], floorStart: [6, 11], floorFoes: 3 };
/* ★ザコ(ボス以外)の 経験値・ゴールドの 倍率。出会う数を へらした分を おぎなう。
   「階段まで まっすぐ進み、草原では 戦わない」でも 各ボスの 目安レベルに 届くこと(tests/check.js の「出会う敵の数と レベル」で 調べる) */
const FOE_REWARD = 1.8;
/* ★まちがえたあとの 解説は、この時間(ミリ秒)が たつまで 閉じない */
const EXPLAIN_MIN_MS = 1500;
/* 計算用紙が いる ダンジョン(コースの paper: true)に はじめて 入ったときの 知らせ(先生の 決めた 文) */
const PAPER_MSG = 'ここからは 計算用紙を 用意しよう';
const JOBS = [
  { id: 'hero', name: '勇者', desc: 'バランスがよい。経験値が すこし多い(+5%)', xp: 1.05 },
  { id: 'warrior', name: '戦士', desc: 'HPが 高い', hp: 1.2 },
  { id: 'priest', name: '僧侶', desc: '戦闘のあとに HPが すこし回復する', regen: 0.1 },
  { id: 'mage', name: '魔法使い', desc: '「ひらめき」を 1回多く使える', hint: 1 },
  { id: 'monk', name: '武闘家', desc: '連続正解(コンボ)の ダメージ上乗せが大きい', combo: 0.15 },
  { id: 'jester', name: '遊び人', desc: 'ゴールドが 多くもらえる。ときどき ふざける', gold: 1.3, jest: true }
];
function jobOf(id) { return JOBS.find(function (j) { return j.id === id; }) || JOBS[0]; }
const rules = {
  needXp: function (lv) { return Math.round(6 + 4 * lv + lv * lv / 2); },            // Lv → Lv+1 に必要な経験値
  baseHp: function (lv) { return 20 + 6 * (lv - 1); },
  maxHp: function (lv, job) { return Math.floor(rules.baseHp(lv) * (jobOf(job).hp || 1)); },
  atk: function (lv) { return 5 + 2 * lv; },
  playerDamage: function (lv, combo, job) { return Math.round(rules.atk(lv) * (1 + Math.min(Math.max(combo - 1, 0), 10) * (jobOf(job).combo || 0.1))); },
  enemyMaxHp: function (E) { return Math.ceil(rules.atk(E.level) * (E.hp || 1)); },
  /* 目安レベルちょうどで不正解3〜4回、5低いと1〜2回で倒れる強さ */
  enemyDamage: function (E, lv) {
    const f = Math.max(0.4, Math.min(3, 1 + 0.12 * (E.level - lv)));
    return Math.max(1, Math.round(rules.baseHp(E.level) / 3.5 * (E.atk || 1) * f));
  },
  xpOf: function (E) { return E.xp || Math.round((4 + 3 * E.level) * (E.hp || 1) * (E.boss ? 1 : FOE_REWARD)); },
  goldOf: function (E) { return E.gold || Math.max(1, Math.round((3 + E.level) * (E.hp || 1) * (E.boss ? 1 : FOE_REWARD))); },
  levelCap: function (course, flags) { const c = course.levelCap || { base: 30 }; return (c.extendFlag && flags[c.extendFlag]) ? c.extended : c.base; }
};
function typeId(ref) { return typeof ref === 'string' ? ref : ref.type; }
/* 問題を1問つくる。ref は 'type-id' または { type:'type-id', opt:{…} } */
function buildQuestion(course, ref, R) {
  const id = typeId(ref), t = course.types[id];
  if (!t) throw new Error('問題の型がありません: ' + id);
  const q = t.gen(R, (typeof ref === 'object' && ref.opt) || {});
  q.type = id;
  q.text = q.text || 'つぎの値を求めよ。';
  q.keys = q.keys || []; q.mistakes = q.mistakes || []; q.explain = q.explain || [];
  q.hint = q.hint || '使う公式を 思い出そう';
  /* 入力の種類: choices → 選ぶ(毎回 並べ替える)/ order → 並べ替え / sol → 不等式 / それ以外 → 空欄 */
  if (Array.isArray(q.choices)) {
    const items = q.choices.map(function (c) { return typeof c === 'string' ? { text: c } : Object.assign({}, c); });
    if (!items.some(function (c) { return c.ok; }) && items.length) items[0].ok = true;          // ok の印がなければ 1つ目が正解
    items.forEach(function (c) { c.ok = !!c.ok; });
    q.multi = !!q.multi || items.filter(function (c) { return c.ok; }).length > 1;
    q.choice = R.shuffle(items); q.input = 'choice';
  } else if (Array.isArray(q.order)) {
    let perm = q.order.map(function (_, i) { return i; });
    for (let k = 0; k < 20 && perm.every(function (x, i) { return x === i; }) && perm.length > 1; k++) perm = R.shuffle(perm);
    if (perm.length > 1 && perm.every(function (x, i) { return x === i; })) perm.push(perm.shift());       // どうしても そろってしまうときは 1つ ずらす
    q.orderShow = perm; q.input = 'order';                                                           // orderShow[画面の位置] = もとの番号
  } else if (q.sol) q.input = 'ineq';
  else if (q.plot) q.input = q.plot.type;                    // boxplot / hist / scatter(図をかく)
  else if (q.table) { q.input = 'table'; q.answers = tableBlanks(q.table); }      // 表の空欄(答えは 表の { a: … } から 集める)
  else q.input = 'form';
  return q;
}
/* 問題が 画面に出せる形か調べる。だめなら理由の文字列、よければ null */
function checkQuestion(q) {
  if (!q) return '問題がない';
  const kind = q.input || 'form';
  try {
    if (countBlanks(q.text) || countBlanks(q.expr || '') || countBlanks(q.hint)) return '問題文・式・ヒントに □ がある(□ は form だけ)';
    if (kind === 'form') {
      if (typeof q.form !== 'string') return 'form がない';
      const n = countBlanks(q.form);
      if (n < 1 || !Array.isArray(q.answers) || q.answers.length !== n) return '空欄の数と 答えの数が 合わない';
      if (!q.answers.every(function (a) { return parseValue(a); })) return '答えの書き方が 正しくない';
      mathHTML(q.form, true);
      for (let i = 0; i < q.mistakes.length; i++) if (!Array.isArray(q.mistakes[i].answers) || q.mistakes[i].answers.length !== n) return '誤答の answers の数が 合わない';
    } else if (kind === 'choice') {
      const it = q.choice;
      if (!Array.isArray(it) || it.length < 2 || it.length > CNUM.length) return '選択肢は 2〜12 個';
      if (!it.every(function (c) { return c && ((typeof c.text === 'string' && c.text.length) || c.fig); })) return '選択肢の文(または 図)が ない';
      if (new Set(it.map(function (c) { return (c.text || '') + (c.fig ? JSON.stringify(c.fig) : ''); })).size !== it.length) return '同じ選択肢が ある';
      if (!it.some(function (c) { return c.ok; }) || it.every(function (c) { return c.ok; })) return '正解と 不正解の選択肢が それぞれ 1つ以上 必要';
      it.forEach(function (c) { if (c.text) mathHTML(c.text); if (c.fig) figureSVG(c.fig); if (c.msg) mathHTML(c.msg); });
    } else if (kind === 'order') {
      const n = Array.isArray(q.order) ? q.order.length : 0;
      if (n < 3 || n > KANA.length) return '並べ替えは 3〜8 個';
      if (!q.order.every(function (x) { return typeof x === 'string' && x.length; }) || new Set(q.order).size !== n) return '並べ替えの文が 空か 重なっている';
      if (!Array.isArray(q.orderShow) || q.orderShow.slice().sort().join() !== q.order.map(function (_, i) { return i; }).join() || q.orderShow.every(function (x, i) { return x === i; })) return '並べ替えの 表示順が おかしい';
      q.order.forEach(function (x) { mathHTML(x); });
      for (let i = 0; i < q.mistakes.length; i++) { const o = q.mistakes[i].order; if (!Array.isArray(o) || o.slice().sort().join() !== q.orderShow.slice().sort().join()) return '誤答の order が おかしい'; }
    } else if (kind === 'ineq') {
      const sl = q.sol, n = SHAPES[sl.kind];
      if (n === undefined) return '不等式の形が ちがう: ' + sl.kind;
      const vals = [sl.a, sl.b].slice(0, n).map(function (x) { return typeof x === 'string' ? parseValue(x) : null; });
      if (!vals.every(function (x) { return x && !x.sym && !x.pm; })) return '不等式の答えの値が 正しくない(± は 使えない)';
      if (vals.some(function (x) { return x.letter && !(q.letters && isFinite(q.letters[x.letter])); })) return '文字で答える不等式には letters(検算用の数値)が必要';
      if (n === 2 && !(solNum(sl.a, q.letters) < solNum(sl.b, q.letters))) return '不等式の答えは a < b の順に書く';
      if (q.shapes && (q.shapes.indexOf(sl.kind) < 0 || !q.shapes.every(function (k) { return SHAPES[k] !== undefined; }))) return 'shapes に 正解の形が ない';
      for (let i = 0; i < q.mistakes.length; i++) if (!q.mistakes[i].sol || SHAPES[q.mistakes[i].sol.kind] === undefined) return '誤答の sol が おかしい';
    } else if (kind === 'table') {
      const t = q.table;
      if (!t || !Array.isArray(t.rows) || !t.rows.length) return '表の rows がない';
      const w = (t.head || t.rows[0]).length;
      if (w < 1 || w > 7 || !t.rows.every(function (r) { return Array.isArray(r) && r.length === w; })) return '表の列の数が そろっていない(7列まで)';
      if (!Array.isArray(q.answers) || q.answers.length < 1 || q.answers.length > 12) return '表の空欄は 1〜12 個';
      if (!q.answers.every(function (a) { const v = parseValue(a); return v && !v.sym; })) return '表の空欄の答えの書き方が 正しくない';
      tableHTML(t, 'input'); tableHTML(t, 'answer');
      for (let i = 0; i < q.mistakes.length; i++) if (!Array.isArray(q.mistakes[i].answers) || q.mistakes[i].answers.length !== q.answers.length) return '誤答の answers の数が 合わない';
    } else if (kind === 'boxplot' || kind === 'hist' || kind === 'scatter') {
      const pl = q.plot, isNum = function (x) { return typeof x === 'number' && isFinite(x); };
      if (!pl || pl.type !== kind) return 'plot の種類が ちがう';
      if (kind === 'boxplot') {
        const st = plotStep(pl);
        if (!Array.isArray(pl.axis) || !pl.axis.every(isNum) || !(pl.axis[1] > pl.axis[0]) || !(pl.axis[2] > 0) || !(st > 0)) return '箱ひげ図の axis・step が 正しくない';
        if ((pl.axis[1] - pl.axis[0]) / st > 60) return '箱ひげ図の 置ける位置が 多すぎる(60 以下に)';
        if (!Array.isArray(pl.v) || pl.v.length !== 5 || !pl.v.every(isNum) || !pl.v.every(function (x, i) { return i === 0 || x >= pl.v[i - 1]; })) return '箱ひげ図の v は [最小, Q1, 中央, Q3, 最大] の順';
        if (!pl.v.every(function (x) { return Math.abs(boxHit(pl, boxX(pl, x)) - x) < 1e-9; })) return '箱ひげ図の値が 置ける位置(step の倍数・axis の中)に ない';
      } else if (kind === 'hist') {
        if (!Array.isArray(pl.freqs) || pl.freqs.length < 2 || pl.freqs.length > 8 || !pl.freqs.every(function (x) { return Number.isInteger(x) && x >= 0; })) return 'ヒストグラムの freqs は 0 以上の整数を 2〜8 個';
        if (!(histMax(pl) <= 20) || Math.max.apply(null, pl.freqs) > histMax(pl) || !pl.freqs.some(function (x) { return x > 0; })) return 'ヒストグラムの max が 合わない(度数の最大以上・20 以下)';
        if (!isNum(pl.start) || !(pl.width > 0)) return 'ヒストグラムの start・width が 正しくない';
      } else {
        const okR = function (r) { return Array.isArray(r) && r.every(isNum) && r[1] > r[0] && r[2] > 0 && Math.abs((r[1] - r[0]) / r[2] - Math.round((r[1] - r[0]) / r[2])) < 1e-9 && (r[1] - r[0]) / r[2] <= 10; };
        if (!okR(pl.xr) || !okR(pl.yr)) return '散布図の xr・yr が 正しくない(方眼は たて横とも 10 マスまで)';
        if (!Array.isArray(pl.pts) || pl.pts.length < 1 || pl.pts.length > 15 || !pl.pts.every(function (pt) { return Array.isArray(pt) && pt.length === 2 && scHitOn(pl, pt); })) return '散布図の点が 方眼の交点に ない(1〜15 個)';
        if (new Set(ptKey(pl.pts).split(' ')).size !== pl.pts.length) return '散布図に 同じ点が 2つ ある';
      }
      drawSVG(pl, kind === 'boxplot' ? [null, null, null, null, null] : kind === 'hist' ? pl.freqs.map(function () { return 0; }) : [], 0); drawSVG(pl, plotVal(pl), 0);
      for (let i = 0; i < q.mistakes.length; i++) { const mv = q.mistakes[i].v || q.mistakes[i].freqs || q.mistakes[i].pts; if (!Array.isArray(mv)) return '誤答に 図のデータ(v・freqs・pts)が ない'; figureSVG(plotFig(pl, mv)); }
    } else return '入力の種類が ちがう: ' + kind;
    mathHTML(q.text); if (q.expr !== undefined) mathHTML(q.expr); mathHTML(q.hint); mathHTML(answerText(q));
    if (q.fig) figureSVG(q.fig);
    const af = answerFig(q); if (af) figureSVG(af);
    if (q.exTable !== undefined) {                      // 解説の表(数だけの表。空欄は 使わない)
      const t = q.exTable;
      if (!t || !Array.isArray(t.rows) || !t.rows.length) return '解説の表(exTable)の rows がない';
      const w = (t.head || t.rows[0]).length;
      if (w < 1 || w > 10 || !t.rows.every(function (r) { return Array.isArray(r) && r.length === w && r.every(function (c) { return typeof c === 'string' || typeof c === 'number'; }); })) return '解説の表(exTable)の列の数が そろっていないか、文字・数 以外が ある(10列まで)';
      tableHTML(t, 'answer');
    }
    q.explain.forEach(function (l) { mathHTML(l); });
    q.mistakes.forEach(function (m) { mathHTML(m.msg); });
    if (q.partialMsg !== undefined) { if (typeof q.partialMsg !== 'string' || !q.partialMsg || kind !== 'form' || q.answers.length < 2) return 'partialMsg は 空欄が 2つ以上の 空欄の形の問題に、文で 書く'; mathHTML(q.partialMsg); }
  } catch (e) { return e.message; }
  return null;
}
/* 戦闘用: 問題を安全に作る。first の型で 最大 4 回、だめなら 同じ敵のほかの型で 作り直す。
   全部だめなら null(戦闘は 敵が立ち去って 終わる)。例外は外に出さない。 */
function safeQuestion(course, refs, first, seedFn) {
  const order = [first].concat((refs || []).filter(function (r) { return r !== first; }));
  for (let i = 0; i < order.length; i++) {
    for (let k = 0; k < 4; k++) {
      try { const q = buildQuestion(course, order[i], makeRng(seedFn())); if (!checkQuestion(q)) return q; } catch (e) { /* 作り直す */ }
    }
  }
  return null;
}
/* 戦闘の 次の 1問。pick() が 返す 型で 作る。コースに noRepeat: true が あれば、直前の 問題(last = REVENGE.sig の しるし。前の 戦闘の さいごの 問題も)と 数字まで 同じ 問題を さけて 作り直す(30回まで) */
function freshQuestion(course, refs, pick, seedFn, last) {
  let q = safeQuestion(course, refs, pick(), seedFn);
  for (let k = 0; course.noRepeat && last && q && k < 30 && REVENGE.sig(q) === last; k++) q = safeQuestion(course, refs, pick(), seedFn) || q;
  return q;
}
/* 重い問題(計算用紙で 3手 以上)を 同じ 戦闘で 3問 続けて 出さない(2026-12-24 先生の指示)。
   コースの heavy: ['quad', 'quad{"exam":1}'](型の ID、opt が あれば うしろに JSON)に 書いた 型だけ。書かない コースでは 何も しない。
   run = この 戦闘で 重い問題が 何問 続いているか。敵の 型が 全部 重い ときは 止めようが ないので、コースでは 軽い型を 1つは 入れる(テストが 調べる) */
const HEAVY = {
  MAX: 2,
  key: function (ref) { return typeId(ref) + (typeof ref === 'object' && ref.opt ? JSON.stringify(ref.opt) : ''); },
  is: function (course, ref) { return (course.heavy || []).indexOf(HEAVY.key(ref)) >= 0; },
  /* つぎに 出してよい 型の 一覧 */
  list: function (course, list, run) {
    if (run < HEAVY.MAX || !course.heavy) return list;
    const l = list.filter(function (r) { return !HEAVY.is(course, r); });
    return l.length ? l : list;
  }
};
/* 敵の 型の 一覧から 1つ 選ぶ。まちがえた型(review)は 出やすく、直前と 同じ型(last)は 出にくく。rnd は 0 以上 1 未満 */
function pickRef(course, all, review, last, run, rnd) {
  const list = HEAVY.list(course, all, run), ws = list.map(function (r) {
    const id = typeId(r);
    let w = 1 + 2 * Math.min(2, review.filter(function (x) { return x === id; }).length);
    if (list.length > 1 && id === last) w *= 0.4;
    return w;
  });
  let x = rnd * ws.reduce(function (a, c) { return a + c; }, 0);
  for (let i = 0; i < list.length; i++) { x -= ws[i]; if (x <= 0) return list[i]; }
  return list[list.length - 1];
}
/* コースの 全部の 問題の 出し方: 型(opt なし)と、敵が 使う opt つきの 型 */
function allRefs(course) {
  const out = Object.keys(course.types), seen = {};
  Object.keys(course.enemies).forEach(function (id) { const E = course.enemies[id]; E.types.concat(E.phase2 ? E.phase2.types : []).forEach(function (r) { const k = HEAVY.key(r); if (typeof r === 'object' && r.opt && !seen[k]) { seen[k] = 1; out.push(r); } }); });
  return out;
}
/* リベンジ(2026-12 先生の承認ずみ): まちがえた 次は 同じ型の 数字ちがいを「リベンジ問題」として 出し、正解したら その 1問ぶんの 経験値の 半分を 上乗せする。
   その戦闘で 答えられなかった(負けた・にげた・ゲームを 閉じた)ときは、次の 戦闘の 1問目に 敵に 関係なく 1回だけ 持ちこす(セーブの S.revenge)。
   持ちこした 問題が 画面に 出たら S.revenge は 消す(まちがえても・にげても・閉じても、もう 持ちこさない。にがて特訓の 記録 = stats.types と review には 残る)。
   にがて特訓は 演出だけ(上乗せなし・S.revenge は さわらない)。rv = 出す リベンジ { ref: 型, sig: まちがえた問題の しるし, carried: 持ちこし } */
const REVENGE = {
  sig: function (q) { let h = 2166136261; const t = qSig(q); for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return (h >>> 0).toString(36); },
  /* セーブの 値を 読み直す。古い セーブ(項目が ない)・こわれた 値は null(持ちこしなし) */
  clean: function (v) {
    if (!v || typeof v !== 'object' || typeof v.t !== 'string' || !v.t) return null;
    const o = { t: v.t, s: typeof v.s === 'string' ? v.s : '' };
    if (v.o && typeof v.o === 'object' && !Array.isArray(v.o)) o.o = v.o;
    return o;
  },
  /* 持ちこした 型を コースの 敵の 型の 一覧から さがす(いちども 使われていない 型・なくなった 型は null) */
  ref: function (course, v) {
    v = REVENGE.clean(v); if (!v) return null;
    const refs = [], js = JSON.stringify(v.o || null);
    Object.keys(course.enemies).forEach(function (id) { const E = course.enemies[id]; refs.push.apply(refs, E.types.concat(E.phase2 ? E.phase2.types : [])); });
    const hit = refs.filter(function (r) { return typeId(r) === v.t; });
    return hit.filter(function (r) { return JSON.stringify((typeof r === 'object' && r.opt) || null) === js; })[0] || hit[0] || null;
  },
  /* 戦闘の はじめ: 持ちこしが あれば 1問目に 出す rv(なければ null)。読めない 持ちこしは 消す */
  begin: function (course, S, training) {
    if (training || !S.revenge) return null;
    const ref = REVENGE.ref(course, S.revenge); if (!ref) { S.revenge = null; return null; }
    return { ref: ref, sig: S.revenge.s, carried: true };
  },
  /* まちがえた: 次に 出す rv を 返す。持ちこした 問題なら null(2問目からは いつもの 敵の 問題)。training でなければ 次の 戦闘への 持ちこしも 用意する */
  wrong: function (S, rv, ref, sig, training) {
    if (rv && rv.carried) return null;
    if (!training) { S.revenge = { t: typeId(ref), s: sig }; if (typeof ref === 'object' && ref.opt) S.revenge.o = ref.opt; }
    return { ref: ref, sig: sig, carried: false };
  },
  /* 正解した: リベンジ成功なら true(持ちこしは もう いらない) */
  right: function (S, rv, training) { if (!rv) return false; if (!training) S.revenge = null; return true; },
  /* 上乗せする 経験値。base: その 戦闘の 経験値、n: リベンジ成功の 回数、rights: その 戦闘で 正解した 数。
     1問ぶん = 経験値 ÷ 敵の hp(1 より 小さい 敵は 1)の 半分。わざと まちがえても 1問あたりで 得にならないよう、実際に 正解した 数で 割った 1問ぶんを こえない(レベルが 低くて 何問も かかるときだけ 効く) */
  xp: function (base, E, n, rights) { return n > 0 ? Math.min(Math.round(n * base / Math.max(1, E.hp || 1) / 2), Math.floor(n * base / Math.max(1, rights))) : 0; }
};
/* おとも(2026-12 先生の承認ずみ): 勝った ザコが ついてきて、1体が 主人公の 後ろを 歩き、1回の 戦闘で 1度だけ 自動で 助ける(にがて特訓では 働かない)。
   コースの otomo: { 敵ID: 'hiso' | 'tate' | 'teate' }。並び順は 記録のことばに 入るので、公開したあとは 変えない(足すときは 末尾。31 体まで)。
   セーブの S.otomo = { cur: 連れている 敵ID, dex: { 敵ID: 1 }(おとも図鑑), wins: { 敵ID: 勝った数 }(まだ 仲間でない 敵だけ), first: 1体目に 出会うまでに 勝った数 } */
const OTOMO = {
  EFFECTS: {
    hiso: { name: 'ひそひそ', desc: 'リベンジ問題で、解説の 1行目か ヒントを 教えてくれる' },
    tate: { name: 'たて', desc: 'まちがえたとき、反撃を 半分にする' },
    teate: { name: 'てあて', desc: 'リベンジに 成功すると、HPが 少し 回復する' }
  },
  /* ★なりやすさ [1回 勝つごとの 割合, 同じ敵に この回数 勝つと かならず]。1体目は 敵が 何でも FIRST 勝目までに かならず */
  RATE: { field: [0.4, 3], dungeon: [0.25, 5], castle: [0.2, 5] }, FIRST: 3, HEAL: 0.1, MAX: 31,
  own: function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); },
  /* おともに なれる 敵(図鑑の 並び順 = 記録のことばの 番号) */
  list: function (course) { const t = course.otomo || {}; return Object.keys(t).filter(function (id) { return OTOMO.own(course.enemies, id) && !course.enemies[id].boss && OTOMO.EFFECTS[t[id]]; }); },
  is: function (course, id) { return typeof id === 'string' && OTOMO.list(course).indexOf(id) >= 0; },
  /* 敵の いる場所: 草原 → 入る条件も extra も ない ダンジョン → 魔王の城・隠し(なりやすい ほうを 使う) */
  place: function (course, id) {
    if (Object.keys(course.zones || {}).some(function (z) { return course.zones[z].enemies.indexOf(id) >= 0; })) return 'field';
    return Object.keys(course.dungeons).some(function (d) { const D = course.dungeons[d]; return !D.need && !D.extra && D.floors.some(function (f) { return f.enemies.indexOf(id) >= 0; }); }) ? 'dungeon' : 'castle';
  },
  /* セーブの 値を 読み直す。古い セーブ(項目が ない)・こわれた 値は 「おともなし」から */
  clean: function (v) {
    const o = { cur: null, dex: {}, wins: {}, first: 0 }, obj = function (x) { return x && typeof x === 'object' && !Array.isArray(x); };
    if (!obj(v)) return o;
    if (obj(v.dex)) Object.keys(v.dex).forEach(function (k) { if (/^\w+$/.test(k) && k !== '__proto__' && v.dex[k]) o.dex[k] = 1; });
    if (obj(v.wins)) Object.keys(v.wins).forEach(function (k) { if (/^\w+$/.test(k) && k !== '__proto__' && Number.isInteger(v.wins[k]) && v.wins[k] > 0 && !OTOMO.own(o.dex, k)) o.wins[k] = Math.min(99, v.wins[k]); });
    if (Number.isInteger(v.first) && v.first > 0) o.first = Math.min(99, v.first);
    if (typeof v.cur === 'string' && OTOMO.own(o.dex, v.cur)) o.cur = v.cur;
    return o;
  },
  /* 図鑑に いる おとも(コースに いない ID は 数えない) */
  met: function (course, S) { return OTOMO.list(course).filter(function (id) { return S.otomo && OTOMO.own(S.otomo.dex, id); }); },
  /* 連れている おともの 敵ID(いなければ null) */
  cur: function (course, S) { const id = S.otomo && S.otomo.cur; return OTOMO.is(course, id) && OTOMO.own(S.otomo.dex, id) ? id : null; },
  /* ザコに 勝った: 仲間に なるなら true(rnd は 0 以上 1 未満の 乱数)。図鑑に いる 敵・ボス・特訓の まとは ならない */
  win: function (course, S, id, rnd) {
    if (!OTOMO.is(course, id)) return false;
    const o = S.otomo, none = !OTOMO.met(course, S).length;
    if (OTOMO.own(o.dex, id)) return false;
    const n = o.wins[id] = (OTOMO.own(o.wins, id) ? o.wins[id] : 0) + 1, r = OTOMO.RATE[OTOMO.place(course, id)];
    if (none) o.first++;
    if (!(rnd < r[0] || n >= r[1] || (none && o.first >= OTOMO.FIRST))) return false;
    OTOMO.add(course, S, id); return true;
  },
  /* 記録のことばの 番号(0 = いない、1〜31 = list の 並び順) */
  no: function (course, S) { return OTOMO.list(course).slice(0, OTOMO.MAX).indexOf(OTOMO.cur(course, S)) + 1; },
  /* 図鑑に 入れる。だれも 連れていなければ いっしょに 歩く */
  add: function (course, S, id) { if (!OTOMO.is(course, id)) return; S.otomo.dex[id] = 1; delete S.otomo.wins[id]; if (!OTOMO.cur(course, S)) S.otomo.cur = id; },
  /* 戦闘の はじめ: 助けの ようす { id, kind, used }(おともが いない・特訓は null) */
  begin: function (course, S, training) { const id = training ? null : OTOMO.cur(course, S); return id ? { id: id, kind: course.otomo[id], used: false } : null; },
  /* 助けを 使う: 種類が 合い、まだ 使っていなければ true(1回の 戦闘で 1度だけ) */
  use: function (h, kind) { if (!h || h.used || h.kind !== kind) return false; h.used = true; return true; },
  /* てあての 回復量(最大HP の 10%。へっている ぶんまで) */
  heal: function (hp, max) { return Math.max(0, Math.min(max - hp, Math.max(1, Math.round(max * OTOMO.HEAL)))); },
  /* 文の 中に 出てくる 数(符号は 見ない)の 一覧。数・√・分数・累乗・かけた形(3√2 など)・角度(° は 弧度法も)*/
  nums: function (text) {
    const out = [], add = function (v) { if (isFinite(v)) out.push(Math.abs(v)); };
    /* nodes を 左から 読み、ぜんぶで 1つの 数なら その値、そうでなければ NaN */
    function seq(nodes) {
      let cur = null, last = null, terms = 0, junk = false;                       // cur: いま つながっている 積、last: その 最後の 数(累乗の 底)
      const mul = function (v) { if (!isFinite(v)) { cur = last = null; junk = true; return; } add(v); if (cur === null) { cur = v; terms++; } else { cur *= v; add(cur); } last = v; };
      nodes.forEach(function (n) {
        if (n.t === 'text') (n.v.match(/\d+(?:\.\d+)?|π|°|[^\dπ°]/g) || []).forEach(function (c) {
          if (/^\d/.test(c)) mul(parseFloat(c)); else if (c === 'π') mul(Math.PI); else if (c === '°') { if (cur !== null) add(cur * Math.PI / 180); }
          else { if (!/\s/.test(c) && !(c === '-' && terms === 0 && !junk)) junk = true; cur = last = null; }
        });
        else if (n.t === 'grp') mul(seq(n.c));
        else if (n.t === 'root') { const v = seq(n.c); mul(Math.pow(v, 1 / (parseFloat(n.idx) || 2))); }
        else if (n.t === 'frac') { const a = seq(n.n), b = seq(n.d); mul(a / b); }
        else if (n.t === 'sup') { const p = seq(n.c); if (last !== null && isFinite(p)) { const v = Math.pow(last, p); cur = cur / last * v; last = v; add(v); add(cur); } else { cur = last = null; junk = true; } }
        else if (n.t === 'subsup') { seq(n.b); seq(n.p); cur = last = null; junk = true; }
        else { if (n.c) seq(n.c); cur = last = null; junk = true; }
      });
      return junk || terms !== 1 || cur === null ? NaN : cur;
    }
    seq(parseMarkup(text));
    /* 3:4・3÷4 は 分数でも 見る */
    let m; const re = /(\d+)\s*[:：÷]\s*(\d+)/g; while ((m = re.exec(text))) add(m[1] / m[2]);
    const pr = /(\d+)(?:\s*[×·]\s*\1(?!\d))+/g; while ((m = pr.exec(text))) add(m[0].split(/[×·]/).length);      // 3×3×5×5 → 指数の 2
    if (/垂直|直角|⊥/.test(text)) { add(90); add(Math.PI / 2); }
    return out;
  },
  /* 文 line を 読むと 答え(の どれか)が 分かってしまうか。迷うときは true(ヒントに 替える) */
  tells: function (q, line) {
    if ((q.input || 'form') !== 'form' && q.input !== 'table') return true;             // 選ぶ・並べ替え・不等式の 形・図をかく
    const ns = OTOMO.nums(line), has = function (v) { return ns.some(function (x) { return Math.abs(x - Math.abs(v)) < 1e-9 * Math.max(1, x); }); };
    const tell = q.answers.some(function (raw) {
      const v = parseValue(raw);
      if (!v || v.sym || v.letter) return true;                                         // 符号・文字を 答える
      if (hasOp(String(raw))) {                                                         // 2±√7・(3±√5)/2 など: √ の 部分が 出ていれば 分かる
        const parts = String(raw).replace(/[()]/g, ' ').split(/[ +\-±/]+/).filter(Boolean), rt = parts.filter(function (p) { return p.indexOf('√') >= 0; });
        return (rt.length ? rt : parts).every(function (p) { const w = parseValue(p); return !w || has(w.num); });
      }
      if (v.num === 0) return true;
      if (has(v.num * v.num)) return true;                                              // AH^2 = 32 など、2乗が 出ていれば あと √ だけ
      const fr = /^-?(\d*√?\d*)π?\/(\d+)$/.exec(String(raw)), top = fr && fr[1] && parseValue(fr[1]);
      if (top && has(top.num) && has(parseInt(fr[2], 10))) return true;                 // 分子と 分母が どちらも 出ている(2x-3 = 0 → 3/2 など)
      const dp = (String(raw).split('.')[1] || '').length;                              // 小数を 四捨五入・切り上げると 答えに なる
      if ((line.match(/\d+\.\d+/g) || []).some(function (d) { return Math.abs(parseFloat(d) - Math.abs(v.num)) < Math.pow(10, -dp); })) return true;
      return has(v.num) || (Math.abs(v.num) === 1 && /[a-zA-Zα-ω]/.test(line));         // 係数の 1 は 書かれない(x の 係数など)
    });
    if (tell) return true;
    /* 答えが 何通りも ある 問題: 文に 出てくる 数の 組が 正解に なるなら 分かってしまう */
    if (typeof q.accept === 'function') {
      const u = ns.filter(function (x, i) { return ns.indexOf(x) === i; }), all = u.concat(u.map(function (x) { return -x; }), [0]);
      if (q.answers.length > 3 || all.length > 40) return true;
      const go = function (a) { if (a.length === q.answers.length) { try { return q.accept(a, a.map(String)) === true; } catch (e) { return false; } } return all.some(function (x) { return go(a.concat([x])); }); };
      if (go([])) return true;
    }
    return false;
  },
  /* ヒントの 文に、問題文に ない 数で 答えが 出ているか(例「180° = π」で 答えが π)。1・2・1/2 は 公式にも 出るので 見ない。「2, 3, 5, 7, …」の ような 例の ならびも 見ない */
  hintTells: function (q) {
    if (/…/.test(q.hint)) return false;
    const h = OTOMO.nums(q.hint), pb = q.text + ' ' + (q.expr || ''), t = (pb.match(/\d+(?:\.\d+)?/g) || []).map(Number).concat(pb.indexOf('π') >= 0 ? [Math.PI] : []), has = function (a, v) { return a.some(function (x) { return Math.abs(x - v) < 1e-9 * Math.max(1, x); }); };
    return (q.answers || []).some(function (raw) { const w = typeof raw === 'string' ? parseValue(raw) : null; if (!w || !isFinite(w.num)) return false; const v = Math.abs(w.num); return [0, 1, 2, 0.5].indexOf(v) < 0 && has(h, v) && !has(t, v); });
  },
  /* ひそひそで 見せる もの: 途中式の 1行目(line)か ヒント(hint)。ヒントからも 答えが 分かる ときは 何も 言わない(none。助けは 次の リベンジ問題まで とっておく) */
  whisper: function (q) {
    const l = (q.explain || [])[0];
    try { if (typeof l === 'string' && l && !/[表図]|グラフ|自身/.test(l) && !OTOMO.tells(q, l)) return { kind: 'line', text: l }; } catch (e) { /* 読めない 文は ヒントに */ }
    return q.hint && !OTOMO.hintTells(q) ? { kind: 'hint', text: q.hint } : { kind: 'none', text: '' };
  }
};
function bossIds(course) { return Object.keys(course.enemies).filter(function (id) { return course.enemies[id].boss; }); }
/* 修行(ダンジョンの 入口の「修行する」)で 戦う 敵: その ダンジョンの 階ごとの ザコ(ボスは のぞく)。もどり値は [[敵ID, …](1階), …]。
   1戦ごとに 階を 1つ えらび、その階の ザコから 1体(深い階の 敵も 同じ 割合で 出る) */
function trainFoes(course, did) {
  const d = course.dungeons[did]; if (!d) return [];
  return d.floors.map(function (f) { return f.enemies.filter(function (e) { return course.enemies[e] && !course.enemies[e].boss; }); }).filter(function (l) { return l.length; });
}
/* 問題の 数字の しるし(まちがえたあと 同じ型で もう一度 出すとき、まったく同じ問題を さけるため。RPG と ペットが 使う) */
/* 問題の 中身の しるし(まちがえた 次の「同じ型で 数字を 変えて」で 同じ問題を さける)。図だけが ちがう 問題(散布図から 相関を 選ぶ など)も 見分けるよう、図と 図の選択肢も 入れる */
function qSig(q) { return JSON.stringify([q.text, q.expr || '', q.form || '', q.answers || null, q.sol || null, q.plot || null, q.table || null, q.order || null, (q.choice || []).map(function (c) { return (c.text || '') + (c.fig ? JSON.stringify(c.fig) : ''); }).sort(), q.fig || null]); }
/* 公式カードの 文面は KaTeX で 表示する(カードだけ。問題文・解説・入力画面・巻物は mathHTML のまま)。
   1行の 書き方: $…$ の 中が 数式(KaTeX の 書き方)、外は 文字のまま。$ の 数が 奇数の行は 全部 文字のまま 出す(テストで 見つける) */
function katexLib() { const K = root.katex; return K && typeof K.renderToString === 'function' ? K : null; }
function cardLineHTML(l, K) {
  const p = String(l).split('$');
  if (p.length % 2 === 0 || !K) return escH(l);
  return p.map(function (s, i) {
    if (!(i % 2)) return escH(s);
    try { return K.renderToString(s, { throwOnError: false }); } catch (e) { return escH(s); }
  }).join('');
}
/* 公式カードの 図(コースの figs。2026-12-19 先生の承認ずみ)。問題の図と 同じ figureSVG で かき、図と 同じ 縦横の比の 枠(.cfw)に 入れる。
   枠の 幅は 図の 高さが CARD_FIG_MAXH を こえない 大きさ。図の 文字は まず ふつうの 文字で かく(KaTeX が なくても 読める)。
   tex の ある 文字は、KaTeX が 読みこまれたら cardTexFigs が 図の 上に 重ねて 置きかえる */
const CARD_FIG_MAXH = [120, 104];
function cardFigsHTML(c) {
  const s = (c.figs || []).map(function (f, i) {
    let svg; try { svg = figureSVG(f); } catch (e) { return ''; }          // かけない図は とばす(テストで 見つける)
    const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg), W = vb ? +vb[1] : 300, H = vb ? +vb[2] : 150, mh = CARD_FIG_MAXH[Math.min(i, CARD_FIG_MAXH.length - 1)];
    return '<div class="cfw" style="width:min(100%, ' + Math.round(mh * W / H) + 'px)">' + svg + '</div>';
  }).join('');
  return s ? '<div class="cfig">' + s + '</div>' : '';
}
/* 図の 文字(text の data-tex)を KaTeX で 図の 上に 重ねる。位置は 枠の %(図と いっしょに 伸び縮み)。
   図の 中に 埋めこむ(foreignObject)と、iPhone(WebKit)では KaTeX の 位置を ずらす 部品(√ の 線・分数・°)が ずれて 描かれる ことが あるので 重ねる 方法に した。
   KaTeX で 表示できた 文字だけ 図の 文字を かくす(できなければ ふつうの 文字のまま)。もどり値は 置きかえた 数 */
function cardTexFigs(root, K) {
  let n = 0;
  if (!K) return n;
  Array.from(root.querySelectorAll('.cfw')).forEach(function (w) {
    const svg = w.querySelector(':scope > svg'); if (!svg) return;
    const vb = (svg.getAttribute('viewBox') || '0 0 300 150').split(/\s+/).map(Number), W = vb[2], H = vb[3];
    Array.from(svg.querySelectorAll('text[data-tex]')).forEach(function (t) {
      let h; try { h = K.renderToString(t.getAttribute('data-tex'), { throwOnError: true }); } catch (e) { return; }
      const sp = root.ownerDocument.createElement('span');
      sp.className = 'cfl'; sp.innerHTML = h;
      sp.style.left = (+t.getAttribute('x') / W * 100) + '%'; sp.style.top = (+t.getAttribute('y') / H * 100) + '%';
      sp.style.color = t.getAttribute('fill'); sp.style.setProperty('--fs', t.getAttribute('font-size') || '13');
      w.appendChild(sp); t.setAttribute('visibility', 'hidden'); n++;
    });
  });
  return n;
}
/* 図の 文字(重ねた KaTeX)が 図の 線・点・ほかの 文字に かかっていないか(cardCheck が 使う)。文字の 後ろの 四角が 線を 切ると 見にくいため */
function cardFigOverlaps(w) {
  const svg = w.querySelector(':scope > svg'), sr = svg.getBoundingClientRect(), vb = svg.getAttribute('viewBox').split(/\s+/).map(Number), k = sr.width / vb[2], bad = [];
  const boxes = Array.from(w.querySelectorAll('.cfl')).map(function (s) {
    const r = s.getBoundingClientRect();
    return { s: s.textContent.replace(/\s+/g, ' ').trim().slice(0, 12), x0: (r.left - sr.left) / k, y0: (r.top - sr.top) / k, x1: (r.right - sr.left) / k, y1: (r.bottom - sr.top) / k };
  });
  const segs = [], discs = [], rings = [], num = function (el, a) { return parseFloat(el.getAttribute(a)) || 0; };
  Array.from(svg.querySelectorAll('line,polyline,polygon,circle')).forEach(function (el) {
    const sw = (parseFloat(el.getAttribute('stroke-width')) || 1.6) / 2;
    if (el.tagName === 'line') segs.push([num(el, 'x1'), num(el, 'y1'), num(el, 'x2'), num(el, 'y2'), sw]);
    else if (el.tagName === 'circle') { const f = el.getAttribute('fill'); (f && f !== 'none' ? discs : rings).push([num(el, 'cx'), num(el, 'cy'), num(el, 'r'), sw]); }
    else {
      const p = el.getAttribute('points').trim().split(/\s+/).map(function (q) { return q.split(',').map(Number); });
      for (let i = 0; i + 1 < p.length; i++) segs.push([p[i][0], p[i][1], p[i + 1][0], p[i + 1][1], sw]);
      if (el.tagName === 'polygon') segs.push([p[p.length - 1][0], p[p.length - 1][1], p[0][0], p[0][1], sw]);
    }
  });
  /* 線分と 四角が 交わるか(Liang–Barsky)。四角は 線の 太さの 半分だけ 広げる */
  function hitSeg(b, s) {
    const x0 = b.x0 - s[4], y0 = b.y0 - s[4], x1 = b.x1 + s[4], y1 = b.y1 + s[4], dx = s[2] - s[0], dy = s[3] - s[1];
    let t0 = 0, t1 = 1;
    const P = [-dx, dx, -dy, dy], Q = [s[0] - x0, x1 - s[0], s[1] - y0, y1 - s[1]];
    for (let i = 0; i < 4; i++) {
      if (Math.abs(P[i]) < 1e-12) { if (Q[i] < 0) return false; continue; }
      const t = Q[i] / P[i];
      if (P[i] < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
    }
    return t0 <= t1;
  }
  function dist(b, c) { const dx = Math.max(b.x0 - c[0], 0, c[0] - b.x1), dy = Math.max(b.y0 - c[1], 0, c[1] - b.y1); return Math.hypot(dx, dy); }
  function far(b, c) { return Math.hypot(Math.max(Math.abs(b.x0 - c[0]), Math.abs(b.x1 - c[0])), Math.max(Math.abs(b.y0 - c[1]), Math.abs(b.y1 - c[1]))); }
  boxes.forEach(function (b, i) {
    if (segs.some(function (s) { return hitSeg(b, s); }) || discs.some(function (c) { return dist(b, c) < c[2] + 0.5; }) ||
      rings.some(function (c) { return dist(b, c) < c[2] + c[3] && far(b, c) > c[2] - c[3]; })) bad.push('カードの 図の 文字が 線に かかる: ' + b.s);
    boxes.forEach(function (o, j) { if (j > i && b.x0 < o.x1 && o.x0 < b.x1 && b.y0 < o.y1 && o.y0 < b.y1) bad.push('カードの 図の 文字どうしが 重なる: ' + b.s + ' と ' + o.s); });
  });
  return bad;
}
M.cardFigsHTML = cardFigsHTML;
/* 開いている 公式カードの 検査(&debug=fit・tests/layout.js・&debug=auto)。bad が 空なら 合格。
   数式が KaTeX で 出ているか、書き方の まちがい(.katex-error)が ないか、行・数式が 横に はみ出さないか、数式が 行の 上下に はみ出して となりの行に かからないか */
M.cardCheck = function (doc) {
  doc = doc || document;
  const win = doc.defaultView, card = doc.getElementById('card'), bad = [], E = 1;
  if (!card || card.className !== 'on') return { bad: ['カードが 開いていない'], m: {} };
  const err = card.querySelector('.katex-error');
  if (err) bad.push('数式の 書き方の まちがい(' + err.textContent.slice(0, 40) + ')');
  if (!card.querySelector('.katex')) bad.push('数式が KaTeX で 表示されていない(' + card.textContent.slice(0, 30) + ')');
  if (card.scrollWidth > card.clientWidth + E) bad.push('カードが 横に はみ出す(' + card.scrollWidth + 'px / ' + card.clientWidth + 'px)');
  Array.from(card.querySelectorAll('.sl')).forEach(function (sl) {
    const r = sl.getBoundingClientRect(), head = sl.textContent.replace(/\s+/g, ' ').slice(0, 16);
    if (sl.scrollWidth > sl.clientWidth + E) bad.push('行が 横に はみ出す: ' + head);
    Array.from(sl.querySelectorAll('.katex-html .base')).forEach(function (b) {
      const q = b.getBoundingClientRect();
      if (q.left < r.left - E || q.right > r.right + E) bad.push('数式が 横に はみ出す: ' + head);
      else if (q.top < r.top - E || q.bottom > r.bottom + E) bad.push('数式が 行の 上下に はみ出す: ' + head);
    });
  });
  /* カードの 図: 枠から 横に はみ出さない・小さすぎない・公式より 上 */
  let figH = 0;
  Array.from(card.querySelectorAll('.cfig')).forEach(function (fg) {
    const r = fg.getBoundingClientRect(), sc = fg.parentNode.querySelector('.scroll');
    figH += Math.round(r.height);
    if (fg.scrollWidth > fg.clientWidth + E) bad.push('カードの 図が 横に はみ出す');
    if (sc && sc.getBoundingClientRect().top < r.bottom - E) bad.push('カードの 図が 公式の 上に ない');
    Array.from(fg.querySelectorAll('.cfw > svg')).forEach(function (s) {
      const q = s.getBoundingClientRect();
      if (q.left < r.left - E || q.right > r.right + E) bad.push('カードの 図が 枠から はみ出す');
      if (q.height < 40 || q.width < 100) bad.push('カードの 図が 小さすぎる(' + Math.round(q.width) + '×' + Math.round(q.height) + ')');
    });
    /* 図の 文字(KaTeX を 重ねる):全部 置きかわった・KaTeX で 出た・枠の 中・線や ほかの 文字に かからない */
    const want = fg.querySelectorAll('text[data-tex]').length, ls = Array.from(fg.querySelectorAll('.cfl'));
    if (ls.length !== want) bad.push('カードの 図の 文字が KaTeX に なっていない(' + ls.length + ' / ' + want + ')');
    if (fg.querySelector('text[data-tex]:not([visibility="hidden"])') && ls.length === want) bad.push('カードの 図の もとの 文字が 見えている');
    ls.forEach(function (l) {
      const q = l.getBoundingClientRect(), s = l.textContent.slice(0, 12);
      if (!l.querySelector('.katex') || l.querySelector('.katex-error')) bad.push('カードの 図の 文字が KaTeX で 出ない: ' + s);
      if (q.left < r.left - E || q.right > r.right + E || q.top < r.top - E || q.bottom > r.bottom + E) bad.push('カードの 図の 文字が 枠から はみ出す: ' + s);
    });
    Array.from(fg.querySelectorAll('.cfw')).forEach(function (w) { bad.push.apply(bad, cardFigOverlaps(w)); });
  });
  if (doc.documentElement.scrollWidth > win.innerWidth + E) bad.push('横に はみ出す');
  return { bad: bad.filter(function (b, i) { return bad.indexOf(b) === i; }), m: { card: Math.round(card.scrollHeight), fig: figH } };
};
M.cardLineHTML = cardLineHTML; M.katexLib = katexLib;
/* 公式カード(コースの cards: { ダンジョンID: { name, lines: [公式], ex: [短い例] } })。もどり値は { 型ID: [カードID, …] }。
   型 → カードは 自動で決める: ① その型を出す ダンジョン(階の敵・ボス)の カード ② 草原の型は pet.basic の 単元
   ③ まだ ないとき(魔王の城だけの型など)は、同じ敵の ほかの型の カード。コースの cardOf: { 型ID: 'カードID' か [ … ] } で 上書きできる */
function cardMap(course) {
  const cards = course.cards || {}, map = {};
  if (!Object.keys(cards).length) return map;
  function add(t, cid) { if (!cards[cid]) return; const l = map[t] || (map[t] = []); if (l.indexOf(cid) < 0) l.push(cid); }
  function refsOf(e) { const E = course.enemies[e]; return E ? E.types.concat(E.phase2 ? E.phase2.types : []) : []; }
  Object.keys(course.dungeons || {}).forEach(function (did) {
    if (!cards[did]) return;
    const d = course.dungeons[did], es = [d.boss];
    d.floors.forEach(function (f) { es.push.apply(es, f.enemies); });
    es.forEach(function (e) { refsOf(e).forEach(function (r) { add(typeId(r), did); }); });
  });
  const basic = (course.pet && course.pet.basic) || {};
  Object.keys(basic).forEach(function (t) { [].concat(basic[t]).forEach(function (cid) { add(t, cid); }); });
  Object.keys(course.enemies).forEach(function (e) {
    const ids = refsOf(e).map(typeId), sib = ids.filter(function (t) { return map[t]; })[0];
    if (sib) ids.forEach(function (t) { if (!map[t]) add(t, map[sib][0]); });
  });
  const over = course.cardOf || {};
  Object.keys(over).forEach(function (t) { map[t] = []; [].concat(over[t]).forEach(function (cid) { add(t, cid); }); if (!map[t].length) delete map[t]; });
  return map;
}

/* ===== 6. 記録のことば(ひらがなの復活用パスワード) ===== */
const PW = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわがぎぐげござじずぜぞだぢづでどばびぶべぼ';
function hashStr(s) { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 4093; return h; }
/* 版 2(29文字): 公式の巻物・服の色・ひらめきの書・まもりの札 を 持っているときだけ、うしろに 12 ビット 足す。持っていなければ これまでどおり 27文字(版 1) */
function pwExtra(course, st) {
  const sc = course.scrolls || [], it = st.items || {};
  let m = 0; sc.slice(0, 5).forEach(function (s, i) { if (st.scrolls && st.scrolls[s.id]) m |= 1 << i; });
  return { scrolls: m, color: Math.min(st.color || 0, 7), book: Math.min(it.book || 0, 3), charm: Math.min(it.charm || 0, 3) };
}
function pwEncode(course, st) {
  const bits = [], sp = course.titles.special, bosses = bossIds(course), ex = pwExtra(course, st), v2 = ex.scrolls || ex.color || ex.book || ex.charm;
  function put(v, n) { for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1); }
  const nm = Array.from(st.name).slice(0, 6);
  put(v2 ? 2 : 1, 3); put(nm.length, 3);
  for (let i = 0; i < 6; i++) put(i < nm.length ? Math.max(0, Math.min(255, nm[i].charCodeAt(0) - 0x3040)) : 0, 8);
  put(st.gender ? 1 : 0, 1); put(Math.max(0, JOBS.findIndex(function (j) { return j.id === st.job; })), 3);
  put(st.lv, 6); put(Math.min(st.xp, 16383), 14); put(Math.min(st.gold, 16383), 14);
  put(Math.min(st.items.herb, 63), 6); put(Math.min(st.items.bell, 15), 4);
  let bm = 0; bosses.forEach(function (id, i) { if (st.flags['boss:' + id]) bm |= 1 << i; }); put(bm, 12);
  let tm = 0; sp.forEach(function (t, i) { if (st.titles.indexOf(t.id) >= 0) tm |= 1 << i; }); put(tm, 16);
  put(st.title ? sp.findIndex(function (t) { return t.id === st.title; }) + 1 : 0, 5);
  put(Math.min(st.days.streak, 7), 3); put(Math.min(st.stats.maxCombo, 127), 7);
  if (v2) { put(ex.scrolls, 5); put(ex.color, 3); put(ex.book, 2); put(ex.charm, 2); }
  put(OTOMO.no(course, st), 5);            // 連れている おとも(1体だけ)。前は いつも 0 だった すき間なので、文字数も 前の ことばも 変わらない
  while (bits.length % 6) bits.push(0);
  const vals = [];
  for (let i = 0; i < bits.length; i += 6) vals.push(bits.slice(i, i + 6).reduce(function (a, b) { return a * 2 + b; }, 0));
  let sum = hashStr(course.id);
  vals.forEach(function (v, i) { sum = (sum * 31 + v + i) % 4096; });
  vals.push(sum >> 6, sum & 63);
  return vals.map(function (v) { return PW[v]; }).join('');
}
function pwDecode(course, text) {
  const vals = Array.from(String(text)).map(function (c) { return PW.indexOf(c); }).filter(function (v) { return v >= 0; });
  if (vals.length !== 27 && vals.length !== 29) return null;
  const body = vals.slice(0, -2), L = vals.length;
  let sum = hashStr(course.id);
  body.forEach(function (v, i) { sum = (sum * 31 + v + i) % 4096; });
  if ((sum >> 6) !== vals[L - 2] || (sum & 63) !== vals[L - 1]) return null;
  const bits = []; body.forEach(function (v) { for (let i = 5; i >= 0; i--) bits.push((v >> i) & 1); });
  let p = 0; function get(n) { let v = 0; for (let i = 0; i < n; i++) v = v * 2 + bits[p++]; return v; }
  const ver = get(3);
  if (!((ver === 1 && L === 27) || (ver === 2 && L === 29))) return null;
  const len = get(3); let name = '';
  for (let i = 0; i < 6; i++) { const c = get(8); if (i < len) name += String.fromCharCode(c + 0x3040); }
  const sp = course.titles.special, bosses = bossIds(course), o = { name: name };
  o.gender = get(1); o.job = (JOBS[get(3)] || JOBS[0]).id; o.lv = Math.max(1, get(6)); o.xp = get(14); o.gold = get(14);
  o.herb = get(6); o.bell = get(4);
  const bm = get(12); o.bosses = bosses.filter(function (_, i) { return bm & (1 << i); });
  const tm = get(16); o.titles = sp.filter(function (_, i) { return tm & (1 << i); }).map(function (t) { return t.id; });
  const ti = get(5); o.title = ti && sp[ti - 1] ? sp[ti - 1].id : null;
  o.streak = get(3); o.maxCombo = get(7);
  o.scrolls = []; o.color = 0; o.book = 0; o.charm = 0;
  if (ver === 2) {
    const sm = get(5); o.scrolls = (course.scrolls || []).slice(0, 5).filter(function (_, i) { return sm & (1 << i); }).map(function (s) { return s.id; });
    o.color = get(3); if (!COLORS[o.color]) o.color = 0; o.book = get(2); o.charm = get(2);
  }
  const mate = OTOMO.list(course)[get(5) - 1]; if (mate) o.otomo = mate;      // おともが いるときだけ 項目を 足す
  return o;
}

/* ===== 6b. 休み課題(kyuka-kadai)の ごほうび(RPG・ペット共通。課題の記録は 読むだけで、書きかえも 削除も しない) =====
   保存名は kyukaKadai_<休み>_<科目>(例 kyukaKadai_2026fuyu_suu1。kyuka-kadai の CLAUDE.md「記録の保存」)。
   <休み> の 末尾の fuyu / haru / natsu が 季節。限定品は 年ごとではなく 季節ごと(毎年の 冬休み課題で 同じ 冬の品)。
   ごほうびの対象は rounds の done と inPeriod が どちらも true の回だけ(期間の前・後に 完了した回は 対象外)。
   先生の確認モード(…_test)と こわれた記録の 取っておき(…_broken)は 名前の形が ちがうので 読まない。
   受け取った回は ゲームのセーブの kyuka に 「<休み>:<回>」「<休み>:all(全部の回)」で 記録する(同じ ごほうびは 1回だけ)。 */
const KYUKA_RE = /^kyukaKadai_([0-9A-Za-z]+)_(suu1|suu2|suuA)$/;
const KYUKA_SEASONS = { fuyu: { name: '冬休み', mark: '❄' }, haru: { name: '春休み', mark: '🌸' }, natsu: { name: '夏休み', mark: '🌻' } };
const KYUKA_NOTE = 'ゲームのごほうびは成績に関係ありません';
/* コースの 科目(どの 課題の 記録を 読むか)。コースに kyuka: false と 書くと、その コースでは ごほうびを 渡さない(null。
   2026-12-20 先生の指示:ごほうびは 学年末の コースだけで 渡す)。科目が 決まらない コースも 渡さない(全部の 科目を 読まない) */
function kyukaSubject(course) { if (!course || course.kyuka === false) return null; const s = course.kyuka || (/^(suu1|suu2|suuA)-/.exec(String(course.id || '')) || [])[1]; return s || null; }
function kyukaSeason(kadai) { const m = /(fuyu|haru|natsu)$/.exec(String(kadai)); return m ? m[1] : null; }
function kyukaName(rec) { const s = KYUKA_SEASONS[rec.season]; return (s ? s.name : '休み') + '課題'; }
/* 1つの記録を読む。読めない・形が ちがうときは null(記録は さわらない) */
function kyukaParse(key, raw) {
  const m = KYUKA_RE.exec(String(key)); if (!m) return null;
  let d; try { d = JSON.parse(raw); } catch (e) { return null; }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const total = Number.isInteger(d.total) && d.total >= 1 && d.total <= 50 ? d.total : 10;
  const rs = d.rounds && typeof d.rounds === 'object' && !Array.isArray(d.rounds) ? d.rounds : {};
  const rounds = Object.keys(rs).filter(function (k) { return /^\d+$/.test(k); }).map(Number).filter(function (n) {
    const r = rs[String(n)]; return n >= 1 && n <= total && !!r && typeof r === 'object' && r.done === true && r.inPeriod === true;
  }).sort(function (a, b) { return a - b; });
  return { key: String(key), kadai: m[1], subject: m[2], season: kyukaSeason(m[1]), title: typeof d.title === 'string' ? d.title.slice(0, 40) : '', total: total, rounds: rounds };
}
/* 端末の 休み課題の記録を 全部 読む(subject を 渡すと その科目だけ)。休みの 名前の順 */
function kyukaRead(storage, subject) {
  const out = [];
  try {
    const n = storage.length, keys = [];
    for (let i = 0; i < n; i++) { const k = storage.key(i); if (k && KYUKA_RE.test(k)) keys.push(k); }
    keys.forEach(function (k) { const r = kyukaParse(k, storage.getItem(k)); if (r && (!subject || r.subject === subject)) out.push(r); });
  } catch (e) { /* 読めない端末でも 止まらない */ }
  return out.sort(function (a, b) { return a.kadai < b.kadai ? -1 : a.kadai > b.kadai ? 1 : 0; });
}
/* 受け取りずみの印(セーブの kyuka)を 読み直す。形の ちがう項目は 捨てる */
function kyukaClaims(x) {
  const o = {};
  if (x && typeof x === 'object' && !Array.isArray(x)) Object.keys(x).forEach(function (k) { if (/^[0-9A-Za-z]+:(\d+|all)$/.test(k) && x[k]) o[k] = 1; });
  return o;
}
/* まだ受け取っていない ごほうび: [{ rec, key, round }]。round は 回の番号か、全部の回が そろったときの 'all' */
function kyukaPending(claimed, recs) {
  const out = []; claimed = claimed || {};
  (recs || []).forEach(function (r) {
    r.rounds.forEach(function (n) { const k = r.kadai + ':' + n; if (!claimed[k]) out.push({ rec: r, key: k, round: n }); });
    const ka = r.kadai + ':all'; if (r.rounds.length >= r.total && !claimed[ka]) out.push({ rec: r, key: ka, round: 'all' });
  });
  return out;
}
/* 回の番号の 並び → 「第1〜3・5回」(3つ以上 続く番号は 〜 で まとめる) */
function kyukaRounds(list) {
  if (!list.length) return '';
  const parts = []; let i = 0;
  while (i < list.length) { let j = i; while (j + 1 < list.length && list[j + 1] === list[j] + 1) j++; parts.push(j - i >= 2 ? list[i] + '〜' + list[j] : list.slice(i, j + 1).join('・')); i = j + 1; }
  return '第' + parts.join('・') + '回';
}

/* RPG の ごほうび。強さに 差が 出すぎないように 小さく(全部で 約 280G ぶん)。衣装は 見た目だけ。
   衣装は 季節ごと(今は 冬だけ)。COSTUMES は 記録のことばに 入れない(同じ端末に 課題の記録が あれば、ことばで 再開しても もらい直せる)。 */
const KYUKA_RPG = { round: function (n) { return n % 3 === 0 ? { herb: 1, book: 1 } : { herb: 1 }; }, dupGold: 100 };
/* 主人公に かさねる ドット([x, y, 色])。16×16 の 主人公の絵の上に かく */
const COSTUMES = {
  fuyu: { season: 'fuyu', name: '冬の衣装(ゆきの ニットぼうと マフラー)', short: '冬の衣装',
    dots: [[7, 0, 'W'], [8, 0, 'W'], [5, 1, 'R'], [6, 1, 'R'], [7, 1, 'R'], [8, 1, 'R'], [9, 1, 'R'], [10, 1, 'R'],                      // ニットぼう(赤・白い ぽんぽん)
      [4, 2, 'W'], [5, 2, 'W'], [6, 2, 'W'], [7, 2, 'W'], [8, 2, 'W'], [9, 2, 'W'], [10, 2, 'W'], [11, 2, 'W'],
      [4, 7, 'W'], [5, 7, 'W'], [6, 7, 'C'], [7, 7, 'W'], [8, 7, 'W'], [9, 7, 'C'], [10, 7, 'W'], [11, 7, 'W'], [10, 8, 'W'], [10, 9, 'C'], [10, 10, 'W']] }   // マフラー(白に 水色の しま)
};
/* RPG の セーブに ごほうびを 入れる。もどり値は 受け取ったものの 一覧(画面の 知らせ用) */
function kyukaGiveRpg(st, recs) {
  st.kyuka = kyukaClaims(st.kyuka); st.wardrobe = st.wardrobe && typeof st.wardrobe === 'object' ? st.wardrobe : {};
  st.items = st.items || {}; ['herb', 'book'].forEach(function (k) { if (!Number.isInteger(st.items[k])) st.items[k] = 0; });
  const got = [];
  kyukaPending(st.kyuka, recs).forEach(function (p) {
    const g = { rec: p.rec, round: p.round, herb: 0, book: 0, gold: 0, costume: null };
    if (p.round === 'all') {
      const cid = Object.keys(COSTUMES).filter(function (c) { return COSTUMES[c].season === p.rec.season; })[0];
      if (cid && !st.wardrobe[cid]) { st.wardrobe[cid] = 1; g.costume = cid; }
      else g.gold = KYUKA_RPG.dupGold;                                              // もう 持っている(または その季節の 衣装が ない)ときは ゴールド
    } else { const r = KYUKA_RPG.round(p.round); g.herb = r.herb || 0; g.book = r.book || 0; }
    st.items.herb = Math.min(99, st.items.herb + g.herb); st.items.book = Math.min(99, st.items.book + g.book);
    st.gold = Math.min(99999, (st.gold || 0) + g.gold);
    st.kyuka[p.key] = 1; got.push(g);
  });
  return got;
}
/* 記録のことばで 再開したとき: 回ごとの ごほうびは 受け取りずみに する(同じ ごほうびを 2回 もらわない)。
   衣装は ことばに 入らないので、全部の回(all)は そのまま(このあと もらい直せる) */
function kyukaMarkRpg(st, recs) {
  st.kyuka = kyukaClaims(st.kyuka);
  (recs || []).forEach(function (r) { r.rounds.forEach(function (n) { st.kyuka[r.kadai + ':' + n] = 1; }); });
  return st;
}

/* ===== 6c. コースを えらぶ画面: 日付で 出す・かくす(index.html と pet.html の COURSES の from / to) =====
   from: この日から 出す / to: この日まで 出す(どちらも 'YYYY-MM-DD'。端末の 日付で 決める)。
   開発用に ?date=YYYY-MM-DD で その日として 表示できる。 */
function dateStr(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
function courseToday(search, now) {
  const q = new URLSearchParams(search || '').get('date');
  return q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : dateStr(now || new Date());
}
function visibleCourses(list, today) { return (list || []).filter(function (c) { return (!c.from || today >= c.from) && (!c.to || today <= c.to); }); }

/* ===== 7. ドット絵データ =====
 * 1文字 = 1ドット。'.' は透明。mirror:true は左半分だけ書いて左右対称にする。 */
const PAL = {
  K: '#0f0f1b', W: '#fcfcfc', G: '#bcbcbc', g: '#7c7c7c', R: '#d82800', r: '#881400', O: '#fc9838', Y: '#f8d820', y: '#ac7c00',
  L: '#58d854', l: '#00a800', d: '#005800', C: '#3cbcfc', B: '#0078f8', b: '#0000bc', P: '#f878f8', p: '#9878f8', V: '#6844fc',
  v: '#44009c', S: '#fcc8a0', s: '#e09050', N: '#a85c10', n: '#503000', T: '#00e8d8', t: '#008888', M: '#e40058', E: '#e8c888', e: '#b89858'
};
function expandSprite(def) {
  const rows = def.rows || def;
  return def.mirror ? rows.map(function (r) { return r + r.split('').reverse().join(''); }) : rows.slice();
}
const TILES = {
  grass: { rows: ['llllllll', 'lLllllll', 'llllldll', 'llllllll', 'llldllll', 'llllllLl', 'ldllllll', 'llllllll'] },
  grass2: { rows: ['LLLLLLLL', 'LLLlLLLL', 'LYLLLLLL', 'LLLLLlLL', 'LLLLLLLL', 'LLlLLLYL', 'LLLLLLLL', 'LlLLLLLL'] },
  road: { rows: ['EEEEEEEE', 'EEEeEEEE', 'EEEEEEEE', 'EeEEEEEE', 'EEEEEEeE', 'EEEEEEEE', 'EEeEEEEE', 'EEEEEEEE'] },
  water: { rows: ['BBBBBBBB', 'BCCBBBBB', 'BBBBBCCB', 'BBBBBBBB', 'BBBCCBBB', 'BBBBBBBB', 'CBBBBBBC', 'BBBBBBBB'] },
  wood: { rows: ['NNNNNNNn', 'NNNNNNNn', 'NNNNNNNn', 'nnnnnnnn', 'NNNnNNNN', 'NNNnNNNN', 'NNNnNNNN', 'nnnnnnnn'] },
  wall_cave: { rows: ['yNNNnNNN', 'NNNNnNNy', 'NNnNNNNn', 'nnNNyNnN', 'NNNnNNNN', 'NyNNnNNN', 'nNNNNNnN', 'NNnnNNNN'] },
  floor_cave: { rows: ['nnnnnnnn', 'nnnnnNnn', 'nnnnnnnn', 'nNnnnnnn', 'nnnnnnnn', 'nnnnNnnn', 'nnnnnnnn', 'nnnnnnnN'] },
  wall_tower: { rows: ['GGGgGGGg', 'GGGgGGGg', 'GGGgGGGg', 'gggggggg', 'GgGGGgGG', 'GgGGGgGG', 'GgGGGgGG', 'gggggggg'] },
  floor_tower: { rows: ['bbbbbbbv', 'bbbbbbbv', 'bbbbbbbv', 'bbbbbbbv', 'bbbbbbbv', 'bbbbbbbv', 'bbbbbbbv', 'vvvvvvvv'] },
  floor_forest: { rows: ['dddddddd', 'ddlddddd', 'dddddddd', 'dddddldd', 'dddddddd', 'dldddddd', 'dddddddd', 'ddddlddd'] },
  wall_castle: { rows: ['VVVvVVVv', 'VVVvVVVv', 'VVVvVVVv', 'vvvvvvvv', 'VvVVVvVV', 'VvVVVvVV', 'VvVVVvVV', 'vvvvvvvv'] },
  floor_castle: { rows: ['rrrrrrrK', 'rrrrrrrK', 'rrrRrrrK', 'rrrrrrrK', 'rrrrrrrK', 'rRrrrrrK', 'rrrrrrrK', 'KKKKKKKK'] },
  tree: { under: 'grass', mirror: true, rows: ['....dddd', '..ddllll', '.dllLlll', 'dllLllll', 'dlllllll', 'dllllLll', 'dlllllll', '.dllllll', '.ddlllll', '...dddll', '......nN', '......nN', '......nN', '.....nnN', '........', '........'] },
  tree_dark: { under: 'floor_forest', mirror: true, rows: ['....KKKK', '..KKdddd', '.KddlddD'.replace('D', 'd'), 'KddldddD'.replace('D', 'd'), 'Kddddddd', 'Kddddldd', 'Kddddddd', '.Kdddddd', '.KKddddd', '...KKKdd', '......nN', '......nN', '......nN', '.....nnN', '........', '........'] },
  mountain: { under: 'grass', mirror: true, rows: ['........', '.......g', '......gW', '......WW', '.....gGW', '....gGGW', '....GGgG', '...gGGGG', '...GGgGG', '..gGGGGg', '..GGGGGG', '.gGGgGGG', '.GGGGGGg', 'gGGGGGGG', 'GGGgGGGG', 'GGGGGGGG'] },
  house: { under: 'grass', mirror: true, rows: ['........', '.......R', '.....RRR', '...RRRRr', '.RRRRrRR', 'RRRrRRRR', 'rrrrrrrr', 'KEEEEEEE', 'KEECCEEE', 'KEECCEEE', 'KEEEEEEE', 'KEEEEEEE', 'KEEEEEEE', 'KEEEEEEE', 'KEEEEEEE', 'KKKKKKKK'] },
  stairs_down: { under: 'floor', mirror: true, rows: ['KKKKKKKK', 'KGGGGGGG', 'Kggggggg', 'KgKKKKKK', 'KgKGGGGG', 'KgKggggg', 'KgKgKKKK', 'KgKgKggg', 'KgKgKgKK', 'KgKgKgKK', 'KgKgKggg', 'KgKgKKKK', 'KgKggggg', 'KgKKKKKK', 'Kggggggg', 'KKKKKKKK'] },
  stairs_up: { under: 'floor', mirror: true, rows: ['........', '......KK', '......KW', '......KG', '....KKKK', '....KWWW', '....KGGG', '..KKKKKK', '..KWWWWW', '..KGGGGG', 'KKKKKKKK', 'KWWWWWWW', 'KGGGGGGG', 'KKKKKKKK', '........', '........'] },
  chest: { under: 'floor', mirror: true, rows: ['........', '........', '........', '..KKKKKK', '.KNNNNNN', 'KNNyyNNN', 'KNNNNNNN', 'KKKKKKKK', 'KNNNNNYY', 'KNNNNNYK', 'KNNNNNYY', 'KNNNNNNN', 'KNNNNNNN', 'KKKKKKKK', '........', '........'] },
  chest_open: { under: 'floor', mirror: true, rows: ['........', '..KKKKKK', '.Knnnnnn', '.Knnnnnn', '.KKKKKKK', 'KKKKKKKK', 'KYYYYYYY', 'KKKKKKKK', 'KNNNNNYY', 'KNNNNNYK', 'KNNNNNYY', 'KNNNNNNN', 'KNNNNNNN', 'KKKKKKKK', '........', '........'] },
  sign: { under: 'grass', mirror: true, rows: ['........', '........', '.KKKKKKK', '.KEEEEEE', '.KEnnnEn', '.KEEEEEE', '.KEnnEnn', '.KEEEEEE', '.KKKKKKK', '......Kn', '......Kn', '......Kn', '......Kn', '.....KKn', '........', '........'] },
  warp: { under: 'floor', mirror: true, rows: ['........', '........', '........', '....CCCC', '..CCTTTT', '.CTTWWWW', '.CTWWTTT', 'CTWWTTCC', 'CTWTTCCW', 'CTWWTTCC', '.CTWWTTT', '.CTTWWWW', '..CCTTTT', '....CCCC', '........', '........'] },
  seal: { mirror: true, rows: ['KKKKKKKK', 'KGGGGGGG', 'KGggggRg', 'KGgggRgg', 'KGggRggg', 'KGgRgggg', 'KGRggggR', 'KGggggRR', 'KGggggRR', 'KGRggggR', 'KGgRgggg', 'KGggRggg', 'KGgggRgg', 'KGggggRg', 'KGGGGGGG', 'KKKKKKKK'] },
  hidden: { mirror: true, rows: ['KKKKKKKK', 'KGGGGGGG', 'KGKKKKKK', 'KGKvvvvv', 'KGKvVVVV', 'KGKvVppp', 'KGKvVppp', 'KGKvVppW', 'KGKvVppW', 'KGKvVppp', 'KGKvVppp', 'KGKvVVVV', 'KGKvvvvv', 'KGKvvvvv', 'KGKvvvvv', 'KGKvvvvv'] },
  i_town: { under: 'grass', mirror: true, rows: ['........', '......RR', '....RRRR', '..RRRRrR', '.RRrRRRR', '.rrrrrrr', '.KEEEEEE', '.KECCEEn', '.KECCEEn', '.KEEEEEn', '.KEEEEnn', '.KEEEEnn', '.KKKKKKK', '........', '........', '........'] },
  i_cave: { under: 'grass', mirror: true, rows: ['........', '........', '.....ggg', '...ggGGG', '..gGGGGG', '.gGGGKKK', '.gGGKKKK', 'gGGKKKKK', 'gGGKKKKK', 'gGKKKKKK', 'gGKKKKKK', 'gGKKKKKK', 'gGKKKKKK', 'gggKKKKK', '........', '........'] },
  i_tower: { under: 'grass', mirror: true, rows: ['.....K.K', '.....KGK', '.....KGG', '.....KGG', '......KG', '......KG', '......KC', '......KC', '......KG', '......KG', '......KG', '.....KGG', '.....KGK', '.....KGK', '....KKKK', '........'] },
  i_forest: { under: 'grass', mirror: true, rows: ['....dddd', '..ddllll', '.dllLlll', 'dllLllll', 'dlllllll', 'dllllLll', 'dlllllll', 'dlllllKK', '.dlllKKK', '.ddllKKK', '...ddKKK', '....nKKK', '....nKKK', '...nnKKK', '........', '........'] },
  i_castle: { under: 'grass', mirror: true, rows: ['........', '.K.K..K.', '.KvK..Kv', '.KvKKKKv', '.KvvvvvV', '.KvVVVVV', '.KvVYVVV', '.KvVVVVV', '.KvVVVKK', '.KvVVKKK', '.KvVVKRR', '.KvVVKRR', '.KvVVKRR', '.KKKKKKK', '........', '........'] }
};
/* 主人公(職業ごと)。h=髪 s=肌 e=目 k=くつ 1,2,3=服の色 w,x=武器 */
const HEROES = {
  hero: { pal: { 1: 'B', 2: 'R', 3: 'Y', w: 'W', x: 'y' }, rows: [
    '................', '.....hhhhhh.....', '....hhhhhhhh....', '....hhsssshh..w.', '....hsessesh..w.', '....hssssssh..w.', '.....ssssss...w.', '...2211111122.w.',
    '..221111111122w.', '..22s111111sxxx.', '..22.111111..x..', '..22.133331.....', '..2..11..11.....', '.....11..11.....', '....kkk..kkk....', '................'] },
  warrior: { pal: { 1: 'g', 2: 'G', 3: 'R', w: 'W', x: 'N' }, rows: [
    '..............w.', '.....222222...w.', '....22222222..w.', '....22ssss22..w.', '....2sesses2..w.', '....hssssssh..w.', '.....ssssss...w.', '...1122222211.w.',
    '..11122222211xxx', '..11s222222s.x..', '.....222222.....', '.....133331.....', '.....11..11.....', '.....11..11.....', '....kkk..kkk....', '................'] },
  priest: { pal: { 1: 'C', 3: 'Y', w: 'W', x: 'N' }, rows: [
    '......1111...3..', '.....111111.3w3.', '....11133111.3..', '....hhsssshh.x..', '....hsessesh.x..', '....hssssssh.x..', '.....ssssss..x..', '....11111111.x..',
    '...1111331111x..', '...1s113311s1x..', '...1111331111x..', '....11133111.x..', '....11111111.x..', '....11111111....', '....kkk..kkk....', '................'] },
  mage: { pal: { 1: 'V', 3: 'Y', w: 'T', x: 'N' }, rows: [
    '.......11.......', '......1111...3..', '.....111111.3w3.', '...1111111111x..', '....hsessesh.x..', '....hssssssh.x..', '.....ssssss..x..', '....11111111.x..',
    '...1111111111x..', '...1s111111s1x..', '...1111111111x..', '....11333311.x..', '....11111111.x..', '....11111111....', '....kkk..kkk....', '................'] },
  monk: { pal: { 1: 'O', 2: 'W', 3: 'R' }, rows: [
    '................', '.....hhhhhh.....', '....hhhhhhhh....', '....33333333333.', '....hsessesh....', '....hssssssh....', '.....ssssss.....', '....11111111....',
    '..s1111221111s..', '..ss11122111ss..', '.....333333.....', '.....111111.....', '.....11..11.....', '.....11..11.....', '....sss..sss....', '................'] },
  jester: { pal: { 1: 'M', 2: 'L', 3: 'Y' }, rows: [
    '...3........3...', '...11......22...', '....111..222....', '....11112222....', '....hsessesh....', '....hssssssh....', '.....ssssss.....', '....11112222....',
    '...1111122222...', '...s11112222s...', '....11112222....', '....22221111....', '.....22..11.....', '.....22..11.....', '....333..333....', '................'] }
};
/* 性別による違い(髪の長さと色) */
function heroRows(job, gender) {
  const rows = (HEROES[job] || HEROES.hero).rows.map(function (r) { return r.split(''); });
  if (gender) for (let y = 4; y <= 9; y++) { [3, 12].forEach(function (x) { if (rows[y][x] === '.') rows[y][x] = 'h'; }); }
  return rows.map(function (r) { return r.join(''); });
}
function heroPal(job, gender) {
  return Object.assign({ h: gender ? 'r' : 'n', s: 'S', e: 'K', k: 'n' }, (HEROES[job] || HEROES.hero).pal);
}
const NPC = { mirror: true, rows: ['........', '.....hhh', '....hhhh', '....hsss', '....hses', '....ssss', '.....sss', '....1111', '...11111', '...s1111', '....1111', '....2222', '.....22.', '.....22.', '....kkk.', '........'] };

M.util = { makeRng: makeRng, gcd: gcd, parseValue: parseValue, judge: judge, mistakes: cleanMistakes, fracStr: fracStr, piStr: piStr,
  parseMarkup: parseMarkup, mathHTML: mathHTML, countBlanks: countBlanks, am: answerMarkup, answerMarkup: answerMarkup, fillForm: fillForm, ratLast: ratLast };
M.dungeon = { T: T, isSolid: isSolid, bfs: bfs, genFloor: genFloor, safeFloor: safeFloor, floorSeed: floorSeed, bossRoom: bossRoom };
M.checkQuestion = checkQuestion; M.safeQuestion = safeQuestion;
M.figure = { svg: figureSVG, niceAxis: niceAxis }; M.geo = geo; M.solids = solids;
M.judgeAny = judgeAny; M.correctInput = correctInput; M.wrongInput = wrongInput; M.answerText = answerText;
M.sol = { markup: solMarkup, contains: solContains, shapes: SHAPE_ORDER };
M.draw = { geom: DRAW, svg: drawSVG, boxX: boxX, boxHit: boxHit, histPos: histPos, histHit: histHit, scPos: scPos, scHit: scHit, plotFig: plotFig, answerFig: answerFig, asFigChoice: asFigChoice, autoAlts: autoAlts, tableHTML: tableHTML, step: plotStep, histMax: histMax };
M.path = { find: findPath }; M.MOVE_MS = MOVE_MS;
M.rules = rules; M.JOBS = JOBS; M.buildQuestion = buildQuestion; M.bossIds = bossIds; M.cardMap = cardMap; M.qSig = qSig; M.freshQuestion = freshQuestion; M.revenge = REVENGE; M.otomo = OTOMO; M.trainFoes = trainFoes; M.heavy = HEAVY; M.pickRef = pickRef; M.allRefs = allRefs;
M.ENCOUNTER = ENCOUNTER; M.FOE_REWARD = FOE_REWARD; M.EXPLAIN_MIN_MS = EXPLAIN_MIN_MS;
M.password = { encode: pwEncode, decode: pwDecode, alphabet: PW };
M.kyuka = { RE: KYUKA_RE, SEASONS: KYUKA_SEASONS, NOTE: KYUKA_NOTE, subject: kyukaSubject, season: kyukaSeason, name: kyukaName, parse: kyukaParse, read: kyukaRead, claims: kyukaClaims, pending: kyukaPending, rounds: kyukaRounds,
  RPG: KYUKA_RPG, COSTUMES: COSTUMES, giveRpg: kyukaGiveRpg, markRpg: kyukaMarkRpg };
M.courseToday = courseToday; M.visibleCourses = visibleCourses;
M.art = { PAL: PAL, TILES: TILES, HEROES: HEROES, NPC: NPC, expandSprite: expandSprite, heroRows: heroRows, heroPal: heroPal };
M.BASE_LEGEND = {
  '.': { tile: 'grass' }, ',': { tile: 'grass2' }, '=': { tile: 'road' }, 'T': { tile: 'tree', solid: true }, '~': { tile: 'water', solid: true },
  '^': { tile: 'mountain', solid: true }, 'h': { tile: 'house', solid: true }
};
M.newState = function (c) {
  return { v: 1, name: c.name, gender: c.gender ? 1 : 0, job: c.job, lv: 1, xp: 0, hp: rules.maxHp(1, c.job), gold: 20, items: { herb: 3, bell: 0, book: 0, charm: 0 },
    scrolls: {}, color: 0, flags: {}, titles: [], title: null, pos: null, dun: null, combo: 0, review: [],
    stats: { battles: 0, correct: 0, wrong: 0, maxCombo: 0, mistakes: {}, types: {} }, days: { last: '', streak: 0 }, sound: false, dpad: false, figChoice: false,
    kyuka: {}, wardrobe: {}, costume: null, otomo: OTOMO.clean(null), seen: {},          // seen: 見た 印(movie = オープニング、news = あたらしく なったよ)
    revenge: null };            // リベンジの 持ちこし { t: 型, s: まちがえた問題の しるし, o: 型の opt }。その前の 3つは 休み課題の ごほうび: 受け取りずみの印・持っている衣装・着ている衣装
};
/* セーブを 読み直す(ブラウザの load と テストが 使う)。版が上がって 項目が増えても 消えないよう 初期値で 補う。読めなければ null */
M.restoreState = function (d) {
  if (!d || typeof d !== 'object' || !d.v) return null;
  const base = M.newState({ name: d.name || 'ゆうしゃ', gender: d.gender, job: d.job || 'hero' });
  const st = Object.assign(base, d);
  st.stats = Object.assign(base.stats, d.stats || {}); st.items = Object.assign({ herb: 0, bell: 0, book: 0, charm: 0 }, d.items || {});
  st.scrolls = d.scrolls && typeof d.scrolls === 'object' ? d.scrolls : {}; st.color = Number.isInteger(d.color) && COLORS[d.color] ? d.color : 0;
  st.kyuka = kyukaClaims(d.kyuka);
  st.wardrobe = {}; if (d.wardrobe && typeof d.wardrobe === 'object') Object.keys(COSTUMES).forEach(function (c) { if (d.wardrobe[c]) st.wardrobe[c] = 1; });
  st.costume = COSTUMES[d.costume] && st.wardrobe[d.costume] ? d.costume : null;
  st.revenge = REVENGE.clean(d.revenge); st.otomo = OTOMO.clean(d.otomo); st.seen = MOVIE.clean(d.seen);
  if (!(st.hp > 0)) st.hp = rules.maxHp(st.lv, st.job) || 1;            // HP 0 の 記録(戦闘の 途中で 残ったもの)からは 始めない
  st.v = 1; return st;
};

/* ===== 7b. オープニングムービー(全コース共通。2026-12 先生の承認ずみ) =====
   魔王・ボス・ザコ・題名は コースの データから 出す。足りない ものが ある コースでは、その 場面を とばす。
   ここは 画面に よらない きまりだけ(テストが 使う)。絵を かくのは M.start の drawMovie、流すのは playMovie。
   絵は どれも 今の ドット絵。明るさは ゆっくり 変え、点滅は 使わない */
const MOVIE = {
  W: 240, H: 200,
  GUARD: 300,              // 始まって すぐの タップ(「けってい」の 2度おし)では とばさない(ミリ秒)
  SHIELD: 350,             // とばした タップが 次の 画面の ボタンに とどかないよう、指を はなしてから これだけ 受けつけない(ミリ秒)
  SCENES: [['night', 2400], ['maou', 2400], ['seal', 3600], ['dawn', 3600], ['title', 1800]],
  NEWS_TITLE: 'あたらしく なったよ',
  NEWS: ['まちがえても、次の 問題に 正解すると リベンジ成功! 経験値が ふえる', '勝った敵が、旅の おともに なることが ある', 'メニューの「オープニング」で、物語が 見られる'],
  /* 出る 顔ぶれ。魔王 = 「ほかの ボスを たおすと 入れる ダンジョン」の ボス、4体の ボス = その 条件の ボス、ザコ = はじめの 草原の 敵 */
  cast: function (course) {
    const en = course.enemies || {}, sp = course.sprites || {}, ds = course.dungeons || {};
    const one = function (id) { const E = en[id]; if (!E || !sp[E.sprite]) return null; const r = expandSprite(sp[E.sprite]); return { id: id, name: E.name, w: r[0].length, h: r.length }; };
    const seals = function (d) { return (d.need || []).filter(function (f) { return /^boss:/.test(f); }).map(function (f) { return f.slice(5); }); };
    const main = Object.keys(ds).map(function (k) { return ds[k]; }).filter(function (d) { return !d.extra && seals(d).length; }).sort(function (a, b) { return seals(b).length - seals(a).length; })[0];
    const foes = OTOMO.list(course).concat(Object.keys(en).filter(function (id) { return !en[id].boss; }));
    return { title: course.title || '', maou: main ? one(main.boss) : null, bosses: main ? seals(main).map(one).filter(Boolean) : [], foe: foes.map(one).filter(Boolean)[0] || null };
  },
  /* 流す 場面 [{ id, at, ms }] */
  plan: function (cast) {
    let at = 0;
    return MOVIE.SCENES.filter(function (s) { return (s[0] !== 'maou' || cast.maou) && (s[0] !== 'seal' || cast.bosses.length); }).map(function (s) { const o = { id: s[0], at: at, ms: s[1] }; at += s[1]; return o; });
  },
  total: function (plan) { const l = plan[plan.length - 1]; return l.at + l.ms; },
  text: function (id, cast, name) {
    const n = cast.bosses.length;
    return { night: 'ある夜、北の城に あかりが ともった。', maou: cast.maou ? cast.maou.name : '', seal: '城の門には ' + n + 'つの封印。\nかぎを にぎるのは、' + n + '体の ボス。',
      dawn: name + 'は 町を 出た。\nまちがえても、もう一度 いどめばいい。', title: '' }[id];
  },
  /* 場面 id の t ミリ秒の、キャラクターと 封印の 置き場所(後ろから 順に かく)。still = 動きを へらす(さいごの 形の 静止画) */
  items: function (id, t, cast, still) {
    const W = MOVIE.W, H = MOVIE.H, out = [], ms = MOVIE.SCENES.filter(function (s) { return s[0] === id; })[0][1]; if (still) t = ms;
    const k = function (a, b) { return Math.max(0, Math.min(1, (t - a) / (b - a))); }, ease = function (v) { return 1 - (1 - v) * (1 - v); };
    const fit = function (c, size) { const s = Math.max(1, Math.floor(size / Math.max(c.w, c.h))); return { w: c.w * s, h: c.h * s }; };
    if (id === 'maou') {
      const z = fit(cast.maou, 128), y = H - 10 - z.h;
      out.push({ k: 'maou', id: cast.maou.id, x: (W - z.w) / 2, y: y + (H - y) * (1 - ease(k(150, 1600))), w: z.w, h: z.h });
    } else if (id === 'seal') {
      const n = cast.bosses.length, cell = W / n, step = Math.min(650, 2600 / n), cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols), ss = Math.min(32, Math.floor(84 / cols) - 6);
      cast.bosses.forEach(function (b, i) {
        const at = 250 + i * step, z = fit(b, Math.min(48, cell)), y = H - 8 - z.h;
        if (t >= at) out.push({ k: 'boss', id: b.id, i: i, x: cell * i + (cell - z.w) / 2, y: y + (H - y) * (1 - ease(k(at, at + 300))), w: z.w, h: z.h });
        const gx = W / 2 + (i % cols - (cols - 1) / 2) * (ss + 8) - ss / 2, gy = 66 + (Math.floor(i / cols) - (rows - 1) / 2) * (ss + 6) - ss / 2, q = ease(k(at + 350, at + 600));
        if (t >= at + 350) out.push({ k: 'seal', i: i, x: gx, y: gy - (gy + ss) * (1 - q), w: ss, h: ss });
      });
    } else if (id === 'dawn' || id === 'title') {
      const foot = 172, step = function (off) { return !still && id === 'dawn' && t < 3200 && Math.floor((t + off) / 180) % 2 ? 2 : 0; };
      const hx = id === 'title' ? 112 : 26 + 124 * k(400, 3200);
      if (cast.foe) { const z = fit(cast.foe, 32), end = id === 'title' ? 72 : 106; out.push({ k: 'foe', id: cast.foe.id, x: id === 'title' ? end : -36 + (end + 36) * k(1000, 3200), y: foot - z.h - step(90), w: z.w, h: z.h }); }
      out.push({ k: 'hero', x: hx, y: foot - 48 - step(0), w: 48, h: 48 });
    }
    return out.map(function (o) { o.x = Math.round(o.x); o.y = Math.round(o.y); return o; });
  },
  /* 見た 印(セーブの seen)。movie = ムービー、news = 「あたらしく なったよ」 */
  clean: function (d) { const o = {}; ['movie', 'news'].forEach(function (k) { if (d && typeof d === 'object' && Object.prototype.hasOwnProperty.call(d, k) && d[k]) o[k] = 1; }); return o; },
  /* はじめから・記録のことばで 作った 新しい 記録に、前の セーブの 印を 引きつぐ */
  keep: function (st, old) { st.seen = Object.assign(MOVIE.clean(st.seen), MOVIE.clean(old && old.seen)); return st; },
  /* はじめの 文: ムービーを 流したあとは さいごの 1つ(行き先と 操作)だけ */
  intro: function (course, played) { const l = course.intro || []; return played ? l.slice(-1) : l; }
};

M.movie = MOVIE;

/* ===== 8. ブラウザ部 ===== */
const BGM = {
  /* オープニング(46 拍 = 13.8 秒。くり返す前に ムービーが 終わる) */
  movie: { tempo: 100, lead: 'A3:3 E4:3 D4:2 F3:2 E3:2 F3:2 G#3:2 A3:2 C4:1 A3:2 D4:1 A3:2 E4:1 G#3:3 C4:2 E4:2 G4:2 A4:2 G4:2 E4:1 D4:1 G4:2 C5:6',
    bass: 'A2:8 F2:4 E2:4 A2:6 E2:6 C3:6 F2:4 G2:2 C3:8' },
  town: { tempo: 110, lead: 'A4:2 C5:2 F5:4 E5:2 D5:2 C5:4 Bb4:2 D5:2 G5:4 F5:2 E5:2 C5:4 A4:2 C5:2 F5:2 A5:2 G5:3 F5:1 D5:4 C5:2 D5:2 E5:2 G5:2 F5:6 -:2',
    bass: 'F3:4 C3:4 D3:4 A2:4 Bb2:4 G2:4 C3:4 C3:4 F3:4 A2:4 Bb2:4 Bb2:4 C3:4 C3:4 F3:6 -:2' },
  field: { tempo: 132, lead: 'E4:2 G4:2 C5:3 B4:1 A4:2 G4:2 E4:4 F4:2 A4:2 D5:3 C5:1 B4:2 G4:2 D4:4 E4:2 G4:2 C5:2 E5:2 D5:3 C5:1 A4:4 G4:2 A4:1 B4:1 C5:2 D5:2 C5:6 -:2',
    bass: 'C3:4 G3:4 A3:4 E3:4 F3:4 D3:4 G3:4 G2:4 C3:4 E3:4 F3:4 A3:4 G3:4 G2:4 C3:6 -:2' },
  dungeon: { tempo: 96, lead: 'A3:2 C4:2 E4:2 C4:2 B3:2 D4:2 E4:4 A3:2 C4:2 F4:2 E4:2 D4:2 B3:2 C4:4 E4:3 D4:1 C4:2 B3:2 A3:2 C4:2 B3:4 G#3:2 B3:2 D4:2 B3:2 A3:6 -:2',
    bass: 'A2:8 E2:8 F2:8 E2:8 A2:8 G2:8 E2:8 A2:8' },
  battle: { tempo: 168, lead: 'D4:1 D4:1 F4:1 A4:1 D5:2 C5:1 A4:1 Bb4:2 A4:1 G4:1 A4:4 D4:1 D4:1 F4:1 A4:1 D5:2 E5:1 F5:1 E5:2 D5:1 C#5:1 D5:4 F5:2 E5:1 D5:1 C5:2 A4:2 Bb4:2 A4:1 G4:1 F4:4 G4:1 A4:1 Bb4:1 G4:1 A4:2 C#5:2 D5:6 -:2',
    bass: 'D3:2 D3:2 D3:2 D3:2 Bb2:2 Bb2:2 A2:2 A2:2 D3:2 D3:2 D3:2 D3:2 C3:2 C3:2 D3:2 D3:2 F3:2 F3:2 C3:2 C3:2 Bb2:2 Bb2:2 F2:2 F2:2 G2:2 G2:2 A2:2 A2:2 D3:4 D3:2 -:2' },
  boss: { tempo: 150, lead: 'E4:3 E4:1 G4:2 F#4:2 E4:2 B4:2 A4:4 E4:3 E4:1 G4:2 A4:2 B4:2 D5:2 C5:4 B4:1 C5:1 B4:1 A4:1 G4:2 E4:2 F#4:2 D#4:2 E4:4 E5:2 D5:2 C5:2 B4:2 A4:2 F#4:2 D#4:2 B3:2',
    bass: 'E2:2 E3:2 E2:2 E3:2 C3:2 C3:2 D3:2 D3:2 E2:2 E3:2 E2:2 E3:2 A2:2 A2:2 C3:2 C3:2 G2:2 G2:2 E2:2 E2:2 B2:2 B2:2 E2:2 E2:2 C3:2 C3:2 A2:2 A2:2 B2:2 B2:2 B2:2 B2:2' }
};
const SFX = {
  cursor: [[880, 0.04]], ok: [[660, 0.07], [990, 0.12]], ng: [[196, 0.12], [147, 0.2]], hit: [[220, 0.05], [110, 0.08]], hurt: [[130, 0.08], [98, 0.15]],
  encounter: [[330, 0.06], [466, 0.06], [330, 0.06], [466, 0.06], [660, 0.12]], stairs: [[440, 0.05], [330, 0.05], [220, 0.08]],
  chest: [[523, 0.06], [659, 0.06], [784, 0.12]], heal: [[523, 0.08], [784, 0.08], [1047, 0.15]], flee: [[660, 0.05], [440, 0.05], [330, 0.08]],
  win: [[523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.25]], level: [[392, 0.1], [523, 0.1], [659, 0.1], [523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.35]],
  revenge: [[392, 0.07], [523, 0.07], [784, 0.12], [659, 0.07], [1047, 0.28]],
  title: [[440, 0.12], [554, 0.12], [659, 0.12], [880, 0.12], [740, 0.12], [880, 0.12], [1109, 0.45]], lose: [[330, 0.2], [262, 0.2], [196, 0.4]]
};
const THEMES = {
  field: { id: 'field', floor: 'grass', wall: 'tree', bg: ['#3cbcfc', '#00a800', '#005800'] },
  cave: { id: 'cave', floor: 'floor_cave', wall: 'wall_cave', down: true, bg: ['#2a1800', '#503000', '#a85c10'] },
  tower: { id: 'tower', floor: 'floor_tower', wall: 'wall_tower', bg: ['#1c1c3c', '#44009c', '#7c7c7c'] },
  forest: { id: 'forest', floor: 'floor_forest', wall: 'tree_dark', bg: ['#002800', '#005800', '#00a800'] },
  castle: { id: 'castle', floor: 'floor_castle', wall: 'wall_castle', bg: ['#1a0030', '#881400', '#44009c'] },
  meikyu: { id: 'meikyu', floor: 'floor_cave', wall: 'wall_cave', down: true, swap: { N: 'p', n: 'v', y: 'P' }, bg: ['#12002a', '#44009c', '#9878f8'] },
  abyss: { id: 'abyss', floor: 'floor_tower', wall: 'wall_tower', swap: { G: 't', g: 'K', b: 'K', v: 't' }, bg: ['#000010', '#0f0f1b', '#008888'] }
};
const JEST = ['{n}は 三角じょうぎで 背中を かいている。', '{n}は コンパスで きれいな円を かいて 満足した。', '{n}は 「サイン、コサイン、しんこきゅう〜」と 歌っている。',
  '{n}は 電卓を さがしている。……ない。', '{n}は ノートのすみに パラパラまんがを かいた。'];
const RANDOM_NAMES = ['ソラ', 'ミナト', 'ハル', 'ユズ', 'カナタ', 'リコ', 'アオイ', 'つむぎ', 'れん', 'ひなた'];
/* 道具。battle: true は 戦闘中だけ使え、1回の戦闘で 1つまで(ボスの「怒りの波動」には 効かない) */
const ITEMS = { herb: { name: 'やくそう', price: 10, desc: 'HPを 最大の半分 回復' }, bell: { name: 'もどりの鈴', price: 25, desc: 'ダンジョンから 町へ もどる' },
  book: { name: 'ひらめきの書', price: 60, battle: true, desc: '戦闘中に ひらめき(ヒント)が 1回 ふえる' },
  charm: { name: 'まもりの札', price: 80, battle: true, desc: '次に まちがえたときの 反撃を 半分にする' } };
/* ゴールドの使い道(2026年11月): にがて特訓・公式の巻物(コースの scrolls)・服の色 */
const SHOP_RULES = { trainPrice: function (lv) { return 20 + 3 * lv; }, trainTypes: 5, trainHp: 2.2, colorPrice: 200 };
/* 服の色(主人公の服 = パレットの 1 番を 入れかえる)。0 は 職業の もとの色。並び順は 記録のことばに 入るので 足すときは 末尾に */
const COLORS = [{ name: 'もとの色', c: null }, { name: 'あか', c: 'R' }, { name: 'みどり', c: 'l' }, { name: 'ピンク', c: 'P' }, { name: 'きいろ', c: 'Y' }, { name: 'みずいろ', c: 'C' }, { name: 'くろ', c: 'K' }, { name: 'しろ', c: 'W' }];
/* 特訓の まと(にがて特訓の 相手)。わら人形ではなく、的(まと)の形 */
const TRAIN_SPRITE = { mirror: true, rows: ['........', '.....RRR', '...RRWWW', '..RWWRRR', '.RWRRWWW', '.RWRWWRR', 'RWRWRRYY', 'RWRWRYKK', 'RWRWRYKK', 'RWRWRRYY', '.RWRWWRR', '.RWRRWWW', '..RWWRRR', '...RRNNN', '.....NNn', '....nnnn'] };

M.start = function (courseId, mount, host) {
  const course = M.courses[courseId];
  if (!course) { mount.textContent = 'コースが見つかりません: ' + courseId; return; }
  const SAVE_KEY = 'mathrpg:' + course.id;
  const params = new URLSearchParams(location.search), debug = params.get('debug') || '';
  /* 開発用の URL(&debug= &pad= &lv= &job= &g= のどれか)で開いたときは「開発用表示」。
     セーブの読み込みも書き込みも 一切しない(公開ページで使われても 進み具合に影響しない)。 */
  const DEV = ['debug', 'pad', 'lv', 'job', 'g'].some(function (k) { return params.has(k); });
  mount.innerHTML =
    '<div id="hud"><span id="hudl"></span><span id="hudr"><button id="mnu" class="mini">メニュー</button><button id="snd" class="mini">♪オフ</button></span></div>' +
    '<div id="stage"><canvas id="cv" width="240" height="176"></canvas><div id="ename"></div><div id="foes"></div><div id="toast"></div><div id="banner"></div><div id="cutin"></div><div id="fx"></div></div>' +
    '<div id="panel"><div id="msg" class="win"></div><div id="choices"></div></div>' +
    '<div id="pad"><div id="dpad"><i class="u">▲</i><i class="l">◀</i><i class="r">▶</i><i class="d">▼</i></div><div id="ab"><button id="bB">B</button><button id="bA">A</button></div></div>' +
    '<div id="keys"></div><div id="zoom"></div><div id="card"></div><div id="ov"></div>';
  const $ = function (id) { return document.getElementById(id); };
  const cv = $('cv'), msgEl = $('msg'), chEl = $('choices'), ovEl = $('ov'), keysEl = $('keys'), padEl = $('pad'), stageEl = $('stage');
  let ctx = cv.getContext('2d');
  let S = null, mode = 'title', busy = false, modal = null, cur = null, bt = null, stepsLeft = randIn(ENCOUNTER.floorStart);
  const CARDS = cardMap(course);
  function randIn(r) { return r[0] + Math.floor(Math.random() * (r[1] - r[0] + 1)); }
  const P = { x: 0, y: 0, tx: 0, ty: 0, px: 0, py: 0, dir: 'down', moving: false, t: 0 };
  const FO = { x: -1, y: -1, key: '' };           // おともの いるマス(主人公の 1つ前の マス。通れるかどうかには 関係しない)
  const input = { dir: null, lock: false };
  const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  const job = function () { return jobOf(S.job); };
  const maxHp = function () { return rules.maxHp(S.lv, S.job); };

  /* ---------- 音 ---------- */
  let AC = null, soundOn = false, bgmName = null, bgmTimer = null, bgmTracks = null, bgmPos = 0, bgmNext = 0;
  function noteFreq(n) {
    const m = /^([A-G])([#b]?)(\d)$/.exec(n); if (!m) return 0;
    const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    return 440 * Math.pow(2, (base + (parseInt(m[3], 10) + 1) * 12 - 69) / 12);
  }
  function tone(freq, at, dur, type, vol) {
    if (!AC || !freq) return;
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, at); g.gain.setValueAtTime(vol, at + dur * 0.7); g.gain.linearRampToValueAtTime(0.0001, at + dur);
    o.connect(g); g.connect(AC.destination); o.start(at); o.stop(at + dur + 0.02);
  }
  function ensureAudio() {
    if (!soundOn) return;
    if (!AC) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; AC = new A(); }
    if (AC.state === 'suspended') AC.resume();
  }
  function sfx(name) {
    if (!soundOn) return; ensureAudio(); if (!AC) return;
    let t = AC.currentTime + 0.01;
    (SFX[name] || []).forEach(function (n) { tone(n[0], t, n[1], 'square', 0.07); t += n[1]; });
  }
  function parseTrack(str) {
    const ev = []; let pos = 0;
    str.split(/\s+/).forEach(function (tok) { const p = tok.split(':'), len = parseInt(p[1], 10); ev.push({ at: pos, len: len, f: noteFreq(p[0]) }); pos += len; });
    return { ev: ev, total: pos };
  }
  function bgmTick() {
    if (!AC || !bgmTracks) return;
    const step = 30 / bgmTracks.tempo;
    while (bgmNext < AC.currentTime + 0.25) {
      const pos = bgmPos % bgmTracks.total;
      bgmTracks.parts.forEach(function (tr, i) {
        tr.ev.forEach(function (e) { if (e.at === pos % tr.total && e.f) tone(e.f, bgmNext, e.len * step * 0.92, i ? 'triangle' : 'square', i ? 0.09 : 0.035); });
      });
      bgmPos++; bgmNext += step;
    }
  }
  function playBgm(name) {
    bgmName = name;
    if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; }
    bgmTracks = null;
    if (!soundOn || !name) return;
    ensureAudio(); if (!AC) return;
    const def = (course.music && course.music[name]) || BGM[name]; if (!def) return;
    const parts = [parseTrack(def.lead), parseTrack(def.bass)];
    bgmTracks = { tempo: def.tempo, parts: parts, total: Math.max(parts[0].total, parts[1].total) };
    bgmPos = 0; bgmNext = AC.currentTime + 0.05;
    bgmTimer = setInterval(bgmTick, 80);
  }
  function setSound(on) {
    soundOn = on; if (S) { S.sound = on; save(); }
    $('snd').textContent = on ? '♪オン' : '♪オフ';
    if (on) { ensureAudio(); playBgm(bgmName); } else playBgm(bgmName);
  }
  $('snd').onclick = function () { setSound(!soundOn); };
  /* 十字キーと A/B ボタンの表示(初期設定はオフ = タップ移動だけ) */
  function setPad(on) { if (S) S.dpad = !!on; mount.classList.toggle('nopad', !on); }
  setPad(false);
  $('mnu').onclick = function () { press('B'); };

  /* ---------- ドット絵 ---------- */
  function makeSprite(def, map) {
    const rows = expandSprite(def), c = document.createElement('canvas');
    c.width = rows[0].length; c.height = rows.length;
    const g = c.getContext('2d');
    rows.forEach(function (row, y) {
      for (let x = 0; x < row.length; x++) {
        let ch = row[x]; if (map && map[ch] !== undefined) ch = map[ch];
        if (PAL[ch]) { g.fillStyle = PAL[ch]; g.fillRect(x, y, 1, 1); }
      }
    });
    return c;
  }
  const cache = {};
  function tileCanvas(name, th) {
    const key = 't:' + name + '|' + th.id; if (cache[key]) return cache[key];
    const def = TILES[name] || (course.tiles && course.tiles[name]) || TILES.grass;
    const c = document.createElement('canvas'); c.width = 16; c.height = 16; const g = c.getContext('2d');
    if (def.under) g.drawImage(tileCanvas(def.under === 'floor' ? th.floor : def.under, th), 0, 0);
    const sp = makeSprite(def, th.swap);
    if (sp.width === 8) { g.drawImage(sp, 0, 0); g.drawImage(sp, 8, 0); g.drawImage(sp, 0, 8); g.drawImage(sp, 8, 8); } else g.drawImage(sp, 0, 0);
    return (cache[key] = c);
  }
  function heroCanvas(jobId, gender, color, costume) {
    const cc = color && COLORS[color] ? COLORS[color].c : null, cs = COSTUMES[costume] ? costume : '', key = 'h:' + jobId + gender + ':' + (cc || '') + ':' + cs; if (cache[key]) return cache[key];
    const pal = heroPal(jobId, gender); if (cc) pal[1] = cc;           // 服の色(パレットの 1 番)を 入れかえる
    const c = makeSprite({ rows: heroRows(jobId, gender) }, pal);
    if (cs) { const g = c.getContext('2d'); COSTUMES[cs].dots.forEach(function (d) { g.fillStyle = PAL[d[2]]; g.fillRect(d[0], d[1], 1, 1); }); }      // 休み課題の 衣装を かさねる
    return (cache[key] = c);
  }
  function npcCanvas(npc) {
    const key = 'n:' + JSON.stringify(npc); if (cache[key]) return cache[key];
    return (cache[key] = makeSprite(NPC, Object.assign({ h: 'n', s: 'S', e: 'K', k: 'n', 1: 'B', 2: 'g' }, npc.pal || {})));
  }
  function enemyCanvas(E, phase2) {
    const sw = phase2 && E.phase2 ? E.phase2.swap : E.swap, key = 'e:' + E.sprite + JSON.stringify(sw || 0); if (cache[key]) return cache[key];
    return (cache[key] = makeSprite(E.sprite === '#train' ? TRAIN_SPRITE : course.sprites[E.sprite], sw));      // #train は にがて特訓の まと(エンジンの絵)
  }

  /* ---------- セーブ ---------- */
  function save() { if (!S || DEV) return; if (S.hp <= 0) return; /* 力つきた 直後は 残さない(町に もどってから 残す) */ try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* 保存できない端末でも遊べるようにする */ } }
  function load() {
    try {
      return M.restoreState(JSON.parse(localStorage.getItem(SAVE_KEY)));      // 版が上がって項目が増えても消えないよう補う
    } catch (e) { return null; }
  }
  function dayStr(d) { return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function touchDays() {
    const now = new Date(), today = dayStr(now), y = new Date(now.getTime() - 86400000);
    if (S.days.last === today) return;
    S.days.streak = S.days.last === dayStr(y) ? S.days.streak + 1 : 1;
    S.days.last = today;
  }
  function hasAll(flags) { return (flags || []).every(function (f) { return S.flags[f]; }); }

  /* ---------- 画面の部品 ---------- */
  function hud() {
    if (!S) { $('hudl').textContent = course.title; return; }
    const mh = maxHp(), low = S.hp <= mh * 0.3;
    const hl = $('hudl'); hl.className = '';
    hl.innerHTML = '<span class="h1">' + escH(S.name) + ' Lv' + S.lv + '</span> <span class="' + (low ? 'low' : '') + '">HP ' + S.hp + '/' + mh + '</span> ' + S.gold + 'G' +
      (S.combo >= 2 ? ' <span class="cmb">' + S.combo + 'コンボ</span>' : '');
    if (hl.scrollWidth > hl.clientWidth) hl.className = 'two';           // 1行に 入らないときは 小さい文字の 2行に する(右の「メニュー」「♪」を おし出さない)
    foesShow();
  }
  /* ダンジョンの 階で 出会う敵の のこり(ENCOUNTER.floorFoes 体まで)。S.dun.met = { 階: 出会った数 } */
  function foesLeft() { return S && S.dun ? Math.max(0, ENCOUNTER.floorFoes - ((S.dun.met || {})[S.dun.floor] || 0)) : 0; }
  function foesShow() {
    const el = $('foes'), on = !!(S && S.dun && cur && cur.dun && !cur.isBoss && mode === 'map');
    el.className = on ? 'on' : '';
    el.textContent = on ? (foesLeft() ? 'この階の 敵 のこり ' + foesLeft() : 'この階の 敵は もう いない') : '';
  }
  function setStage(kind) {
    cv.height = kind === 'battle' ? 112 : 176; ctx = cv.getContext('2d'); ctx.imageSmoothingEnabled = false;
    $('ename').style.display = kind === 'battle' ? 'block' : 'none';
  }
  function toast(text, cls) { const t = $('toast'); t.textContent = text; t.className = ''; void t.offsetWidth; t.className = 'on' + (cls ? ' ' + cls : ''); }
  function fx(cls, ms) { const f = $('fx'); f.className = cls; return wait(ms).then(function () { f.className = ''; }); }
  function shake(el, cls, ms) { el.classList.add(cls); setTimeout(function () { el.classList.remove(cls); }, ms); }
  async function banner(a, b, sound, cls) {
    const el = $('banner'); el.innerHTML = '<div class="b1">' + escH(a) + '</div><div class="b2">' + escH(b) + '</div>';
    el.className = 'on' + (cls ? ' ' + cls : ''); sfx(sound); await wait(1500); el.className = '';
  }
  function showMsg(html) { msgEl.classList.remove('done', 'asking'); msgEl.innerHTML = html; msgEl.scrollTop = 0; }
  /* メッセージを1文字ずつ表示し、A か タップで次へ */
  function say(text) {
    return new Promise(function (res) {
      showMsg('<div class="mt">' + mathHTML(text) + '</div><span class="more">▼</span>');
      const box = msgEl.firstChild, units = [];
      Array.from(box.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          Array.from(n.textContent).forEach(function (chr) { const s = document.createElement('span'); s.textContent = chr; s.style.visibility = 'hidden'; frag.appendChild(s); units.push(s); });
          box.replaceChild(frag, n);
        } else if (n.tagName !== 'BR') { n.style.visibility = 'hidden'; units.push(n); }
      });
      let k = 0, done = false;
      const timer = setInterval(function () { for (let j = 0; j < 2 && k < units.length; j++) units[k++].style.visibility = ''; if (k >= units.length) finish(); }, 22);
      function finish() { clearInterval(timer); units.forEach(function (u) { u.style.visibility = ''; }); done = true; msgEl.classList.add('done'); }
      const go = function () { if (!done) finish(); else { modal = null; msgEl.classList.remove('done'); res(); } };
      modal = { A: go, B: go };
    });
  }
  /* えらぶ。options は文字列の配列。もどり値は番号(キャンセルは -1) */
  function choose(options, opt) {
    opt = opt || {};
    return new Promise(function (res) {
      if (opt.prompt !== undefined) showMsg('<div class="mt">' + mathHTML(opt.prompt) + '</div>');
      if (opt.html !== undefined) showMsg(opt.html);
      const cols = opt.cols || 1; let sel = 0;
      chEl.style.gridTemplateColumns = 'repeat(' + cols + ',1fr)';
      chEl.innerHTML = options.map(function (l, i) { return '<button class="ch" data-i="' + i + '">' + mathHTML(l) + '</button>'; }).join('');
      const btns = Array.from(chEl.children);
      function hi() { btns.forEach(function (b, i) { b.classList.toggle('sel', i === sel); }); }
      function pick(i) { chEl.innerHTML = ''; chEl.onclick = null; modal = null; sfx('cursor'); res(i); }
      chEl.onclick = function (e) { const b = e.target.closest('.ch'); if (b) pick(parseInt(b.getAttribute('data-i'), 10)); };
      modal = {
        noTap: true,                                   // 文章のタップで うっかり えらばないように
        A: function () { pick(sel); }, B: function () { if (opt.cancel !== false) pick(-1); },
        dir: function (d) {
          const n = options.length; let s = sel;
          if (d === 'left') s--; else if (d === 'right') s++; else if (d === 'up') s -= cols; else s += cols;
          if (s >= 0 && s < n) { sel = s; hi(); sfx('cursor'); }
        }
      };
      hi();
    });
  }
  function ov(html) { ovEl.innerHTML = html; ovEl.className = 'on'; ovEl.scrollTop = 0; }
  function ovClose() { ovEl.className = ''; ovEl.innerHTML = ''; ovEl.onclick = null; }
  function drawTo(canvas, sprite) { const g = canvas.getContext('2d'); g.clearRect(0, 0, canvas.width, canvas.height); g.imageSmoothingEnabled = false; g.drawImage(sprite, 0, 0, canvas.width, canvas.height); }

  /* ---------- 入力 ---------- */
  function press(btn) {
    ensureAudio();
    if (ovEl.className === 'on') return;
    if (modal) { if (modal[btn]) modal[btn](); return; }
    if (busy || mode !== 'map') return;
    if (btn === 'A') interact(); else run(openMenu);
  }
  function dirPress(d) { ensureAudio(); if (modal) { if (modal.dir) modal.dir(d); return; } input.dir = d; }
  function dirRelease() { input.dir = null; input.lock = false; }
  const dpad = $('dpad'); let dheld = null;
  function dpadDir(e) {
    const r = dpad.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
    if (Math.abs(x) < 8 && Math.abs(y) < 8) return null;
    return Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up');
  }
  dpad.addEventListener('pointerdown', function (e) { e.preventDefault(); try { dpad.setPointerCapture(e.pointerId); } catch (x) { /* 古い端末 */ } dheld = dpadDir(e) || 'none'; if (dheld !== 'none') dirPress(dheld); });
  dpad.addEventListener('pointermove', function (e) { if (!dheld) return; const d = dpadDir(e); if (d && d !== dheld) { dheld = d; if (!modal) input.dir = d; } });
  ['pointerup', 'pointercancel'].forEach(function (ev) { dpad.addEventListener(ev, function () { dheld = null; dirRelease(); }); });
  $('bA').addEventListener('pointerdown', function (e) { e.preventDefault(); press('A'); });
  $('bB').addEventListener('pointerdown', function (e) { e.preventDefault(); press('B'); });
  /* 図をタップすると 画面いっぱいに 大きく表示。もう一度タップで もどる */
  const zoomEl = $('zoom');
  function zoomClose() { zoomEl.className = ''; zoomEl.innerHTML = ''; }
  function zoomFig(fg) {
    const sv = fg.querySelector('svg'); if (!sv) return;
    const cp = sv.cloneNode(true); cp.removeAttribute('style');           // 入力画面で 縮めた大きさ(fitAsk)は 持ちこまない
    zoomEl.innerHTML = '<div class="zin">' + cp.outerHTML + '<div class="zt">タップで もどる</div></div>'; zoomEl.className = 'on'; sfx('cursor');
  }
  /* 入力画面の 大きさ合わせ。答えの部分(.qans)と キーは いつも 画面の中に 出す。
     問題文・図(.qtop)は 残りの高さに 収め、図は 高さに 合わせて 縮める。それでも はみ出す分は 問題文の部分だけ スクロールする。
     答えの部分が 大きすぎるとき(図の選択肢・かく図)は、答えの中の図を 縮める。最後の手段として 答えの部分も スクロールにする(.scroll)。 */
  const FIT_TOP = 72, FIT_FIG = 84;      // 問題文の部分に 少なくとも 残す高さ / 図を 縮めるときの 最小の高さ(px)
  function fitAsk() {
    if (!msgEl.classList.contains('asking')) return;
    const qt = msgEl.querySelector('.qtop'), qa = msgEl.querySelector('.qans'); if (!qt || !qa) return;
    const figs = Array.from(qt.querySelectorAll('.qfig svg')), afigs = Array.from(qa.querySelectorAll('.figopt svg, .draw svg'));
    figs.concat(afigs).forEach(function (s) { s.style.maxWidth = ''; });
    qa.style.maxHeight = ''; qa.classList.remove('scroll');
    const cs = getComputedStyle(msgEl), H = msgEl.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    if (!(H > 0)) return;
    const room = H - Math.min(qt.scrollHeight, FIT_TOP);
    if (qa.offsetHeight > room && afigs.length) {
      const w0 = afigs.map(function (s) { return s.getBoundingClientRect().width; });
      for (let k = 0.9; qa.offsetHeight > room && k > 0.25; k -= 0.08) afigs.forEach(function (s, i) { s.style.maxWidth = Math.floor(w0[i] * k) + 'px'; });
    }
    if (qa.offsetHeight > room) { qa.style.maxHeight = Math.max(60, Math.floor(room)) + 'px'; qa.classList.add('scroll'); }
    const over = qt.scrollHeight - qt.clientHeight;
    if (over > 0) figs.forEach(function (s) {
      const r = s.getBoundingClientRect(); if (!(r.height > 0)) return;
      const vb = s.viewBox && s.viewBox.baseVal, asp = vb && vb.width && vb.height ? vb.width / vb.height : r.width / r.height;
      const h = Math.max(FIT_FIG, Math.min(r.height, r.width / asp) - over / figs.length);
      s.style.maxWidth = Math.floor(h * asp) + 'px';
    });
  }
  window.addEventListener('resize', function () { fitAsk(); moreUpd(); fitMenu(); });
  zoomEl.addEventListener('click', zoomClose);
  $('panel').addEventListener('click', function (e) { const cb = e.target.closest('.cardbtn'); if (cb) { openCard(cb.getAttribute('data-t')); return; }
    const fg = e.target.closest('.qfig'); if (fg) { zoomFig(fg); return; } if (e.target.closest('#choices') || e.target.closest('.blank')) return; if (modal && modal.A && !modal.noTap) press('A'); });
  const DIRKEY = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  let kheld = null;
  document.addEventListener('keydown', function (e) {
    if (ovEl.className === 'on') return;
    if (zoomEl.className === 'on') { e.preventDefault(); zoomClose(); return; }
    if (cardEl.className === 'on') { e.preventDefault(); closeCard(); return; }          // 公式カードは どのキーでも とじる
    if (modal && modal.key && modal.key(e)) { e.preventDefault(); return; }
    if (DIRKEY[e.key]) { e.preventDefault(); kheld = e.key; if (!e.repeat || !modal) dirPress(DIRKEY[e.key]); }
    else if (e.key === 'Enter' || e.key === ' ' || e.key === 'z') { e.preventDefault(); if (!e.repeat) press('A'); }
    else if (e.key === 'Escape' || e.key === 'x') { e.preventDefault(); if (!e.repeat) press('B'); }
  });
  document.addEventListener('keyup', function (e) { if (e.key === kheld) { kheld = null; dirRelease(); } });
  document.addEventListener('visibilitychange', function () { if (document.hidden) save(); });
  /* ---------- タップ移動 ---------- */
  let route = null, camX = 0, camY = 0;
  const STEP_KINDS = { next: 1, back: 1, warp: 1, hidden: 1 };
  function canAct(c) { return !!c && c.solid && (!!c.event || c.k === 'boss' || c.k === 'seal'); }
  function tapTile(tx, ty) {
    if (mode !== 'map' || !S || !cur || busy || modal) return;
    tx = Math.max(0, Math.min(cur.w - 1, tx)); ty = Math.max(0, Math.min(cur.h - 1, ty));
    const from = P.moving ? { x: P.tx, y: P.ty } : { x: P.x, y: P.y }, cell = cur.cell(tx, ty);
    const r = findPath(cur.w, cur.h,
      function (x, y) { const c = cur.cell(x, y); return !c || !!c.solid; }, from, { x: tx, y: ty },
      function (x, y) { const c = cur.cell(x, y); return !!c && !c.solid && (!!c.event || !!STEP_KINDS[c.k]); });
    const act = canAct(cell) && r.adjacent ? { x: tx, y: ty } : null;
    if (!r.path.length && !act) { route = null; return; }
    route = { path: r.path, act: act, mark: act || r.goal };
    input.dir = null; sfx('cursor');
  }
  function stepRoute() {
    if (route.path.length) {
      const n = route.path[0], c = cur.cell(n.x, n.y), dx = n.x - P.x, dy = n.y - P.y;
      if (!c || c.solid || Math.abs(dx) + Math.abs(dy) !== 1) { route = null; return; }
      route.path.shift();
      tryMove(dx > 0 ? 'right' : dx < 0 ? 'left' : dy > 0 ? 'down' : 'up');
      return;
    }
    const a = route.act; route = null;
    if (a) { P.dir = a.x > P.x ? 'right' : a.x < P.x ? 'left' : a.y > P.y ? 'down' : 'up'; bump(cur.cell(a.x, a.y), a.x, a.y); }
  }
  stageEl.addEventListener('pointerdown', function (e) {
    ensureAudio();
    if (ovEl.className === 'on' || mode !== 'map' || !S || !cur) return;
    if (modal) { if (modal.A && !modal.noTap) { e.preventDefault(); press('A'); } return; }
    const r = cv.getBoundingClientRect();
    tapTile(Math.floor(((e.clientX - r.left) / r.width * cv.width + camX) / 16), Math.floor(((e.clientY - r.top) / r.height * cv.height + camY) / 16));
  });
  function run(fn) {
    route = null;
    if (busy) return; busy = true;
    Promise.resolve().then(fn).catch(function (e) { console.error(e); recover(false); }).then(function () { busy = false; if (input.dir) input.lock = true; hud(); });
  }
  /* 思わぬエラーのあと、操作できる状態(マップ)へ もどす。toTown なら 町へ(ゴールドなどは減らさない)。 */
  function recover(toTown) {
    try {
      modal = null; route = null; bt = null; zoomClose(); closeCard(); mount.classList.remove('roomy', 'asking'); msgEl.classList.remove('asking');
      chEl.innerHTML = ''; chEl.onclick = null; msgEl.onclick = null; keysEl.className = ''; keysEl.onpointerdown = null; padEl.style.display = '';
      $('cutin').className = ''; $('banner').className = ''; $('fx').className = ''; mount.classList.remove('menu', 'tight');
      if (!S) return;
      if (S.hp <= 0) S.hp = 1;
      if (toTown) { S.dun = null; S.pos = Object.assign({}, course.start); S.combo = 0; }
      mode = 'map'; setStage('map'); loadMap(); playBgmFor(); hud(); save();
      showMsg('<div class="mt">' + (toTown ? '町へ もどった。' : 'うまく 動かなかったので、マップに もどりました。(記録は そのままです)') + '</div>');
    } catch (e) { console.error(e); }
  }
  window.addEventListener('error', function () { if (S && (busy || mode === 'battle') && ovEl.className !== 'on') { busy = false; recover(false); } });

  /* ---------- マップ ---------- */
  function staticMap(id) {
    const m = course.maps[id], legend = Object.assign({}, M.BASE_LEGEND, course.legend || {}, m.legend || {});
    return { id: id, w: m.rows[0].length, h: m.rows.length, theme: THEMES.field, bgm: m.bgm || 'field', bg: THEMES.field.bg,
      cell: function (x, y) { if (y < 0 || y >= this.h || x < 0 || x >= this.w) return null; return legend[m.rows[y][x]] || legend['.']; } };
  }
  function themeOf(d) { return (course.themes && course.themes[d.theme]) || THEMES[d.theme] || THEMES.cave; }
  function dungeonMap() {
    const D = S.dun, d = course.dungeons[D.id], th = themeOf(d), isBoss = D.floor >= d.floors.length;
    const f = isBoss ? bossRoom({ bossAlive: !S.flags['boss:' + d.boss], hasHidden: !!d.hidden, hiddenOpen: !!d.hidden && hasAll(d.hidden.need) })
      : genFloor(floorSeed(D.seed, D.floor));
    const up = !th.down, cells = {};
    cells[T.WALL] = { tile: th.wall, solid: true }; cells[T.FLOOR] = { tile: th.floor };
    cells[T.NEXT] = { tile: up ? 'stairs_up' : 'stairs_down', k: 'next' }; cells[T.BACK] = { tile: up ? 'stairs_down' : 'stairs_up', k: 'back' };
    cells[T.CHEST] = { tile: 'chest', k: 'chest' }; cells[T.BOSS] = { tile: th.floor, solid: true, k: 'boss' };
    cells[T.SEAL] = { tile: 'seal', solid: true, k: 'seal' }; cells[T.HIDDEN] = { tile: 'hidden', k: 'hidden' }; cells[T.WARP] = { tile: 'warp', k: 'warp' };
    const opened = { tile: 'chest_open' };
    return { dun: d, floor: f, isBoss: isBoss, w: f.w, h: f.h, theme: th, bgm: 'dungeon', bg: th.bg,
      cell: function (x, y) {
        if (y < 0 || y >= f.h || x < 0 || x >= f.w) return null;
        const t = f.grid[y][x];
        if (t === T.CHEST && D.opened[D.floor + ':' + x + ',' + y]) return opened;
        return cells[t];
      } };
  }
  function loadMap() {
    if (S.dun) {
      /* ダンジョン内での再開。データや階が おかしいときは 入口の階段か 町へ もどし、同じ場所で 止まり続けないようにする */
      try {
        const d = course.dungeons[S.dun.id]; if (!d) throw new Error('ダンジョンがない: ' + S.dun.id);
        S.dun.floor = Math.max(0, Math.min(d.floors.length, S.dun.floor | 0)); S.dun.opened = S.dun.opened || {}; S.dun.seed = S.dun.seed | 0;
        if (!S.dun.met || typeof S.dun.met !== 'object') S.dun.met = {};          // 前の版の セーブには ない(出会った数 0 から)
        cur = dungeonMap();
        const f = cur.floor, c = cur.cell(S.dun.x, S.dun.y);
        if (!c || c.solid || bfs(f.grid, { x: S.dun.x, y: S.dun.y })[f.start.y][f.start.x] < 0) { S.dun.x = f.start.x; S.dun.y = f.start.y; }
        P.x = S.dun.x; P.y = S.dun.y;
      } catch (e) { console.error(e); S.dun = null; S.pos = Object.assign({}, course.start); }
    }
    if (!S.dun) {
      if (!S.pos || !course.maps[S.pos.map]) S.pos = Object.assign({}, course.start);
      cur = staticMap(S.pos.map);
      const c = cur.cell(S.pos.x, S.pos.y);
      if (!c || c.solid) { S.pos = Object.assign({}, course.start); cur = staticMap(S.pos.map); }
      P.x = S.pos.x; P.y = S.pos.y;
    }
    P.moving = false; P.px = P.x * 16; P.py = P.y * 16; route = null; placeFollower(false);
    /* 次の敵までの 歩数(stepsLeft)は ここでは もどさない(戦闘のあとも loadMap を 通るため。もどすのは 階に 入ったとき) */
    if (mode === 'map') playBgmFor();
    foesShow();
  }
  function playBgmFor() { const b = cur.bgm; if (bgmName !== b || !bgmTracks) playBgm(b); }
  /* おともを 主人公の となり(できれば 後ろ)の あいている マスに 置く。となりに いて、同じ マップなら そのまま */
  function placeFollower(force) {
    const key = S.dun ? S.dun.id + ':' + S.dun.seed + ':' + S.dun.floor : S.pos.map;
    if (!force && FO.key === key && Math.abs(FO.x - P.x) + Math.abs(FO.y - P.y) === 1) return;
    FO.key = key; FO.x = P.x; FO.y = P.y;
    const back = { up: 'down', down: 'up', left: 'right', right: 'left' }[P.dir];
    [back, 'left', 'right', 'down', 'up'].some(function (d) {
      const x = P.x + DV[d][0], y = P.y + DV[d][1], c = cur.cell(x, y);
      if (!c || c.solid || c.event || c.k) return false;
      FO.x = x; FO.y = y; return true;
    });
  }
  function setPos(x, y) { P.x = x; P.y = y; P.px = x * 16; P.py = y * 16; P.moving = false; if (S.dun) { S.dun.x = x; S.dun.y = y; } else { S.pos.x = x; S.pos.y = y; } }
  const DV = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  function tryMove(d) {
    P.dir = d;
    const tx = P.x + DV[d][0], ty = P.y + DV[d][1], cell = cur.cell(tx, ty);
    if (!cell) return;
    if (cell.solid) { bump(cell, tx, ty); return; }
    P.tx = tx; P.ty = ty; P.t = 0; P.moving = true;
  }
  function bump(cell, x, y) {
    if (cell.event) runEvent(cell.event, x, y);
    else if (cell.k === 'boss') run(bossEvent);
    else if (cell.k === 'seal') run(function () { return say('ふしぎな力で かたく とざされている……。'); });
  }
  function interact() { const x = P.x + DV[P.dir][0], y = P.y + DV[P.dir][1], cell = cur.cell(x, y); if (cell && cell.solid) bump(cell, x, y); }
  function updateMap(dt) {
    if (busy || modal) return;
    if (P.moving) {
      P.t += dt / MOVE_MS;
      if (P.t >= 1) { P.moving = false; FO.x = P.x; FO.y = P.y; setPos(P.tx, P.ty); arrive(); }
      else { P.px = (P.x + (P.tx - P.x) * P.t) * 16; P.py = (P.y + (P.ty - P.y) * P.t) * 16; }
    }
    if (P.moving || busy) return;
    if (input.dir && !input.lock) { route = null; tryMove(input.dir); }      // 矢印キー・十字キーが優先
    else if (route) stepRoute();
  }
  function arrive() {
    const cell = cur.cell(P.x, P.y); if (!cell) return;
    if (cell.event) { runEvent(cell.event, P.x, P.y); return; }
    if (S.dun) {
      if (cell.k === 'next') return run(function () { return gotoFloor(S.dun.floor + 1, 'start'); });
      if (cell.k === 'back') return run(backStairs);
      if (cell.k === 'chest') return run(openChest);
      if (cell.k === 'warp') return run(async function () { await say('ひかりに つつまれ、外へ もどった。'); leaveDungeon(); });
      if (cell.k === 'hidden') return run(hiddenPassage);
      if (!cur.isBoss && foesLeft() > 0) encounter(cur.dun.floors[S.dun.floor].enemies, ENCOUNTER.dungeon);
    } else if (cell.zone && course.zones[cell.zone]) encounter(course.zones[cell.zone].enemies, ENCOUNTER.field);
  }
  function encounter(list, range) {
    if (--stepsLeft > 0) return;
    stepsLeft = randIn(range);
    if (S.dun) { S.dun.met = S.dun.met || {}; S.dun.met[S.dun.floor] = (S.dun.met[S.dun.floor] || 0) + 1; }      // にげても 1体と数える(1つの階で 戦うのは floorFoes 回まで)
    const eid = list[Math.floor(Math.random() * list.length)];
    run(function () { return battle(eid); });
  }
  function runEvent(ev, x, y) {
    run(async function () {
      if (ev.type === 'dungeon') await enterDungeon(ev.id, { map: S.pos.map, x: x, y: y });
      else if (ev.type === 'map') { sfx('stairs'); S.pos = { map: ev.map, x: ev.x, y: ev.y }; loadMap(); save(); }
      else if (ev.type === 'sign') await say(ev.text);
      else if (ev.type === 'talk') { for (const l of ev.lines) await say(l); }
      else if (ev.type === 'inn') await inn();
      else if (ev.type === 'shop') await shop();
      else if (ev.type === 'church') await church();
    });
  }
  function floorLabel(d, n) { return n >= d.floors.length ? 'ボスの部屋' : (themeOf(d).down ? 'B' + (n + 1) + 'F' : (n + 1) + 'F'); }
  async function enterDungeon(id, ret) {
    const d = course.dungeons[id];
    if (d.need && !hasAll(d.need)) { await say(d.needText || 'いまは まだ 入れないようだ。'); return; }
    await say('【' + d.name + '】\n' + d.unit + '\n目安レベル ' + d.level + '〜' + (d.extra ? '\n※ここから先は 考査範囲外(発展)。挑戦は自分で決めよう。' : ''));
    const c = await choose(['はいる', '修行する', 'やめる'], { cols: 3, prompt: d.name + 'に 入りますか?\n(修行する:この ダンジョンの 敵と すぐに 1戦)' });
    if (c === 1) { await paperNote(id); return shugyo(id); }
    if (c !== 0) { showMsg(''); return; }
    S.dun = { id: id, floor: 0, seed: Math.floor(Math.random() * 2147483647), opened: {}, met: {}, ret: ret, x: 0, y: 0 };
    await gotoFloor(0, 'start');
    await paperNote(id);
  }
  /* 計算用紙の 知らせ: コースの ダンジョンに paper: true が あれば、はじめて 入ったとき(修行も)に 1回だけ。印は S.flags の paper:<ダンジョンID> */
  async function paperNote(id) {
    if (!course.dungeons[id].paper || S.flags['paper:' + id]) return;
    S.flags['paper:' + id] = 1; save();
    await say(PAPER_MSG); showMsg('');
  }
  /* 修行: 入口の 前で、その ダンジョンの ザコと すぐに 1戦(問題・ポイント欄・同じ型を もう一度・リベンジ・経験値・ゴールドは ふつうの 戦闘と 同じ)。
     勝つか にげると「もう一度 修行する/やめる」。負けたら ふつうと 同じ(町へ)。もどり値は 戦った 記録 [{ eid, result }](自動の 検査が 使う) */
  async function shugyo(id) {
    const d = course.dungeons[id], fl = trainFoes(course, id), log = [];
    if (!fl.length) { await say('ここでは 修行できない。'); return log; }
    for (;;) {
      const list = fl[Math.floor(Math.random() * fl.length)], eid = list[Math.floor(Math.random() * list.length)];
      const r = await battle(eid, null, { bg: themeOf(d).bg });
      log.push({ eid: eid, result: r });
      if (r === 'lose') return log;
      if (await choose(['もう一度 修行する', 'やめる'], { cols: 2, prompt: d.name + 'の 前で もう一度 修行する?' }) !== 0) { showMsg(''); return log; }
    }
  }
  async function gotoFloor(n, at) {
    sfx('stairs'); await fx('fade', 180);
    S.dun.floor = n; cur = dungeonMap();
    const p = at === 'exit' ? cur.floor.exit : cur.floor.start;
    setPos(p.x, p.y); placeFollower(true); stepsLeft = randIn(ENCOUNTER.floorStart); playBgmFor(); save();
    const d = cur.dun; showMsg(''); foesShow();
    toast(d.name + ' ' + floorLabel(d, n) + (cur.isBoss ? '(目安Lv ' + course.enemies[d.boss].level + ')' : ''));
  }
  async function backStairs() {
    if (S.dun.floor > 0) return gotoFloor(S.dun.floor - 1, 'exit');
    if (await choose(['そとに でる', 'やめる'], { cols: 2, prompt: 'ダンジョンの 外に 出ますか?\n(入り直すと 形が 変わります)' }) === 0) leaveDungeon(); else showMsg('');
  }
  function leaveDungeon() { sfx('stairs'); S.pos = Object.assign({}, S.dun.ret || course.start); S.dun = null; loadMap(); showMsg(''); save(); }
  async function openChest() {
    const D = S.dun, d = cur.dun; D.opened[D.floor + ':' + P.x + ',' + P.y] = 1; sfx('chest');
    if ((P.x * 7 + P.y * 13 + D.seed) % 2 === 0) { S.items.herb++; await say('宝箱を あけた! やくそうを 手に入れた!'); }
    else { const g = 8 + d.level * 4; S.gold += g; await say('宝箱を あけた! ' + g + 'ゴールドを 手に入れた!'); }
    save();
  }
  async function hiddenPassage() {
    const h = cur.dun.hidden, d = course.dungeons[h.to];
    await say('【' + d.name + '】\n' + d.unit + '\n目安レベル ' + d.level + '〜' + (d.extra ? '\n※ここから先は 考査範囲外(発展)。挑戦は自分で決めよう。' : ''));
    if (await choose(['すすむ', 'やめる'], { cols: 2, prompt: 'この先へ 進みますか?' }) !== 0) { showMsg(''); return; }
    S.dun = { id: h.to, floor: 0, seed: Math.floor(Math.random() * 2147483647), opened: {}, met: {}, ret: S.dun.ret, x: 0, y: 0 };
    await gotoFloor(0, 'start');
  }
  function unlockedList() {
    const out = [];
    Object.keys(course.dungeons).forEach(function (id) {
      const d = course.dungeons[id];
      if (d.need && hasAll(d.need)) out.push('d:' + id);
      if (d.hidden && hasAll(d.hidden.need)) out.push('h:' + id);
    });
    return out;
  }
  async function bossEvent() {
    const d = cur.dun, E = course.enemies[d.boss];
    await say(E.name + 'が 待ちかまえている!\n目安レベル ' + E.level + '(いま Lv' + S.lv + ')');
    if (await choose(['たたかう', 'やめる'], { cols: 2, prompt: 'ボスに いどみますか?(にげられない)' }) !== 0) { showMsg(''); return; }
    const before = unlockedList(), r = await battle(d.boss);
    if (r !== 'win') return;
    cur = dungeonMap();
    for (const u of unlockedList()) {
      if (before.indexOf(u) >= 0) continue;
      const dd = course.dungeons[u.slice(2)];
      await say(u[0] === 'd' ? (dd.openText || dd.name + 'への 道が ひらいた!') : (dd.hidden.openText || 'どこかで 隠し通路が ひらいた 気がする……。'));
    }
    await say('部屋の中央に 帰りの魔法陣が あらわれた。');
    save();
  }
  function drawMap(t) {
    const VW = 240, VH = 176, mw = cur.w * 16, mh = cur.h * 16, th = cur.theme;
    let camx = Math.round(P.px + 8 - VW / 2), camy = Math.round(P.py + 8 - VH / 2);
    camx = mw <= VW ? Math.round((mw - VW) / 2) : Math.max(0, Math.min(mw - VW, camx));
    camy = mh <= VH ? Math.round((mh - VH) / 2) : Math.max(0, Math.min(mh - VH, camy));
    camX = camx; camY = camy;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, VW, VH);
    for (let ty = Math.floor(camy / 16); ty <= Math.floor((camy + VH - 1) / 16); ty++) {
      for (let tx = Math.floor(camx / 16); tx <= Math.floor((camx + VW - 1) / 16); tx++) {
        const c = cur.cell(tx, ty); if (!c) continue;
        ctx.drawImage(tileCanvas(c.tile, th), tx * 16 - camx, ty * 16 - camy);
        if (c.npc) ctx.drawImage(npcCanvas(c.npc), tx * 16 - camx, ty * 16 - camy - 2);
      }
    }
    if (cur.isBoss && !S.flags['boss:' + cur.dun.boss]) {
      const sp = enemyCanvas(course.enemies[cur.dun.boss]), b = cur.floor.boss;
      ctx.drawImage(sp, b.x * 16 + 8 - sp.width / 2 - camx, b.y * 16 + 16 - sp.height - camy + (Math.floor(t / 500) % 2));
    }
    if (route) {                                   // タップした行き先の印(四すみの かぎ形)
      const mx = route.mark.x * 16 - camx, my = route.mark.y * 16 - camy, o = Math.floor(t / 250) % 2;
      [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(function (cn) {
        const x = mx + (cn[0] ? 15 - o : o), y = my + (cn[1] ? 15 - o : o), sx = cn[0] ? -1 : 1, sy = cn[1] ? -1 : 1;
        ctx.fillStyle = '#0f0f1b'; ctx.fillRect(Math.min(x, x + sx * 4) - (sx < 0 ? 0 : 1), y - 1, 6, 3); ctx.fillRect(x - 1, Math.min(y, y + sy * 4) - (sy < 0 ? 0 : 1), 3, 6);
        ctx.fillStyle = '#f8d820'; ctx.fillRect(Math.min(x, x + sx * 3), y, 4, 1); ctx.fillRect(x, Math.min(y, y + sy * 3), 1, 4);
      });
    }
    const bob = P.moving && P.t > 0.5 ? 1 : 0, mate = OTOMO.cur(course, S);
    if (mate && (P.moving || FO.x !== P.x || FO.y !== P.y)) {                    // おとも: 主人公が 出た マスへ ついて行く。主人公より 先に かく(主人公が 前)
      const k = P.moving ? Math.min(1, P.t) : 0;
      ctx.drawImage(enemyCanvas(course.enemies[mate]), Math.round((FO.x + (P.x - FO.x) * k) * 16) - camx, Math.round((FO.y + (P.y - FO.y) * k) * 16) - camy - 1 - (P.moving ? 1 - bob : Math.floor(t / 500) % 2), 16, 16);
    }
    ctx.drawImage(heroCanvas(S.job, S.gender, S.color, S.costume), Math.round(P.px) - camx, Math.round(P.py) - camy - 2 - bob);
  }

  /* ---------- 町の施設・メニュー ---------- */
  async function inn() {
    const price = 4 + S.lv;
    const c = await choose(['とまる(' + price + 'G)', 'すがたを かえる', 'やめる'], { prompt: '宿屋「いらっしゃい。ひとばん ' + price + 'ゴールドだよ。\n職業や見た目を 変えることも できるよ」' });
    if (c === 0) {
      if (S.gold < price) await say('宿屋「おや、お金が 足りないね。……今日は おまけして あげるよ」'); else S.gold -= price;
      await fx('fade', 500); S.hp = maxHp(); sfx('heal'); hud(); await say('ぐっすり 休んで、HPが 全回復した!'); save();
    } else if (c === 1) {
      const r = await createScreen({ name: S.name, gender: S.gender, job: S.job }, true);
      if (r) { S.job = r.job; S.gender = r.gender; S.hp = Math.min(S.hp, maxHp()); save(); await say('すがたを 変えた!(レベルや称号は そのまま)'); }
    }
    showMsg('');
  }
  /* 道具屋: 道具・にがて特訓・公式の巻物(コースに scrolls が あるとき)・服の色 */
  async function shop() {
    for (;;) {
      const tp = SHOP_RULES.trainPrice(S.lv), sc = course.scrolls || [];
      const menu = ['道具を 買う', 'にがて特訓(' + tp + 'G)'].concat(sc.length ? ['公式の巻物'] : [], ['服の色を かえる', 'やめる']);
      const c = await choose(menu, { cols: 2, prompt: '道具屋「いらっしゃい。なにに するかい?」 所持金 ' + S.gold + 'G\nにがて特訓:今まで まちがえた問題だけで 特訓できる' });
      const pick = menu[c];
      if (c < 0 || pick === 'やめる') break;
      if (pick === '道具を 買う') await buyItems();
      else if (pick === '公式の巻物') await buyScroll();
      else if (pick === '服の色を かえる') await buyColor();
      else if (await training(tp) === 'done') break;
    }
    showMsg('');
  }
  async function buyItems() {
    for (;;) {
      const ids = Object.keys(ITEMS);
      const c = await choose(ids.map(function (id) { return ITEMS[id].name + ' ' + ITEMS[id].price + 'G(' + S.items[id] + ')'; }).concat(['もどる']),
        { cols: 2, prompt: '所持金 ' + S.gold + 'G\n' + ids.map(function (id) { return ITEMS[id].name + ':' + ITEMS[id].desc; }).join('\n') });
      if (c < 0 || c >= ids.length) return;
      const it = ITEMS[ids[c]];
      if (S.gold < it.price) { await say('道具屋「お金が 足りないようだね」'); continue; }
      S.gold -= it.price; S.items[ids[c]]++; sfx('chest'); hud(); save();
    }
  }
  async function buyScroll() {
    const sc = course.scrolls || [];
    for (;;) {
      const c = await choose(sc.map(function (s) { return s.name + (S.scrolls[s.id] ? '(持っている)' : ' ' + s.price + 'G'); }).concat(['もどる']),
        { prompt: '道具屋「公式の巻物は、メニューの『どうぐ』から いつでも 読めるよ」 所持金 ' + S.gold + 'G' });
      if (c < 0 || c >= sc.length) return;
      const s = sc[c];
      if (S.scrolls[s.id]) { await readScroll(s); continue; }
      if (S.gold < s.price) { await say('道具屋「お金が 足りないようだね」'); continue; }
      S.gold -= s.price; S.scrolls[s.id] = 1; sfx('chest'); hud(); save();
      await say(s.name + 'を 手に入れた!\n(メニューの「どうぐ」→「公式の巻物」で 読める)');
    }
  }
  async function buyColor() {
    const p = SHOP_RULES.colorPrice;
    const c = await choose(COLORS.map(function (o, i) { return o.name + (i === S.color ? '(いま)' : i === 0 ? '(無料)' : ' ' + p + 'G'); }).concat(['もどる']), { cols: 2, prompt: '道具屋「服を そめて あげよう。強さは 変わらないよ」 所持金 ' + S.gold + 'G' });
    if (c < 0 || c >= COLORS.length || c === S.color) return;
    if (c > 0 && S.gold < p) { await say('道具屋「お金が 足りないようだね」'); return; }
    if (c > 0) S.gold -= p;
    S.color = c; sfx('heal'); hud(); save();
    await say('服の色が「' + COLORS[c].name + '」に なった!');
  }
  /* にがて特訓: まちがえた回数の多い型(と 最近まちがえた型)だけで「特訓の まと」と戦う。反撃なし・ゴールドなし */
  function weakTypes() {
    const sc = {};
    Object.keys(S.stats.types || {}).forEach(function (t) { const v = S.stats.types[t]; if (course.types[t] && v && v[1] > 0) sc[t] = v[1] * 2 - v[0] * 0.5; });
    (S.review || []).forEach(function (t) { if (course.types[t]) sc[t] = (sc[t] || 0) + 3; });
    return Object.keys(sc).filter(function (t) { return sc[t] > 0; }).sort(function (a, b) { return sc[b] - sc[a]; }).slice(0, SHOP_RULES.trainTypes);
  }
  async function training(price) {
    const ts = weakTypes();
    if (!ts.length) { await say('道具屋「まだ まちがえた問題が ないようだね。冒険で まちがえた問題が、ここで 特訓できるよ」'); return null; }
    if (S.gold < price) { await say('道具屋「お金が 足りないようだね」'); return null; }
    if (await choose(['特訓する', 'やめる'], { cols: 2, prompt: '道具屋「にがての 問題 ' + ts.length + ' 種類で 特訓しよう。まちがえても 反撃は ないよ。' + price + 'ゴールドだ」' }) !== 0) return null;
    S.gold -= price; hud(); save();
    await battle('#train', { name: '特訓の まと', sprite: '#train', level: S.lv, hp: SHOP_RULES.trainHp, atk: 1, xp: rules.xpOf({ level: S.lv, hp: 1 }), training: true, types: ts });
    return 'done';
  }
  /* 公式の巻物を 読む(コースの scrolls: { id, name, price, lines })。
     巻物と 同じ ID の 公式カードが あり、KaTeX が 読みこまれていれば、そのカードを 開く(上に「📜 巻物の名前」。2026-12-20 先生の承認ずみ)。
     カードの ない コース・KaTeX が 読みこめない ときは、今までどおり 巻物の 文を 出す。買った記録・記録のことばは 変わらない */
  function readScroll(s, plain) {           // plain: 巻物の 文で 出す(開発用 &debug=scroll:ID&plain=1。KaTeX が 読みこめない ときの 見本)
    if (!plain && course.cards && course.cards[s.id] && katexLib()) return new Promise(function (res) { showCards([s.id], { label: s.name, onClose: res }); });
    return new Promise(function (res) {
      ov('<div class="crt"><h2>' + escH(s.name) + '</h2><div class="scroll">' + s.lines.map(function (l) { return '<div class="sl">' + mathHTML(l) + '</div>'; }).join('') + '</div><button id="clb" class="big">とじる</button></div>');
      ovEl.onclick = function (e) { if (e.target.id === 'clb') { ovClose(); res(); } };
    });
  }
  async function church() {
    const c = await choose(['きろくする(セーブ)', '記録のことばを きく', 'やめる'], { prompt: '教会「ここまでの 旅を 記録しますか?」' });
    if (c === 0) { save(); sfx('heal'); await say('教会「たしかに 記録しました。\n戦いのあとにも 自動で 記録されますよ」'); }
    else if (c === 1) await passwordShow();
    showMsg('');
  }
  function useHerb() { const mh = maxHp(), heal = Math.min(mh - S.hp, Math.ceil(mh / 2)); S.items.herb--; S.hp += heal; sfx('heal'); hud(); return heal; }
  async function itemMenu(inBattle) {
    const owned = (course.scrolls || []).filter(function (s) { return S.scrolls[s.id]; });
    const c = await choose(['やくそう ×' + S.items.herb, 'もどりの鈴 ×' + S.items.bell, 'ひらめきの書 ×' + S.items.book, 'まもりの札 ×' + S.items.charm].concat(!inBattle && owned.length ? ['公式の巻物'] : [], ['やめる']), { cols: 2, prompt: 'どの道具を 使う?' });
    if (c === 2 || c === 3) {           // 戦闘で使う道具(1回の戦闘で 1つまで)
      const id = c === 2 ? 'book' : 'charm', it = ITEMS[id];
      if (S.items[id] <= 0) await say(it.name + 'を 持っていない!');
      else if (!inBattle || !bt) await say('戦いの中で 使う道具だ。');
      else if (bt['used_' + id]) await say('この戦いでは もう 使った!(1回の戦いで 1つまで)');
      else {
        S.items[id]--; bt['used_' + id] = true; sfx('chest');
        if (id === 'book') { bt.hints++; await say(it.name + 'を 読んだ! ひらめきが 1回 ふえた。(のこり ' + bt.hints + ')'); }
        else { bt.charm = true; await say(it.name + 'を かかげた! 次に まちがえたとき、反撃が 半分になる。'); }
        save(); return id;
      }
      return null;
    }
    if (c === 4 && !inBattle && owned.length) {
      const k = await choose(owned.map(function (s) { return s.name; }).concat(['もどる']), { prompt: 'どの巻物を 読む?' });
      if (k >= 0 && k < owned.length) await readScroll(owned[k]);
      return null;
    }
    if (c === 0) {
      if (S.items.herb <= 0) await say('やくそうを 持っていない!');
      else if (S.hp >= maxHp()) await say('HPは 満タンだ。');
      else { const h = useHerb(); await say(S.name + 'は やくそうを 使った! HPが ' + h + ' 回復した!'); return 'herb'; }
    } else if (c === 1) {
      if (S.items.bell <= 0) await say('もどりの鈴を 持っていない!');
      else if (inBattle) await say('戦いの最中は 使えない!');
      else if (!S.dun) await say('ダンジョンの中で 使う道具だ。');
      else { S.items.bell--; await say('もどりの鈴を 鳴らした。……町へ もどった!'); S.dun = null; S.pos = Object.assign({}, course.start); loadMap(); save(); return 'bell'; }
    }
    return null;
  }
  /* メニューの 項目と 上の 文が 入りきらない 画面(背が 低い・十字キーを 出している)では、メニューの 間だけ マップを たたむ */
  function fitMenu() {
    if (!mount.classList.contains('menu')) return;
    mount.classList.remove('tight');
    if (msgEl.scrollHeight > msgEl.clientHeight + 1 || $('panel').scrollHeight > $('panel').clientHeight + 1) mount.classList.add('tight');
  }
  async function openMenu() {
    for (;;) {
      mount.classList.add('menu');
      const pr = choose(['つよさ・称号', 'どうぐ', 'おとも', '十字キー:' + (S.dpad ? 'オン' : 'オフ'), '図の問題:' + (S.figChoice ? 'えらぶ' : 'かく'), '記録のことば', '町へ もどる', '休み課題の ごほうび', 'オープニング', 'とじる'],
        { cols: 2, prompt: 'メニュー(歩く:マップをタップ)' });
      fitMenu(); const c = await pr; mount.classList.remove('menu', 'tight');
      if (c === 7) { await kyukaScreen(); continue; }
      if (c === 8) { S.seen.movie = 1; save(); showMsg(''); await playMovie(); continue; }      // 終わると メニューに もどる(場所は そのまま)
      if (c === 0) await statusScreen();
      else if (c === 1) { if (await itemMenu(false) === 'bell') break; }
      else if (c === 2) await otomoScreen();                                 // 音は 右上の「♪」で 切りかえる
      else if (c === 3) { setPad(!S.dpad); save(); }
      else if (c === 4) { S.figChoice = !S.figChoice; save(); }                // 図をかく問題を「かく」か「4つの図から えらぶ」か
      else if (c === 5) await passwordShow();
      else if (c === 6) {
        if (await choose(['町へ もどる', 'やめる'], { cols: 2, prompt: '町へ もどりますか?\n(ゴールドや道具は へりません。ダンジョンは 入り直しに なります)' }) === 0) {
          S.dun = null; S.pos = Object.assign({}, course.start); loadMap(); save(); sfx('stairs'); await say('町へ もどった。'); break;
        }
      }
      else break;
    }
    showMsg('');
  }

  /* ---------- 称号 ---------- */
  function levelTitle(lv) { let t = ''; course.titles.level.forEach(function (x) { if (lv >= x.lv) t = x.name; }); return t; }
  function titleName(id) { const t = course.titles.special.find(function (x) { return x.id === id; }); return t ? t.name : ''; }
  async function checkTitles() {
    for (const t of course.titles.special) {
      if (S.titles.indexOf(t.id) >= 0) continue;
      const c = t.cond || {};
      const ok = (c.boss && S.flags['boss:' + c.boss]) || (c.combo && S.stats.maxCombo >= c.combo) || (c.streak && S.days.streak >= c.streak);
      if (!ok) continue;
      S.titles.push(t.id); if (!S.title) S.title = t.id;
      await banner('称号 かくとく!', '『' + t.name + '』', 'title');
      await say('特別称号『' + t.name + '』を 手に入れた!\n(メニューの「つよさ・称号」で 名前の横に 付けられる)');
    }
  }

  /* ---------- 戦闘 ---------- */
  let lastSig = '';                              // さいごに 出した 問題の しるし(コースの noRepeat 用。戦闘が かわっても 残す。セーブは しない)
  function pickType(b) { return pickRef(course, b.phase === 2 && b.E.phase2 ? b.E.phase2.types : b.E.types, S.review, b.lastType, b.heavy, Math.random()); }
  function enameUpdate() {
    const pct = Math.max(0, Math.round(bt.hp / bt.max * 100));
    $('ename').innerHTML = '<span>' + escH(bt.name) + '</span>' + (bt.E.boss || bt.max > rules.atk(bt.E.level) ? '<i class="bar"><b style="width:' + pct + '%"></b></i>' : '');
  }
  /* 問題の表示。上 = 問題文・図・式・ヒント(.qtop)、下 = 答えの部分(.qans)。入力画面では .qans を 下に固定する(fitAsk) */
  function qHTML(q, body) {
    return '<div class="q"><div class="qtop"><div class="qt">' + mathHTML(q.text) + '</div>' + (q.fig ? '<div class="qfig">' + figureSVG(q.fig) + '<div class="qz">🔍 図をタップで 大きく表示</div></div>' : '') + (q.expr ? '<div class="qe">' + mathHTML(q.expr) + '</div>' : '') +
      (q.whisper ? '<div class="qh qw">ひそひそ: ' + mathHTML(q.whisper) + '</div>' : '') +
      (q.hintShown ? '<div class="qh">💡 ' + mathHTML(q.hint) + '</div>' : '') + '<div class="qmore"><span>▼ 下に つづく</span></div></div><div class="qans">' + (body || '') + '<div class="qn"></div></div></div>';
  }
  /* 問題文の部分(.qtop)に 続きが あるときだけ、下の はしに「▼ 下に つづく」を 出す(.qmore は 高さ 0 で、置き場所の計算を 変えない) */
  function moreUpd() {
    const qt = msgEl.querySelector('.qtop'); if (!qt) return;
    qt.classList.toggle('qcont', msgEl.classList.contains('asking') && qt.scrollHeight - qt.clientHeight - qt.scrollTop > 4);
  }
  /* 💡ヒントを 出したら、ヒントが 見える ところまで 問題文の部分を スクロールする */
  function showHintArea() {
    const qt = msgEl.querySelector('.qtop'), qh = qt && qt.querySelector('.qh'); if (!qh) return;
    const d = qh.getBoundingClientRect().bottom - qt.getBoundingClientRect().bottom;
    if (d > 0) qt.scrollTop += d;
    moreUpd();
  }
  const KEYLABEL = { '-': '−', '⌫': '⌫', '分数': '<span class="mf"><span class="mn">□</span><span class="md">□</span></span>', '+': '＋', '<': '＜', '>': '＞', '≦': '＜⇄≦', '.': '.', '±': '±', hint: '💡ヒント', card: '📖公式', back: 'もどる', undo: '1つ もどす' };
  function partHTML(s) {
    if (s === '') return '&nbsp;';
    if (s === '+' || s === '<' || s === '>') return KEYLABEL[s];
    if (s[s.length - 1] === '√') return (s.length > 1 ? mathHTML(spaceOps(s.slice(0, -1))) : '') + '<span class="mr">' + ROOT_SVG + '<span class="mb">&nbsp;</span></span>';
    return mathHTML(spaceOps(s));
  }
  let autoAnswer = null;
  /* 答えの入力。問題の種類(q.input)で 画面が変わる: form(空欄)/ choice(選ぶ)/ order(並べ替え)/ ineq(不等式の形+空欄)
     b.hints: ひらめきの 数、b.rat: true なら 有理化していない 答えは 入れ直し(ボス戦、ペットの 応用と 伝説)。
     入れ直しは この 画面の 中だけで くり返すので、戦闘や 記録には 何も 伝わらない。
     もどり値: { judge } / null(もどる) */
  function askAnswer(q, b, prefill) {
    if (autoAnswer) return Promise.resolve(autoAnswer(q));
    return new Promise(function (res) {
      const kind = q.input || 'form', vn = q.solVar || 'x', shapes = q.shapes || SHAPE_ORDER;
      let cells = [], act = 0, note = '', picked = [], shape = null, eq = false, shapesOpen = false;
      function setCells(n) { cells = []; for (let i = 0; i < n; i++) cells.push({ num: '', den: null, part: 'num' }); act = 0; }
      function fillCells(raws) { raws.forEach(function (rw, i) { if (!cells[i]) return; const pf = /^\((.+)\)\/(.+)$/.exec(String(rw)), p = pf ? [pf[1], pf[2]] : String(rw).split('/'); cells[i].num = p[0]; cells[i].den = p.length > 1 ? p[1] : null; cells[i].part = 'num'; }); }
      if (kind === 'form') { setCells(countBlanks(q.form)); if (prefill) fillCells(prefill); }
      if (kind === 'table') setCells(q.answers.length);
      /* 図をかく入力: dv = いまの入力(箱ひげ図は 5つの値、ヒストグラムは 柱の高さ、散布図は 点の列)、dact = えらんでいる値・階級 */
      const PL = q.plot, isDraw = kind === 'boxplot' || kind === 'hist' || kind === 'scatter';
      let dv = kind === 'boxplot' ? [null, null, null, null, null] : kind === 'hist' ? PL.freqs.map(function () { return 0; }) : [], dact = 0;
      mount.classList.toggle('roomy', !!q.fig || kind !== 'form');      // 図・選択肢のある問題は、小さい画面では 敵の絵をたたんで 問題欄を広くする(CSS)
      mount.classList.add('asking');                                     // 答えている間は 敵の絵を 小さくする(CSS)
      function raw(c) { return c.den !== null ? (hasOp(c.num) ? '(' + c.num + ')' : c.num) + '/' + c.den : c.num; }      // 分子が 和・差のときは かっこで囲む
      function body() {
        if (kind === 'choice') {
          return '<div class="qs">' + (q.multi ? 'あてはまるものを すべて えらんで「けってい」' : '1つ えらんで「けってい」') + '</div><div class="opts' + (q.cols ? ' c' + q.cols : '') + '">' + q.choice.map(function (c, i) {
            return '<button class="opt' + (c.fig ? ' figopt' : '') + (picked.indexOf(i) >= 0 ? ' sel' : '') + '" data-o="' + i + '"><b>' + CNUM[i] + '</b><span>' + (c.fig ? figureSVG(c.fig) : '') + (c.text ? mathHTML(c.text) : '') + '</span></button>';
          }).join('') + '</div>';
        }
        if (kind === 'order') {
          return '<div class="qs">正しい順に タップして「けってい」</div><div class="seq">' + q.order.map(function (_, k) {
            return '<i class="' + (k < picked.length ? 'on' : '') + '">' + (k < picked.length ? KANA[q.orderShow.indexOf(picked[k])] : '&nbsp;') + '</i>';
          }).join('<s>→</s>') + '</div><div class="opts">' + q.orderShow.map(function (oi, i) {
            return '<button class="opt' + (picked.indexOf(oi) >= 0 ? ' used' : '') + '" data-o="' + i + '"><b>' + KANA[i] + '</b><span>' + mathHTML(q.order[oi]) + '</span></button>';
          }).join('') + '</div>';
        }
        if (kind === 'ineq') {
          /* 形を えらぶまでは 形の一覧。えらんだあとは 一覧を たたんで(答えの部分を 小さくして 画面に 収める)「形を かえる」で また 開く */
          if (shape && !shapesOpen) return '<div class="qrow"><span class="qs">空欄を うめる(＜ と ≦ は「＜⇄≦」キーで 切りかえ)</span><button class="shape reshape" data-s="open">形を かえる</button></div>' +
            '<div class="qf">' + mathHTML(shapeMarkup(shape, eq, vn, '□', '□'), true) + '</div>';
          return '<div class="qs">答えの形を えらぶ(そのあと 空欄を うめる)</div><div class="shapes">' + shapes.map(function (k) {
            return '<button class="shape' + (k === shape ? ' sel' : '') + '" data-s="' + k + '">' + mathHTML(shapeMarkup(k, false, vn, '□', '□')) + '</button>';
          }).join('') + '</div>';
        }
        if (kind === 'table') return '<div class="qs">表の空欄を タップして、数を入れる</div><div class="qf qtbl">' + tableHTML(q.table, 'input') + '</div>';
        if (kind === 'boxplot') {
          return '<div class="qs">値のボタンを えらんでから、数直線を タップして 位置を決める(◀ ▶ で 1目盛りずつ 動かせる)</div><div class="bfields">' + BOXS.map(function (nm, i) {
            return '<button class="bf' + (i === dact ? ' sel' : '') + '" data-bf="' + i + '"><small>' + nm + '</small><b>' + (dv[i] === null ? '—' : figNum(dv[i])) + '</b></button>';
          }).join('') + '</div><div class="draw">' + drawSVG(PL, dv, dact) + '</div>';
        }
        if (kind === 'hist') return '<div class="qs">階級ごとに、度数に合う高さを タップする(▲ ▼ で 1ずつ 直せる。0 にするときは いちばん下)</div><div class="draw">' + drawSVG(PL, dv, dact) + '</div>';
        if (kind === 'scatter') {
          return '<div class="qs">方眼の交点を タップして 点を置く(もう一度タップすると 消える)</div><div class="draw">' + drawSVG(PL, dv, -1) + '</div><div class="qs">置いた点 ' + dv.length + ' 個' +
            (dv.length ? ':' + dv.map(function (pt) { return '(' + figNum(pt[0]) + ', ' + figNum(pt[1]) + ')'; }).join(' ') : '') + '</div>';
        }
        return '<div class="qf">' + mathHTML(q.form, true) + '</div>';
      }
      /* 図の上のタップ(fx, fy は 図の座標) */
      function tap(fx, fy) {
        if (kind === 'boxplot') dv[dact] = boxHit(PL, fx);
        else if (kind === 'hist') { const hh = histHit(PL, fx, fy); if (!hh) return; dv[hh.i] = hh.v; dact = hh.i; }
        else if (kind === 'scatter') {
          const pt = scHit(PL, fx, fy); if (!pt) return;
          const k = dv.findIndex(function (o) { return o[0] === pt[0] && o[1] === pt[1]; });
          if (k >= 0) dv.splice(k, 1); else if (dv.length < 20) dv.push(pt);
        } else return;
        note = ''; sfx('cursor'); render();
      }
      function drawKey(k) {
        if (kind === 'boxplot') {
          const st = plotStep(PL);
          if (k === 'nextf') dact = (dact + 1) % 5; else if (k === 'clr') dv[dact] = null;
          else if (dv[dact] === null) note = '先に 数直線を タップして、位置を決めよう';
          else dv[dact] = fix6(Math.max(PL.axis[0], Math.min(PL.axis[1], dv[dact] + (k === 'inc' ? st : -st))));
        } else if (kind === 'hist') {
          const n = dv.length;
          if (k === 'nextf') dact = (dact + 1) % n; else if (k === 'prevf') dact = (dact + n - 1) % n;
          else dv[dact] = Math.max(0, Math.min(histMax(PL), dv[dact] + (k === 'inc' ? 1 : -1)));
        } else if (k === 'clrall') dv = [];
      }
      function render() {
        const t0 = msgEl.querySelector('.qtop'), a0 = msgEl.querySelector('.qans'), st = t0 ? t0.scrollTop : 0, sa = a0 ? a0.scrollTop : 0;
        showMsg(qHTML(q, body())); msgEl.classList.add('asking');
        msgEl.querySelector('.qn').textContent = note;
        Array.from(msgEl.querySelectorAll('.qf .blank')).forEach(function (el, i) {      // 空欄は「答えの形」の中だけ
          const c = cells[i], on = i === act;
          if (!c) return;
          el.className = 'blank' + (on ? ' act' : '');
          if (c.den !== null) {
            const neg = c.num[0] === '-' && !hasOp(c.num);
            el.innerHTML = (neg ? '−' : '') + '<span class="mf"><span class="mn bp' + (on && c.part === 'num' ? ' cur' : '') + '" data-p="num">' + partHTML(neg ? c.num.slice(1) : c.num) +
              '</span><span class="md bp' + (on && c.part === 'den' ? ' cur' : '') + '" data-p="den">' + partHTML(c.den) + '</span></span>';
          } else el.innerHTML = partHTML(c.num);
        });
        fitAsk();
        msgEl.querySelector('.qtop').scrollTop = st; msgEl.querySelector('.qans').scrollTop = sa;      // 選択肢をタップしても 表示位置が 上へ もどらないように
        msgEl.querySelector('.qtop').onscroll = moreUpd; moreUpd();
      }
      function pick(i) {
        if (kind === 'choice') {
          if (!q.choice[i]) return;
          if (q.multi) { const k = picked.indexOf(i); if (k >= 0) picked.splice(k, 1); else picked.push(i); } else picked = [i];
        } else if (kind === 'order') {
          const oi = q.orderShow[i]; if (oi === undefined) return;
          const k = picked.indexOf(oi);
          if (k < 0) picked.push(oi); else if (k === picked.length - 1) picked.pop();      // 最後に えらんだものは もう一度タップで 取り消し
        } else return;
        note = ''; sfx('cursor'); render();
      }
      function setShape(k) {
        if (kind !== 'ineq') return;
        if (k === 'open') { shapesOpen = true; sfx('cursor'); return render(); }
        if (shapes.indexOf(k) < 0) return;
        shapesOpen = false;
        if (k === shape) { sfx('cursor'); return render(); }      // 同じ形を えらび直したときは 入れた数を 消さない
        shape = k; setCells(SHAPES[k]); note = ''; sfx('cursor'); render();
      }
      msgEl.onclick = function (e) {
        const o = e.target.closest('.opt'), sh = e.target.closest('.shape'), bl = e.target.closest('.blank'), bf = e.target.closest('.bf'), dr = e.target.closest('.draw');
        if (bf) { dact = parseInt(bf.getAttribute('data-bf'), 10); note = ''; sfx('cursor'); return render(); }
        if (dr && isDraw) { const sv = dr.querySelector('svg'), r = sv.getBoundingClientRect(), vb = sv.viewBox.baseVal; return tap((e.clientX - r.left) / r.width * vb.width, (e.clientY - r.top) / r.height * vb.height); }
        if (o) return pick(parseInt(o.getAttribute('data-o'), 10));
        if (sh) return setShape(sh.getAttribute('data-s'));
        if (!bl || !bl.closest('.qf')) return;
        act = parseInt(bl.getAttribute('data-i'), 10);
        const bp = e.target.closest('.bp'); if (bp && cells[act] && cells[act].den !== null) cells[act].part = bp.getAttribute('data-p');
        note = ''; render();
      };
      function finish(v) { closeCard(); mount.classList.remove('roomy', 'asking'); msgEl.classList.remove('asking'); msgEl.onclick = null; keysEl.onpointerdown = null; keysEl.className = ''; padEl.style.display = ''; modal = null; res(v); }
      function submit() {
        if (kind === 'choice') { if (!picked.length) { note = 'えらんでから 決定しよう'; return render(); } return finish({ judge: judgeAny(q, picked) }); }
        if (kind === 'order') { if (picked.length < q.order.length) { note = 'すべてを 順に タップしよう'; return render(); } return finish({ judge: judgeAny(q, picked) }); }
        if (kind === 'boxplot') {
          const k0 = dv.indexOf(null);
          if (k0 >= 0) { dact = k0; note = 'まだ 置いていない値が あるよ(' + BOXN[k0] + ')'; return render(); }
          return finish({ judge: judgeAny(q, dv.slice()) });
        }
        if (kind === 'hist') { if (dv.every(function (x) { return x === 0; })) { note = 'まだ 柱を かいていないよ'; return render(); } return finish({ judge: judgeAny(q, dv.slice()) }); }
        if (kind === 'scatter') { if (!dv.length) { note = 'まだ 点を 置いていないよ'; return render(); } return finish({ judge: judgeAny(q, dv.map(function (pt) { return pt.slice(); })) }); }
        if (kind === 'ineq' && !shape) { note = '先に 答えの形を えらぼう'; return render(); }
        for (let i = 0; i < cells.length; i++) {
          const cc = cells[i];
          if (cc.num === '' || (cc.num === '-' && cc.den !== null) || cc.den === '') {
            act = i; cc.part = cc.num === '' || cc.num === '-' ? 'num' : 'den';
            /* 空欄の一部だけ うめて 決定したとき、型に partialMsg があれば それを出す(例:2次方程式の解を 1つだけ 答えた) */
            note = q.partialMsg && cells.some(function (o) { return o.num !== '' && o.num !== '-'; }) ? q.partialMsg : 'あいている ところが あるよ'; return render();
          }
        }
        const raws = cells.map(raw), j = judgeAny(q, kind === 'ineq' ? { kind: shape, eq: eq, raws: raws } : raws, b.rat === true);
        if (j.result === 'invalid') { act = Math.min(j.index, Math.max(0, cells.length - 1)); note = '書き方を たしかめよう(例:2√3、5π、0.5、− は先頭)'; return render(); }
        if (j.result === 'unsimplified') { act = j.index; note = '値は 合っている! ' + (j.rat ? '分母を 有理化して 答えよう' : '約分できないか、√ の中を 簡単に できないか 見直そう'); sfx('cursor'); return render(); }      // 打った 答えは 残し、直す 空欄を えらぶ
        return finish({ judge: j });
      }
      function key(k) {
        note = '';
        if (shapesOpen && k !== 'hint' && k !== 'back' && k !== 'card') shapesOpen = false;      // 形の一覧を 開いたまま 打ちはじめたら、たたんで 空欄を 見せる
        if (k === 'back') return finish(null);
        if (k === 'ok') return submit();
        if (k === 'hint') {
          if (q.hintShown) note = 'ヒントは 出ているよ';
          else if (b.hints <= 0) note = 'ひらめきは もう 使えない!';
          else { b.hints--; q.hintShown = true; sfx('chest'); }
          render(); showHintArea(); return;
        }
        if (k === 'card') { openCard(q.type); return; }                 // 公式カード(何度でも。ターンは 進まない)
        if (k === 'undo') { picked.pop(); sfx('cursor'); return render(); }
        if (kind === 'choice' || kind === 'order') return;
        if (isDraw) { drawKey(k); sfx('cursor'); return render(); }
        if (k === '≦') { if (kind === 'ineq') eq = !eq; sfx('cursor'); return render(); }
        const c = cells[act];
        if (!c) { if (kind === 'ineq' && !shape) note = '先に 答えの形を えらぼう'; return render(); }
        const p = c.part, v = c[p];
        /* keys に ± か + があれば、2±√7 のように 2つの項を つなげる。tm は いま打っている項 */
        const sumOK = q.keys.indexOf('±') >= 0 || q.keys.indexOf('+') >= 0, tm = v.slice(Math.max(v.lastIndexOf('+'), v.lastIndexOf('±'), v.lastIndexOf('-')) + 1);
        const canOp = function () { return sumOK && p === 'num' && /\d$/.test(v) && v[0] !== '±' && !hasOp(v) && v.indexOf('π') < 0 && v.indexOf('.') < 0; };
        if (k === 'α' || k === 'β') { if (q.keys.indexOf(k) >= 0) { c.num = k; c.den = null; c.part = 'num'; } }
        else if (/^\d$/.test(k)) { if (c.num === '+' || c.num === '<' || c.num === '>' || c.num === 'α' || c.num === 'β') c.num = ''; if (c[p].length < 10 && c[p].slice(-1) !== 'π') c[p] += k; }
        else if (k === '-') { if (p === 'num' && (v === '' || SYMS[v])) c.num = v === '-' ? '' : '-'; else if (canOp()) c[p] += '-'; }
        else if (k === '±') { if (p === 'num' && v === '' && sumOK) c.num = '±'; else if (canOp()) c[p] += '±'; }
        else if (k === '+' && canOp()) c[p] += '+';
        else if (k === '.') { if (/\d$/.test(v) && !hasOp(v) && v[0] !== '±' && v.indexOf('.') < 0 && v.indexOf('√') < 0 && v.indexOf('π') < 0 && c.den === null && v.length < 6) c[p] += '.'; }
        else if (k === '√') { if (SYMS[v] && v !== '-') c[p] = '√'; else if (tm.indexOf('√') < 0 && v.indexOf('π') < 0 && v.indexOf('.') < 0 && v.length < 9) c[p] += '√'; }
        else if (k === 'π') { if (v.indexOf('π') < 0 && v.indexOf('.') < 0 && !hasOp(v) && v[0] !== '±' && v.slice(-1) !== '√' && !(SYMS[v] && v !== '-')) c[p] += 'π'; }
        else if (k === '分数') { if (c.den === null) { if (c.num.indexOf('.') >= 0) return render(); if (SYMS[c.num] && c.num !== '-') c.num = ''; c.den = ''; c.part = c.num === '' || c.num === '-' ? 'num' : 'den'; } else if (c.den === '') { c.den = null; c.part = 'num'; } }
        else if (k === '+' || k === '<' || k === '>') { c.num = k; c.den = null; c.part = 'num'; }
        else if (k === '⌫') { if (v.length) c[p] = v.slice(0, -1); else if (p === 'den') { c.den = null; c.part = 'num'; } else if (c.den === '') c.den = null; }
        else if (k === 'next') { if (c.den !== null && p === 'num') c.part = 'den'; else act = (act + 1) % cells.length; }
        sfx('cursor'); render();
      }
      const OKL = '<span style="white-space:nowrap">けってい</span>';      // 幅 320 でも 1行で 出す
      const kb = function (k, cls, label) { return '<button class="k' + (cls ? ' ' + cls : '') + '" data-k="' + escH(k) + '">' + (label || KEYLABEL[k] || k) + '</button>'; };
      let h = '';
      if (kind === 'choice' || kind === 'order') {
        if (kind === 'order') h += '<button class="k f wide" data-k="undo">' + KEYLABEL.undo + '</button>';
      } else if (kind === 'boxplot') h += kb('dec', 'f tall', '◀ 小さく') + kb('inc', 'f tall', '大きく ▶') + kb('nextf', 'f tall', 'つぎの値') + kb('clr', 'f tall', 'けす');
      else if (kind === 'hist') h += kb('prevf', 'f tall', '◀ 前の階級') + kb('dec', 'f tall', '▼ 1 へらす') + kb('inc', 'f tall', '▲ 1 ふやす') + kb('nextf', 'f tall', '次の階級 ▶');
      else if (kind === 'scatter') h += '<button class="k f wide tall" data-k="clrall">ぜんぶ 消す</button>';
      else {
        const ex = (kind === 'ineq' ? ['≦'] : []).concat(q.keys).slice(0, 4);
        [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['-', '0', '⌫']].forEach(function (r, i) {
          r.forEach(function (k) { h += kb(k); });
          h += ex[i] ? kb(ex[i], 'x') : '<span></span>';
        });
      }
      /* いちばん下の段: 公式カードの ある型は [ヒント][📖公式][もどる][けってい]、ない型は [ヒント][もどる][けってい(2つぶん)]。段の数は 変わらない */
      h += kb('hint', 'f') + (CARDS[q.type] ? kb('card', 'f') + kb('back', 'f') + kb('ok', 'ok one', OKL) : kb('back', 'f') + kb('ok', 'ok', OKL));
      keysEl.innerHTML = h; keysEl.className = 'on'; padEl.style.display = 'none';
      keysEl.onpointerdown = function (e) { const k = e.target.closest('.k'); if (k) { e.preventDefault(); ensureAudio(); key(k.getAttribute('data-k')); } };
      modal = { noTap: true, key: function (e) {
        const k = e.key;
        if ((kind === 'choice' || kind === 'order') && /^[1-9]$/.test(k)) pick(parseInt(k, 10) - 1);
        else if (/^\d$/.test(k) || k === '-' || k === '+' || k === '<' || k === '>' || k === '.' || k === '±' || k === 'α' || k === 'β') key(k);
        else if (k === 'm' && q.keys.indexOf('±') >= 0) key('±');
        else if (k === 'Backspace') key(kind === 'order' ? 'undo' : '⌫'); else if (k === 'Enter') key('ok'); else if (k === 'Escape') key('back');
        else if (k === 'Tab' || k === 'ArrowRight' || k === 'ArrowDown') key('next');
        else if (k === '/' && q.keys.indexOf('分数') >= 0) key('分数'); else if ((k === 'r' || k === 's') && q.keys.indexOf('√') >= 0) key('√');
        else if (k === 'p' && q.keys.indexOf('π') >= 0) key('π'); else if (k === 'e') key('≦'); else if (k === 'h') key('hint'); else if (k === 'c' && CARDS[q.type]) key('card'); else return false;
        return true;
      },
      /* 動作確認用(&debug=): 画面の部品を 直接 操作する */
      dev: { pick: pick, shape: setShape, tap: tap, field: function (i) { dact = i; render(); }, fill: function () {
        const ci = correctInput(q);
        if (isDraw) dv = ci; else if (kind === 'choice' || kind === 'order') picked = ci.slice(); else if (kind === 'ineq') { shape = ci.kind; eq = ci.eq; setCells(SHAPES[shape]); fillCells(ci.raws); } else fillCells(ci);
        render();
      } } };
      render();
    });
  }
  /* まちがえたあとの 解説。いちばん上に「ポイント」(誤答の ひとこと + 使う公式 = ヒントの文。ヒントを 使っていなくても 出す)、
     その下に こたえ・解説。EXPLAIN_MIN_MS たつまで 閉じない(そのあと「わかった」が 出て、タップで 閉じる)。
     opt.mistake: 誤答の ひとこと({ msg })。opt.rat: 有理化が いる 所(有理化した形を 最後の 答えに する)。その型に 公式カードが あれば「📖 公式カード」ボタンを 出す */
  function showExplain(q, opt) {
    opt = opt || {};
    return new Promise(function (res) {
      const af = answerFig(q), isT = q.input === 'table', mk = opt.mistake, last = opt.rat ? ratLast : function (s) { return s; };
      showMsg('<div class="ex"><div class="expt"><div class="ept">ポイント</div>' + (mk && mk.msg ? '<div class="epm">💡 ' + mathHTML(mk.msg) + '</div>' : '') +
        '<div class="eph">' + mathHTML(q.hint) + '</div></div>' +
        '<div class="exa">' + (q.plot ? 'こたえ(正しい図)' : isT ? 'こたえ(正しい表)' : 'こたえ <span class="exf">' + mathHTML(last(answerText(q))) + '</span>') + '</div>' +
        (af ? '<div class="qfig">' + figureSVG(af) + '</div>' : '') + (isT ? '<div class="qtbl">' + tableHTML(q.table, 'answer') + '</div>' : '') +
        (q.exTable ? '<div class="qtbl extbl">' + tableHTML(q.exTable, 'answer') + '</div>' : '') +            // 解説の表(はばが 広いときは 横に スクロール)
        q.explain.map(function (l) { return '<div class="exl">' + mathHTML(last(l)) + '</div>'; }).join('') +
        (CARDS[q.type] ? '<button class="cardbtn" data-t="' + escH(q.type) + '">📖 公式カードを 見る</button>' : '') + '</div><span class="more exok">わかった ▶</span>');
      const xt = msgEl.querySelector('.extbl');
      if (xt && xt.scrollWidth > xt.clientWidth + 1) xt.insertAdjacentHTML('afterend', '<div class="qz">← 表は 横に スクロールして 全部 見られる →</div>');
      const minMs = autoAnswer ? 0 : EXPLAIN_MIN_MS;          // 自動プレイ(&debug=auto の 戦闘)では 待たない
      let ready = false, closed = false;
      const tm = setTimeout(function () { if (closed) return; ready = true; msgEl.classList.add('done'); }, minMs);
      const go = function () { if (!ready || cardEl.className === 'on') return; closed = true; clearTimeout(tm); modal = null; msgEl.classList.remove('done'); res(); };
      modal = { A: go, B: go, explain: true };
    });
  }
  /* 公式カード(コースの cards)。入力画面の「📖公式」キーと、解説の ボタンから 開く。タップで とじる(ターンは 進まない)。
     文面の $…$ は KaTeX で 表示する(katex/ フォルダ。index.html・pet.html が defer で 読みこむ)。カードの ほかは 今までどおり mathHTML。
     KaTeX が まだ 読みこまれていないときは「読みこみ中」を 出して 0.2秒ごとに 待ち、読みこまれたら かき直す(10秒で あきらめる) */
  const cardEl = $('card');
  let cardIds = null, cardPoll = 0, cardOnClose = null, cardLabel = '';
  function cardHTML(ids, fail) {
    const K = katexLib(), lab = cardLabel ? '<div class="csl">📜 ' + escH(cardLabel) + '</div>' : '';      // 巻物から 開いたときの 見出し
    /* KaTeX が まだ ない・読みこめない ときも 図は ふつうの 文字で 出す(読みこまれたら かき直して KaTeX に 置きかえる) */
    if (!K) return '<div class="cin">' + lab + '<div class="cd"><h3>📖 公式カード</h3>' + ids.map(function (id) { return cardFigsHTML(course.cards[id]); }).join('') + '<div class="scroll"><div class="sl">' +
      (fail ? '公式カードを 読みこめませんでした。ページを 読みなおしてね' : '読みこみ中…') + '</div></div></div><div class="zt">タップで とじる</div></div>';
    const line = function (l) { return '<div class="sl">' + cardLineHTML(l, K) + '</div>'; };
    return '<div class="cin">' + lab + ids.map(function (id) {
      const c = course.cards[id];
      return '<div class="cd"><h3>📖 ' + escH(c.name) + '</h3>' + cardFigsHTML(c) + '<div class="scroll">' + c.lines.map(line).join('') + '</div>' +
        (c.ex && c.ex.length ? '<div class="cx"><b>例</b>' + c.ex.map(line).join('') + '</div>' : '') + '</div>';
    }).join('') + '<div class="zt">タップで とじる</div></div>';
  }
  function openCard(t) {
    const ids = CARDS[t]; if (!ids) return false;
    return showCards(ids);
  }
  /* カードを ID で 開く。opt.label: 上に 出す 巻物の 名前、opt.onClose: とじたときに 呼ぶ(巻物を 読む ときに 使う) */
  function showCards(ids, opt) {
    opt = opt || {};
    clearInterval(cardPoll); cardIds = ids; cardLabel = opt.label || ''; cardOnClose = opt.onClose || null;
    cardEl.innerHTML = cardHTML(ids); cardEl.className = 'on'; cardEl.scrollTop = 0; sfx('cursor');
    cardTexFigs(cardEl, katexLib());
    if (!katexLib()) {
      let n = 0;
      cardPoll = setInterval(function () {
        if (cardEl.className !== 'on' || cardIds !== ids) { clearInterval(cardPoll); return; }
        const ready = !!katexLib();
        if (ready || ++n >= 50) { clearInterval(cardPoll); cardEl.innerHTML = cardHTML(ids, !ready); cardTexFigs(cardEl, katexLib()); }
      }, 200);
    }
    return true;
  }
  function closeCard() {
    const f = cardOnClose;
    clearInterval(cardPoll); cardIds = null; cardLabel = ''; cardOnClose = null; cardEl.className = ''; cardEl.innerHTML = '';
    if (f) f();
  }
  /* 公式カードの 表示の検査(&debug=fit と tests/layout.js。RPG と 育成ゲームで 共通):型の一覧が 使う カードの 組み合わせを 1つずつ 開いて 測る */
  async function checkCards(types) {
    const out = [], seen = {};
    if (!course.cards) return out;
    for (let i = 0; i < 100 && !katexLib(); i++) await wait(100);
    for (const t of types) {
      const ids = CARDS[t]; if (!ids || seen[ids.join('+')]) continue;
      seen[ids.join('+')] = 1;
      openCard(t); cardEl.getBoundingClientRect();
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      await wait(0);
      const r = M.cardCheck(document), want = ids.reduce(function (n, id) { return n + (course.cards[id].figs || []).length; }, 0), got = cardEl.querySelectorAll('.cfig .cfw > svg').length;
      if (got !== want) r.bad.push('カードの 図が ' + want + ' 個の はずが ' + got + ' 個');
      out.push({ type: '📖' + ids.join('+'), seed: 0, input: 'card', bad: r.bad, m: r.m });
      closeCard();
    }
    return out;
  }
  cardEl.addEventListener('click', function (e) { e.stopPropagation(); closeCard(); });
  async function cutin(name, line, sprite) {
    const el = $('cutin');
    el.innerHTML = '<div class="band"><canvas width="' + sprite.width + '" height="' + sprite.height + '"></canvas><div><div class="cn">' + escH(name) + '</div><div class="cl">' + escH(line || '') + '</div></div></div>';
    drawTo(el.querySelector('canvas'), sprite);
    el.className = 'on'; await wait(1900); el.className = '';
  }
  async function enemyAttack(mult) {
    const dmg = Math.max(1, Math.round(rules.enemyDamage(bt.E, S.lv) * mult));
    S.hp = Math.max(0, S.hp - dmg); sfx('hurt'); shake(mount, 'shake', 300); fx('hurt', 250); hud();
    await say(bt.name + 'の こうげき! ' + S.name + 'は ' + dmg + 'の ダメージを うけた!');
    return S.hp <= 0;
  }
  function mateName() { return bt && bt.help ? course.enemies[bt.help.id].name : ''; }
  function hop() { if (bt) bt.hop = performance.now() + 700; }                    // おともが 小さく はねる
  async function battle(eid, Eo, opt) {
    const E = Eo || course.enemies[eid], boss = !!E.boss;          // Eo: にがて特訓の まと など、コースにない 相手。opt.bg: 背景(修行は ダンジョンの 背景)
    bt = { E: E, name: E.name, hp: rules.enemyMaxHp(E), max: rules.enemyMaxHp(E), hints: (boss ? 2 : 1) + (job().hint || 0), turn: 0, phase: 1,
      spr: enemyCanvas(E), blink: 0, gone: false, bg: (opt && opt.bg) || cur.bg, lastType: null, rat: boss,      // rat: ボス戦では 有理化した形で 答えさせる
      help: OTOMO.begin(course, S, E.training), heavy: 0, retry: REVENGE.begin(course, S, E.training), rights: 0, revenged: 0 };      // retry: 次に 出す リベンジ問題(はじめは 前の 戦闘からの 持ちこし)、revenged: リベンジ成功の 回数
    S.stats.battles++;
    playBgm(null); sfx('encounter'); await fx('flash', 450);
    mode = 'battle'; setStage('battle'); enameUpdate(); playBgm(boss ? 'boss' : 'battle');
    if (boss) await cutin(E.name, E.line, bt.spr);
    await say(E.name + 'が あらわれた!');
    let result = null;
    while (!result) {
      bt.turn++;
      /* まちがえた 次の問題は、同じ型で 数字を 変えて もう一度 = リベンジ問題(bt.retry。変身して 型の一覧が 変わったときは ふつうに 選ぶ)。
         前の 戦闘から 持ちこした ときは、敵の 型の 一覧に なくても 1問目に 出す */
      const tlist = bt.phase === 2 && E.phase2 ? E.phase2.types : E.types;
      /* 重い問題が 2問 続いた あとの リベンジ問題も 重い ときは、軽い問題を 1問 はさむ(hold = あとに まわした リベンジ)。その前に 戦闘が 終われば、いつもどおり 次の 戦闘に 持ちこす */
      const hold = bt.retry && HEAVY.is(course, bt.retry.ref) && HEAVY.list(course, tlist, bt.heavy) !== tlist ? bt.retry : null; if (hold) bt.retry = null;
      const again = !!bt.retry && (bt.retry.carried || tlist.indexOf(bt.retry.ref) >= 0);
      const seedFn = function () { return Math.floor(Math.random() * 4294967296); };
      let picked = null, q = freshQuestion(course, tlist, function () { return (picked = again ? bt.retry.ref : pickType(bt)); }, seedFn, lastSig);
      for (let k = 0; again && q && k < 6 && REVENGE.sig(q) === bt.retry.sig; k++) q = safeQuestion(course, tlist, bt.retry.ref, seedFn) || q;      // 同じ数字は さける
      const rv = again && q && q.type === typeId(bt.retry.ref) ? bt.retry : null, sig = q ? REVENGE.sig(q) : '';      // rv: この問題が リベンジ問題の とき。sig は「図を 選ぶ 4択」に 変える前の しるし
      lastSig = sig;
      if (bt.retry && bt.retry.carried && S.revenge) { S.revenge = null; save(); }                    // 持ちこしは 1回だけ(問題を 出したら 消す)
      bt.retry = null;
      if (!q) { await say(bt.name + 'は ふしぎな けむりに つつまれて、どこかへ 消えてしまった……。'); result = 'flee'; break; }
      const ref = typeId(picked) === q.type ? picked : tlist.find(function (r) { return typeId(r) === q.type; }) || q.type;      // 出した 型(opt も)。同じ型を opt ちがいで 2つ 持つ 敵でも、出した ほうを おぼえる
      bt.heavy = HEAVY.is(course, ref) ? bt.heavy + 1 : 0;
      if (rv) toast(rv.carried ? '前の まちがいに リベンジ!' : 'リベンジ問題!', 'rv');
      if (q.plot && S.figChoice) { const q2 = asFigChoice(q, makeRng(Math.floor(Math.random() * 4294967296))); if (q2 && !checkQuestion(q2)) q = q2; }
      bt.lastType = q.type;
      /* おともの「ひそひそ」: リベンジ問題(持ちこしも)で、解説の 1行目か ヒント。問題の 下にも 残す */
      if (rv && bt.help && bt.help.kind === 'hiso') {
        const w = OTOMO.whisper(q);
        if (w.text && OTOMO.use(bt.help, 'hiso')) {
          if (w.kind === 'line') q.whisper = w.text; else q.hintShown = true;
          hop(); sfx('chest'); await say(mateName() + 'が ひそひそ……\n' + (w.kind === 'line' ? '' : '💡 ') + w.text);
        }
      }
      if (job().jest && Math.random() < 0.18) await say(JEST[Math.floor(Math.random() * JEST.length)].replace('{n}', S.name));
      let acted = false;
      while (!acted && !result) {
        const c = await choose(['とく', 'ひらめき(のこり' + bt.hints + ')', 'どうぐ', E.training ? '特訓を やめる' : 'にげる'], { cols: 2, cancel: false, html: qHTML(q, '') });
        if (c === 0) {
          const r = await askAnswer(q, bt);
          if (!r) continue;
          acted = true;
          const st = S.stats.types[q.type] || (S.stats.types[q.type] = [0, 0]);
          if (r.judge.result === 'correct') {
            const won = REVENGE.right(S, rv, E.training); bt.rights++; if (won) bt.revenged++;
            if (hold) bt.retry = hold;
            S.combo++; S.stats.correct++; st[0]++; S.stats.maxCombo = Math.max(S.stats.maxCombo, S.combo);
            const ri = S.review.indexOf(q.type); if (ri >= 0) S.review.splice(ri, 1);
            const dmg = rules.playerDamage(S.lv, S.combo, S.job);
            bt.hp = Math.max(0, bt.hp - dmg); if (!won) sfx('ok'); sfx('hit'); bt.blink = performance.now() + 350; shake(stageEl, 'shake', 250); enameUpdate(); hud();
            if (won) $('toast').className = '';
            const show = won ? banner('リベンジ成功!', '', 'revenge', 'rv') : null;
            await say((S.combo >= 2 ? S.combo + '問連続 正解! ' : '正解! ') + bt.name + 'に ' + dmg + 'の ダメージ!');
            await show;
            if (won) {                                          // おともの「てあて」
              const h = OTOMO.heal(S.hp, maxHp());
              if (h > 0 && OTOMO.use(bt.help, 'teate')) { S.hp += h; hop(); sfx('heal'); hud(); await say(mateName() + 'の てあて! HPが ' + h + ' 回復した。'); }
            }
            if (bt.hp <= 0) { result = 'win'; break; }
            if (E.phase2 && bt.phase === 1 && bt.hp <= bt.max / 2) {
              bt.phase = 2; await fx('flash', 450); bt.name = E.phase2.name; bt.spr = enemyCanvas(E, true); enameUpdate();
              await cutin(E.phase2.name, E.phase2.line, bt.spr);
              await say(E.name + 'は 真のすがたを あらわした! 問題が 総合問題に 変わる!');
            }
          } else {
            S.combo = 0; S.stats.wrong++; st[1]++;
            S.review.push(q.type); if (S.review.length > 12) S.review.shift();
            const mk = r.judge.mistake;
            if (mk) S.stats.mistakes[mk.tag] = (S.stats.mistakes[mk.tag] || 0) + 1;
            sfx('ng'); hud();
            bt.retry = REVENGE.wrong(S, rv, rv ? rv.ref : ref, sig, E.training);
            save();                     // まちがえた 直後に 残す(ここで 閉じても 次の 戦闘で リベンジできる)。反撃の 前なので HP は 0 でない。戦闘の 途中の ようすは セーブに ないので、再開は マップから
            await say('ざんねん、不正解……。');
            await showExplain(q, { mistake: mk, rat: bt.rat });            // 誤答の ひとことは 解説の「ポイント」欄に 出す
            if (E.training) await say('まとは びくとも しない。解説を 見直して、もう一度!');      // 特訓では 反撃しない
            else {
              let half = !!bt.charm; if (half) { bt.charm = false; await say('まもりの札が 光った! 反撃が 半分に なる。'); }
              else if (OTOMO.use(bt.help, 'tate')) { half = true; hop(); await say(mateName() + 'が 前に 出た! 反撃が 半分に なった。'); }      // 札が 光ったときは とっておく(重ねない)
              if (await enemyAttack(half ? 0.5 : 1)) { result = 'lose'; break; }
            }
          }
          if (boss && bt.turn % 3 === 0) {
            await say(bt.name + 'は 力を ためている……怒りの波動!');
            if (await enemyAttack(0.5)) { result = 'lose'; break; }
          }
        } else if (c === 1) {
          if (q.hintShown) await say('💡 ' + q.hint);
          else if (bt.hints <= 0) await say('ひらめきは もう 使えない!');
          else { bt.hints--; q.hintShown = true; sfx('chest'); await say('💡 ひらめいた!\n' + q.hint); }
        } else if (c === 2) { await itemMenu(true); }
        else if (c === 3) {
          if (E.training) { await say('特訓を おわりにした。'); result = 'flee'; }
          else if (boss) await say('ボスからは にげられない!');
          else if (Math.random() < 0.7) { sfx('flee'); await say(S.name + 'は にげだした!'); result = 'flee'; }
          else { await say('にげ道を ふさがれた!'); acted = true; bt.retry = rv || hold;           // まだ 答えていない リベンジ問題は もう一度 出す
            if (await enemyAttack(1)) result = 'lose'; }
        }
      }
    }
    if (result === 'win') await winBattle(E, eid);
    else if (result === 'lose') await loseBattle();
    bt = null; mode = 'map'; setStage('map'); showMsg(''); loadMap(); playBgmFor(); hud(); save();
    return result;
  }
  async function winBattle(E, eid) {
    bt.gone = true; playBgm(null); sfx('win');
    await say(bt.name + 'を たおした!');
    const base = Math.round(rules.xpOf(E) * (job().xp || 1)), plus = E.training ? 0 : REVENGE.xp(base, E, bt.revenged, bt.rights), xp = base + plus;      // plus: リベンジの 上乗せ(特訓は なし)
    const gold = E.training ? 0 : Math.round(rules.goldOf(E) * (job().gold || 1));      // 特訓は ゴールドなし
    S.gold += gold; const cap = rules.levelCap(course, S.flags);
    if (S.lv < cap) S.xp += xp;
    await say(xp + 'の 経験値と ' + gold + 'ゴールドを 手に入れた!' + (plus ? '\n(うち リベンジ +' + plus + ')' : ''));
    if (E.boss) S.flags['boss:' + eid] = 1;
    while (S.lv < rules.levelCap(course, S.flags) && S.xp >= rules.needXp(S.lv)) {
      S.xp -= rules.needXp(S.lv); const before = maxHp(); S.lv++; S.hp += maxHp() - before; hud();
      await banner('レベルアップ!', 'Lv ' + S.lv, 'level');
      await say(S.name + 'は レベル' + S.lv + 'に 上がった!\n最大HP ' + maxHp() + ' / こうげき力 ' + rules.atk(S.lv));
      const lt = course.titles.level.find(function (x) { return x.lv === S.lv; });
      if (lt) { await banner('あたらしい称号!', '『' + lt.name + '』', 'title'); await say('レベル称号が『' + lt.name + '』に なった!'); }
    }
    if (S.lv >= rules.levelCap(course, S.flags)) S.xp = 0;
    if (job().regen) { const h = Math.min(maxHp() - S.hp, Math.ceil(maxHp() * job().regen)); if (h > 0) { S.hp += h; await say('僧侶の いのりで HPが ' + h + ' 回復した。'); } }
    if (!E.training && OTOMO.win(course, S, eid, Math.random())) {
      const f = OTOMO.EFFECTS[course.otomo[eid]], now = OTOMO.cur(course, S);
      bt.join = enemyCanvas(E); bt.hop = performance.now() + 1400; save(); sfx('title');
      await say(E.name + 'が ついてきた! 旅の おともに なった。\n【' + f.name + '】' + f.desc + (now === eid ? '' : '\n(いま いっしょなのは ' + course.enemies[now].name + '。メニューの「おとも」で かえられる)'));
    }
    await checkTitles();
  }
  async function loseBattle() {
    playBgm(null); sfx('lose');
    await say(S.name + 'は 力つきた……。');
    await fx('fade', 600);
    S.gold = Math.floor(S.gold / 2); S.hp = maxHp(); S.combo = 0; S.dun = null; S.pos = Object.assign({}, course.start);
    bt.gone = true; mode = 'map'; setStage('map'); loadMap();
    await say('気がつくと 町に もどっていた。\nゴールドが 半分に なった……。(レベルと称号は そのまま)\n草原で きたえ直して、もう一度 挑戦しよう!');
  }
  function drawBattle(t) {
    const bg = bt.bg || THEMES.field.bg;
    ctx.fillStyle = bg[0]; ctx.fillRect(0, 0, 240, 112);
    ctx.fillStyle = bg[1]; ctx.fillRect(0, 80, 240, 32);
    ctx.fillStyle = bg[2]; for (let i = 0; i < 5; i++) ctx.fillRect(0, 82 + i * 7, 240, 1);
    const jump = bt.hop > t ? Math.round(Math.abs(Math.sin((bt.hop - t) / 110)) * 8) : 0;
    if (bt.help) ctx.drawImage(enemyCanvas(course.enemies[bt.help.id]), 10, 74 - jump, 32, 32);      // おとも: 左下に 小さく(敵の 名前・HP・敵の 絵に 重ならない)
    if (bt.join) ctx.drawImage(bt.join, 96, 50 - jump, 48, 48);                                       // ついてきた 敵
    if (bt.gone) return;
    if (bt.blink > t && Math.floor(t / 60) % 2) return;
    const sp = bt.spr, sc = 4, w = sp.width * sc, h = sp.height * sc;
    ctx.drawImage(sp, Math.round((240 - w) / 2), 102 - h + Math.round(Math.sin(t / 400) * 2), w, h);
  }

  /* ---------- 全画面の画面(タイトル・キャラ作成・ステータス・記録のことば) ---------- */
  function titleScreen() {
    return new Promise(function (res) {
      const has = !!load();
      ov('<div class="ttl"><div class="t0">すうがく RPG</div><h1>' + escH(course.title) + '</h1><div class="t2">' + escH(course.subtitle || '') + '</div><div class="heroes">' +
        JOBS.map(function () { return '<canvas width="48" height="48"></canvas>'; }).join('') + '</div><div class="vbtn">' +
        (has ? '<button data-a="continue">つづきから</button>' : '') + '<button data-a="new">はじめから</button><button data-a="pw">記録のことばを いれる</button></div>' +
        '<div class="note">音は はじめ オフです。ゲーム中の 右上「♪」で 切りかえられます。</div></div>');
      Array.from(ovEl.querySelectorAll('.heroes canvas')).forEach(function (c, i) { drawTo(c, heroCanvas(JOBS[i].id, i % 2)); });
      ovEl.onclick = function (e) {
        const a = e.target.getAttribute && e.target.getAttribute('data-a'); if (!a) return;
        if (a === 'new' && has && !window.confirm('いまの記録を 消して、はじめから 遊びますか?')) return;
        ovClose(); res(a);
      };
    });
  }
  function createScreen(init, keepName) {
    return new Promise(function (res) {
      const sel = { name: init.name || '', gender: init.gender ? 1 : 0, job: init.job || 'hero' };
      ov('<div class="crt"><h2>' + (keepName ? 'すがたを かえる' : 'キャラクターを つくる') + '</h2>' +
        (keepName ? '' : '<div class="lab">なまえ(ひらがな・カタカナ 6文字まで)</div><div class="row"><input id="nm" maxlength="6" autocomplete="off" value="' + escH(sel.name) + '"><button id="rnd" class="mini">おまかせ</button></div>') +
        '<div class="lab">せいべつ</div><div class="row" id="gsel"><button data-g="0">おとこ</button><button data-g="1">おんな</button></div>' +
        '<div class="lab">しょくぎょう(どれを選んでも 問題と進めやすさは 同じ)</div><div class="jobs" id="jsel">' +
        JOBS.map(function (j) { return '<button data-j="' + j.id + '"><canvas width="48" height="48"></canvas><span>' + j.name + '</span></button>'; }).join('') +
        '</div><div class="jdesc" id="jd"></div><div class="err" id="er"></div><div class="row"><button id="okb" class="big">けってい</button>' + (keepName ? '<button id="ccb" class="big sub">やめる</button>' : '') + '</div></div>');
      function update() {
        Array.from(ovEl.querySelectorAll('#gsel button')).forEach(function (b) { b.classList.toggle('sel', +b.getAttribute('data-g') === sel.gender); });
        Array.from(ovEl.querySelectorAll('#jsel button')).forEach(function (b) {
          const id = b.getAttribute('data-j'); b.classList.toggle('sel', id === sel.job); drawTo(b.querySelector('canvas'), heroCanvas(id, sel.gender));
        });
        $('jd').textContent = jobOf(sel.job).name + ':' + jobOf(sel.job).desc;
      }
      ovEl.onclick = function (e) {
        const b = e.target.closest('button'); if (!b) return;
        if (b.hasAttribute('data-g')) sel.gender = +b.getAttribute('data-g');
        else if (b.hasAttribute('data-j')) sel.job = b.getAttribute('data-j');
        else if (b.id === 'rnd') $('nm').value = RANDOM_NAMES[Math.floor(Math.random() * RANDOM_NAMES.length)];
        else if (b.id === 'ccb') { ovClose(); return res(null); }
        else if (b.id === 'okb') {
          if (!keepName) {
            sel.name = $('nm').value.trim();
            if (!/^[ぁ-ゖァ-ヺー]{1,6}$/.test(sel.name)) { $('er').textContent = 'なまえは ひらがな・カタカナで 1〜6文字に してください'; return; }
          }
          ovClose(); return res(sel);
        }
        update();
      };
      update();
    });
  }
  function statusScreen() {
    return new Promise(function (res) {
      function render() {
        const bosses = bossIds(course), cap = rules.levelCap(course, S.flags);
        ov('<div class="card"><div class="chead"><canvas id="scv" width="96" height="96"></canvas><div><div class="cname">' + escH(S.name) + '</div>' +
          (S.title ? '<div class="ctitle2">『' + escH(titleName(S.title)) + '』</div>' : '') +
          '<div class="cjob">' + jobOf(S.job).name + ' Lv ' + S.lv + '</div><div class="ctitle">' + escH(levelTitle(S.lv)) + '</div></div></div>' +
          '<div class="cstat"><span>HP ' + S.hp + '/' + maxHp() + '</span><span>こうげき ' + rules.atk(S.lv) + '</span><span>' + S.gold + ' G</span>' +
          '<span>つぎのLvまで ' + (S.lv >= cap ? '—' : rules.needXp(S.lv) - S.xp) + '</span><span>最大コンボ ' + S.stats.maxCombo + '</span><span>連続プレイ ' + S.days.streak + '日</span>' +
          '<span>正解 ' + S.stats.correct + '問</span><span>戦闘 ' + S.stats.battles + '回</span></div>' +
          '<div class="lab">たおしたボス</div><div class="bosses">' + bosses.map(function (id) {
            return '<div class="' + (S.flags['boss:' + id] ? 'got' : 'yet') + '"><canvas data-b="' + id + '" width="48" height="48"></canvas></div>';
          }).join('') + '</div><div class="lab">特別称号(タップで 名前の横に 付ける)</div><div class="tlist">' +
          (S.titles.length ? S.titles.map(function (id) { return '<button data-t="' + id + '" class="' + (S.title === id ? 'sel' : '') + '">' + escH(titleName(id)) + '</button>'; }).join('') : '<span class="note">まだ ありません。ボスを たおすと 手に入ります。</span>') +
          '</div><div class="cfoot">' + escH(course.title) + '</div><button id="clb" class="big">とじる</button></div>');
        drawTo($('scv'), heroCanvas(S.job, S.gender, S.color, S.costume));
        Array.from(ovEl.querySelectorAll('canvas[data-b]')).forEach(function (c) { drawTo(c, enemyCanvas(course.enemies[c.getAttribute('data-b')])); });
      }
      render();
      ovEl.onclick = function (e) {
        const b = e.target.closest('button'); if (!b) return;
        if (b.id === 'clb') { ovClose(); save(); return res(); }
        if (b.hasAttribute('data-t')) { const id = b.getAttribute('data-t'); S.title = S.title === id ? null : id; const keep = ovEl.onclick; render(); ovEl.onclick = keep; }
      };
    });
  }
  /* メニューの「おとも」: 図鑑と 入れかえ。まだ 会っていない 敵は 影と「？？？」 */
  function otomoScreen() {
    return new Promise(function (res) {
      const list = OTOMO.list(course);
      function render() {
        const met = OTOMO.met(course, S), now = OTOMO.cur(course, S);
        ov('<div class="card"><h2>おとも図鑑</h2><div class="otn">' + met.length + ' / ' + list.length + '</div>' + (now ? '<div class="otn">いま いっしょ:' + escH(course.enemies[now].name) + '</div>' : '') +
          (met.length ? '<div class="lab">いっしょに 歩く おともを えらぼう</div>' : '<p class="note">まだ おともが いない。敵に 勝つと、ついてくることが ある。</p>') +
          '<div class="otl">' + list.map(function (id) {
            const ok = met.indexOf(id) >= 0;
            return '<button data-o="' + id + '" class="' + (ok ? 'got' : 'yet') + (id === now ? ' sel' : '') + '"' + (ok ? '' : ' disabled') + '><canvas data-e="' + id + '" width="32" height="32"></canvas><span>' + (ok ? escH(course.enemies[id].name) + '<small>' + OTOMO.EFFECTS[course.otomo[id]].name + '</small>' : '？？？') + '</span></button>';
          }).join('') + '</div><div class="lab">おともの 助け(1回の 戦闘で 1度だけ)</div><p class="note">' + Object.keys(OTOMO.EFFECTS).map(function (k) { return '【' + OTOMO.EFFECTS[k].name + '】' + OTOMO.EFFECTS[k].desc; }).join('<br>') +
          '</p><button id="clb" class="big">とじる</button></div>');
        Array.from(ovEl.querySelectorAll('canvas[data-e]')).forEach(function (c) { drawTo(c, enemyCanvas(course.enemies[c.getAttribute('data-e')])); });
      }
      render();
      ovEl.onclick = function (e) {
        const b = e.target.closest('button'); if (!b) return;
        if (b.id === 'clb') { ovClose(); save(); return res(); }
        const id = b.getAttribute('data-o');
        if (id && OTOMO.own(S.otomo.dex, id)) { S.otomo.cur = id; sfx('heal'); save(); const keep = ovEl.onclick, st = ovEl.scrollTop; render(); ovEl.onclick = keep; ovEl.scrollTop = st; }
      };
    });
  }
  function passwordShow() {
    return new Promise(function (res) {
      const pw = pwEncode(course, S), g = pw.match(/.{1,5}/g).join(' ');
      ov('<div class="crt"><h2>記録のことば</h2><p class="note">ノートに 書き写しておくと、機種変更や 別の端末でも つづきから 遊べます。(レベル・ゴールド・たおしたボス・称号・公式の巻物・服の色を 記録。おともは いっしょに 歩いている 1体だけ。場所は 町から)</p><div class="pw">' + g + '</div><button id="clb" class="big">とじる</button></div>');
      ovEl.onclick = function (e) { if (e.target.id === 'clb') { ovClose(); res(); } };
    });
  }
  function passwordInput() {
    return new Promise(function (res) {
      ov('<div class="crt"><h2>記録のことばを いれる</h2><p class="note">ひらがな 27文字(公式の巻物などを 持っているときは 29文字)を 入力してください(空白は あっても なくても よい)。</p><textarea id="pwi" rows="4"></textarea><div class="err" id="er"></div><div class="row"><button id="okb" class="big">けってい</button><button id="ccb" class="big sub">もどる</button></div></div>');
      ovEl.onclick = function (e) {
        if (e.target.id === 'ccb') { ovClose(); return res(null); }
        if (e.target.id !== 'okb') return;
        const o = pwDecode(course, $('pwi').value);
        if (!o) { $('er').textContent = '記録のことばが ちがいます。もう一度 たしかめてください。'; return; }
        const st = M.newState({ name: o.name, gender: o.gender, job: o.job });
        st.lv = Math.min(o.lv, 40); st.xp = o.xp; st.gold = o.gold; st.items.herb = o.herb; st.items.bell = o.bell; st.titles = o.titles; st.title = o.title;
        o.bosses.forEach(function (id) { st.flags['boss:' + id] = 1; });
        o.scrolls.forEach(function (id) { st.scrolls[id] = 1; }); st.color = o.color; st.items.book = o.book; st.items.charm = o.charm;
        st.days.streak = o.streak; st.stats.maxCombo = o.maxCombo; st.hp = rules.maxHp(st.lv, st.job);
        if (o.otomo) OTOMO.add(course, st, o.otomo);   // 連れていた おとも(図鑑にも 入れる)
        kyukaMarkRpg(st, kyukaRecs());                 // 休み課題の 回ごとの ごほうびは 受け取りずみに(衣装は このあと もらい直せる)
        ovClose(); res(st);
      };
    });
  }

  /* ---------- 休み課題の ごほうび(kyuka-kadai の 記録を 読むだけ。開発用表示の間は 読まない)---------- */
  function kyukaRecs() { const s = kyukaSubject(course); if (DEV || !s) return []; try { return kyukaRead(localStorage, s); } catch (e) { return []; } }
  /* まだ受け取っていない ごほうびを 渡して 知らせる。recs を 渡すと それを使う(開発用の 見本) */
  async function kyukaCheck(recs) {
    const got = kyukaGiveRpg(S, recs || kyukaRecs());
    if (!got.length) return;
    save(); hud();
    const byKadai = {};
    got.forEach(function (g) { (byKadai[g.rec.kadai] = byKadai[g.rec.kadai] || []).push(g); });
    for (const k of Object.keys(byKadai)) {
      const list = byKadai[k], rec = list[0].rec, se = KYUKA_SEASONS[rec.season], rounds = list.filter(function (g) { return g.round !== 'all'; });
      await banner((se ? se.mark + ' ' : '') + kyukaName(rec), 'ごほうび', 'chest');
      if (rounds.length) {
        const herb = rounds.reduce(function (a, g) { return a + g.herb; }, 0), book = rounds.reduce(function (a, g) { return a + g.book; }, 0);
        await say(kyukaName(rec) + 'の ' + kyukaRounds(rounds.map(function (g) { return g.round; })) + 'を 完了した ごほうび!\nやくそう ×' + herb + (book ? '、ひらめきの書 ×' + book : '') + ' を 受け取った。');
      }
      for (const g of list.filter(function (x) { return x.round === 'all'; })) {
        if (g.costume) {
          S.costume = g.costume; save(); sfx('title');
          await say(kyukaName(rec) + 'を ' + rec.total + '回 ぜんぶ 完了! 「' + COSTUMES[g.costume].name + '」を 手に入れた!\n(着がえは メニューの「休み課題の ごほうび」。強さは 変わらない)');
        } else await say(kyukaName(rec) + 'を ' + rec.total + '回 ぜんぶ 完了! ' + g.gold + 'ゴールドを 受け取った。');
      }
    }
    await say('(' + KYUKA_NOTE + ')');
  }
  /* メニューの「休み課題の ごほうび」: 完了の数・受け取ったもの・衣装の 着がえ */
  function kyukaScreen(recsIn) {
    return new Promise(function (res) {
      function render() {
        const recs = recsIn || kyukaRecs(), own = Object.keys(COSTUMES).filter(function (c) { return S.wardrobe && S.wardrobe[c]; });
        ov('<div class="card"><h2>休み課題の ごほうび</h2>' +
          '<p class="note">ポータルの「休み中の課題」を 期間の中に 完了すると、ここで ごほうびを 受け取れる(1回ごとに やくそう 1つ。3・6・9回目は ひらめきの書も。' +
          '全部の回で 季節の 衣装)。期間が すぎてから 完了した回は 対象外。<b>' + KYUKA_NOTE + '。</b></p>' +
          (recs.length ? recs.map(function (r) {
            const se = KYUKA_SEASONS[r.season], got = r.rounds.filter(function (n) { return S.kyuka[r.kadai + ':' + n]; });
            return '<div class="lab">' + (se ? se.mark + ' ' : '') + escH(kyukaName(r)) + (r.title ? '(' + escH(r.title) + ')' : '') + '</div><p class="note">期間の中に 完了: ' + r.rounds.length + ' / ' + r.total + ' 回' +
              (got.length ? '<br>受け取った回: ' + escH(kyukaRounds(got)) : '') + (S.kyuka[r.kadai + ':all'] ? '<br>全部の回の ごほうびも 受け取った' : '<br>あと ' + (r.total - r.rounds.length) + '回で 全部の回の ごほうび') + '</p>';
          }).join('') : !recsIn && !kyukaSubject(course) ? '<p class="note">この コースでは 休み課題の ごほうびは 渡していません。<br>(新しい コースを ひらくと 受け取れます)</p>'
            : '<p class="note">この端末には まだ 休み課題の 記録が ありません。<br>(課題を 解いたのと 同じ端末・同じブラウザで 開いてください)</p>') +
          '<div class="lab">衣装(見た目だけ。強さは 変わらない)</div>' +
          (own.length ? '<div class="row">' + own.map(function (c) { return '<button data-c="' + c + '" class="' + (S.costume === c ? 'sel' : '') + '">' + escH(COSTUMES[c].short) + (S.costume === c ? '(着ている)' : '') + '</button>'; }).join('') + '<button data-c="" class="' + (S.costume ? '' : 'sel') + '">衣装なし</button></div>' : '<p class="note">まだ ありません。</p>') +
          '<div class="chead" style="justify-content:center;margin-top:10px"><canvas id="kcv" width="64" height="64"></canvas></div><button id="clb" class="big">とじる</button></div>');
        drawTo($('kcv'), heroCanvas(S.job, S.gender, S.color, S.costume));
      }
      render();
      ovEl.onclick = function (e) {
        const b = e.target.closest('button'); if (!b) return;
        if (b.id === 'clb') { ovClose(); save(); return res(); }
        if (b.hasAttribute('data-c')) { const c = b.getAttribute('data-c'); S.costume = c && S.wardrobe[c] ? c : null; sfx('heal'); save(); const keep = ovEl.onclick; render(); ovEl.onclick = keep; }
      };
    });
  }

  /* ---------- オープニングムービー(きまりは MOVIE)---------- */
  function drawMovie(g, id, t, ms, cast, still) {
    const W = MOVIE.W, H = MOVIE.H, th = THEMES.field; if (still) t = ms;
    const k = function (a, b) { return Math.max(0, Math.min(1, (t - a) / (b - a))); };
    const box = function (c, x, y, w, h) { g.fillStyle = c; g.fillRect(x, y, w, h); };
    const tiles = function (name, x0, y0, x1, y1, theme) { const c = tileCanvas(name, theme || th); for (let y = y0; y < y1; y += 16) for (let x = x0; x < x1; x += 16) g.drawImage(c, x, y); };
    const art = function (name, x, y, s, map) { const key = 'm:' + name + JSON.stringify(map || 0), c = cache[key] || (cache[key] = makeSprite(TILES[name], map)); g.drawImage(c, x, y, 16 * s, 16 * s); };
    const stars = function (a) { g.globalAlpha = a; [[14, 18], [38, 44], [57, 12], [79, 33], [101, 20], [126, 9], [148, 38], [171, 16], [190, 50], [212, 24], [228, 60], [24, 76], [66, 64], [160, 66], [205, 84]].forEach(function (p, i) { box(i % 3 ? '#bcbcbc' : '#fcfcfc', p[0], p[1], i % 4 ? 1 : 2, i % 4 ? 1 : 2); }); g.globalAlpha = 1; };
    const disc = function (c, cx, cy, r) { g.fillStyle = c; for (let y = -r; y < r; y++) { const w = Math.round(Math.sqrt(r * r - (y + 0.5) * (y + 0.5))); g.fillRect(cx - w, cy + y, w * 2, 1); } };
    const castle = function (x, y, s, lit) { art('i_castle', x, y, s, { K: 'K', v: 'K', V: 'K', Y: lit > 0 ? 'Y' : 'K', R: lit > 1 ? 'Y' : 'K' }); };
    const morning = function (v) {                       // v: 0 = 夜 → 1 = 朝。明るさは 上がる 一方
      const st = [[12, 12, 40], [64, 44, 112], [214, 124, 104], [140, 204, 250]], p = Math.min(2.999, v * 3), i = Math.floor(p), f = p - i;
      box('rgb(' + [0, 1, 2].map(function (n) { return Math.round(st[i][n] + (st[i + 1][n] - st[i][n]) * f); }).join(',') + ')', 0, 0, W, H);
      if (v < 0.5) stars(1 - v * 2);
      disc('#f8d820', 214, Math.round(134 - 48 * v), 12);
    };
    g.globalAlpha = 1;
    if (id === 'night') {
      box('#0c0c28', 0, 0, W, H); stars(1); disc('#e8e4c0', 40, 34, 11); disc('#0c0c28', 45, 31, 10);
      box('#14143c', 0, 62, W, 30); box('#202058', 0, 92, W, 26); castle(84, 58, 4, (t >= 900 ? 1 : 0) + (t >= 1300 ? 1 : 0));
      tiles('grass', 0, 118, W, H); [[-6, 128], [196, 122], [18, 156], [214, 158]].forEach(function (p) { art('tree', p[0], p[1], 2); });
      box('rgba(6,6,44,.62)', 0, 118, W, H - 118);
    } else if (id === 'maou') {
      box('#1a0030', 0, 0, W, H); box('#2a0a3c', 32, 60, 176, 140); box('#3c1244', 32, 120, 176, 80);
      tiles('wall_castle', 0, 0, 32, H, THEMES.castle); tiles('wall_castle', 208, 0, W, H, THEMES.castle); box('rgba(16,0,32,.45)', 0, 0, 32, H); box('rgba(16,0,32,.45)', 208, 0, 32, H);
    } else if (id === 'seal') {
      tiles('wall_castle', 0, 0, W, 112, THEMES.castle); box('rgba(16,0,32,.35)', 0, 0, W, 112); tiles('floor_castle', 0, 112, W, H, THEMES.castle); box('rgba(16,0,32,.35)', 0, 112, W, H - 112);
      box('#0f0f1b', 66, 12, 108, 100); box('#a85c10', 70, 16, 100, 96); box('#503000', 74, 20, 92, 92); box('#2a1800', 119, 20, 2, 92);
    } else {
      const v = id === 'title' ? 1 : k(0, 2600); morning(v);
      art('i_castle', id === 'title' ? 96 : 150, id === 'title' ? 78 : 88, id === 'title' ? 3 : 2);
      tiles('grass', 0, 118, W, H); tiles('road', 0, 144, W, 176);
      if (id === 'dawn') { art('house', -10, 84, 3); art('house', 34, 84, 3); } else [[0, 104], [32, 110], [178, 110], [208, 104]].forEach(function (p) { art('tree', p[0], p[1], 2); });
      if (v < 1) box('rgba(6,6,44,' + (0.62 * (1 - v)).toFixed(3) + ')', 0, 0, W, H);
    }
    MOVIE.items(id, t, cast, still).forEach(function (o) {
      const sp = o.k === 'hero' ? heroCanvas(S.job, S.gender, S.color, S.costume) : o.k === 'seal' ? (cache['m:seal'] || (cache['m:seal'] = makeSprite(TILES.seal))) : enemyCanvas(course.enemies[o.id]);
      g.drawImage(sp, o.x, o.y, o.w, o.h);
    });
    if (!still) { const a = Math.max(id === 'title' ? 0 : 1 - k(0, 260), id === 'dawn' ? 0 : k(ms - 260, ms)); if (a > 0) box('rgba(0,0,0,' + a.toFixed(3) + ')', 0, 0, W, H); }
  }
  /* 流す。どこを タップしても(Enter などの キーでも)すぐ 終わる。もどり値は「流したか」(エラーで 止めたときは false。ゲームは そのまま 続く)。
     hold: 時間を 止めて、__movie.seek(ミリ秒) で 好きな 所を 出す(テストと 画面写真用) */
  function playMovie(hold) {
    return new Promise(function (res) {
      const t0 = performance.now(), KEYS = { Enter: 1, ' ': 1, z: 1, Escape: 1, x: 1 }, EVS = ['pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchend'];
      let el = null, raf = 0, limit = 0, over = false, held = null, shield = 0;
      const free = function () { clearTimeout(shield); EVS.forEach(function (n) { window.removeEventListener(n, onEv, true); }); window.removeEventListener('keydown', onKey, true); window.removeEventListener('keyup', onKey, true); };
      const arm = function (ms) { clearTimeout(shield); shield = setTimeout(free, ms); };
      const finish = function (ok) {
        if (over) return; over = true;
        cancelAnimationFrame(raf); clearTimeout(limit); if (el) el.remove();
        try { playBgm(cur ? cur.bgm : null); } catch (e) { console.error(e); }
        arm(held ? 4000 : MOVIE.SHIELD);                 // 指を はなすまで(さいごの 手段として 4秒)は 次の 画面に とどけない
        res(ok);
      };
      const skip = function (h) { held = h; if (!over && performance.now() - t0 >= MOVIE.GUARD) finish(true); };
      const up = function () { held = null; if (over) arm(MOVIE.SHIELD); };
      function onEv(e) {
        e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault();
        if (e.type === 'pointerdown') skip('p'); else if (e.type === 'pointerup' || e.type === 'pointercancel') up(); else if (e.type === 'click' && !over && !held) { skip(null); }
      }
      function onKey(e) {
        if (e.type === 'keyup') { if (e.key === held) up(); return; }
        if (!KEYS[e.key] && !DIRKEY[e.key]) return;
        e.stopImmediatePropagation(); e.preventDefault(); if (!over && KEYS[e.key] && !e.repeat) skip(e.key);
      }
      try {
        const cast = MOVIE.cast(course), plan = MOVIE.plan(cast), total = MOVIE.total(plan);
        const still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        el = document.createElement('div'); el.id = 'mv';
        el.innerHTML = '<div class="mvs"><canvas width="' + MOVIE.W + '" height="' + MOVIE.H + '"></canvas><h1 class="mvt"></h1></div><div class="mvc"></div><div class="mvk">タップで とばす</div>';
        mount.appendChild(el);
        const g = el.querySelector('canvas').getContext('2d'), cap = el.querySelector('.mvc'), ti = el.querySelector('.mvt'); g.imageSmoothingEnabled = false;
        let now = null;
        const show = function (t) {
          const sc = plan.filter(function (s) { return t >= s.at; }).pop();
          if (sc.id !== now) { now = sc.id; el.setAttribute('data-s', sc.id); cap.className = 'mvc ' + sc.id; cap.textContent = MOVIE.text(sc.id, cast, S.name); ti.textContent = sc.id === 'title' ? cast.title : ''; }
          drawMovie(g, sc.id, t - sc.at, sc.ms, cast, still);
        };
        const step = function () {
          if (over) return;
          try { const t = performance.now() - t0; if (t >= total) return finish(true); show(t); } catch (e) { console.error(e); return finish(false); }
          raf = requestAnimationFrame(step);
        };
        EVS.forEach(function (n) { window.addEventListener(n, onEv, { capture: true, passive: false }); }); window.addEventListener('keydown', onKey, true); window.addEventListener('keyup', onKey, true);
        if (hold) { window.__movie = { plan: plan, total: total, still: still, seek: show }; show(0); return; }
        playBgm('movie'); limit = setTimeout(function () { finish(true); }, total + 1500);       // 画面の 更新が 止まっていても かならず 終わる
        step();
      } catch (e) { console.error(e); finish(false); }
    });
  }
  /* お知らせ「あたらしく なったよ」(前から 遊んでいる人に 1回だけ) */
  function newsScreen() {
    return new Promise(function (res) {
      ov('<div class="card nws"><h2>' + MOVIE.NEWS_TITLE + '</h2>' + MOVIE.NEWS.map(function (l) { return '<p>・' + escH(l) + '</p>'; }).join('') + '<button id="clb" class="big">とじる</button></div>');
      ovEl.onclick = function (e) { if (e.target.id === 'clb') { ovClose(); res(); } };
    });
  }

  /* ---------- 進行 ---------- */
  function frame(t) {
    if (S && cur) { if (mode === 'map') { updateMap(Math.min(50, t - (frame.last || t))); drawMap(t); } else if (mode === 'battle' && bt) drawBattle(t); }
    frame.last = t; requestAnimationFrame(frame);
  }
  async function main() {
    hud(); setStage('map');
    let fresh = false;
    while (!S) {
      const a = await titleScreen();
      if (a === 'continue') S = load();
      else if (a === 'new') { const old = load(), c = await createScreen({}, false); S = MOVIE.keep(M.newState(c), old); S.seen.news = 1; fresh = true; }      // 前に ムービーを 見た 印は 引きつぐ。新しく 始めた人に お知らせは 出さない
      else if (a === 'pw') { const old = load(); S = await passwordInput(); if (S) MOVIE.keep(S, old); }
    }
    setSound(!!S.sound); setPad(!!S.dpad);
    touchDays(); mode = 'map'; loadMap(); hud(); save(); playBgmFor();
    busy = true; let played = false;
    if (fresh && !S.seen.movie) { S.seen.movie = 1; save(); played = await playMovie(); }
    if (fresh) for (const l of MOVIE.intro(course, played)) await say(l.replace('{n}', S.name));
    try { await kyukaCheck(); } catch (e) { /* ごほうびの 知らせで 止まらない */ }
    if (!S.seen.news) { S.seen.news = 1; save(); await newsScreen(); }
    await checkTitles(); showMsg(''); busy = false; save();
  }
  /* 開発用: ?debug=sprites | battle:敵ID | ask:型ID | explain:型ID | dun:ダンジョンID:階 | status | world | create (セーブはしない) */
  async function debugMain() {
    const a = debug.split(':');
    S = M.newState({ name: 'ソラ', gender: params.get('g') === '1' ? 1 : 0, job: params.get('job') || 'hero' });
    S.lv = parseInt(params.get('lv') || '5', 10); S.hp = maxHp(); S.gold = 123; S.days.streak = 3; S.pos = Object.assign({}, course.start);
    mode = 'map'; setStage('map'); loadMap(); hud(); setPad(params.get('pad') === '1');
    if (params.get('rich') === '1') { S.gold = 9999; S.items.book = 2; S.items.charm = 2; S.stats.types = { [Object.keys(course.types)[0]]: [1, 3] }; hud(); }     // 買い物・道具・特訓の 確認用
    /* &otomo=敵ID(カンマで いくつでも。1つ目を 連れている。all で 全部)*/
    (params.get('otomo') === 'all' ? OTOMO.list(course) : (params.get('otomo') || '').split(',')).forEach(function (id) { OTOMO.add(course, S, id); });
    if (a[0] === 'tap') { tapTile(parseInt(a[1], 10), parseInt(a[2], 10)); }
    else if (a[0] === 'movie') {              // オープニング(&debug=movie)。movie:hold は 時間を 止めて __movie.seek(ミリ秒) で 見る
      busy = true; if (a[1] === 'hold') { S.name = params.get('nm') || S.name; playMovie(true); return; }
      do { showMsg(''); await playMovie(); } while (await choose(['もう一度 見る', 'とじる'], { cols: 2, prompt: '(確認用の 画面。セーブは しません)' }) === 0);
      showMsg(''); busy = false;
    }
    else if (a[0] === 'news') { busy = true; await newsScreen(); busy = false; }
    else if (a[0] === 'menu') run(openMenu);
    else if (a[0] === 'shop') { busy = true; await shop(); busy = false; }
    else if (a[0] === 'scroll') {             // 公式の巻物を 読んだ 画面(&debug=scroll:巻物ID。&plain=1 で 巻物の 文 = KaTeX が 読みこめない ときの 見本)
      const s = (course.scrolls || []).filter(function (x) { return x.id === a[1]; })[0] || (course.scrolls || [])[0];
      if (s) { for (let i = 0; i < 100 && !katexLib() && params.get('plain') !== '1'; i++) await wait(100); busy = true; await readScroll(s, params.get('plain') === '1'); busy = false; showMsg(''); }
    }
    else if (a[0] === 'kyuka') {              // 休み課題の ごほうびの 知らせと 画面(見本の記録。&n= で 完了した回の数)
      const n = Math.max(0, Math.min(10, parseInt(params.get('n') || '10', 10))), rs = []; for (let i = 1; i <= n; i++) rs.push(i);
      const recs = [{ key: 'kyukaKadai_2026fuyu_x', kadai: '2026fuyu', subject: kyukaSubject(course), season: 'fuyu', title: '見本', total: 10, rounds: rs }];
      busy = true; await kyukaCheck(recs); await kyukaScreen(recs); busy = false;
    }
    else if (a[0] === 'shugyo') {
      /* 修行の 検査(tests/shugyo.js が window.__shugyo を 読む)。発展 以外の 全部の ダンジョンで、本物の 入口の 画面から「修行する」を えらぶ。
         1戦目の 1問目は まちがえ、ほかは 正解。1戦目の あと「もう一度 修行する」、2戦目の あと「やめる」 */
      const res = [], asked = []; let point = false, again = 0;
      bossIds(course).forEach(function (b) { S.flags['boss:' + b] = 1; });              // 魔王の城の 入る条件も みたす
      S.job = 'warrior';                                                                  // 経験値・ゴールドの 上乗せの ない 職業
      autoAnswer = function (q) { asked.push({ t: q.type, s: qSig(q) }); return { judge: judgeAny(q, asked.length === 1 ? wrongInput(q) : correctInput(q)) }; };
      setInterval(function () {
        if (!modal) return;
        const labels = Array.from(chEl.querySelectorAll('.ch')).map(function (b) { return b.textContent; });
        if (labels.length) {
          const want = labels.indexOf('修行する') >= 0 ? labels.indexOf('修行する') : labels[0] === 'もう一度 修行する' ? (again++ === 0 ? 0 : 1) : 0;
          for (let k = 0; k < want; k++) modal.dir('right');
          modal.A(); return;
        }
        if (modal.explain && msgEl.querySelector('.expt .eph')) point = true;
        if (modal.A) modal.A();
      }, 5);
      const totalXp = function () { let t = S.xp; for (let l = 1; l < S.lv; l++) t += rules.needXp(l); return t; };
      busy = true;
      try {
        for (const id of Object.keys(course.dungeons).filter(function (d) { return !course.dungeons[d].extra; })) {
          const fl = trainFoes(course, id), foes = [].concat.apply([], fl), types = {};
          foes.forEach(function (e) { course.enemies[e].types.forEach(function (r) { types[typeId(r)] = 1; }); });
          S.lv = Math.min(rules.levelCap(course, S.flags) - 3, Math.max.apply(null, foes.map(function (e) { return course.enemies[e].level; })) + 2);
          S.hp = maxHp(); S.xp = 0; S.dun = null; S.pos = Object.assign({}, course.start); loadMap();
          asked.length = 0; point = false; again = 0;
          const g0 = S.gold, x0 = totalXp(), pos0 = JSON.stringify(S.pos);
          const log = await enterDungeon(id, { map: S.pos.map, x: S.pos.x, y: S.pos.y }) || [];
          const wins = log.filter(function (l) { return l.result === 'win'; });
          res.push({ id: id, battles: log.map(function (l) { return l.eid + ':' + l.result; }),
            foesOk: log.length > 0 && log.every(function (l) { return foes.indexOf(l.eid) >= 0 && !course.enemies[l.eid].boss; }),
            typesOk: asked.length > 0 && asked.every(function (x) { return types[x.t]; }),
            retry: asked.length > 1 && asked[0].t === asked[1].t, newNums: asked.length > 1 && asked[0].s !== asked[1].s, point: point,
            xp: totalXp() - x0,                // 正しい 数(ザコの 経験値 + 1戦目の リベンジの 上乗せ)は tests/shugyo.js が 計算する
            gold: S.gold - g0, goldWant: wins.reduce(function (s, l) { return s + rules.goldOf(course.enemies[l.eid]); }, 0),
            stay: !S.dun && JSON.stringify(S.pos) === pos0 && mode === 'map' });
        }
      } catch (e) { res.push({ error: String(e.stack || e) }); }
      busy = false; autoAnswer = null;
      window.__shugyo = { done: true, res: res };
      ov('<div style="font-size:11px;line-height:1.6;font-weight:normal;word-break:break-all">修行の 検査<br>' + res.map(function (r) { return escH(JSON.stringify(r)); }).join('<br>') + '</div>');
    }
    else if (a[0] === 'revenge') {
      /* リベンジの 検査(tests/revenge.js が window.__revenge を 読む)。本物の 戦闘で、答えを 決めた 順(o = 正解・x = まちがい・f = にげる)に 進める。
         &debug=revenge:show は 画面写真用(1問目を まちがえ、2問目で「リベンジ成功!」) */
      const out = [], evs = []; let plan = '', asked = [];
      const see = function (id) { new MutationObserver(function () { const t = $(id).textContent; if (t && /^on/.test($(id).className)) evs.push(t); }).observe($(id), { attributes: true, attributeFilter: ['class'] }); };
      see('toast'); see('banner');
      const rnd = Math.random;
      autoAnswer = function (q) { const c = plan[0] || 'o'; plan = plan.slice(1); asked.push({ t: q.type, s: qSig(q) }); return { judge: judgeAny(q, c === 'x' ? wrongInput(q) : correctInput(q)) }; };
      setInterval(function () {
        if (!modal) return;
        const b = Array.from(chEl.querySelectorAll('.ch'));
        if (b.length === 4 && plan[0] === 'f') { plan = plan.slice(1); Math.random = function () { return 0; }; b[3].click(); setTimeout(function () { Math.random = rnd; }, 0); return; }      // かならず にげられる
        if (b.length === 4 && plan[0] === 'F') { plan = plan.slice(1); Math.random = function () { return 0.99; }; b[3].click(); setTimeout(function () { Math.random = rnd; }, 0); return; }   // にげるのに 失敗する
        if (modal.A) modal.A();
      }, a[1] === 'show' ? 700 : 5);
      const totalXp = function () { let t = S.xp; for (let l = 1; l < S.lv; l++) t += rules.needXp(l); return t; };
      const play = async function (name, eid, p, o) {
        o = o || {}; const E = o.E || course.enemies[eid];
        S.job = 'warrior'; S.lv = o.lv || Math.min(E.level + (o.up === undefined ? 1 : o.up), rules.levelCap(course, S.flags) - 3); S.hp = o.hp || maxHp(); S.xp = 0; S.combo = 0; S.dun = null; S.pos = Object.assign({}, course.start); loadMap();
        plan = p; asked = []; evs.length = 0; const x0 = totalXp(), before = JSON.stringify(S.revenge);
        const result = await battle(eid, o.E);
        await wait(0);
        const r = { name: name, eid: eid, result: result, asked: asked, evs: evs.slice(), xp: totalXp() - x0, before: before, revenge: S.revenge, hp: S.hp, mode: mode, left: plan };
        out.push(r); return r;
      };
      busy = true;
      try {
        const foes = Object.keys(course.enemies).filter(function (e) { return !course.enemies[e].boss; }), ty = function (e) { return course.enemies[e].types.map(typeId); };
        const A = foes[0], B = foes.filter(function (e) { return !ty(e).some(function (t) { return ty(A).indexOf(t) >= 0; }) && course.enemies[e].level > 1 && course.enemies[e].level <= 12; }).pop();      // B: A の 型を 出さない ダンジョンの 敵
        const boss = bossIds(course)[0];
        if (a[1] === 'show') { await play('show', a[2] || B, 'xo', { up: 0 }); return; }
        out.push({ A: A, B: B, boss: boss, typesA: ty(A), typesB: ty(B) });
        S.revenge = null; await play('ザコ', B, 'xo');
        S.revenge = null; await play('くりかえし', B, 'xxo', { lv: Math.min(40, course.enemies[B].level + 4) });
        S.revenge = null; await play('ボス', boss, 'xo', { up: 4 });
        S.revenge = null; await play('ボス2回', boss, 'xoxo', { up: 6 });
        S.revenge = null; await play('負ける', A, 'x', { hp: 1 }); await play('負けたあと', B, 'o'); await play('そのあと', B, 'o');
        S.revenge = null; await play('にげる', A, 'xf'); await play('持ちこして まちがえる', B, 'xo', { up: 3 }); await play('もう 出ない', B, 'o');
        S.revenge = null; await play('にげる2', A, 'xf'); await play('持ちこして にげる', B, 'f'); await play('もう 出ない2', B, 'o');
        S.revenge = null; await play('にげるのに 失敗', B, 'xFo', { up: 4 });
        S.revenge = null; await play('にげる3', A, 'xf');
        await play('特訓', '#train', 'xo', { lv: 10, E: { name: '特訓の まと', sprite: '#train', level: 10, hp: SHOP_RULES.trainHp, atk: 1, xp: rules.xpOf({ level: 10, hp: 1 }), training: true, types: [ty(B)[0]] } });
        await play('特訓のあと', B, 'o');
        S.revenge = { t: 'nai', s: 'x' }; await play('なくなった型', B, 'o');
      } catch (e) { out.push({ error: String(e.stack || e) }); }
      busy = false; autoAnswer = null; window.__revenge = { done: true, res: out };
      ov('<div style="font-size:11px;line-height:1.6;font-weight:normal;word-break:break-all">リベンジの 検査<br>' + out.map(function (r) { return escH(JSON.stringify(Object.assign({}, r, { asked: (r.asked || []).map(function (x) { return x.t; }) }))); }).join('<br>') + '</div>');
    }
    else if (a[0] === 'otomo') {
      /* おともの 検査(tests/otomo.js が window.__otomo を 読む)。本物の 戦闘で、答えを 決めた 順(o・x)に 進める。&debug=otomo:dex は 図鑑、&debug=otomo:show:敵ID:順 は 画面写真用 */
      if (a[1] === 'dex') { busy = true; await otomoScreen(); busy = false; return; }
      if (a[1] === 'lines') {                  // 全部の型の ひそひその 文を 出して、横に 切れないか 測る(tests/otomo.js が window.__lines を 読む)
        const bad = []; let n = 0; const nm = OTOMO.list(course).map(function (id) { return course.enemies[id].name; }).sort(function (x, y) { return y.length - x.length; })[0];
        Object.keys(course.types).forEach(function (tid) { for (let sd = 1; sd <= 12; sd++) {
          const q = buildQuestion(course, tid, makeRng(sd * 211 + 3)), w = OTOMO.whisper(q); if (w.kind === 'none') continue; n++;
          showMsg('<div class="mt">' + mathHTML(nm + 'が ひそひそ……\n' + (w.kind === 'line' ? '' : '💡 ') + w.text) + '</div>'); if (msgEl.scrollWidth > msgEl.clientWidth + 1) bad.push(tid + '#' + sd + ' せりふ');
          if (w.kind === 'line') q.whisper = w.text; else q.hintShown = true;
          q.fig = null; showMsg(qHTML(q, '')); const el = msgEl.querySelector('.qh'); if (!el || el.scrollWidth > el.clientWidth + 1) bad.push(tid + '#' + sd + ' 問題の 下');
        } });
        window.__lines = { n: n, bad: bad }; return;
      }
      const out = [], says = []; let plan = '', full = '', rnd = null, seen = [];
      autoAnswer = function (q) { const c = plan[0] || 'o'; plan = plan.slice(1); seen.push({ t: q.type, line: q.whisper || null, hint: !!q.hintShown, shown: q.whisper ? qHTML(q, '').indexOf('class="qh qw"') >= 0 : null }); return { judge: judgeAny(q, c === 'x' ? wrongInput(q) : correctInput(q)) }; };
      let last = '';
      setInterval(function () {
        if (!modal) return;
        const m = msgEl.querySelector('.mt'); if (m && m.textContent !== last) { last = m.textContent; says.push(last); }
        if (modal.A) modal.A();
      }, a[1] === 'show' ? 2000 : 5);
      const play = async function (name, eid, p, o) {
        o = o || {}; const E = o.E || course.enemies[eid];
        S.otomo = OTOMO.clean(null); if (o.mate) OTOMO.add(course, S, o.mate);
        S.job = 'warrior'; S.lv = o.lv || Math.min(E.level + 1, rules.levelCap(course, S.flags) - 3); S.hp = o.hp || maxHp(); S.xp = 0; S.combo = 0; S.items.charm = 0; S.dun = null; S.pos = Object.assign({}, course.start);
        S.revenge = o.revenge || null; loadMap(); plan = full = p; says.length = 0; last = ''; seen = [];
        const real = Math.random; if (o.join !== undefined) { S.otomo.wins[eid] = o.join; if (o.first !== undefined) S.otomo.first = o.first; }
        const pr = battle(eid, o.E); if (o.charm) bt.charm = true;
        const result = await pr; Math.random = real;
        const r = { name: name, eid: eid, mate: o.mate || null, result: result, says: says.slice(), seen: seen, hp: S.hp, max: maxHp(), lv: S.lv, dmg: Math.max(1, Math.round(rules.enemyDamage(E, S.lv))), half: Math.max(1, Math.round(rules.enemyDamage(E, S.lv) * 0.5)), otomo: JSON.parse(JSON.stringify(S.otomo)) };
        out.push(r); return r;
      };
      busy = true;
      try {
        const L = OTOMO.list(course), of = function (k) { return L.filter(function (id) { return course.otomo[id] === k; }); }, boss = bossIds(course)[0], B = L.filter(function (id) { return course.enemies[id].level > 1; })[0];
        if (a[1] === 'show') { await play('show', a[2] || B, a[3] || 'xo', { mate: params.get('otomo') || null, join: 99, first: 9 }); return; }
        const lv = course.enemies[boss].level + 5;
        out.push({ boss: boss, hiso: of('hiso')[0], tate: of('tate')[0], teate: of('teate')[0] });
        await play('ひそひそ', boss, 'xoxo', { mate: of('hiso')[0], lv: lv });
        await play('たて', boss, 'xoxo', { mate: of('tate')[0], lv: lv });
        await play('たてと 札', boss, 'xoxo', { mate: of('tate')[0], lv: lv, charm: true });
        await play('てあて', boss, 'xoxo', { mate: of('teate')[0], lv: lv });
        await play('まんたん', boss, 'ooo', { mate: of('teate')[0], lv: lv });
        await play('持ちこし', boss, 'o', { mate: of('hiso')[0], lv: lv, revenge: { t: typeId(course.enemies[boss].types[0]), s: 'x' } });
        for (const k of ['hiso', 'tate', 'teate']) await play('特訓 ' + k, '#train', 'xoxo', { mate: of(k)[0], lv: 10, E: { name: '特訓の まと', sprite: '#train', level: 10, hp: SHOP_RULES.trainHp, atk: 1, xp: 1, training: true, types: [typeId(course.enemies[boss].types[0])] } });
        await play('仲間になる', L[0], 'o', { join: 99, first: 9 });
        await play('もう 図鑑に いる', L[0], 'o', { mate: L[0] });
        await play('ボスは ならない', boss, 'o', { lv: lv, first: 9, join: 99 });
        /* マップ: 1歩ずつ 歩いて、おともが いつも 主人公の となり(1つ前の マス)に いて、道を ふさがない */
        const walk = { steps: 0, prev: 0, back: 0 }; S.otomo = OTOMO.clean(null); OTOMO.add(course, S, L[0]); S.pos = Object.assign({}, course.start); loadMap(); busy = false;
        const step = async function (d) { const x = P.x, y = P.y; input.dir = d; for (let k = 0; k < 60 && !(P.moving); k++) updateMap(16); input.dir = null; for (let k = 0; k < 60 && P.moving; k++) updateMap(16); if (P.x === x && P.y === y) return false; walk.steps++; if (FO.x === x && FO.y === y) walk.prev++; return true; };
        for (const d of ['left', 'right', 'up', 'down', 'left', 'right', 'down', 'up']) {
          const c = cur.cell(P.x + DV[d][0], P.y + DV[d][1]); if (!c || c.solid || c.event || c.k) continue;
          if (await step(d) && !busy) { const x = FO.x, y = FO.y, bk = { up: 'down', down: 'up', left: 'right', right: 'left' }[d]; if (await step(bk) && P.x === x && P.y === y) walk.back++; }
        }
        busy = true; loadMap(); walk.keep = Math.abs(FO.x - P.x) + Math.abs(FO.y - P.y); out.push({ walk: walk });
        /* ことばで 再開 */
        const pw = pwEncode(course, S), pr = passwordInput(); $('pwi').value = pw; $('okb').click(); const st = await pr;
        out.push({ word: pw.length, cur: st.otomo.cur, dex: Object.keys(st.otomo.dex), want: L[0] });
        /* メニュー → おとも図鑑 → 入れかえ */
        autoAnswer = null; const om = openMenu(), bs = Array.from(chEl.querySelectorAll('.ch')), names = bs.map(function (b) { return b.textContent; });
        out.push({ menu: names }); ovEl.scrollTop = 0; void om;
      } catch (e) { out.push({ error: String(e.stack || e) }); }
      window.__otomo = { done: true, res: out };
      ov('<div style="font-size:11px;line-height:1.6;font-weight:normal;word-break:break-all">おともの 検査<br>' + out.map(function (r) { return escH(JSON.stringify(r)); }).join('<br>') + '</div>');
    }
    else if (a[0] === 'sprites') {
      const list = [];
      JOBS.forEach(function (j) { list.push(heroCanvas(j.id, 0)); list.push(heroCanvas(j.id, 1)); });
      Object.keys(course.enemies).forEach(function (id) { list.push(enemyCanvas(course.enemies[id])); if (course.enemies[id].phase2) list.push(enemyCanvas(course.enemies[id], true)); });
      Object.keys(TILES).forEach(function (n) { list.push(tileCanvas(n, THEMES.cave)); });
      ov('<div style="background:#3a6;padding:4px">' + list.map(function (c) { return '<canvas width="' + c.width * 3 + '" height="' + c.height * 3 + '" style="margin:2px;image-rendering:pixelated"></canvas>'; }).join('') + '</div>');
      Array.from(ovEl.querySelectorAll('canvas')).forEach(function (c, i) { drawTo(c, list[i]); });
    } else if (a[0] === 'battle') {
      /* tests/unrat.js が 見る 今の ようす(入れ直しで 何も 変わらないことを 調べる) */
      window.__battle = function () { return JSON.stringify({ hp: S.hp, lv: S.lv, xp: S.xp, gold: S.gold, combo: S.combo, stats: S.stats, review: S.review, revenge: S.revenge, items: S.items, foe: bt && bt.hp, turn: bt && bt.turn, rights: bt && bt.rights, hints: bt && bt.hints, retry: bt && !!bt.retry }); };
      busy = true; await battle(a[1]); busy = false; }
    else if (a[0] === 'ask' || a[0] === 'explain') {
      const eid = Object.keys(course.enemies).find(function (id) { const x = course.enemies[id]; return x.types.concat(x.phase2 ? x.phase2.types : []).some(function (r) { return typeId(r) === a[1]; }); });
      const E = course.enemies[eid];
      bt = { E: E, name: E.name, hp: 10, max: 10, hints: 1, turn: 1, phase: 1, spr: enemyCanvas(E), blink: 0, bg: THEMES.cave.bg, rat: params.has('rat') ? params.get('rat') === '1' : !!E.boss };      // &rat=1|0: 有理化が いる 所・いらない 所の 見え方
      mode = 'battle'; setStage('battle'); enameUpdate();
      const op = params.get('opt');                       // &opt=paper・&opt=boss など: 敵の 型の opt つきの 問題({ type: …, opt: { paper: 1 } })
      let q = buildQuestion(course, op ? { type: a[1], opt: { [op]: 1 } } : a[1], makeRng(parseInt(a[2] || '1', 10)));
      if (params.get('figchoice') === '1' && q.plot) q = asFigChoice(q, makeRng(7)) || q;
      q.hintShown = true;
      if (a[0] === 'ask') { askAnswer(q, bt, q.answers); if (q.input !== 'form' && params.get('fill') !== '0') modal.dev.fill(); if (params.get('zoom') === '1' && msgEl.querySelector('.qfig')) msgEl.querySelector('.qfig').click(); if (params.get('card') === '1') openCard(q.type); }
      else { showExplain(q, { mistake: params.get('mk') === '0' ? null : q.mistakes[0], rat: bt.rat }); if (params.get('card') === '1') openCard(q.type); }      // 解説: 1つ目の 誤答の ひとことを 出す(&mk=0 で 出さない)。&card=1 で 公式カードを 開いた状態
    } else if (a[0] === 'fit') {
      /* 入力画面の 置き場所の検査: 全部の型(図・選ぶ・並べ替え・不等式・かく図・表・空欄)を 出して(ヒントも 表示)、答えの部分と キーが 画面の中に あるかを 測る。
         結果は 画面と window.__fit に 出す(tests/layout.js が 読む)。&debug=fit:型ID で 1つの型だけ、&n= で 種の数 */
      const res = [], refs = allRefs(course).filter(function (r) { return !a[1] || typeId(r) === a[1]; }), ids = a[1] ? [a[1]] : Object.keys(course.types), seeds = parseInt(params.get('n') || '3', 10);
      busy = true;
      for (const rf of refs) {                                // opt つきの 型(ボス・計算用紙の 問題)も 測る
        const tid = typeId(rf);
        const eid = Object.keys(course.enemies).find(function (id) { return course.enemies[id].types.concat(course.enemies[id].phase2 ? course.enemies[id].phase2.types : []).some(function (r) { return typeId(r) === tid; }); });
        const E = course.enemies[eid] || course.enemies[Object.keys(course.enemies)[0]];
        for (let sd = 1; sd <= seeds; sd++) {
          const list = [];
          try {
            const q = buildQuestion(course, rf, makeRng(sd * 131 + 7)); list.push(q);
            if (q.plot) { const q2 = asFigChoice(buildQuestion(course, rf, makeRng(sd * 131 + 7)), makeRng(sd)); if (q2) { q2.figChoice = true; list.push(q2); } }
          } catch (e) { res.push({ type: HEAVY.key(rf), seed: sd, input: '?', bad: ['問題が 作れない: ' + e.message], m: {} }); continue; }
          for (const q of list) {
            bt ={ E: E, name: E.name, hp: 10, max: 10, hints: 1, turn: 1, phase: 1, spr: enemyCanvas(E), blink: 0, bg: THEMES.cave.bg };
            mode = 'battle'; setStage('battle'); enameUpdate();
            q.hintShown = true;
            const pr = askAnswer(q, bt, q.answers); if (q.input !== 'form') modal.dev.fill();
            await wait(0);
            const r = M.layoutCheck(document);
            res.push({ type: HEAVY.key(rf), seed: sd, input: (q.input || 'form') + (q.figChoice ? '(図の4択)' : '') + (q.fig ? '+図' : ''), bad: r.bad, m: r.m });
            modal.key({ key: 'Escape' }); await pr;
          }
        }
      }
      res.push.apply(res, await checkCards(ids));             // 公式カード(KaTeX)も 同じ画面の大きさで 測る
      const ng = res.filter(function (r) { return r.bad.length; });
      window.__fit = { done: true, w: innerWidth, h: innerHeight, res: res };
      ov('<div style="font-size:11px;line-height:1.5;font-weight:normal;word-break:break-all">画面 ' + innerWidth + '×' + innerHeight + ' / 調べた問題 ' + res.length + ' / 問題あり ' + ng.length + '<br>' +
        res.map(function (r) { return escH(r.type + '#' + r.seed + ' ' + r.input + (r.input === 'card' ? ' カードの高さ' + r.m.card + 'px' : ' 問題文' + r.m.top + 'px 答え' + r.m.ans + 'px 図' + r.m.fig + 'px') + (r.m.scroll ? ' (問題文スクロール)' : '') + (r.bad.length ? ' ✗ ' + r.bad.join(' / ') : ' ✓')); }).join('<br>') + '</div>');
    } else if (a[0] === 'dun') {
      S.dun = { id: a[1], floor: parseInt(a[2] || '0', 10), seed: 12345, opened: {}, ret: course.start, x: 0, y: 0 };
      S.dun.met = { [S.dun.floor]: parseInt(params.get('met') || '0', 10) };          // &met= で この階で もう 出会った 敵の数
      cur = dungeonMap(); setPos(cur.floor.start.x, cur.floor.start.y); placeFollower(true); foesShow();
    } else if (a[0] === 'world') {            // はじめのマップの出口の先(外の世界)へ
      const lg = Object.assign({}, M.BASE_LEGEND, course.legend || {}, course.maps[course.start.map].legend || {});
      const ex = Object.keys(lg).map(function (k) { return lg[k].event; }).filter(function (e) { return e && e.type === 'map'; })[0];
      if (ex) { S.pos = { map: ex.map, x: ex.x, y: ex.y }; loadMap(); }
    }
    else if (a[0] === 'status') { S.flags['boss:' + bossIds(course)[0]] = 1; S.titles = [course.titles.special[0].id]; S.title = S.titles[0]; statusScreen(); }
    else if (a[0] === 'create') createScreen({}, false);
    else if (a[0] === 'auto') {
      /* 自動プレイで 戦闘の流れを ひととおり動かし、結果を画面に出す(動作確認用) */
      const log = []; let wrongMode = 0;
      window.addEventListener('error', function (e) { log.push('ERROR ' + e.message); });
      window.addEventListener('unhandledrejection', function (e) { log.push('REJECT ' + (e.reason && e.reason.stack || e.reason)); });
      autoAnswer = function (q) {
        const wrong = wrongMode === 1 || (wrongMode === 2 && Math.random() < 0.5);
        return { judge: judgeAny(q, wrong ? wrongInput(q) : correctInput(q)) };
      };
      setInterval(function () { if (modal && modal.A) modal.A(); }, 5);
      /* どのコースでも動くように、行き先・敵・ダンジョンは コースのデータから 探す */
      const bosses = bossIds(course), firstDun = Object.keys(course.dungeons).filter(function (d) { return !course.dungeons[d].need; })[0];
      try {
        /* 画面の更新回数で待つ(ヘッドレスでは 時間の進み方が ちがうため) */
        const frames = function (n, until) { return new Promise(function (res) { (function f() { updateMap(16); if (--n <= 0 || (until && until())) res(n); else setTimeout(f, 1); })(); }); };
        const idle = function () { return !route && !P.moving && !busy; };
        let far = null, npc = null, wall = null, fd = -1;
        const dist = {}, queue = [[P.x, P.y]]; dist[P.x + ',' + P.y] = 0;
        for (let k = 0; k < queue.length; k++) {
          const x = queue[k][0], y = queue[k][1], d0 = dist[x + ',' + y], c0 = cur.cell(x, y);
          if (d0 > fd && !c0.event) { fd = d0; far = { x: x, y: y }; }
          if (k > 0 && c0.event) continue;
          [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (dv) {
            const nx = x + dv[0], ny = y + dv[1], c = cur.cell(nx, ny); if (!c) return;
            if (c.solid) { if (c.event && c.event.type === 'talk') npc = npc || { x: nx, y: ny }; else if (!c.event) wall = wall || { x: nx, y: ny }; return; }
            if (dist[nx + ',' + ny] === undefined) { dist[nx + ',' + ny] = d0 + 1; queue.push([nx, ny]); }
          });
        }
        let moved = 0; const from = P.x + ',' + P.y;
        tapTile(far.x, far.y); const mark = JSON.stringify(route && route.mark), steps = route.path.length;
        await frames(4000, function () { moved++; return idle(); });
        log.push('タップ移動 (' + from + ')→(' + far.x + ',' + far.y + '): ' + steps + '歩 印=' + mark + ' → 着いた位置 ' + P.x + ',' + P.y + ' / 1歩あたり ' + Math.round(moved * 16 / steps) + 'ms(設定 ' + MOVE_MS + ')');
        if (npc) {
          tapTile(course.start.x, course.start.y); await frames(40); const mid = P.x + ',' + P.y; tapTile(npc.x, npc.y);
          await frames(8000, function () { return idle() && Math.abs(P.x - npc.x) + Math.abs(P.y - npc.y) === 1; });
          log.push('途中(' + mid + ')で行き先変更 → 町の人(' + npc.x + ',' + npc.y + ')をタップ: 位置 ' + P.x + ',' + P.y + ' 向き=' + P.dir + ' となり=' + (Math.abs(P.x - npc.x) + Math.abs(P.y - npc.y) === 1));
        }
        if (wall) { tapTile(wall.x, wall.y); await frames(6000, idle); log.push('通れないマス(' + wall.x + ',' + wall.y + ')をタップ → いちばん近いマスへ: ' + P.x + ',' + P.y + ' 通れる=' + !cur.cell(P.x, P.y).solid); }
        S.pos = Object.assign({}, course.start); loadMap();
      } catch (e) { log.push('EXCEPTION ' + (e.stack || e)); }
      busy = true;
      try {
        for (const bid of bosses) {
          const B = course.enemies[bid];
          S.lv = B.level + 2; S.hp = maxHp(); wrongMode = 0;
          log.push('ボス ' + bid + ' Lv' + S.lv + ' 全問正解 → ' + await battle(bid) + ' / Lv' + S.lv + ' flag=' + S.flags['boss:' + bid] + (B.phase2 ? '(変身あり)' : '') + ' 上限Lv=' + rules.levelCap(course, S.flags));
        }
        log.push('称号=' + S.titles.join(',') + ' 最大コンボ=' + S.stats.maxCombo);
        wrongMode = 1; S.lv = Math.max(1, course.enemies[bosses[0]].level - 3); S.hp = maxHp(); S.gold = 100;
        if (firstDun) S.dun = { id: firstDun, floor: 0, seed: 5, opened: {}, ret: course.start, x: 3, y: 3 };
        log.push('ボス ' + bosses[0] + ' Lv' + S.lv + ' 全問不正解 → ' + await battle(bosses[0]) + ' / gold=' + S.gold + ' hp=' + S.hp + ' dun=' + S.dun + ' pos=' + JSON.stringify(S.pos) + ' mistakes=' + JSON.stringify(S.stats.mistakes));
        wrongMode = 2; const zr = [];
        for (const e of Object.keys(course.enemies)) { if (course.enemies[e].boss) continue; S.lv = course.enemies[e].level + 2; S.hp = maxHp(); zr.push(e + ':' + await battle(e)); }
        log.push('ザコ ' + zr.length + ' 体(正解と不正解を まぜる)→ ' + zr.join(' '));
        /* まちがえた 次の問題は 同じ型で 数字を 変えて もう一度 */
        const multi = Object.keys(course.enemies).filter(function (e) { const E2 = course.enemies[e]; return !E2.boss && E2.types.length > 1; })[0];
        if (multi) {
          const asked = [], a0 = autoAnswer; let nth = 0;
          autoAnswer = function (q) { asked.push({ t: q.type, s: qSig(q) }); return { judge: judgeAny(q, nth++ === 0 ? wrongInput(q) : correctInput(q)) }; };
          S.lv = course.enemies[multi].level + 2; S.hp = maxHp(); S.revenge = null; await battle(multi); autoAnswer = a0;
          log.push('まちがえた 次の問題(' + multi + ')→ 同じ型=' + (asked.length > 1 && asked[0].t === asked[1].t) + ' 数字が ちがう=' + (asked.length > 1 && asked[0].s !== asked[1].s) + '(' + asked.map(function (x) { return x.t; }).join(' → ') + ')');
        }
        /* 本物の入力画面で、全部の型の正解を 入力して 決定する(入力画面が止まらないかの確認) */
        const auto0 = autoAnswer; autoAnswer = null; let uiOk = 0; const uiNg = [], byKind = {};
        for (const rf of allRefs(course)) {
          const tid = HEAVY.key(rf);
          for (let sd = 1; sd <= 12; sd++) {
            try {
              const q = buildQuestion(course, rf, makeRng(sd * 977 + 5)), pr = askAnswer(q, { hints: 1 });
              const ci = correctInput(q);
              const clickAt = function (fx, fy) {            // かく図の上を 実際に クリック(図の座標 → 画面の位置)
                const sv = msgEl.querySelector('.draw svg'), r = sv.getBoundingClientRect(), vb = sv.viewBox.baseVal;
                sv.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + fx / vb.width * r.width, clientY: r.top + fy / vb.height * r.height }));
              };
              if (q.plot && q.plot.type === 'boxplot') ci.forEach(function (v, i) { msgEl.querySelectorAll('.bf')[i].click(); clickAt(boxX(q.plot, v), 40); });
              else if (q.plot && q.plot.type === 'hist') ci.forEach(function (v, i) { const ps = histPos(q.plot, i, v); clickAt(ps[0], ps[1]); });
              else if (q.plot) ci.forEach(function (pt) { const ps = scPos(q.plot, pt[0], pt[1]); clickAt(ps[0], ps[1]); });
              else if (q.input === 'choice') ci.forEach(function (i) { msgEl.querySelectorAll('.opt')[i].click(); });                        // 画面の選択肢を 実際に クリック
              else if (q.input === 'order') ci.forEach(function (i) { msgEl.querySelectorAll('.opt')[q.orderShow.indexOf(i)].click(); });
              else {
                if (q.input === 'ineq') { msgEl.querySelector('.shape[data-s="' + ci.kind + '"]').click(); if (ci.eq) modal.key({ key: 'e' }); }
                (q.input === 'ineq' ? ci.raws : ci).forEach(function (raw, bi) {
                  if (bi) modal.key({ key: 'Tab' });
                  Array.from(raw).forEach(function (chr) { if (chr !== '(' && chr !== ')') modal.key({ key: chr === '√' ? 'r' : chr === 'π' ? 'p' : chr }); });
                });
              }
              modal.key({ key: 'h' }); modal.key({ key: 'Enter' });
              const r = await Promise.race([pr, wait(200).then(function () { return null; })]);
              if (r && r.judge.result === 'correct') { uiOk++; byKind[q.input] = (byKind[q.input] || 0) + 1; } else { uiNg.push(tid + '#' + sd); if (modal && modal.key) modal.key({ key: 'Escape' }); }
            } catch (e) { uiNg.push(tid + '#' + sd + '(' + e.message + ')'); recover(false); mode = 'map'; }
          }
        }
        /* 図をかく問題を「図を選ぶ4択」にしたときも、画面で 正解を えらべるか */
        let fcOk = 0, fcNg = 0;
        for (const tid of Object.keys(course.types)) {
          for (let sd = 1; sd <= 6; sd++) {
            const q0 = buildQuestion(course, tid, makeRng(sd * 31 + 2)); if (!q0.plot) break;
            const q2 = asFigChoice(q0, makeRng(sd)); if (!q2 || checkQuestion(q2)) { fcNg++; continue; }
            const pr = askAnswer(q2, { hints: 1 }); msgEl.querySelectorAll('.opt')[correctInput(q2)[0]].click(); modal.key({ key: 'Enter' });
            const r = await Promise.race([pr, wait(200).then(function () { return null; })]);
            if (r && r.judge.result === 'correct') fcOk++; else { fcNg++; if (modal && modal.key) modal.key({ key: 'Escape' }); }
          }
        }
        if (fcOk + fcNg) log.push('図をかく問題 → 図を選ぶ4択: 正解 ' + fcOk + ' 問 / 失敗 ' + fcNg);
        /* 図の拡大: 図をタップ → 大きく表示 → もう一度タップで もどる */
        const figType = Object.keys(course.types).filter(function (t) { return buildQuestion(course, t, makeRng(3)).fig; })[0];
        if (figType) {
          const pr = askAnswer(buildQuestion(course, figType, makeRng(3)), { hints: 1 });
          msgEl.querySelector('.qfig').click(); const opened = zoomEl.className === 'on' && !!zoomEl.querySelector('svg');
          zoomEl.click(); const closed = zoomEl.className === '' && !zoomEl.querySelector('svg'), still = !!msgEl.querySelector('.qfig svg') && !!modal;
          modal.key({ key: 'Escape' }); await pr;
          log.push('図の拡大(' + figType + '): タップで 開く=' + opened + ' もう一度タップで とじる=' + closed + ' 入力画面は そのまま=' + still);
        }
        /* 解説の「ポイント」欄と 1.5秒(自動プレイの 戦闘の外なので 本物と 同じ 待ち時間) */
        const exType = Object.keys(course.types)[0], qx = buildQuestion(course, exType, makeRng(5)), t0 = Date.now();
        const pex = showExplain(qx, { mistake: qx.mistakes[0] });
        const point = !!msgEl.querySelector('.expt .eph'), early = (modal.A(), !!modal);          // すぐ タップしても 閉じない
        await pex;
        log.push('解説(' + exType + '): ポイント欄=' + point + ' すぐの タップでは 閉じない=' + early + ' 閉じるまで ' + (Date.now() - t0) + 'ms(' + EXPLAIN_MIN_MS + 'ms 以上)');
        /* 公式カード: 入力画面の 📖 キー → 開く → タップで とじる。解説の ボタンからも 開く */
        const cardType = Object.keys(course.types).filter(function (t) { return CARDS[t]; })[0];
        if (cardType) {
          for (let i = 0; i < 100 && !katexLib(); i++) await wait(100);
          const pr = askAnswer(buildQuestion(course, cardType, makeRng(4)), { hints: 1 });
          const hasKey = !!keysEl.querySelector('[data-k="card"]'); modal.key({ key: 'c' });
          const opened = cardEl.className === 'on' && cardEl.querySelectorAll('.cd').length > 0;
          const tex = !!cardEl.querySelector('.katex') && !cardEl.querySelector('.katex-error'); cardEl.click();
          const closed = cardEl.className === '', still = !!modal && !!msgEl.querySelector('.qans');
          modal.key({ key: 'Escape' }); await pr;
          const qc = buildQuestion(course, cardType, makeRng(6)), pc = showExplain(qc, { mistake: qc.mistakes[0] });
          const btn = msgEl.querySelector('.cardbtn'); if (btn) btn.click();
          const opened2 = cardEl.className === 'on'; modal.A(); const kept = !!modal; cardEl.click(); await pc;
          log.push('公式カード(' + cardType + ' → ' + CARDS[cardType].join(',') + '): 📖キー=' + hasKey + ' 開く=' + opened + ' KaTeX=' + tex + ' タップで とじる=' + closed + ' 入力画面は そのまま=' + still +
            ' / 解説の ボタンで 開く=' + opened2 + ' カードの 上の タップで 解説は 閉じない=' + kept);
          const noCard = Object.keys(course.types).filter(function (t) { return !CARDS[t]; });
          log.push('公式カードの ない型 ' + noCard.length + ' 個' + (noCard.length ? '(' + noCard.join(',') + ')' : ''));
        } else log.push('公式カード: このコースには まだ ない');
        /* 公式の巻物: カードの ある 巻物は カード(上に 📜 巻物の名前)、とじると もどる。ない 巻物・plain は 巻物の 文 */
        if ((course.scrolls || []).length) {
          for (let i = 0; i < 100 && !katexLib(); i++) await wait(100);
          const sr = [];
          for (const s of course.scrolls) {
            let done = false; const pr = readScroll(s).then(function () { done = true; });
            const asCard = cardEl.className === 'on', lab = asCard && cardEl.querySelector('.csl') && cardEl.querySelector('.csl').textContent.indexOf(s.name) >= 0;
            const nm = asCard && cardEl.querySelector('.cd h3') ? cardEl.querySelector('.cd h3').textContent : '';
            const tx = asCard && !!cardEl.querySelector('.katex') && !cardEl.querySelector('.katex-error');
            if (asCard) cardEl.click(); else { const b = $('clb'); if (b) ovEl.onclick({ target: b }); }
            await pr;
            sr.push(s.id + (asCard ? '→カード「' + nm.replace('📖 ', '') + '」 見出し=' + lab + ' KaTeX=' + tx : '→巻物の文') + ' とじる=' + done);
          }
          const s0 = course.scrolls[0], pp = readScroll(s0, true), plainOk = ovEl.className === 'on' && !!ovEl.querySelector('.crt .sl') && cardEl.className !== 'on';
          ovEl.onclick({ target: $('clb') }); await pp;
          log.push('公式の巻物: ' + sr.join(' / ') + ' / KaTeX なしでは 巻物の文=' + plainOk);
        }
        autoAnswer = auto0;
        log.push('入力画面で 全型の正解を 入力 → 正解 ' + uiOk + ' 問 ' + JSON.stringify(byKind) + ' / 失敗 ' + (uiNg.length ? uiNg.join(', ') : 'なし'));
        S.dun = { id: 'nai', floor: 9, seed: 1, opened: null, x: -5, y: 99 }; loadMap(); log.push('こわれた再開データ(ない ダンジョン)→ dun=' + S.dun + ' map=' + S.pos.map);
        if (firstDun) {
          const nf = course.dungeons[firstDun].floors.length;
          S.dun = { id: firstDun, floor: 0, seed: 77, opened: {}, x: 0, y: 0, ret: course.start }; loadMap(); log.push('こわれた再開データ(壁の中)→ 階段へ ' + P.x + ',' + P.y + ' = ' + JSON.stringify(cur.floor.start)); S.dun = null; loadMap();
          wrongMode = 0; await enterDungeon(firstDun, course.start); log.push(firstDun + ' に入る → floor=' + (S.dun && S.dun.floor) + ' 位置=' + P.x + ',' + P.y);
          for (let fl = 1; fl <= nf; fl++) await gotoFloor(fl, 'start');
          log.push('ボス部屋 isBoss=' + cur.isBoss + ' 奥のマス=' + (cur.cell(6, 1).k || 'かべ'));
          await openChest();
        }
        /* にがて特訓: まちがえた型で「特訓の まと」と戦う。反撃なし・ゴールドなし */
        S.stats.types = {}; Object.keys(course.types).slice(0, 3).forEach(function (t) { S.stats.types[t] = [0, 2]; });
        const wt = weakTypes(), g0 = S.gold, h0 = S.hp, x0 = S.xp + S.lv * 1000;
        wrongMode = 2; const tr = await battle('#train', { name: '特訓の まと', sprite: '#train', level: S.lv, hp: SHOP_RULES.trainHp, atk: 1, xp: rules.xpOf({ level: S.lv, hp: 1 }), training: true, types: wt });
        log.push('にがて特訓(' + wt.join(',') + ')正解と不正解を まぜる → ' + tr + ' / ゴールド ' + g0 + '→' + S.gold + '(変わらない=' + (g0 === S.gold) + ') HP ' + h0 + '→' + S.hp + '(へらない=' + (S.hp >= h0) + ') 経験値ふえた=' + (S.xp + S.lv * 1000 > x0 || S.lv >= rules.levelCap(course, S.flags)));
        S.scrolls = {}; (course.scrolls || []).forEach(function (s, i) { if (i % 2 === 0) S.scrolls[s.id] = 1; }); S.color = 3; S.items.book = 2; S.items.charm = 1;
        const pw2 = pwEncode(course, S), o2 = pwDecode(course, pw2);
        log.push('記録のことば(巻物・服の色・道具つき)' + pw2.length + '文字 → 巻物 ' + (o2 && o2.scrolls.join(',')) + ' 服の色 ' + (o2 && o2.color) + ' 書 ' + (o2 && o2.book) + ' 札 ' + (o2 && o2.charm));
        await inn(); await church(); log.push('宿屋・教会 OK hp=' + S.hp);
        const st = pwDecode(course, pwEncode(course, S)); log.push('記録のことば → ' + (st && st.name + ' Lv' + st.lv));
        log.push('review=' + S.review.join(',') + ' / 完了');
      } catch (e) { log.push('EXCEPTION ' + (e.stack || e)); }
      ov('<div style="font-size:11px;line-height:1.5;font-weight:normal;word-break:break-all">' + log.map(escH).join('<br>') + '</div>');
    }
    else if (a[0] === 'say') say('ソラは レベル6に 上がった!\nsin 75° = {√6 + √2/4}、2^{-3} = {1/8}、[3]√{27} = 3');
  }
  /* ほかのゲーム(育成ゲーム pet.js)に、入力画面・解説・音だけを 貸し出す。host を わたしたときは RPG を 始めない(セーブも さわらない)。 */
  if (host) {
    return {
      ask: askAnswer, explain: showExplain, clear: function () { modal = null; showMsg(''); zoomClose(); closeCard(); }, card: openCard, cardOpen: function () { return cardEl.className === 'on'; },
      cardIds: function (t) { return CARDS[t] ? CARDS[t].slice() : null; }, checkCards: checkCards,
      sfx: sfx, setSound: setSound, soundOn: function () { return soundOn; },
      tone: function (freq, delay, dur, type, vol) { if (!soundOn) return; ensureAudio(); if (AC) tone(freq, AC.currentTime + 0.01 + delay, dur, type || 'sine', vol || 0.05); },
      dev: function () { return modal && modal.dev; }, key: function (k) { if (modal && modal.key) modal.key({ key: k }); }, tap: function () { if (modal && modal.A) modal.A(); }
    };
  }
  requestAnimationFrame(frame);
  (DEV ? debugMain() : main()).catch(function (e) { console.error(e); });
};

/* 入力画面の 置き場所の検査(開発用 &debug=fit と tests/layout.js が 使う。RPG と 育成ゲームの どちらの画面でも 測れる)。
   答えの部分(.qans)と キーが 画面の中に 入りきっているか、問題文の部分が 残っているかを 調べる。bad が 空なら 合格 */
M.layoutCheck = function (doc) {
  doc = doc || document;
  const win = doc.defaultView, vh = win.innerHeight, vw = win.innerWidth, bad = [], E = 1;
  const msg = doc.getElementById('msg'), keys = doc.getElementById('keys'), qt = msg && msg.querySelector('.qtop'), qa = msg && msg.querySelector('.qans');
  if (!msg || !keys || !qt || !qa) return { bad: ['入力画面が ない'], m: {} };
  const R = function (el) { return el.getBoundingClientRect(); };
  const mr = R(msg), ar = R(qa), kr = R(keys), tr = R(qt), px = function (v) { return Math.round(v); };
  if (!keys.classList.contains('on') || kr.height <= 0) bad.push('キーが 出ていない');
  else if (kr.top < -E || kr.bottom > vh + E) bad.push('キーが 画面の外(' + px(kr.top) + '〜' + px(kr.bottom) + 'px / 画面の高さ ' + vh + ')');
  if (ar.top < mr.top - E || ar.bottom > mr.bottom + E || ar.bottom > vh + E) bad.push('答えの部分が 枠の外(' + px(ar.top) + '〜' + px(ar.bottom) + 'px)');
  if (qa.classList.contains('scroll') || qa.scrollHeight > qa.clientHeight + 2) bad.push('答えの部分が 入りきらない(高さ ' + qa.scrollHeight + 'px に 対して ' + qa.clientHeight + 'px)');
  if (kr.height > 0 && ar.bottom > kr.top + E) bad.push('答えの部分と キーが 重なる');
  ['.qf', '.opts', '.shapes', '.seq', '.draw', '.bfields', '.qtbl'].forEach(function (sel) {
    Array.from(qa.querySelectorAll(sel)).forEach(function (el) { const r = R(el); if (r.top < ar.top - E || r.bottom > ar.bottom + E) bad.push(sel + ' が 見えない'); });
  });
  if (tr.height < 40) bad.push('問題文の部分が せまい(' + px(tr.height) + 'px)');
  if (msg.scrollHeight > msg.clientHeight + 2) bad.push('枠ぜんたいが スクロールしている');
  if (doc.documentElement.scrollWidth > vw + E) bad.push('横に はみ出す');
  const fig = qt.querySelector('.qfig svg');
  return { bad: bad, m: { top: px(tr.height), ans: px(ar.height), fig: fig ? px(R(fig).height) : 0, scroll: qt.scrollHeight > qt.clientHeight + 1 } };
};

if (typeof module !== 'undefined' && module.exports) module.exports = M;
root.MathRPG = M;
})(typeof globalThis !== 'undefined' ? globalThis : this);
