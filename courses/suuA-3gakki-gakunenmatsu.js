/* ============================================================
 * コース: 数学A 学年末(第3章1 整数の性質:約数・最大公約数・最小公倍数・互除法・互いに素・1次不定方程式)
 * 書き方の説明は docs/course-format.md。型の一覧は先生の承認ずみ(2026-11-30)。
 * 学年末考査は 昨年度と同じ型で 数値だけ変わる見込み。昨年度の数値そのもの(NG_PAIRS ほか)は 出さない。
 * 数は 答えから逆算して作る(最大公約数 g を決めて a = g·m、b = g·n、m と n は 互いに素)。
 * 1次不定方程式の 特殊解・一般解は、どの整数解・どの k の取り方で 答えても 正解(accept で 代入して確かめる)。
 * 正解の表示は x = bk + x₀、y = −ak + y₀(x₀ は 最も小さい自然数、または 問題文で与えた解)。
 * ============================================================ */
(function () {
'use strict';
const M = (typeof MathRPG !== 'undefined') ? MathRPG : require('../engine.js');
const U = M.util;
const TX = String.raw;          // 公式カードの 文面(KaTeX の 書き方。\ を そのまま 書ける)

/* ---------- 小さな道具 ---------- */
function pickUntil(make, ok, fallback) { for (let i = 0; i < 200; i++) { const v = make(); if (ok(v)) return v; } return fallback; }
function N(x) { return String(x); }
function m1(v, tag, msg) { return { answers: [N(v)], tag: tag, msg: msg }; }
function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { const t = a % b; a = b; b = t; } return a; }
/* 検算用: 引き算だけで 最大公約数を求める(gcd とは 別の計算) */
function gcdSub(a, b) { a = Math.abs(a); b = Math.abs(b); if (!a) return b; if (!b) return a; while (a !== b) { if (a > b) a -= b; else b -= a; } return a; }
function divisors(n) { const d = []; for (let k = 1; k <= n; k++) if (n % k === 0) d.push(k); return d; }
/* 検算用: かけて n になる組から 約数を集める */
function divByPairs(n) { const s = []; for (let k = 1; k * k <= n; k++) if (n % k === 0) { s.push(k); if (k * k !== n) s.push(n / k); } return s.sort(function (x, y) { return x - y; }); }
function pairsOf(n) { const o = []; for (let k = 1; k * k <= n; k++) if (n % k === 0) o.push(k + ' × ' + (n / k)); return o; }
function factor(n) { const f = []; for (let p = 2; n > 1 && p <= n; p++) { let e = 0; while (n % p === 0) { n /= p; e++; } if (e) f.push([p, e]); } return f; }
function supE(e) { return e > 9 ? '^{' + e + '}' : '^' + e; }
function facMk(n) { return factor(n).map(function (f) { return f[1] > 1 ? f[0] + supE(f[1]) : N(f[0]); }).join(' × '); }
function facFlat(n) { return factor(n).map(function (f) { return Array(f[1]).fill(f[0]).join(' × '); }).join(' × '); }
function isPrime(p) { if (p < 2) return false; for (let d = 2; d * d <= p; d++) if (p % d === 0) return false; return true; }
function steps(a, b) { const s = []; while (b) { s.push([a, b, Math.floor(a / b), a % b]); const t = a % b; a = b; b = t; } return s; }
function eqMk(s) { return s[0] + ' = ' + s[1] + ' × ' + s[2] + ' + ' + s[3]; }
/* 互除法を 逆にたどった結果 a·x + b·y = gcd */
function egcd(a, b) { if (b === 0) return [1, 0]; const r = egcd(b, a % b); return [r[1], r[0] - Math.floor(a / b) * r[1]]; }
function sgn(v) { return v < 0 ? '-' : '+'; }
function par(v) { return v < 0 ? '(' + v + ')' : N(v); }
function lin(v, c) { return c === 0 ? v : v + (c > 0 ? ' - ' + c : ' + ' + (-c)); }   // x - 3、y + 1(v − c の形)
function eqStr(a, s, b, c) { return a + 'x ' + (s > 0 ? '+' : '-') + ' ' + b + 'y = ' + c; }
function isInt(v) { return typeof v === 'number' && isFinite(v) && Math.abs(v - Math.round(v)) < 1e-9; }
function sgOf(r) { return r === '+' ? 1 : r === '-' ? -1 : 0; }
/* 昨年度の考査の数(組)。この組は 出さない */
const NG_PAIRS = ['24,40', '48,180', '68,187', '12,30', '299,368', '795,1219', '8,9', '5,30', '18,19', '119,572', '5,2', '7,2', '37,32', '49,34'];
/* 表は どちらの 順に 書いても よい(大きい順の 組が 見つからず、出ていた。2026-12-25 に 直した) */
const NG_SET = {};
NG_PAIRS.forEach(function (k) { const p = k.split(',').map(Number); NG_SET[Math.min(p[0], p[1]) + ',' + Math.max(p[0], p[1])] = 1; });
function ngPair(a, b) { return !!NG_SET[Math.min(a, b) + ',' + Math.max(a, b)]; }
/* 昨年度の 組を 互除法で 解いた ときの 途中の 割り算(割られる数,割る数)。1つの 式だけを 見せる 型で 出さない */
const NG_STEPS = {};
NG_PAIRS.forEach(function (k) { const p = k.split(',').map(Number); steps(Math.max(p[0], p[1]), Math.min(p[0], p[1])).forEach(function (s) { NG_STEPS[s[0] + ',' + s[1]] = 1; }); });
function ngStep(a, b) { return !!NG_STEPS[a + ',' + b]; }
/* 重さの 分け方(2026-12-25 先生の承認ずみ。約数の森・互除法の洞窟の 6つの型、互いに素の塔の 3つの型、不定方程式の神殿の fx-three・fx-general・fx-euclid): opt なし = 1手 / boss = ボス用の 2〜3手 / paper = 計算用紙の 問題(不定方程式の神殿と 魔王の城) */
function paper(opt) { return !!(opt && opt.paper); }
function boss(opt) { return !!(opt && opt.boss); }
/* 互いに素な m, n(lo〜hi、m ≠ n) */
function coprimePair(R, lo, hi) { return pickUntil(function () { return [R.int(lo, hi), R.int(lo, hi)]; }, function (v) { return v[0] !== v[1] && gcd(v[0], v[1]) === 1; }, [lo + 1 === hi ? lo : lo, lo + 1]); }
/* x が最も小さい自然数の 整数解(ax + s·by = c)。c は 1 など */
function smallSol(a, b, s, c) { for (let x = 1; x <= b + 1; x++) if ((c - a * x) % b === 0) return [x, (c - a * x) / (s * b)]; return [0, 0]; }
/* 選ぶ問題の選択肢(1つ目のグループが正解) */
function chOk(text) { return { text: text, ok: true }; }
function chNg(text, tag, msg) { return { text: text, tag: tag, msg: msg }; }
/* accept で 正解になってしまう誤答は 取りのぞく(k の取り方を変えると 正解と同じになる 誤答を 作らない) */
function dropAccepted(acc, list) {
  return list.filter(function (m) { const nums = m.answers.map(function (s) { const v = U.parseValue(s); return v ? v.num : NaN; }); let ok = false; try { ok = acc(nums, m.answers) === true; } catch (e) { ok = false; } return !ok; });
}
/* 素因数分解の 答えの形: 指数が 2以上の素数は p^{□}(指数を答える)、指数 1 の素数は □(素数を答える。順不同) */
function facForm(n) {
  const f = factor(n), parts = [], answers = [], ones = [];
  f.forEach(function (x) { if (x[1] > 1) { parts.push(x[0] + '^{□}'); answers.push(N(x[1])); } else { parts.push('□'); ones.push(answers.length); answers.push(N(x[0])); } });
  return { form: n + ' = ' + parts.join(' × '), answers: answers, unordered: ones.length > 1 ? [ones] : [],
    verify: function (vals) {
      let v = 1, k = 0, good = true;
      f.forEach(function (x) { const w = vals[k++]; if (x[1] > 1) { good = good && isInt(w) && w >= 2; v *= Math.pow(x[0], w); } else { good = good && isPrime(w); v *= w; } });
      return good && v === n;
    },
    expMiss: (function () { const i = f.findIndex(function (x) { return x[1] > 1; }); if (i < 0) return null; const k = f.slice(0, i).length, a = answers.slice(); a[k] = N(+a[k] + 1); return a; })() };
}

const types = {};

/* 草原の 7つの型は、いちばん 基本の 問題だけに する(2026-12-25 先生の承認ずみ): 30 までの 数が 中心で、負の 数と 分数は 出さない */
/* 30 までの、ちがう 2つの 数。最大公約数は 2〜10 で、片方が もう片方の 倍数に なる 組は 出さない */
function smallPair(R) {
  return pickUntil(function () { const g = R.pick([2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 8, 9, 10]), p = coprimePair(R, 2, Math.min(9, Math.floor(30 / g))); return [g * p[0], g * p[1], g]; },
    function (v) { return v[0] <= 30 && v[1] <= 30 && !ngPair(v[0], v[1]); }, [12, 18, 6]);
}

/* ==================== 東の草原(約数・最大公約数・割り算) ==================== */
const YN = Array.from({ length: 25 }, function (_, i) { return i + 6; }).filter(function (n) { const k = divisors(n).length; return k >= 3 && k <= 8; });
types['yaku-list'] = {
  name: '正の約数を すべて選ぶ(30 まで)', level: 0,
  gen: function (R) {
    const n = R.pick(YN), d = divisors(n);
    const no = R.shuffle(Array.from({ length: n - 2 }, function (_, i) { return i + 2; }).filter(function (k) { return n % k !== 0; }));
    const near = no.filter(function (k) { return gcd(k, n) > 1; }), far = no.filter(function (k) { return gcd(k, n) === 1; });
    const dis = near.concat(far.slice(0, Math.max(0, 3 - near.length))).slice(0, 12 - d.length);      // 小さい 数で 近い 誤答が 3つ ないときは、ほかの 数を 足す
    return {
      text: n + ' の 正の約数を すべて選べ。', cols: 4,
      choices: d.map(function (k) { return chOk(N(k)); }).concat(dis.map(function (k) { return chNg(N(k), 'yaku-not', k + ' は ' + n + ' を 割り切れないよ(' + n + ' ÷ ' + k + ' = ' + Math.floor(n / k) + ' あまり ' + (n % k) + ')'); })),
      verify: function () { return divByPairs(n).join(',') === d.join(','); },
      missingMsg: 'えらんだものは 合っている。まだ ほかにも あるよ(1 と ' + n + ' 自身も 約数。かけて ' + n + ' になる組で 考えよう)',
      hint: 'かけて ' + n + ' になる 2つの数の組を、小さいほうから 順に 考える',
      explain: [n + ' = ' + pairsOf(n).join(' = '), n + ' の 正の約数は ' + d.join(', ')]
    };
  }
};
types['kouyaku'] = {
  name: '2つの数の 公約数を すべて選ぶ(30 まで)', level: 0,
  gen: function (R) {
    const v = smallPair(R), a = v[0], b = v[1], g = gcd(a, b), com = divisors(g);
    let only = R.shuffle(divisors(a).concat(divisors(b)).filter(function (k, i, arr) { return g % k !== 0 && arr.indexOf(k) === i; }));
    only = only.slice(0, 12 - com.length);
    return {
      text: a + ' と ' + b + ' の 正の公約数を すべて選べ。', cols: 4,
      choices: com.map(function (k) { return chOk(N(k)); }).concat(only.map(function (k) { const x = a % k === 0 ? a : b, y = x === a ? b : a; return chNg(N(k), 'kou-one', k + ' は ' + x + ' の約数だけど、' + y + ' の約数ではないよ'); })),
      verify: function () { return divByPairs(gcdSub(a, b)).join(',') === com.join(','); },
      missingMsg: 'えらんだものは 合っている。まだ ほかにも あるよ(1 も 公約数)',
      hint: '2つの数の 約数を それぞれ並べて、共通なものを さがす',
      explain: [a + ' の約数:' + divisors(a).join(', '), b + ' の約数:' + divisors(b).join(', '), '公約数は ' + com.join(', ')]
    };
  }
};
types['gcd-small'] = {
  name: '2つの数の 最大公約数(30 まで)', level: 0,
  gen: function (R) {
    const v = smallPair(R), a = v[0], b = v[1], g = v[2], l = a * b / g;
    const small = !isPrime(g) ? g / factor(g)[0][0] : null;
    return {
      text: a + ' と ' + b + ' の 最大公約数を 求めよ。', form: '□', answers: [N(g)], num: [gcdSub(a, b)],
      hint: '2つの数を 素因数分解して、共通な素因数を かける',
      explain: [a + ' = ' + facMk(a) + '、' + b + ' = ' + facMk(b), '共通な素因数を かけて ' + facMk(g) + (facMk(g) === N(g) ? '' : ' = ' + g)],
      mistakes: U.mistakes([N(g)], [m1(l, 'gcd-lcm', 'それは 最小公倍数だよ。最大公約数は 両方を 割り切る数'), small ? m1(small, 'gcd-notmax', 'それは 公約数の 1つ。いちばん大きいものを 答えよう') : null])
    };
  }
};
types['div-small'] = {
  name: '割り算の 商と余り(a = b × q + r)', level: 0,
  gen: function (R) {
    const v = pickUntil(function () { const b = R.int(2, 9), q = R.int(2, 9), r = R.int(1, b - 1); return [b * q + r, b, q, r]; }, function (v) { return !ngPair(v[0], v[1]) && !ngStep(v[0], v[1]); }, [23, 4, 5, 3]);
    const a = v[0], b = v[1], q = v[2], r = v[3];
    return {
      text: a + ' を ' + b + ' で割った 商と 余りを 求め、空欄に 入る数を 答えよ。', form: a + ' = ' + b + ' × □ + □', answers: [N(q), N(r)], num: [Math.floor(a / b), a - b * Math.floor(a / b)],
      hint: '余りは 0 以上で、割る数 ' + b + ' より 小さい',
      explain: [b + ' × ' + q + ' = ' + (b * q), a + ' - ' + (b * q) + ' = ' + r + '(' + b + ' より 小さい)', a + ' = ' + b + ' × ' + q + ' + ' + r],
      mistakes: U.mistakes([N(q), N(r)], [{ answers: [N(q - 1), N(r + b)], tag: 'rem-big', msg: '余りが 割る数 ' + b + ' 以上に なっているよ。商を 1 ふやそう' }, { answers: [N(r), N(q)], tag: 'qr-swap', msg: '商と 余りが 入れかわっているよ' }])
    };
  }
};

/* ==================== 西の草原(素因数分解・最小公倍数・代入) ==================== */
function facNum(R, primes, lo, hi) {
  return pickUntil(function () { let n = 1; primes.forEach(function (p) { n *= Math.pow(p, R.pick([0, 0, 1, 1, 2, 3])); }); return n; },
    function (n) { const f = factor(n); return n >= lo && n <= hi && f.length >= 2 && f.some(function (x) { return x[1] >= 2; }) && n !== 48 && n !== 180; }, lo <= 72 ? 72 : 252);
}
function facQ(n) {
  const F = facForm(n), mis = F.expMiss ? [{ answers: F.expMiss, tag: 'fac-exp', msg: '同じ素数が いくつ かけられているか、数え直そう' }] : [];
  const fl = factor(n), le = fl[fl.length - 1][1], flat = fl.every(function (x) { return x[1] === 1; });      // flat = 同じ 素数が ない(草原の 14 = 2 × 7 など)
  if (le >= 2) mis.push({ answers: F.answers.map(function (a, i) { return i === fl.length - 1 ? N(le - 1) : a; }), tag: 'fac-last', msg: '素数で 割っていって 最後に 残った 商も かけたか 見直そう' });
  if (flat) mis.push({ answers: [N(1), N(fl[0][0] * fl[1][0])].concat(F.answers.slice(2)), tag: 'fac-notprime', msg: '1 や、まだ 割り切れる 数が 残っていないか 見直そう' });
  return {
    text: n + ' を 素因数分解せよ。', form: F.form, answers: F.answers, unordered: F.unordered, verify: F.verify,
    hint: '小さい素数(2, 3, 5, 7, …)で 割れるだけ 割っていく',
    explain: flat ? [divLine(n), '割った 素数と 最後に 残った 素数を かけて ' + n + ' = ' + facMk(n)] : [n + ' = ' + facFlat(n), '同じ素数を 指数で まとめて ' + n + ' = ' + facMk(n)],
    mistakes: U.mistakes(F.answers, mis, F.unordered)
  };
}
/* 小さい 素数で 順に 割った 式(30 ÷ 2 = 15、15 ÷ 3 = 5) */
function divLine(n) { const o = []; factor(n).slice(0, -1).forEach(function (x) { o.push(n + ' ÷ ' + x[0] + ' = ' + n / x[0]); n /= x[0]; }); return o.join('、'); }
/* 12〜60 で、素数(2, 3, 5, 7 だけ)が 2種類か 3種類の 数。昨年度の 考査の 数は のぞく */
const FAC60 = Array.from({ length: 49 }, function (_, i) { return i + 12; }).filter(function (n) { const f = factor(n); return n !== 48 && (f.length === 2 || f.length === 3) && f.every(function (x) { return x[0] <= 7; }); });
types['soinsuu'] = {
  name: '素因数分解(60 まで・小さい素数)', level: 0,
  gen: function (R) { return facQ(R.pick(FAC60)); }
};
types['lcm-small'] = {
  name: '最小公倍数(倍数を 並べる)', level: 0,
  gen: function (R) {
    const v = pickUntil(function () { return [R.int(2, 15), R.int(2, 15)]; }, function (v) { return v[0] < v[1] && v[1] % v[0] !== 0 && !ngPair(v[0], v[1]) && v[0] * v[1] / gcd(v[0], v[1]) <= 30; }, [6, 9]);
    const a = v[0], b = v[1], g = gcd(a, b), l = a * b / g;
    let lm = b; while (lm % a) lm += b;
    const ml = function (x, k) { return Array.from({ length: k }, function (_, i) { return x * (i + 1); }).join(', '); };
    return {
      text: a + ' と ' + b + ' の 最小公倍数を 求めよ。', form: '□', answers: [N(l)], num: [lm],
      hint: '大きいほうの数の 倍数を 順に並べて、小さいほうの数で 割り切れる 最初の数を さがす',
      explain: [b + ' の倍数:' + ml(b, l / b + 1) + ', …', a + ' で 割り切れる 最初の数は ' + l],
      mistakes: U.mistakes([N(l)], [m1(a * b, 'lcm-product', '2つの数の積は 公倍数だけど、最小とは かぎらないよ'), m1(g, 'lcm-gcd', 'それは 最大公約数だよ')])
    };
  }
};
types['fx-sub'] = {
  name: '1次不定方程式に 代入して y を求める', level: 0,
  gen: function (R) {
    const p = pickUntil(function () { return coprimePair(R, 2, 5); }, function (q) { return !ngPair(q[0], q[1]); }, [5, 3]), a = p[0], b = p[1], x = R.int(1, 5), y = R.int(1, 5), c = a * x + b * y;
    return {
      text: 'x = ' + x + ' のとき、方程式 ' + eqStr(a, 1, b, c) + ' を満たす y を 求めよ。', form: 'y = □', answers: [N(y)], num: [(c - a * x) / b],
      hint: 'x = ' + x + ' を 代入して、y の 1次方程式を 解く',
      explain: [a + ' × ' + x + ' + ' + b + 'y = ' + c, b + 'y = ' + (c - a * x), 'y = ' + y],
      mistakes: U.mistakes([N(y)], [m1(b * y, 'fx-div', '最後に y の 係数で 割ったか 見直そう'), 2 * x % b === 0 ? m1((c + a * x) / b, 'fx-sign', '移項したときの 符号に 注意しよう') : null])
    };
  }
};

/* ==================== 約数の森(約数・素因数分解・最大公約数) ==================== */
types['kouyaku-big'] = {
  name: '公約数は 最大公約数の 約数', level: 1,
  gen: function (R, opt) {
    if (paper(opt)) return kouyakuAll(R, pickUntil(function () { const g = R.pick([6, 8, 9, 10, 12, 14, 15, 16, 18, 20, 24, 28, 30, 36]), p = coprimePair(R, 2, 9); return [g * p[0], g * p[1], g]; },
      function (v) { return v[0] <= 300 && v[1] <= 300 && Math.max(v[0], v[1]) >= 60 && !ngPair(v[0], v[1]); }, [72, 96, 24]), false);
    if (boss(opt)) return kouyakuAll(R, pickUntil(function () { const g = R.pick([6, 8, 9, 10, 12, 14, 15, 16, 18, 20, 24, 28, 30]), p = coprimePair(R, 2, 9); return [g * p[0], g * p[1], g]; },
      function (v) { return v[0] <= 99 && v[1] <= 99 && !ngPair(v[0], v[1]); }, [36, 54, 18]), true);
    /* 1手: 最大公約数を 見て、その 約数を 数える */
    const v = pickUntil(function () { const g = R.pick([4, 6, 8, 9, 10, 12, 14, 15, 16, 18, 20, 21, 24, 25, 27, 28, 30]), p = coprimePair(R, 2, 9); return [g * p[0], g * p[1], g]; },
      function (v) { return v[0] <= 100 && v[1] <= 100 && !ngPair(v[0], v[1]); }, [36, 60, 12]);
    const a = v[0], b = v[1], g = v[2], com = divisors(g), k = com.length;
    return {
      text: a + ' と ' + b + ' の 最大公約数は ' + g + ' である。' + a + ' と ' + b + ' の 正の 公約数は 何個 あるか。', form: '□ 個', answers: [N(k)], num: [divByPairs(gcdSub(a, b)).length],
      hint: '公約数は、最大公約数の 約数に なる',
      explain: ['公約数は 最大公約数 ' + g + ' の 約数で ' + com.join(', '), 'よって ' + k + ' 個'],
      mistakes: U.mistakes([N(k)], [m1(k - 1, 'kou-end1', '1 や いちばん 大きい 約数も 数えたか 見直そう'), m1(k - 2, 'kou-end2', '約数を 小さい順に ならべて、両はしの 数も 数えたか 見直そう'), m1(g, 'kou-gcd', 'きかれているのが 公約数の 個数か、公約数の 大きさか 見直そう')])
    };
  }
};
/* 公約数を すべて選ぶ(boss と 計算用紙)。v = [a, b, 最大公約数] */
function kouyakuAll(R, v, light) {
  const a = v[0], b = v[1], g = v[2], com = divisors(g);
  const only = R.shuffle(divisors(a).concat(divisors(b)).filter(function (k, i, arr) { return g % k !== 0 && arr.indexOf(k) === i; })).slice(0, Math.max(2, 12 - com.length)).slice(0, 12 - com.length);
  return {
    text: a + ' と ' + b + ' の 正の公約数を すべて選べ。', cols: 4,
    choices: com.map(function (k) { return chOk(N(k)); }).concat(only.map(function (k) { const x = a % k === 0 ? a : b, y = x === a ? b : a; return chNg(N(k), 'kou-one', light ? k + ' で ' + a + ' と ' + b + ' の 両方が 割り切れるか 見直そう' : k + ' は ' + x + ' の約数だけど、' + y + ' の約数ではないよ'); })),
    verify: function () { return divByPairs(gcdSub(a, b)).join(',') === com.join(','); },
    missingMsg: light ? 'えらんだものは 合っている。最大公約数の 約数を ぜんぶ えらんだか 見直そう' : 'えらんだものは 合っている。まだ ほかにも あるよ(公約数は 最大公約数 ' + g + ' の 約数)',
    hint: '公約数は、最大公約数の 約数になる',
    explain: [a + ' = ' + facMk(a) + '、' + b + ' = ' + facMk(b), '最大公約数は ' + facMk(g) + (facMk(g) === N(g) ? '' : ' = ' + g), '公約数は ' + g + ' の約数で ' + com.join(', ')]
  };
}
/* 100 以下で、2乗以上の 素因数が ある 数(昨年度の 考査の 数は のぞく)。1手 = 20 から、ボス = 40 から */
const FAC100 = Array.from({ length: 81 }, function (_, i) { return i + 20; }).filter(function (n) { const f = factor(n); return n !== 48 && f.length >= 2 && f.every(function (x) { return x[0] <= 13; }) && f.some(function (x) { return x[1] >= 2; }); });
types['soinsuu-big'] = {
  name: '素因数分解(指数に 注目)', level: 1,
  gen: function (R, opt) {
    if (paper(opt)) return facQ(facNum(R, [2, 3, 5, 7, 11, 13], 100, 999));
    if (boss(opt)) return facQ(R.pick(FAC100.filter(function (n) { return n >= 40; })));
    /* 1手: 指数を 1つだけ 答える */
    const n = R.pick(FAC100), f = factor(n), i = R.pick(f.map(function (x, k) { return k; }).filter(function (k) { return f[k][1] >= 2; })), p = f[i][0], e = f[i][1];
    const rest = f.filter(function (x, k) { return k !== i; }).reduce(function (s, x) { return s * Math.pow(x[0], x[1]); }, 1);
    return {
      text: n + ' を 素因数分解する。空欄に 入る 指数を 答えよ。', form: n + ' = ' + f.map(function (x, k) { return k === i ? p + '^{□}' : x[1] > 1 ? x[0] + supE(x[1]) : N(x[0]); }).join(' × '), answers: [N(e)],
      verify: function (vals) { return isInt(vals[0]) && Math.pow(p, vals[0]) * rest === n; },
      hint: n + ' を ' + p + ' で 割れるだけ 割って、割った 回数を 数える',
      explain: [n + ' = ' + facFlat(n), p + ' を ' + e + ' 回 かけているので ' + n + ' = ' + facMk(n)],
      mistakes: U.mistakes([N(e)], [m1(e + 1, 'fac-more', '同じ素数で 何回 割り切れるか 数え直そう'), m1(e - 1, 'fac-less', '割り算を とちゅうで やめて いないか、最後の 商を 見直そう'), m1(Math.pow(p, e), 'fac-value', '何乗かと、かけた 結果の 数の どちらを 答えたか 見直そう')])
    };
  }
};
types['fac-gcd'] = {
  name: '素因数分解を 利用して 最大公約数', level: 2,
  gen: function (R, opt) {
    const pp = paper(opt), top = pp ? 999 : 100;
    const v = pickUntil(function () { const g = R.pick(pp ? [12, 18, 20, 24, 28, 36, 40, 45, 50, 54, 60, 72] : [4, 6, 8, 9, 10, 12, 14, 15, 16, 18, 20]), p = coprimePair(R, 2, 9); return [g * p[0], g * p[1], g]; },
      function (v) { const fa = factor(v[0]), fb = factor(v[1]); return v[0] <= top && v[1] <= top && !ngPair(v[0], v[1]) && fa.some(function (x) { return fb.some(function (y) { return y[0] === x[0] && y[1] !== x[1]; }); }); }, pp ? [72, 120, 24] : [36, 60, 12]);
    const a = v[0], b = v[1], g = v[2], l = a * b / g;
    const once = factor(g).reduce(function (s, x) { return s * x[0]; }, 1);
    return {
      text: '素因数分解を 利用して、2つの数の 最大公約数を 求めよ。', expr: a + ' = ' + facMk(a) + '\n' + b + ' = ' + facMk(b), form: '□', answers: [N(g)], num: [gcdSub(a, b)],
      hint: '共通な素因数を、それぞれ 指数の小さいほうで 取り出して かける',
      explain: ['共通な素因数を 指数の小さいほうで 取り出す', '最大公約数は ' + facMk(g) + ' = ' + g],
      mistakes: U.mistakes([N(g)], [m1(l, 'gcd-lcm', pp ? '指数の 大きいほうを とると 最小公倍数になるよ。最大公約数は 小さいほう' : '共通な素因数の 指数を、どちらの 数から とったか 見直そう'),
        once !== g ? m1(once, 'gcd-exp', pp ? '共通な素因数は、指数の 小さいほうの 回数だけ かけよう' : '共通な素因数を 何回ずつ かけたか、指数を 見直そう') : null])
    };
  }
};

/* ==================== 互除法の洞窟 ==================== */
types['div-eq'] = {
  name: '割り算の式 a = b × q + r(2けたで 割る)', level: 1,
  gen: function (R, opt) {
    const pp = paper(opt);
    const v = pp ? pickUntil(function () { const b = R.int(11, 99), q = R.int(2, 9), r = R.int(1, b - 1); return [b * q + r, b, q, r]; }, function (v) { return v[0] >= 100 && v[0] <= 999 && !ngPair(v[0], v[1]); }, [323, 133, 2, 57])
      : pickUntil(function () { const b = R.int(11, 30), q = R.int(2, 6), r = R.int(1, b - 1); return [b * q + r, b, q, r]; }, function (v) { return v[0] <= 100 && !ngPair(v[0], v[1]) && !ngStep(v[0], v[1]); }, [83, 25, 3, 8]);
    const a = v[0], b = v[1], q = v[2], r = v[3];
    return {
      text: a + ' を ' + b + ' で割った 商と 余りを 求め、空欄に 入る数を 答えよ。', form: a + ' = ' + b + ' × □ + □', answers: [N(q), N(r)], num: [Math.floor(a / b), a - b * Math.floor(a / b)],
      hint: b + ' × (商) が ' + a + ' を こえない いちばん大きい数に なるように',
      explain: [b + ' × ' + q + ' = ' + (b * q) + '、' + b + ' × ' + (q + 1) + ' = ' + (b * (q + 1)), a + ' - ' + (b * q) + ' = ' + r, a + ' = ' + b + ' × ' + q + ' + ' + r],
      mistakes: U.mistakes([N(q), N(r)], [{ answers: [N(q - 1), N(r + b)], tag: 'rem-big', msg: pp ? '余りが 割る数 ' + b + ' 以上に なっているよ。商を 1 ふやそう' : '余りが 割る数より 小さいか 見直そう' },
        { answers: [N(q + 1), N(r - b)], tag: 'rem-neg', msg: pp ? '余りは 0 以上にする。商が 1 大きすぎるよ' : '余りが 0 以上に なっているか 見直そう' }, { answers: [N(r), N(q)], tag: 'qr-swap', msg: pp ? '商と 余りが 入れかわっているよ' : '商と 余りを どちらの 空欄に 入れたか 見直そう' }])
    };
  }
};
/* 互除法の式が lo〜hi 行(余り 0 の行も数える)になる a, b(a > b)。g は 最大公約数 */
function gjPair(R, lo, hi, maxA, minB) {
  return pickUntil(function () { const g = R.int(2, 40), p = coprimePair(R, 2, 40); const m = Math.max(p[0], p[1]), n = Math.min(p[0], p[1]); return [g * m, g * n, g]; },
    function (v) { const L = steps(v[0], v[1]).length; return v[0] <= maxA && v[1] >= minB && L >= lo && L <= hi && !ngPair(v[0], v[1]) && v[0] % v[1] !== 0; }, [391, 323, 17]);
}
/* 100 以下の 組(ザコと ボス)。最後の 式の 割る数と 商が 同じ 組は 出さない(どちらを 答えたか 分からない ため) */
function gjLight(R, lo, hi, safe) {
  return pickUntil(function () { const g = R.int(2, 30), p = coprimePair(R, 2, 20); return [g * Math.max(p[0], p[1]), g * Math.min(p[0], p[1]), g]; },
    function (v) { const s = steps(v[0], v[1]), L = s.length; return v[0] <= 100 && v[1] >= 10 && L >= lo && L <= hi && s[L - 1][2] !== v[2] && !ngPair(v[0], v[1]) && !ngStep(v[0], v[1]); }, safe);
}
/* 2段目から先の 割り算が 昨年度の 組に なる ものも 出さない(自分で 計算する 所なので) */
function gjFillOk(v) { return steps(v[0], v[1]).every(function (s) { return !ngPair(s[0], s[1]); }); }
types['gj-fill'] = {
  name: '互除法の つづきの 式', level: 2,
  gen: function (R, opt) {
    if (paper(opt)) return gjFillAll(pickUntil(function () { return gjPair(R, 3, 3, 999, 30); }, function (v) { return steps(v[0], v[1]).length === 3 && v[0] >= 100 && gjFillOk(v); }, [323, 133, 19]), false);
    if (boss(opt)) return gjFillAll(pickUntil(function () { return gjLight(R, 3, 3, [70, 50, 10]); }, gjFillOk, [70, 50, 10]), true);
    /* 1手: 1段目の 式を 見て、つぎの 割り算を 答える */
    const v = pickUntil(function () { return gjLight(R, 2, 4, [84, 36, 12]); }, gjFillOk, [84, 36, 12]), a = v[0], b = v[1], s = steps(a, b)[0], q = s[2], r = s[3];
    return {
      text: '互除法で ' + a + ' と ' + b + ' の 最大公約数を 求める。1段目の 式の つぎに する 割り算を 答えよ。', expr: eqMk(s), form: 'つぎは □ ÷ □', answers: [N(b), N(r)], num: [(a - r) / q, a - b * Math.floor(a / b)],
      hint: '1段目の 式で、どの数が 割る数で、どの数が 余りかを 見る',
      explain: ['互除法では、割る数を 余りで 割っていく', '割る数は ' + b + '、余りは ' + r + ' なので、つぎは ' + b + ' ÷ ' + r],
      mistakes: U.mistakes([N(b), N(r)], [{ answers: [N(r), N(b)], tag: 'gj-swap', msg: 'どちらの 数を どちらの 数で 割るのか、順番を 見直そう' }, { answers: [N(a), N(r)], tag: 'gj-first-a', msg: '1段目の 式の「割られる数」と「割る数」の どちらを つぎに 使うか 見直そう' },
        { answers: [N(b), N(q)], tag: 'gj-useq', msg: '1段目の 式の「商」と「余り」の どちらを つぎに 使うか 見直そう' }])
    };
  }
};
/* 2段目からの 穴うめ(boss と 計算用紙)。v = [a, b, 最大公約数]。互除法の 式は 3行 */
function gjFillAll(v, light) {
  const a = v[0], b = v[1], g = v[2], s = steps(a, b), r1 = s[0][3], r2 = s[1][3];
  return {
    /* 答えの部分は 2行まで(小さい画面で 入りきらないため)。1つ目の式は 問題文の側に出す */
    text: '互除法で ' + a + ' と ' + b + ' の 最大公約数を 求める。つづきの 空欄に 入る数を 答えよ。', expr: a + ' = ' + b + ' × ' + s[0][2] + ' + ' + r1,
    form: b + ' = ' + r1 + ' × □ + □\n' + r1 + ' = ' + r2 + ' × □ → 最大公約数 □',
    answers: [N(s[1][2]), N(r2), N(s[2][2]), N(g)], num: [Math.floor(b / r1), b - r1 * Math.floor(b / r1), r1 / r2, gcdSub(a, b)],
    hint: '割る数を 余りで 割っていく。余りが 0 になったときの 割る数が 最大公約数',
    explain: [eqMk(s[0]) + '、' + eqMk(s[1]), r1 + ' = ' + r2 + ' × ' + s[2][2] + '(余り 0)', '最大公約数は ' + g],
    mistakes: U.mistakes([N(s[1][2]), N(r2), N(s[2][2]), N(g)], [{ answers: ['*', '*', '*', N(r1)], tag: 'gj-last', msg: light ? '余りが 0 に なった 式の、どの数を 答えたか 見直そう' : '余りが 0 になったときの「割る数」が 最大公約数だよ' },
      { answers: ['*', '*', '*', N(s[2][2])], tag: 'gj-quot', msg: '最後の 割り算の 式で、「商」と「割る数」の どちらを 答えたか 見直そう' }, s[1][2] > 1 ? { answers: [N(s[1][2] - 1), N(r2 + r1), '*', '*'], tag: 'rem-big', msg: light ? '余りが 割る数より 小さいか 見直そう' : '余りが 割る数 ' + r1 + ' 以上に なっているよ' } : null])
  };
}
types['gj-gcd'] = {
  name: '互除法で 最大公約数', level: 2,
  gen: function (R, opt) {
    if (paper(opt)) { const big = R.chance(0.6); return gjGcdAll(gjPair(R, 2, 4, big ? 999 : 99, big ? 100 : 10), false); }
    if (boss(opt)) return gjGcdAll(gjLight(R, 2, 3, [70, 50, 10]), true);
    /* 1手: 最後の 式を 見て 答える */
    const v = pickUntil(function () { return [R.int(4, 30), R.int(2, 9)]; }, function (v) { return v[0] * v[1] <= 100 && v[0] !== v[1] && !ngPair(v[0] * v[1], v[0]) && !ngStep(v[0] * v[1], v[0]); }, [8, 3]), g = v[0], q = v[1], a = g * q;
    return {
      text: '互除法で 2つの数の 最大公約数を 求めたら、最後の 式が 次のように なった。2つの数の 最大公約数を 答えよ。', expr: a + ' = ' + g + ' × ' + q + ' + 0', form: '□', answers: [N(g)], num: [gcdSub(a, g)],
      hint: '余りが 0 に なった 式で、どの数が 最大公約数に なるかを 思い出そう',
      explain: ['余りが 0 に なったときの 割る数が 最大公約数', a + ' = ' + g + ' × ' + q + ' + 0 の 割る数は ' + g + ' なので、最大公約数は ' + g],
      mistakes: U.mistakes([N(g)], [m1(q, 'gj-quot', '最後の 割り算の 式で、「商」と「割る数」の どちらを 答えたか 見直そう'), m1(a, 'gj-dividend', '最後の 割り算の 式で、「割られる数」と「割る数」の どちらを 答えたか 見直そう'), m1(0, 'gj-zero', '最後の 割り算の 式で、「余り」と「割る数」の どちらを 答えたか 見直そう')])
    };
  }
};
/* 互除法で はじめから 求める(boss と 計算用紙)。v = [a, b, 最大公約数] */
function gjGcdAll(v, light) {
  const a = v[0], b = v[1], g = v[2], s = steps(a, b), L = s.map(eqMk), prev = s.length >= 3 ? s[s.length - 3][3] : null;
  return {
    text: '互除法を用いて、' + a + ' と ' + b + ' の 最大公約数を 求めよ。', form: '□', answers: [N(g)], num: [gcdSub(a, b)],
    hint: a + ' を ' + b + ' で割った 余りで ' + b + ' を割る……を くり返す',
    explain: L.length <= 2 ? [L.join('、'), '最大公約数は ' + g] : [L.slice(0, 2).join('、'), L.slice(2).join('、'), '最大公約数は ' + g],
    mistakes: U.mistakes([N(g)], [prev ? m1(prev, 'gj-prev', light ? '割り算を、余りが 0 に なるまで 続けたか 見直そう' : '余りが 0 になったときの「割る数」が 最大公約数。1つ前の 余りに なっているよ') : null, light ? null : m1(s[0][3], 'gj-first', '1回目の 余りで 終わらずに、余りが 0 になるまで 続けよう'), m1(s[s.length - 1][2], 'gj-quot', '最後の 割り算の 式で、「商」と「割る数」の どちらを 答えたか 見直そう')])
  };
}

/* ==================== 互いに素の塔 ==================== */
/* 重さ(2026-12-25 先生の承認ずみ): opt なし = ザコ用の 1手 / boss = ボス用の 2〜3手 / paper = 計算用紙の 問題(魔王の城。前からの 問題の まま) */
/* 素因数で 割り切れるかで 互いに素を きめる(gcd を 使わない。検算は gcdSub) */
function primesOf(n) { return factor(n).map(function (x) { return x[0]; }); }
function sharesNo(k, ps) { return ps.every(function (p) { return k % p !== 0; }); }
types['coprime-list'] = {
  name: 'N と 互いに素な数を すべて選ぶ', level: 1,
  gen: function (R, opt) {
    /* ボス: 1 から 12 まで(N が 12 より 小さいときは N まで)から すべて 選ぶ */
    if (boss(opt)) { const Nn = R.pick([6, 8, 10, 12, 14, 15, 16, 18, 20, 21, 22, 24, 26, 27, 28]), hi = Math.min(Nn, 12); return coprimeListQ(Nn, Array.from({ length: hi }, function (_, i) { return i + 1; }), '1 から ' + hi + ' までの 自然数のうち、' + Nn + ' と 互いに素な数を すべて選べ。', 4); }
    /* 1手: 6個の 数から 選ぶ(正解は 2〜4個)。N の 約数では ないのに 互いに素で ない 数を 1つは 入れる */
    const v = pickUntil(function () {
      const Nn = R.pick([6, 8, 9, 10, 12, 14, 15, 16, 18, 20, 21, 22, 24, 25, 26, 27, 28, 30]), ps = primesOf(Nn), c = R.int(2, 4), all = [];
      for (let k = 2; k <= 20; k++) if (k !== Nn && !ngPair(k, Nn)) all.push(k);
      return [Nn, R.shuffle(all.filter(function (k) { return sharesNo(k, ps); })).slice(0, c).concat(R.shuffle(all.filter(function (k) { return !sharesNo(k, ps); })).slice(0, 6 - c))];
    }, function (w) { return w[1].length === 6 && w[1].some(function (k) { return w[0] % k !== 0 && gcd(k, w[0]) > 1; }); }, [15, [2, 4, 7, 6, 9, 10]]);
    return coprimeListQ(v[0], v[1].sort(function (a, b) { return a - b; }), '次の 数のうち、' + v[0] + ' と 互いに素な数を すべて選べ。', 3);
  }
};
/* Nn と 互いに素な数を list から すべて選ぶ */
function coprimeListQ(Nn, list, text, cols) {
  const ps = primesOf(Nn);
  return {
    text: text, cols: cols, multi: true,
    choices: list.map(function (k) { return sharesNo(k, ps) ? chOk(N(k)) : chNg(N(k), 'cp-share', k === Nn ? k + ' と ' + Nn + ' の 最大公約数が 1 に なるか 見直そう' : k + ' と ' + Nn + ' の 両方を 割り切る 素数が ないか 見直そう'); }),
    verify: function () { return list.every(function (k) { return (gcdSub(k, Nn) === 1) === sharesNo(k, ps); }); },
    missingMsg: 'えらんだものは 合っている。いちばん 小さい 数から 順に、ぜんぶ たしかめたか 見直そう',
    hint: Nn + ' を 素因数分解して、その素数で 割り切れない数を 選ぶ',
    explain: [Nn + ' = ' + facMk(Nn) + ' だから、' + (ps.length > 1 ? ps.join(' でも ') + ' でも' : ps[0] + ' で') + ' 割り切れない数', '互いに素なのは ' + list.filter(function (k) { return sharesNo(k, ps); }).join(', ')]
  };
}
types['coprime-select'] = {
  name: '互いに素である組を すべて選ぶ', level: 2,
  gen: function (R, opt) {
    if (paper(opt)) return coprimeSelectPaper(R);
    if (boss(opt)) return coprimePairsQ(coprimeSet(R, 100, 5, R.int(2, 3), ['multi', 'three', 'five', 'even', 'hidden'], [[20, 21, 'next'], [16, 45, 'comp'], [15, 60, 'multi'], [35, 91, 'hidden'], [27, 48, 'three']]), '2・3・5・7・11・13 の どれかで、両方が 割り切れないか 調べる');
    return coprimePairsQ(coprimeSet(R, 50, 3, R.int(1, 2), ['multi', 'three', 'five', 'even'], [[20, 21, 'next'], [9, 27, 'multi'], [10, 35, 'five']]), '1 の ほかに、両方を 割り切る 数が ないか 調べる');
  }
};
/* 2つの数の 組を n 組 作る(どの数も top 以下。互いに素な 組は c 組。作り方は 組ごとに かえる) */
function coprimeSet(R, top, n, c, ngKinds, safe) {
  const common = function (g, lo) { const p = coprimePair(R, lo, Math.floor(top / g)); return [g * p[0], g * p[1]]; };
  const make = {
    next: function () { const k = R.int(8, top - 1); return [k, k + 1]; },                                            // となり合う 数
    prime: function () { return [R.pick([2, 3, 5, 7, 11, 13]), R.int(10, top)]; },                                    // 片方が 素数
    comp: function () { const l = [4, 6, 8, 9, 10, 12, 14, 15, 16, 20, 21, 22, 25, 26, 27, 28, 32, 33, 35, 39, 44, 45, 49, 50, 55, 63, 64, 65, 77, 81, 91, 99].filter(function (x) { return x <= top; }); return [R.pick(l), R.pick(l)]; },      // どちらも 素数で ない
    multi: function () { const k = R.int(3, 15); return [k, k * R.int(2, 6)]; },                                      // 片方が もう片方の 倍数
    three: function () { return common(3, 2); }, five: function () { return common(5, 2); }, even: function () { return common(2, 3); },
    hidden: function () { return common(R.pick([7, 11, 13]), 2); }                                                    // どちらも 7・11・13 で 割り切れる
  };
  const okKinds = ['next', 'prime', 'comp'], key = function (p) { return Math.min(p[0], p[1]) + ',' + Math.max(p[0], p[1]); };
  return pickUntil(function () {
    return R.shuffle(okKinds).slice(0, c).concat(R.shuffle(ngKinds).slice(0, n - c)).map(function (k) {
      const p = pickUntil(make[k], function (q) { return q[0] !== q[1] && q[0] <= top && q[1] <= top && !ngPair(q[0], q[1]) && (gcd(q[0], q[1]) === 1) === (okKinds.indexOf(k) >= 0); }, [0, 0]);
      return [p[0], p[1], k];
    });
  }, function (st) { return st.length === n && st.every(function (p) { return p[0] > 0; }) && new Set(st.map(key)).size === n; }, safe);
}
/* 互いに素である組を すべて選ぶ(1手と boss) */
function coprimePairsQ(set, how) {
  const show = function (p) { return p[0] + ' と ' + p[1]; }, isOk = function (p) { return sharesNo(p[1], primesOf(p[0])); };
  return {
    text: '次の 2つの数の組のうち、互いに素であるものを すべて選べ。', multi: true,
    choices: set.map(function (p) { return isOk(p) ? chOk(show(p)) : p[2] === 'multi' ? chNg(show(p), 'cp-multi', show(p) + ' は、片方が もう片方の 倍数に なっていないか 見直そう') : chNg(show(p), p[2] === 'hidden' ? 'cp-hidden' : 'cp-common', show(p) + ' の 両方を 割り切る 素数が ないか 見直そう'); }),
    verify: function () { return set.every(function (p) { return (gcdSub(p[0], p[1]) === 1) === isOk(p); }); },
    missingMsg: 'えらんだものは 合っている。のこりの 組の 最大公約数も たしかめたか 見直そう',
    hint: '互いに素 ⇔ 最大公約数が 1。' + how,
    explain: ['互いに素 ⇔ 最大公約数が 1', '最大公約数は、' + set.filter(function (p) { return !isOk(p); }).map(function (p) { return show(p) + ' が ' + gcd(p[0], p[1]); }).join('、'), '互いに素なのは ' + set.filter(isOk).map(show).join('、')]
  };
}
/* 計算用紙: 5組(3けたの 組も 出る) */
function coprimeSelectPaper(R) {
  const make = {
    next: function () { const k = R.int(11, 98); return [k, k + 1]; },
    even: function () { const p = coprimePair(R, 2, 20); return [2 * p[0], 2 * p[1]]; },
    hidden: function () { const g = R.pick([11, 13, 17, 19, 23]), p = pickUntil(function () { return coprimePair(R, 3, 21); }, function (q) { return q[0] % 2 && q[1] % 2 && g * Math.max(q[0], q[1]) <= 999 && g * Math.max(q[0], q[1]) >= 100; }, [5, 13]); return [g * p[0], g * p[1]]; },
    big: function () { return pickUntil(function () { return [R.int(100, 999), R.int(100, 999)]; }, function (q) { return q[0] !== q[1] && gcd(q[0], q[1]) === 1 && q[0] % 2 && q[1] % 3 && steps(Math.max(q[0], q[1]), Math.min(q[0], q[1])).length >= 4; }, [437, 105]); },
    multi: function () { const k = R.int(3, 15); return [k, k * R.int(2, 6)]; },
    prime: function () { return pickUntil(function () { return [R.pick([2, 3, 5, 7, 11, 13]), R.int(10, 60)]; }, function (q) { return q[1] % q[0] !== 0; }, [7, 15]); },
    three: function () { const p = coprimePair(R, 2, 25); return [3 * p[0], 3 * p[1]]; }
  };
  const set = pickUntil(function () {
    const ks = R.shuffle(['next', 'even', 'hidden', 'big', 'multi', 'prime', 'three']).slice(0, 5);
    return ks.map(function (k) { const p = make[k](); return [p[0], p[1], k]; });
  }, function (st) { const ok = st.filter(function (p) { return gcd(p[0], p[1]) === 1; }).length; const keys = st.map(function (p) { return Math.min(p[0], p[1]) + ',' + Math.max(p[0], p[1]); });
    return ok >= 1 && ok <= 4 && st.every(function (p) { return p[0] !== p[1] && !ngPair(p[0], p[1]); }) && new Set(keys).size === 5; }, [[7, 15, 'prime'], [6, 27, 'three'], [20, 21, 'next'], [221, 85, 'hidden'], [437, 105, 'big']]);
  const okList = set.filter(function (p) { return gcd(p[0], p[1]) === 1; }).map(function (p) { return p[0] + ' と ' + p[1]; });
  return {
    text: '次の 2つの数の組のうち、互いに素であるものを すべて選べ。',
    choices: set.map(function (p) { const g = gcd(p[0], p[1]), t = p[0] + ' と ' + p[1]; return g === 1 ? chOk(t) : chNg(t, p[2] === 'hidden' ? 'cp-hidden' : 'cp-common', t + ' は ともに ' + g + ' で 割り切れる(最大公約数 ' + g + ')' + (p[2] === 'hidden' ? '。互除法で 確かめよう' : '')); }),
    verify: function () { return set.every(function (p) { return (gcdSub(p[0], p[1]) === 1) === (gcd(p[0], p[1]) === 1); }); },
    missingMsg: 'えらんだものは 合っている。まだ ほかにも あるよ(となり合う 2つの整数は いつも 互いに素)',
    hint: '互いに素 ⇔ 最大公約数が 1。大きい数は 互除法で 調べる',
    explain: ['互いに素 ⇔ 最大公約数が 1(3けたの組は 互除法で 調べる)', '互いに素なのは ' + okList.join('、')]
  };
}
types['coprime-count'] = {
  name: 'N と 互いに素な数の 個数', level: 2,
  gen: function (R, opt) {
    if (paper(opt)) return coprimeCountPaper(R);
    if (boss(opt)) {
      /* 2〜3手: 自分で 素因数分解して、2 以上 20 以下で 数える */
      const Nn = R.pick(COUNT_BOSS), ps = primesOf(Nn), list = [];
      for (let k = 2; k <= 20; k++) if (sharesNo(k, ps)) list.push(k);
      return coprimeCountQ(Nn, 2, 20, list, { text: '2 以上 20 以下の 自然数のうち、' + Nn + ' と 互いに素な数は 何個 あるか。', hint: 'まず ' + Nn + ' を 素因数分解する。その素数の どれでも 割り切れない数を 数える' },
        [m1(list.filter(isPrime).length, 'cp-prime-only', '素数で ない 数も たしかめたか 見直そう'), m1(list.length + 1, 'cp-one', '数える 範囲が どの 数から 始まるか 見直そう'), m1(countFree(2, 20, ps.slice(0, -1)), 'cp-half', '素因数分解を さいごまで して、どの 素数の 倍数も のぞいたか 見直そう')]);
    }
    /* 1手: 素因数分解を 見て 数える */
    const Nn = R.pick(COUNT_ONE), hi = R.pick([10, 12]), ps = primesOf(Nn), list = [];
    for (let k = 1; k <= hi; k++) if (sharesNo(k, ps)) list.push(k);
    let noDiv = 0; for (let k = 1; k <= hi; k++) if (k === 1 || Nn % k !== 0) noDiv++;
    return coprimeCountQ(Nn, 1, hi, list, { text: '1 から ' + hi + ' までの 自然数のうち、' + Nn + ' と 互いに素な数は 何個 あるか。', expr: Nn + ' = ' + facMk(Nn), hint: ps.join(' でも ') + ' でも 割り切れない数を 数える' },
      [m1(list.length - 1, 'cp-no1', 'いちばん 小さい 数も たしかめたか 見直そう'), m1(noDiv, 'cp-divisor', Nn + ' の 約数だけでなく、素因数の 倍数も すべて のぞいたか 見直そう'), m1(hi - list.length, 'cp-reverse', '互いに素な数と そうでない数の、どちらを 数えたか 見直そう')]);
  }
};
/* 1手: 50 以下で、素因数が 2・3・5・7 のうちの 2つか 3つの 数 / boss: 30 から 100 までで、ちがう 素因数(19 以下)が 2つか 3つの 数 */
function countNs(lo, top, maxP) { const o = []; for (let n = lo; n <= top; n++) { const ps = primesOf(n); if (ps.length >= 2 && ps.length <= 3 && ps[ps.length - 1] <= maxP) o.push(n); } return o; }
const COUNT_ONE = countNs(6, 50, 7), COUNT_BOSS = countNs(30, 100, 19);
function countFree(lo, hi, ps) { let c = 0; for (let k = lo; k <= hi; k++) if (sharesNo(k, ps)) c++; return c; }
/* 個数を 答える(1手と boss)。list = 互いに素な数。検算は 引き算だけの 最大公約数で 数え直す */
function coprimeCountQ(Nn, lo, hi, list, o, miss) {
  let c2 = 0; for (let k = lo; k <= hi; k++) if (gcdSub(k, Nn) === 1) c2++;
  return Object.assign({
    form: '□ 個', answers: [N(list.length)], num: [c2],
    explain: [Nn + ' = ' + facMk(Nn) + ' だから、' + primesOf(Nn).join(' でも ') + ' でも 割り切れない数を 数える', list.join(', ') + ' の ' + list.length + ' 個'],
    mistakes: U.mistakes([N(list.length)], miss)
  }, o);
}
/* 計算用紙: 4つの 素数の 積 */
function coprimeCountPaper(R) {
  const ps = pickUntil(function () { return R.shuffle([2, 3, 5, 7, 11, 13, 17, 19]).slice(0, 4).sort(function (x, y) { return x - y; }); }, function (q) { const n = q.reduce(function (s, x) { return s * x; }, 1); return n <= 9999 && n !== 1430; }, [2, 5, 7, 13]);
  const Nn = ps.reduce(function (s, x) { return s * x; }, 1), list = [];
  for (let k = 2; k <= 20; k++) if (gcd(k, Nn) === 1) list.push(k);
  let c2 = 0; for (let k = 2; k <= 20; k++) if (gcdSub(k, Nn) === 1) c2++;
  const primeOnly = list.filter(isPrime).length;
  return {
    text: '2 以上 20 以下の 自然数のうち、' + Nn + ' と 互いに素であるものの 個数を 求めよ。', form: '□ 個', answers: [N(list.length)], num: [c2],
    hint: 'まず ' + Nn + ' を 素因数分解する。その素数の どれでも 割り切れない数を 数える',
    explain: [Nn + ' = ' + facFlat(Nn), ps.join('、') + ' の どれでも 割り切れない数は ' + list.join(', '), '個数は ' + list.length],
    mistakes: U.mistakes([N(list.length)], [primeOnly !== list.length ? m1(primeOnly, 'cp-prime-only', '素数だけでなく、9 や 15 のような 数も 調べよう') : null, m1(list.length + 1, 'cp-one', '数え直してみよう。2 から 20 まで、' + ps.join('、') + ' で 割り切れない数')])
  };
}

/* ==================== 不定方程式の神殿 ==================== */
/* ax + s·by = c の 整数解か */
function solAcc(a, b, s, c) { return function (vals) { return vals.length === 2 && isInt(vals[0]) && isInt(vals[1]) && a * vals[0] + s * b * vals[1] === c; }; }
/* 一般解 x = □k □ □、y = □k □ □ が すべての整数解を表すか(係数が ±(b, −s·a) で、k = 0 のとき 整数解) */
function genAcc(a, b, s, c) {
  return function (vals, raws) {
    const sx = sgOf(raws[1]), sy = sgOf(raws[4]); if (!sx || !sy || ![0, 2, 3, 5].every(function (i) { return isInt(vals[i]); })) return false;
    const px = vals[0], cx = sx * vals[2], py = vals[3], cy = sy * vals[5];
    return a * cx + s * b * cy === c && a * px + s * b * py === 0 && Math.abs(px) === b / gcd(a, b);
  };
}
const GEN_FORM = 'x = □k □ □\ny = □k □ □';
function genAnswers(b, x0, py, y0) { return [N(b), sgn(x0), N(Math.abs(x0)), N(py), sgn(y0), N(Math.abs(y0))]; }
function genMistakes(acc, a, b, s, x0, y0, ans) {
  const py = -s * a;
  return dropAccepted(acc, U.mistakes(ans, [{ answers: genAnswers(b, x0, -py, y0), tag: 'gen-sign', msg: 'y の k の係数の 符号に 注意。代入して 確かめよう(' + a + '×' + b + 'k と 打ち消し合うように)' },
    { answers: genAnswers(a, x0, -s * b, y0), tag: 'gen-swap', msg: 'x の k の係数は y の係数 ' + b + '、y の k の係数は x の係数 ' + a + ' から 作る' },
    { answers: genAnswers(b, -x0, py, -y0), tag: 'fx-sign', msg: '1つの解の 符号が 逆になっているよ。もとの式に 代入して 確かめよう' }]));
}
function genExplain(a, b, s, x0, y0) {
  const py = -s * a;
  return ['1つの解 x = ' + x0 + '、y = ' + y0 + ' を 使うと ' + a + '(' + lin('x', x0) + ') = ' + (-s * b) + '(' + lin('y', y0) + ')',
    a + ' と ' + b + ' は 互いに素だから ' + lin('x', x0) + ' = ' + b + 'k、' + lin('y', y0) + ' = ' + py + 'k',
    'x = ' + b + 'k ' + sgn(x0) + ' ' + Math.abs(x0) + '、y = ' + py + 'k ' + sgn(y0) + ' ' + Math.abs(y0) + '(k は整数)'];
}
/* 1手だけ: x = 1、2、3 の どれかで 解が 見つかる 方程式 */
types['fx-one'] = {
  name: '1次不定方程式の 整数解を 1つ(係数 1けた)', level: 1,
  gen: function (R) {
    const p = pickUntil(function () { const q = coprimePair(R, 2, 9); return [q[0], q[1], R.chance(0.6) ? 1 : -1]; }, function (q) { return !ngPair(q[0], q[1]) && smallSol(q[0], q[1], q[2], 1)[0] <= 3; }, [5, 3, -1]), a = p[0], b = p[1], s = p[2], sol = smallSol(a, b, s, 1), x0 = sol[0], y0 = sol[1], acc = solAcc(a, b, s, 1), ans = [N(x0), N(y0)];
    return {
      text: '方程式 ' + eqStr(a, s, b, 1) + ' の 整数解を 1つ 求めよ。', form: 'x = □, y = □', answers: ans, accept: acc,
      verify: function (vals) { return acc(vals); },
      hint: 'x に 1, 2, 3 を 順に 代入して、y が 整数に なるものを さがす',
      explain: ['x = ' + x0 + ' のとき ' + (s > 0 ? '' : '-') + b + 'y = 1 - ' + (a * x0) + ' = ' + (1 - a * x0), 'y = ' + y0 + '(ほかの 整数解を 答えても 正解)'],
      mistakes: dropAccepted(acc, U.mistakes(ans, [{ answers: [N(x0), N(-y0)], tag: 'fx-sign', msg: 'y の 値の 符号を、もとの 式に 代入して 見直そう' }, { answers: [N(y0), N(x0)], tag: 'fx-swap', msg: 'x と y が 入れかわって いないか 見直そう' }]))
    };
  }
};
types['fx-three'] = {
  name: 'ax − by = 1 の 整数解を つぎつぎに 求める', level: 1,
  gen: function (R, opt) {
    const p = pickUntil(function () { return coprimePair(R, 2, 9); }, function (q) { return !ngPair(q[0], q[1]); }, [5, 3]), a = p[0], b = p[1], s = -1, sol = smallSol(a, b, s, 1), x0 = sol[0], y0 = sol[1];
    /* 1手: 解を 1つ 見て、x が つぎに 大きい 解の y を 答える(答えは 1つ) */
    if (!paper(opt)) {
      const x1 = x0 + b, y1 = y0 + a;
      return {
        text: '方程式 ' + eqStr(a, s, b, 1) + ' の 整数解の 1つは (x, y) = (' + x0 + ', ' + y0 + ') である。x が つぎに 大きい 整数解の y を 答えよ。', form: '(' + x1 + ', □)', answers: [N(y1)],
        verify: function (v) { let x = x0 + 1; while ((a * x - 1) % b !== 0) x++; return x === x1 && a * x - b * v[0] === 1; },
        hint: 'x が ' + b + ' ふえたとき、式の 値を 1 の ままに するには、y を いくつ ふやすかを 考える',
        explain: ['x を ' + b + ' ふやすと y は ' + a + ' ふえる', 'x = ' + x0 + ' + ' + b + ' = ' + x1 + '、y = ' + y0 + ' + ' + a + ' = ' + y1],
        mistakes: U.mistakes([N(y1)], [m1(y0 + b, 'gen-swap', 'y の ふえる 数を、x と y の どちらの 係数から きめるか 見直そう'), m1(y0 - a, 'fx-sign', 'x が ふえたとき、y が ふえるか へるか 見直そう')])
      };
    }
    const ans = [0, 1, 2].reduce(function (o, k) { return o.concat([N(x0 + b * k), N(y0 + a * k)]); }, []);
    const acc = function (v) { if (v.length !== 6 || !v.every(isInt)) return false; const ps = [[v[0], v[1]], [v[2], v[3]], [v[4], v[5]]]; return ps.every(function (q) { return a * q[0] - b * q[1] === 1; }) && new Set(ps.map(function (q) { return q.join(','); })).size === 3; };
    return {
      text: '方程式 ' + eqStr(a, s, b, 1) + ' を満たす 整数 x、y の組を 3つ 求めよ。', form: '(x, y) = (□, □), (□, □), (□, □)', answers: ans, accept: acc, verify: function (v) { return acc(v); },
      hint: 'x に 1, 2, 3, … を 代入する。1つ 見つかれば、x を ' + b + ' ふやすと y は ' + a + ' ふえる',
      explain: ['x = ' + x0 + ' のとき y = ' + y0, 'x を ' + b + ' ふやすと y は ' + a + ' ふえる', '(' + ans[0] + ', ' + ans[1] + '), (' + ans[2] + ', ' + ans[3] + '), (' + ans[4] + ', ' + ans[5] + ') など'],
      mistakes: dropAccepted(acc, U.mistakes(ans, [{ answers: [ans[0], ans[1], ans[0], ans[1], ans[0], ans[1]], tag: 'fx-same', msg: 'ちがう 3つの 整数解を 答えよう' },
        { answers: [0, 1, 2].reduce(function (o, k) { return o.concat([N(x0 + a * k), N(y0 + b * k)]); }, []), tag: 'gen-swap', msg: '2組目からの x と y を いくつずつ ふやしたか、もとの式に 代入して 見直そう' },
        { answers: [ans[0], N(-y0), ans[2], N(-(y0 + a)), ans[4], N(-(y0 + 2 * a))], tag: 'fx-sign', msg: 'y の符号に 注意。代入して 1 になるか 確かめよう' }]))
    };
  }
};
types['fx-general'] = {
  name: '1次不定方程式の 一般解(係数 1けた)', level: 2,
  gen: function (R, opt) {
    const p = pickUntil(function () { return coprimePair(R, 2, 9); }, function (q) { return !ngPair(q[0], q[1]); }, [4, 7]), a = p[0], b = p[1], s = R.chance(0.7) ? 1 : -1, sol = smallSol(a, b, s, 1), x0 = sol[0], y0 = sol[1];
    /* 1手: 解と x の 式を 見て、y の k の 係数だけを 答える(x の 式を 決めて あるので 答えは 1つ) */
    if (!paper(opt)) {
      const py = -s * a;
      return {
        text: '方程式 ' + eqStr(a, s, b, 1) + ' の 整数解の 1つは x = ' + x0 + '、y = ' + y0 + ' である。すべての 整数解を k で 表すとき、空欄に 入る 数を 符号も ふくめて 答えよ(k は整数)。',
        form: 'x = ' + b + 'k + ' + x0 + ', y = □k ' + sgn(y0) + ' ' + Math.abs(y0), answers: [N(py)],
        verify: function (v) { return [-3, -2, -1, 0, 1, 2, 3].every(function (k) { return a * (b * k + x0) + s * b * (v[0] * k + y0) === 1; }); },
        hint: 'もとの 式に 代入したとき、k の 項が 打ち消し合うように する',
        explain: [genExplain(a, b, s, x0, y0)[1], 'y = ' + py + 'k ' + sgn(y0) + ' ' + Math.abs(y0) + ' なので、k の 係数は ' + py],
        mistakes: U.mistakes([N(py)], [m1(-py, 'gen-sign', 'もとの 式に 代入したとき、k の 項が 消えるか 見直そう'), m1(-s * b, 'gen-swap', 'y の k の 係数を、x と y の どちらの 係数から 作るか 見直そう')])
      };
    }
    const acc = genAcc(a, b, s, 1), ans = genAnswers(b, x0, -s * a, y0);
    return {
      text: '方程式 ' + eqStr(a, s, b, 1) + ' の 整数解を すべて求めよ(k は整数)。', form: GEN_FORM, answers: ans, keys: ['+'], accept: acc, verify: function (v, r) { return acc(v, r); },
      hint: 'まず 整数解を 1つ 見つけて、もとの式から 引く',
      explain: genExplain(a, b, s, x0, y0),
      mistakes: genMistakes(acc, a, b, s, x0, y0, ans)
    };
  }
};
/* 2けたの係数の組(互除法の式が 3〜5 行) */
function euclidPair(R) {
  return pickUntil(function () { return [R.int(20, 60), R.int(12, 59)]; }, function (v) { const L = v[0] > v[1] ? steps(v[0], v[1]).length : 0; return L >= 3 && L <= 5 && gcd(v[0], v[1]) === 1 && !ngPair(v[0], v[1]); }, [38, 27]);
}
types['fx-euclid'] = {
  name: '1次不定方程式の 整数解を 1つ(係数 2けた)', level: 2,
  gen: function (R, opt) {
    const v = euclidPair(R), a = v[0], b = v[1], e = egcd(a, b), X = e[0], Y = e[1], s = steps(a, b).filter(function (t) { return t[3] > 0; }), acc = solAcc(a, b, 1, 1), ans = [N(X), N(Y)];
    /* 1手: 互除法を 逆に たどった あとの 式から 解を 読み取る */
    if (!paper(opt)) {
      const eq = a + ' × ' + par(X) + ' + ' + b + ' × ' + par(Y) + ' = 1';
      return {
        text: eq + ' である。方程式 ' + eqStr(a, 1, b, 1) + ' の 整数解を 1つ 答えよ。', form: 'x = □, y = □', answers: ans, accept: acc, verify: function (w) { return acc(w); },
        hint: '2つの 式を ならべて、x と y の ところに ある 数を くらべる',
        explain: [eq + ' と ' + eqStr(a, 1, b, 1) + ' を くらべる', 'x = ' + X + '、y = ' + Y + '(ほかの 整数解でも 正解)'],
        mistakes: dropAccepted(acc, U.mistakes(ans, [{ answers: [N(Math.abs(X)), N(Math.abs(Y))], tag: 'fx-sign', msg: 'かっこの 中の 符号も ふくめて 答えたか 見直そう' }, { answers: [N(Y), N(X)], tag: 'fx-swap', msg: 'x と y が 入れかわって いないか 見直そう' }, { answers: [N(a), N(b)], tag: 'fx-coef', msg: 'x と y の 係数を 答えて いないか 見直そう' }]))
      };
    }
    return {
      text: '方程式 ' + eqStr(a, 1, b, 1) + ' の 整数解を 1つ 求めよ。', form: 'x = □, y = □', answers: ans, accept: acc, verify: function (w) { return acc(w); },
      hint: a + ' と ' + b + ' に 互除法を 使い、余りを 式で表して 逆にたどる',
      explain: [s.map(eqMk).join('、'), '逆にたどると ' + a + ' × ' + par(X) + ' + ' + b + ' × ' + par(Y) + ' = 1', 'x = ' + X + '、y = ' + Y + '(ほかの 整数解でも 正解)'],
      mistakes: dropAccepted(acc, U.mistakes(ans, [{ answers: [N(-X), N(-Y)], tag: 'fx-sign', msg: '代入すると -1 に なっているよ。符号を 確かめよう' }, { answers: [N(Y), N(X)], tag: 'fx-swap', msg: 'x と y が 入れかわっていないかな' }]))
    };
  }
};
types['fx-general-big'] = {
  name: '1次不定方程式の 一般解(係数 2けた。1つの解を 与える)', level: 3,
  gen: function (R) {
    const v = euclidPair(R), a = v[0], b = v[1], e = egcd(a, b), X = e[0], Y = e[1], acc = genAcc(a, b, 1, 1), ans = genAnswers(b, X, -a, Y);
    return {
      text: a + ' × ' + par(X) + ' + ' + b + ' × ' + par(Y) + ' = 1 を 利用して、方程式 ' + eqStr(a, 1, b, 1) + ' の 整数解を すべて求めよ(k は整数)。', form: GEN_FORM, answers: ans, keys: ['+'], accept: acc, verify: function (w, r) { return acc(w, r); },
      hint: 'もとの式から ' + a + ' × ' + par(X) + ' + ' + b + ' × ' + par(Y) + ' = 1 を 引く',
      explain: genExplain(a, b, 1, X, Y),
      mistakes: genMistakes(acc, a, b, 1, X, Y, ans)
    };
  }
};

/* ==================== 魔王の城(第2形態): 互除法の逆算で ax + by = c(大問10型) ==================== */
/* a = b·q1 + r1、b = r1·q2 + r2、r1 = r2·q3 + 1 となる a, b(2けた) */
function backPair(R) {
  return pickUntil(function () { return [R.int(30, 99), R.int(13, 80)]; }, function (v) {
    if (v[0] <= v[1] || ngPair(v[0], v[1])) return false; const s = steps(v[0], v[1]); return s.length === 4 && s[2][3] === 1 && s[1][3] > 1;
  }, [53, 38]);
}
function backData(a, b) {
  const s = steps(a, b), q1 = s[0][2], r1 = s[0][3], q2 = s[1][2], r2 = s[1][3], q3 = s[2][2], P = 1 + q2 * q3, Y = -(q1 * P + q3);
  return { s: s, q1: q1, r1: r1, q2: q2, r2: r2, q3: q3, P: P, Y: Y, euclid: s.map(eqMk).join('\n') };
}
types['gyaku-order'] = {
  name: '互除法を 逆にたどる式の 並べ替え', level: 4,
  gen: function (R) {
    const v = backPair(R), a = v[0], b = v[1], d = backData(a, b);
    return {
      text: '互除法の式を 逆にたどって、' + a + 'x + ' + b + 'y = 1 を満たす 整数を 見つける。式を 正しい順に 並べよ。', expr: d.euclid,
      order: ['1 = ' + d.r1 + ' - ' + d.r2 + ' × ' + d.q3, '= ' + d.r1 + ' - (' + b + ' - ' + d.r1 + ' × ' + d.q2 + ') × ' + d.q3, '= ' + d.r1 + ' × ' + d.P + ' - ' + b + ' × ' + d.q3,
        '= (' + a + ' - ' + b + ' × ' + d.q1 + ') × ' + d.P + ' - ' + b + ' × ' + d.q3, '= ' + a + ' × ' + d.P + ' + ' + b + ' × (' + d.Y + ')'],
      verify: function () { return a * d.P + b * d.Y === 1 && d.r1 * d.P - b * d.q3 === 1; },
      hint: '「余り = 割られる数 − 割る数 × 商」を使い、1 の式の 余りを 1つ前の式で 置きかえて まとめる',
      explain: ['1 = ' + d.r1 + ' - ' + d.r2 + ' × ' + d.q3 + ' から 始め、余り ' + d.r2 + '、' + d.r1 + ' を 順に 置きかえる', '置きかえるたびに、' + b + ' や ' + a + ' のまとまりで 整理する', a + ' × ' + d.P + ' + ' + b + ' × (' + d.Y + ') = 1'],
      mistakes: [{ order: [0, 2, 1, 3, 4], tag: 'gyaku-skip', msg: 'まとめる前に、余り ' + d.r2 + ' を 1つ前の式で 置きかえよう' }, { order: [0, 1, 3, 2, 4], tag: 'gyaku-skip', msg: '余り ' + d.r1 + ' を 置きかえる前に、いったん まとめよう' }]
    };
  }
};
types['gyaku-fill'] = {
  name: '互除法の 逆算の 穴うめ', level: 4,
  gen: function (R) {
    /* 答えの部分は 1行(小さい画面で 入りきらないため)。st = 0:余り ${r2} を 置きかえた式 / st = 1:余り ${r1} も 置きかえた 最後の式 */
    const v = backPair(R), a = v[0], b = v[1], d = backData(a, b), st = R.int(0, 1), first = '1 = ' + d.r1 + ' - ' + d.r2 + ' × ' + d.q3, mid = '1 = ' + d.r1 + ' × ' + d.P + ' - ' + b + ' × ' + d.q3;
    const ans = st === 0 ? [N(d.P), N(d.q3)] : [N(d.P), N(d.Y)];
    return {
      text: '互除法の式を 逆にたどる。空欄に 入る数を 答えよ。', expr: d.euclid + '\n' + (st === 0 ? first : mid),
      form: st === 0 ? '1 = ' + d.r1 + ' × □ - ' + b + ' × □' : '1 = ' + a + ' × □ + ' + b + ' × (□)', answers: ans,
      verify: function (w) { return st === 0 ? d.r1 * w[0] - b * w[1] === 1 && d.r2 === b - d.r1 * d.q2 && w[1] === d.q3 : a * w[0] + b * w[1] === 1 && d.r1 === a - b * d.q1 && w[0] === d.P; },
      hint: st === 0 ? d.r2 + ' = ' + b + ' - ' + d.r1 + ' × ' + d.q2 + ' を 代入して、' + d.r1 + ' と ' + b + ' の まとまりで 整理する' : d.r1 + ' = ' + a + ' - ' + b + ' × ' + d.q1 + ' を 代入して、' + a + ' と ' + b + ' の まとまりで 整理する',
      explain: st === 0 ? [first + ' = ' + d.r1 + ' - (' + b + ' - ' + d.r1 + ' × ' + d.q2 + ') × ' + d.q3, '= ' + d.r1 + ' × ' + d.P + ' - ' + b + ' × ' + d.q3]
        : [mid + ' = (' + a + ' - ' + b + ' × ' + d.q1 + ') × ' + d.P + ' - ' + b + ' × ' + d.q3, '= ' + a + ' × ' + d.P + ' + ' + b + ' × (' + d.Y + ')'],
      mistakes: U.mistakes(ans, st === 0 ? [{ answers: [N(d.q2 * d.q3), '*'], tag: 'gyaku-one', msg: d.r1 + ' は もとから 1つ あるので、' + d.q2 + ' × ' + d.q3 + ' に 1 を 足そう' }]
        : [{ answers: ['*', N(-d.Y)], tag: 'gyaku-sign', msg: b + ' のまとまりの 係数の 符号に 注意。- ' + b + ' × … を まとめると 負になる' },
          { answers: ['*', N(-(d.q1 + d.q3))], tag: 'gyaku-dist', msg: '(' + a + ' - ' + b + ' × ' + d.q1 + ') × ' + d.P + ' の かっこを はずすとき、' + d.q1 + ' にも ' + d.P + ' を かけよう' }])
    };
  }
};
types['gyaku-c'] = {
  name: 'ax + by = 1 の式を c 倍して ax + by = c の 整数解', level: 4,
  gen: function (R) {
    const v = backPair(R), a = v[0], b = v[1], d = backData(a, b), c = R.pick([2, 3, 4, 5]), acc = solAcc(a, b, 1, c), ans = [N(c * d.P), N(c * d.Y)];
    return {
      text: a + ' × ' + d.P + ' + ' + b + ' × (' + d.Y + ') = 1 を 利用して、方程式 ' + eqStr(a, 1, b, c) + ' の 整数解を 1つ 求めよ。', form: 'x = □, y = □', answers: ans, accept: acc, verify: function (w) { return acc(w); },
      hint: '1 になる式の 両辺を ' + c + ' 倍する',
      explain: ['両辺を ' + c + ' 倍すると ' + a + ' × ' + (c * d.P) + ' + ' + b + ' × (' + (c * d.Y) + ') = ' + c, 'x = ' + (c * d.P) + '、y = ' + (c * d.Y) + '(ほかの 整数解でも 正解)'],
      mistakes: dropAccepted(acc, U.mistakes(ans, [{ answers: [N(d.P), N(d.Y)], tag: 'gyaku-c', msg: 'それは = 1 の解。両辺を ' + c + ' 倍しよう' }, { answers: [N(c * d.P), N(d.Y)], tag: 'gyaku-c-half', msg: 'y も ' + c + ' 倍しよう' }]))
    };
  }
};

/* ==================== 失われた整数の地下迷宮(発展。考査範囲外) ==================== */
types['hx-gcd3'] = {
  name: '[発展] 3つの数の 最大公約数', level: 5,
  gen: function (R) {
    const v = pickUntil(function () { const g = R.int(3, 30), m = [R.int(2, 15), R.int(2, 15), R.int(2, 15)]; return [g * m[0], g * m[1], g * m[2], g]; },
      function (v) { const g3 = gcd(gcd(v[0], v[1]), v[2]); return g3 === v[3] && v[0] <= 450 && v[1] <= 450 && v[2] <= 450 && new Set(v.slice(0, 3)).size === 3 && gcd(v[0], v[1]) !== v[3] && !ngPair(v[0], v[1]) && !ngPair(v[1], v[2]) && !ngPair(v[0], v[2]); }, [84, 126, 210, 42]);
    const a = v[0], b = v[1], c = v[2], g = v[3], g2 = gcd(a, b);
    return {
      text: '3つの数 ' + a + '、' + b + '、' + c + ' の 最大公約数を 求めよ。', form: '□', answers: [N(g)], num: [gcdSub(gcdSub(a, b), c)],
      hint: 'まず 2つの数の 最大公約数を 求め、それと 3つ目の数の 最大公約数を 求める',
      explain: [a + ' と ' + b + ' の 最大公約数は ' + g2, g2 + ' と ' + c + ' の 最大公約数は ' + g],
      mistakes: U.mistakes([N(g)], [m1(g2, 'gcd3-two', '3つ目の数 ' + c + ' も 割り切れるか 確かめよう')])
    };
  }
};
types['hx-nosol'] = {
  name: '[発展] 整数解を もたない 1次方程式を 選ぶ', level: 5,
  gen: function (R) {
    const eqs = pickUntil(function () {
      return [0, 1, 2, 3].map(function () { const d = R.pick([1, 2, 3, 4, 5, 6]), p = coprimePair(R, 2, 12); return [d * p[0], d * p[1], R.int(2, 30)]; });
    }, function (es) { const no = es.filter(function (e) { return e[2] % gcd(e[0], e[1]) !== 0; }).length; return no >= 1 && no <= 3 && !es.some(function (e) { return ngPair(e[0], e[1]); }) && new Set(es.map(function (e) { return e.join(','); })).size === 4; }, [[6, 9, 4], [4, 7, 5], [10, 15, 25], [8, 12, 6]]);
    const has = function (e) { for (let x = -60; x <= 60; x++) if ((e[2] - e[0] * x) % e[1] === 0) return true; return false; };
    return {
      text: '次の 方程式のうち、整数解を もたないものを すべて選べ。',
      choices: eqs.map(function (e) { const g = gcd(e[0], e[1]), t = eqStr(e[0], 1, e[1], e[2]); return e[2] % g !== 0 ? chOk(t) : chNg(t, 'nosol-has', t + ' は 整数解を もつよ(' + e[0] + ' と ' + e[1] + ' の 最大公約数 ' + g + ' が ' + e[2] + ' を 割り切る)'); }),
      verify: function () { return eqs.every(function (e) { return has(e) === (e[2] % gcd(e[0], e[1]) === 0); }); },
      hint: 'ax + by の値は いつも a と b の 最大公約数 g の 倍数。c が g で 割り切れないと 解はない',
      explain: ['ax + by は a と b の 最大公約数 g の 倍数', 'c が g で 割り切れないものは 整数解を もたない']
    };
  }
};
types['hx-word'] = {
  name: '[発展] 文章題:2種類の品物の 買い方の数', level: 5,
  gen: function (R) {
    const v = pickUntil(function () { return [R.int(3, 15) * 10, R.int(3, 15) * 10, R.int(30, 120) * 10]; }, function (v) {
      if (v[0] === v[1]) return false; let n = 0; for (let x = 1; x * v[0] < v[2]; x++) if ((v[2] - v[0] * x) % v[1] === 0) n++; return n >= 2 && n <= 9;
    }, [50, 80, 1000]);
    const a = v[0], b = v[1], c = v[2], sols = [];
    for (let x = 1; x * a < c; x++) if ((c - a * x) % b === 0) sols.push([x, (c - a * x) / b]);
    let n2 = 0; for (let x = 1; x <= c; x++) for (let y = 1; y <= c; y++) if (a * x + b * y === c) n2++;
    let z = 0; for (let x = 0; x * a <= c; x++) if ((c - a * x) % b === 0) z++;
    return {
      text: '1個 ' + a + ' 円の 品物 A と 1個 ' + b + ' 円の 品物 B を、どちらも 1個以上 買って、代金を ちょうど ' + c + ' 円にする。A と B の 個数の組は 何通りあるか。', form: '□ 通り', answers: [N(sols.length)], num: [n2],
      hint: 'A を x 個、B を y 個 とすると ' + a + 'x + ' + b + 'y = ' + c + '。x、y は 自然数',
      explain: [a + 'x + ' + b + 'y = ' + c + ' を満たす 自然数の組', '(x, y) = ' + sols.map(function (s) { return '(' + s[0] + ', ' + s[1] + ')'; }).join(', '), sols.length + ' 通り'],
      mistakes: U.mistakes([N(sols.length)], [m1(z, 'word-zero', '「どちらも 1個以上」だから、0 個の場合は 入れないよ')])
    };
  }
};
types['hx-general-c'] = {
  name: '[発展] ax + by = c(c ≧ 2)の 一般解', level: 5,
  gen: function (R) {
    /* y₀ = 0 になる組は 「+ 0」の形になるので 使わない */
    const p = pickUntil(function () { const q = coprimePair(R, 2, 15); return [q[0], q[1], R.int(2, 9)]; }, function (q) { return !ngPair(q[0], q[1]) && smallSol(q[0], q[1], 1, q[2])[1] !== 0; }, [5, 7, 3]), a = p[0], b = p[1], c = p[2], sol = smallSol(a, b, 1, c), x0 = sol[0], y0 = sol[1];
    const acc = genAcc(a, b, 1, c), ans = genAnswers(b, x0, -a, y0);
    return {
      text: '方程式 ' + eqStr(a, 1, b, c) + ' の 整数解を すべて求めよ(k は整数)。', form: GEN_FORM, answers: ans, keys: ['+'], accept: acc, verify: function (w, r) { return acc(w, r); },
      hint: 'まず 整数解を 1つ 見つける(= 1 の解を ' + c + ' 倍しても よい)',
      explain: genExplain(a, b, 1, x0, y0),
      mistakes: dropAccepted(acc, U.mistakes(ans, [{ answers: genAnswers(b, x0, a, y0), tag: 'gen-sign', msg: 'y の k の係数の 符号に 注意' }, { answers: genAnswers(a, x0, -b, y0), tag: 'gen-swap', msg: 'x の k の係数は y の係数 ' + b + ' から 作る' }]))
    };
  }
};
types['hx-lcm-gj'] = {
  name: '[発展] 互除法で 最大公約数を求めて 最小公倍数', level: 5,
  gen: function (R) {
    const v = pickUntil(function () { return gjPair(R, 3, 4, 999, 100); }, function (v) { return v[2] >= 7 && v[0] * v[1] / v[2] <= 99999; }, [391, 323, 17]);
    const a = v[0], b = v[1], g = v[2], l = a * b / g;
    let lm = a; while (lm % b) lm += a;
    return {
      text: a + ' と ' + b + ' の 最小公倍数を 求めよ。', form: '□', answers: [N(l)], num: [lm],
      hint: '互除法で 最大公約数 g を求めると、最小公倍数は (2つの数の積) ÷ g',
      explain: ['互除法で 最大公約数は ' + g, '最小公倍数は ' + a + ' × ' + b + ' ÷ ' + g + ' = ' + l],
      mistakes: U.mistakes([N(l)], [m1(a * b, 'lcm-product', '2つの数の積を 最大公約数で 割ろう'), m1(g, 'lcm-gcd', 'それは 最大公約数だよ')])
    };
  }
};


/* 互除法の カードの 図(2026-12-23 先生の承認ずみ):カードの 例と 同じ 91 と 65。
   1つ目 = 1辺 65 の 正方形を 1個 取ると 幅 26 が 余る / 2つ目 = 26 を 2個、13 を 2個 取ると ちょうど なくなる。
   図の 65・26・13 と 例の 式の 65・26・13 は 同じ色(黄・水色・緑 = エンジンの 図の 色 acc・acc2・acc3)。色が そろって いるかは tests/check.js が 調べる */
const C65 = TX`\textcolor{#f8d820}{65}`, C26 = TX`\textcolor{#3cbcfc}{26}`, C13 = TX`\textcolor{#58d854}{13}`;
function cardFigCave() {
  const box = function (x, y, w, h, o) { return Object.assign({ t: 'poly', pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] }, o || {}); };
  const tx = function (x, y, s, o, tex) { return Object.assign({ t: 'text', p: [x, y], s: s, tex: tex || s }, o || {}); };
  return [
    { type: 'geo', pad: 6, maxH: 128, view: [-50, 0, 141, 77], items: [
      box(65, 0, 26, 65, { fill: true, color: 'acc2', w: 2 }), box(0, 0, 65, 65, { color: 'acc', w: 2.2 }),
      tx(45.5, 71.5, '91'), tx(-7.5, 32.5, '65', { color: 'acc' }), tx(32.5, 32.5, '1辺 65', { color: 'acc' }, TX`\text{1辺}\ 65`), tx(78, 32.5, '26', { color: 'acc2' }), tx(113, 32.5, '余り 26', { color: 'acc2' }, TX`\text{余り}\ 26`)] },
    { type: 'geo', pad: 6, maxH: 112, view: [-50, 0, 141, 65], items: [
      box(0, 0, 65, 65, { color: 'acc' }), box(65, 39, 26, 26, { color: 'acc2', w: 2 }), box(65, 13, 26, 26, { color: 'acc2', w: 2 }),
      box(65, 0, 13, 13, { color: 'acc3', w: 2 }), box(78, 0, 13, 13, { color: 'acc3', w: 2 }),
      tx(32.5, 32.5, '65', { color: 'acc' }), tx(78, 52, '26', { color: 'acc2' }), tx(78, 26, '26', { color: 'acc2' }),
      tx(71.5, 6.5, '13', { color: 'acc3', size: 10 }), tx(84.5, 6.5, '13', { color: 'acc3', size: 10 }), tx(113, 6.5, '余り 0', {}, TX`\text{余り}\ 0`)] }];
}

/* ==================== 敵の絵(数学A 2学期期末コースの絵を 色だけ かえて使う) ==================== */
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
  // 東の草原(約数・最大公約数・割り算)
  yakusura: zako('やくすうコロコロ', 'koro', ['yaku-list'], { swap: { C: 'L', B: 'd' } }),
  koubat: zako('こうやくバット', 'komori', ['kouyaku'], { swap: { r: 'b', R: 'B' } }),
  saimogu: zako('さいだいモグラ', 'mogura', ['gcd-small']),
  warigani: zako('わりざんガニ', 'kani', ['div-small']),
  // 西の草原(素因数分解・最小公倍数・代入)
  bunhari: zako('ぶんかいハリネズミ', 'hari', ['soinsuu']),
  baifuku: zako('ばいすうフクロウ', 'mimizuku', ['lcm-small']),
  daidice: zako('だいにゅうダイス', 'dice', ['fx-sub']),
  // 約数の森
  m_pira: zako('そいんすうピラミン', 'pira', ['soinsuu-big', 'kouyaku-big'], { level: 3, hp: 1, atk: 1 }),
  m_kumo: zako('しすうグモ', 'kumo', ['fac-gcd', 'soinsuu-big'], { level: 4, hp: 1.2, atk: 1, swap: { v: 'd', V: 'L' } }),
  m_boss: { name: '森の主ヤクスウジュ', sprite: 'b_ryu', boss: true, level: 6, hp: 6, atk: 1.2, line: '森の主ヤクスウジュ。約数の ひとつも 見落とさぬ者だけが、この森を ぬけられる!', swap: { l: 'n', L: 'N', d: 'K' },
    types: [{ type: 'kouyaku-big', opt: { boss: 1 } }, { type: 'soinsuu-big', opt: { boss: 1 } }, 'fac-gcd', 'yaku-list', 'gcd-small'] },
  // 互除法の洞窟
  c_kani: zako('あまりガニ', 'kani', ['div-eq'], { level: 5, hp: 1, atk: 1, swap: { R: 'O', r: 'N' } }),
  c_golem: zako('ごじょゴーレム', 'golem', ['gj-gcd', 'gj-fill'], { level: 6, hp: 1.2, atk: 1 }),
  c_robo: zako('くりかえしロボ', 'robo', ['gj-fill', 'gj-gcd', 'div-eq'], { level: 7, hp: 1.3, atk: 1, swap: { G: 'N', g: 'n', B: 'R' } }),
  c_boss: { name: '洞窟の親方アマリノフ', sprite: 'b_oyakata', boss: true, level: 8, hp: 6, atk: 1.2, line: 'わしは 洞窟の親方アマリノフ。割って 割って 割りつくせ。余りが 0 になるまでな!',
    types: ['div-eq', { type: 'gj-fill', opt: { boss: 1 } }, { type: 'gj-gcd', opt: { boss: 1 } }, 'fac-gcd'] },
  // 互いに素の塔
  t_ring: zako('ソナリング', 'ring', ['coprime-list'], { level: 8, hp: 1, atk: 1, swap: { Y: 'T' } }),
  t_knight: zako('たがいにソナイト', 'knight', ['coprime-select', 'coprime-list'], { level: 9, hp: 1.2, atk: 1 }),
  t_gar: zako('かぞえガーゴイル', 'gargoyle', ['coprime-count', 'coprime-select'], { level: 10, hp: 1.3, atk: 1 }),
  t_boss: { name: '塔の王ソナキング', sprite: 'b_twin', boss: true, level: 11, hp: 6, atk: 1.2, line: '塔の王ソナキング。最大公約数 1 の 真の意味、見せてもらおう!', swap: { Y: 'T', B: 'V', b: 'v' },
    types: [{ type: 'coprime-list', opt: { boss: 1 } }, { type: 'coprime-select', opt: { boss: 1 } }, { type: 'coprime-count', opt: { boss: 1 } }, { type: 'gj-gcd', opt: { boss: 1 } }] },
  // 不定方程式の神殿
  s_rei: zako('ふていレイス', 'rei', ['fx-one', 'fx-three', 'fx-general'], { level: 10, hp: 1, atk: 1 }),
  s_madou: zako('いっぱんかい魔道士', 'madoushi', ['fx-one', 'fx-general', { type: 'fx-three', opt: { paper: 1 } }, { type: 'fx-general', opt: { paper: 1 } }], { level: 11, hp: 1.2, atk: 1 }),
  s_knight: zako('ぎゃくさん騎士', 'knight', ['fx-euclid', { type: 'fx-general', opt: { paper: 1 } }, { type: 'fx-euclid', opt: { paper: 1 } }], { level: 12, hp: 1.3, atk: 1, swap: { C: 'T', W: 'W', G: 'C', g: 'B' } }),
  s_boss: { name: '神殿の主フテイホウテイ', sprite: 'b_poly', boss: true, level: 14, hp: 7, atk: 1.2, line: 'われは 神殿の主フテイホウテイ。解は 無数に ある。そのすべてを 言い表せるか。', swap: { T: 'P', t: 'p' },
    types: [{ type: 'fx-three', opt: { paper: 1 } }, { type: 'fx-general', opt: { paper: 1 } }, { type: 'fx-euclid', opt: { paper: 1 } }, 'fx-general-big'] },
  // 魔王の城(各エリアの上位種)
  g_bat: zako('城の衛兵・ブラッドバット', 'komori', [{ type: 'fac-gcd', opt: { paper: 1 } }, { type: 'kouyaku-big', opt: { paper: 1 } }, { type: 'soinsuu-big', opt: { paper: 1 } }], { level: 20, hp: 1.2, atk: 1, swap: { r: 'v', R: 'p' } }),
  g_golem: zako('城の衛兵・アイアンゴーレム', 'golem', [{ type: 'gj-fill', opt: { paper: 1 } }, { type: 'gj-gcd', opt: { paper: 1 } }, { type: 'div-eq', opt: { paper: 1 } }], { level: 20, hp: 1.3, atk: 1, swap: { G: 'B', g: 'b' } }),
  g_ring: zako('城の衛兵・ダークリング', 'ring', [{ type: 'coprime-select', opt: { paper: 1 } }, { type: 'coprime-count', opt: { paper: 1 } }], { level: 21, hp: 1.3, atk: 1, swap: { Y: 'R' } }),
  g_madou: zako('城の衛兵・シャドウ魔道士', 'madoushi', [{ type: 'fx-three', opt: { paper: 1 } }, { type: 'fx-general', opt: { paper: 1 } }, { type: 'fx-euclid', opt: { paper: 1 } }, 'fx-general-big'], { level: 21, hp: 1.4, atk: 1, swap: { B: 'K', b: 'G' } }),
  maou: { name: '整数魔王セイスウガルド', sprite: 'b_maou', boss: true, level: 23, hp: 8, atk: 1.2, line: 'われこそは 整数魔王セイスウガルド。割り切れるか、割り切れぬか……すべては わが手の中!', swap: { v: 'n', V: 'N' },
    /* 第1形態: 軽い 問題(1手)と 考査の 流れの 問題を 半分ずつ(2026-12-25 先生の承認ずみ) */
    types: ['fac-gcd', 'gj-fill', 'gj-gcd', 'coprime-count', 'fx-three',
      { type: 'gj-gcd', opt: { paper: 1 } }, { type: 'coprime-select', opt: { paper: 1 } }, { type: 'coprime-count', opt: { paper: 1 } }, { type: 'fx-general', opt: { paper: 1 } }, 'fx-general-big'],
    phase2: { name: '真・整数魔王セイスウガルド', line: '互除法を 逆にたどれる者は 少ない……ここからが 本当の 学年末考査だ!', swap: { v: 'r', V: 'R', G: 'g', g: 'K', R: 'Y' }, types: ['gyaku-order', 'gyaku-fill', 'gyaku-c'] } },
  // 隠し
  h_rei: zako('三つ子の約数霊', 'rei', ['hx-gcd3', 'hx-lcm-gj'], { level: 25, hp: 1.2, atk: 1, swap: { p: 'v', W: 'R' } }),
  h_ring: zako('解なしの亡霊', 'ring', ['hx-nosol', 'hx-general-c'], { level: 26, hp: 1.3, atk: 1, swap: { Y: 'p' } }),
  h_madou: zako('文章題の語り部', 'madoushi', ['hx-word', 'hx-general-c'], { level: 26, hp: 1.3, atk: 1 }),
  guard: { name: '失われた整数の番人', sprite: 'b_guard', boss: true, level: 28, hp: 7, atk: 1.2, line: 'わたしは 失われた整数の番人。教科書の 外へ ようこそ。覚悟は あるか。', swap: { b: 'v', B: 'p' },
    types: ['hx-gcd3', 'hx-nosol', 'hx-word', 'hx-general-c', 'hx-lcm-gj'] }
};

/* ==================== マップ ==================== */
/* おとも(勝つと 仲間に なる 敵)の 助け: hiso = ひそひそ、tate = たて、teate = てあて。並び順は 記録のことばに 入る。公開したあとは 変えない(敵を 足すときは 末尾に)*/
const otomo = {
  yakusura: 'tate', koubat: 'hiso', saimogu: 'teate', warigani: 'tate', bunhari: 'tate', baifuku: 'hiso', daidice: 'teate', m_pira: 'teate',
  m_kumo: 'hiso', c_kani: 'tate', c_golem: 'hiso', c_robo: 'teate', t_ring: 'teate', t_knight: 'tate', t_gar: 'hiso', s_rei: 'hiso',
  s_madou: 'teate', s_knight: 'tate', g_bat: 'hiso', g_golem: 'tate', g_ring: 'tate', g_madou: 'teate', h_rei: 'hiso', h_ring: 'tate',
  h_madou: 'teate'
};
const maps = {
  town: { bgm: 'town',
    rows: ['TTTTTTTTTTTTTTT', 'T,hhh.,.hhh.,.T', 'T.hih...hch...T', 'T..=.....=....T', 'T..=======....T', 'T.,....=...hhhT', 'T......=...hphT', 'T.k....=....=.T', 'T......======.T', 'T..v...=...,..T', 'T.,....=......T', 'TTTTTTTxTTTTTTT', 'TTTTTTTTTTTTTTT'],
    legend: {
      i: { tile: 'wood', solid: true, npc: { pal: { 1: 'R', 2: 'N', h: 'y' } }, event: { type: 'inn' } },
      c: { tile: 'wood', solid: true, npc: { pal: { 1: 'W', 2: 'W', h: 'g' } }, event: { type: 'church' } },
      p: { tile: 'wood', solid: true, npc: { pal: { 1: 'l', 2: 'N', h: 'K' } }, event: { type: 'shop' } },
      k: { tile: 'grass', solid: true, npc: { pal: { 1: 'Y', 2: 'B', h: 'N' } }, event: { type: 'talk', lines: ['こども「東の草原は 約数と 割り算、西の草原は 素因数分解と 不定方程式の モンスターが 出るよ!」', 'こども「不定方程式の 整数解は たくさん あるよ。どれを 答えても 正解なんだって」'] } },
      v: { tile: 'grass', solid: true, npc: { pal: { 1: 'p', 2: 'g', h: 'W' } }, event: { type: 'talk', lines: ['長老「互除法は 割り算の くり返しじゃ。余りが 0 になったときの 割る数を 忘れるでないぞ」', '長老「ボスは 目安レベルに 届かぬうちは まず 勝てん。草原で きたえるのじゃ」', '長老「4つの ダンジョンの 主を たおせば、北の 魔王の城の 封印が 解けるという……」'] } },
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
      s: { tile: 'sign', solid: true, event: { type: 'sign', text: '【道しるべ】\n北:魔王の城 / 東:約数と割り算の草原(互除法の洞窟・互いに素の塔)\n西:素因数分解と方程式の草原(約数の森・不定方程式の神殿)' } } } }
};
const SEAL4 = ['boss:m_boss', 'boss:c_boss', 'boss:t_boss', 'boss:s_boss'];
const dungeons = {
  mori: { name: '約数の森', unit: '約数・素因数分解・最大公約数', level: 3, theme: 'forest', boss: 'm_boss', floors: [{ enemies: ['m_pira'] }, { enemies: ['m_pira', 'm_kumo'] }] },
  cave: { name: '互除法の洞窟', unit: '割り算の式・ユークリッドの互除法', level: 5, theme: 'cave', boss: 'c_boss', floors: [{ enemies: ['c_kani', 'c_golem'] }, { enemies: ['c_golem', 'c_robo'] }],
    hidden: { need: ['boss:maou'], to: 'meikyu', openText: '互除法の洞窟の 奥で、封印の扉が ひらく 音がした……。' } },
  tower: { name: '互いに素の塔', unit: '互いに素・互いに素な数の個数', level: 8, theme: 'tower', boss: 't_boss', floors: [{ enemies: ['t_ring'] }, { enemies: ['t_ring', 't_knight'] }, { enemies: ['t_knight', 't_gar'] }] },
  shinden: { name: '不定方程式の神殿', unit: '1次不定方程式(整数解・一般解)', level: 10, theme: 'shinden', paper: true, boss: 's_boss', floors: [{ enemies: ['s_rei'] }, { enemies: ['s_rei', 's_madou'] }, { enemies: ['s_madou', 's_knight'] }] },
  castle: { name: '魔王の城', unit: '全範囲の総合(考査本番レベル。魔王は 互除法の逆算)', level: 20, theme: 'castle', paper: true, boss: 'maou', need: SEAL4,
    needText: '城門は 4つの封印で とざされている。\n4つの ダンジョンの ボスを すべて たおすと ひらくようだ。', openText: '4つの封印が 解けた! 北の 魔王の城の 門が ひらいた!',
    floors: [{ enemies: ['g_bat', 'g_golem'] }, { enemies: ['g_ring', 'g_madou'] }, { enemies: ['g_bat', 'g_golem', 'g_ring', 'g_madou'] }] },
  meikyu: { name: '失われた整数の地下迷宮', unit: '教科書の先(3つの数の最大公約数・解をもたない方程式・文章題 など)', level: 25, theme: 'meikyu', boss: 'guard', extra: true,
    floors: [{ enemies: ['h_rei', 'h_ring'] }, { enemies: ['h_ring', 'h_madou'] }] }
};

M.registerCourse({
  id: 'suuA-3gakki-gakunenmatsu',
  /* 育成ゲーム(pet.js)用: 草原の型が どの単元(ダンジョン)の 基本問題か。RPG では 使わない */
  /* from: すうがくペットの記録を 引き継ぐ 前のコース(はじめて開いたときに 1回だけ。pet.js の migrateSave) */
  pet: { from: 'suuA-2gakki-kimatsu', basic: { 'yaku-list': 'mori', 'kouyaku': 'mori', 'soinsuu': 'mori', 'lcm-small': 'mori', 'div-small': 'cave', 'gcd-small': ['cave', 'tower'], 'fx-sub': 'shinden' } },
  /* 公式の巻物(道具屋で 買い、メニューの「どうぐ」から 読む)。並び順は 記録のことばに 入るので 足すときは 末尾に(5つまで) */
  scrolls: [
    { id: 'mori', name: '約数の巻物', price: 300, lines: ['公約数は 最大公約数の 約数', '最大公約数:共通な素因数を 指数の小さいほうで 取り出して かける', '最小公倍数:すべての素因数を 指数の大きいほうで 取り出して かける'] },
    { id: 'cave', name: '互除法の巻物', price: 300, lines: ['a = bq + r(0 ≦ r < b)のとき、a と b の最大公約数 = b と r の最大公約数', '余りで 割ることを くり返し、余りが 0 になったときの 割る数が 最大公約数'] },
    { id: 'tower', name: '互いに素の巻物', price: 300, lines: ['a と b が 互いに素 ⇔ 最大公約数が 1', 'となり合う 2つの整数は 互いに素', 'N と互いに素な数:N の素因数の どれでも 割り切れない数'] },
    { id: 'shinden', name: '不定方程式の巻物', price: 300, lines: ['ax + by = 1(a と b は 互いに素)の 整数解を 1つ 見つける(代入 か 互除法の逆算)', 'すべての整数解:x = bk + x_0、y = -ak + y_0(k は整数)', 'ax + by = c は、= 1 の解を c 倍すると 1つの解になる'] }],
  /* 公式カード(入力画面の「📖公式」・解説の ボタンで 見る。無料・何度でも)。2026-12-19 先生の承認ずみ。
     カードID = ダンジョンID。ダンジョンと 草原の 型には 自動で 付く(engine.js の cardMap)。城だけの 型は cardOf で 指定。発展(隠しダンジョン)には 付けない。
     文面は KaTeX の 書き方(2026-12-19 先生の承認ずみ):$…$ の 中が 数式、日本語は $ の 外か \text{…} */
  cards: {
    mori: { name: '約数・最大公約数・最小公倍数',
      lines: [TX`最大公約数:公約数の中で いちばん大きい数(約数を 書き出して、共通なものを 探す)`,
        TX`最小公倍数:正の公倍数の中で いちばん小さい数(大きいほうの数の 倍数を 順に 調べる)`,
        TX`素因数分解:小さい素数(2, 3, 5, 7, …)で 割れるだけ 割る`,
        TX`最大公約数:共通な素因数を 指数の小さいほうで 取り出して かける`,
        TX`最小公倍数:すべての素因数を 指数の大きいほうで 取り出して かける`],
      ex: [TX`$72 = 2^3 \times 3^2$、$60 = 2^2 \times 3 \times 5$`,
        TX`最大公約数 $2^2 \times 3 = 12$、最小公倍数 $2^3 \times 3^2 \times 5 = 360$`] },
    cave: { name: 'ユークリッドの互除法', figs: cardFigCave(),
      lines: [TX`$a$ を $b$ で 割った 商を $q$、余りを $r$ とすると $a = bq + r$($a > b$)`,
        TX`($a$ と $b$ の 最大公約数)$=$($b$ と $r$ の 最大公約数)`,
        TX`割る数を 余りで 割る ことを くり返し、余りが 0 に なったときの 割る数が 最大公約数`],
      ex: [TX`$91 = ${C65} \times 1 + ${C26}$、$${C65} = ${C26} \times 2 + ${C13}$、$${C26} = ${C13} \times 2 + 0$`,
        TX`91 と 65 の 最大公約数は 13`] },
    tower: { name: '互いに素',
      lines: [TX`$a$ と $b$ の 最大公約数が 1 のとき、$a$ と $b$ は 互いに素 という`,
        TX`素因数分解して、共通な素因数が なければ 互いに素`,
        TX`となり合う 2つの整数は 互いに素`,
        TX`$N$ と 互いに素な数:$N$ の 素因数の どれでも 割り切れない数`],
      ex: [TX`$8 = 2^3$、$15 = 3 \times 5$ は 共通な素因数が ないので 互いに素`,
        TX`$12 = 2^2 \times 3$ と 互いに素な数は、2 でも 3 でも 割り切れない数(2以上では 5, 7, 11, …)`] },
    shinden: { name: '1次不定方程式',
      lines: [TX`$ax + by = 1$ の 整数解を 1つ 見つける(数を 代入する か、互除法を 逆に たどる)`,
        TX`もとの式から、1つの解を 入れた 式を 引く`,
        TX`$a(x - x_0) = -b(y - y_0)$ で、$a$ と $b$ は 互いに素 だから $x - x_0$ は $b$ の 倍数 → $x - x_0 = bk$ とおく`,
        TX`$ax + by = c$ は、$= 1$ の 解を $c$ 倍すると 1つの解に なる`],
      ex: [TX`$3x + 5y = 1$ の 解の1つは $x = 2$、$y = -1$`,
        TX`$3(x - 2) = -5(y + 1)$ より $x - 2 = 5k$、$y + 1 = -3k$`,
        TX`すべての整数解は $x = 5k + 2$、$y = -3k - 1$($k$ は整数)`] }
  },
  cardOf: { 'gyaku-order': ['cave', 'shinden'], 'gyaku-fill': ['cave', 'shinden'], 'gyaku-c': 'shinden', 'gcd-small': 'mori' },
  noRepeat: true,                                    // 戦闘で 同じ問題(数字まで 同じ)を 2回 続けて 出さない(engine.js の freshQuestion)
  /* 重い問題(計算用紙で 3手 以上)。同じ 戦闘で 3問 続けて 出さない(engine.js の HEAVY。2026-12-25 先生の承認ずみ)。第2形態では gyaku-c が 軽い 問題 */
  heavy: ['gj-gcd{"paper":1}', 'gj-fill{"paper":1}', 'coprime-count{"paper":1}', 'fx-general{"paper":1}', 'fx-euclid{"paper":1}', 'fx-general-big', 'gyaku-order', 'gyaku-fill'],
  title: '数学A 学年末クエスト',
  subtitle: '整数の性質(約数・最大公約数・互除法・互いに素・1次不定方程式)',
  start: { map: 'town', x: 7, y: 9 },
  intro: ['ここは はじまりの町。', '{n}は 学年末考査という 最後の試練に そなえ、旅に 出ることに した。',
    '町の南から 外に出よう。東の草原は 約数と 割り算、西の草原は 素因数分解と 方程式の 修行場だ。\n(歩く:行きたい場所を タップ / 右上の「メニュー」で 十字キーも出せる)'],
  levelCap: { base: 30, extended: 40, extendFlag: 'boss:maou' },
  tiles: { i_shrine: { under: 'grass', mirror: true, rows: ['........', '......YY', '....YYYY', '..YYYYYY', '.yyyyyyy', '..WW..WW', '..WW..WW', '..WW..WW', '..WW..WW', '..WW..WW', '..WW..WW', 'gggggggg','gGGGGGGG', 'gggggggg', '........', '........'] } },
  themes: { shinden: { id: 'shinden', floor: 'floor_tower', wall: 'wall_castle', swap: { v: 'y', V: 'E' }, bg: ['#1c1400', '#a88400', '#f8d878'] } },
  zones: { east: { enemies: ['yakusura', 'koubat', 'saimogu', 'warigani'] }, west: { enemies: ['bunhari', 'baifuku', 'daidice'] } },
  maps: maps, dungeons: dungeons, enemies: enemies, otomo: otomo, sprites: sprites, types: types,
  /* 称号。name は いつでも変えられる(id と 並び順は 公開後に 変えない) */
  titles: {
    level: [{ lv: 1, name: '見習い数え人' }, { lv: 5, name: '約数の旅人' }, { lv: 10, name: '素因数の使い手' }, { lv: 15, name: '互除法の職人' }, { lv: 20, name: '互いに素の匠' },
      { lv: 25, name: '不定方程式の賢者' }, { lv: 30, name: '整数の勇者' }, { lv: 35, name: '整数を統べる者' }, { lv: 40, name: '伝説の整数マスター' }],
    special: [
      { id: 'mori', name: 'ヤクスウジュを討ちし者', cond: { boss: 'm_boss' } }, { id: 'cave', name: 'アマリノフに認められし者', cond: { boss: 'c_boss' } },
      { id: 'tower', name: 'ソナキングを退けし者', cond: { boss: 't_boss' } }, { id: 'shinden', name: 'フテイホウテイを解きし者', cond: { boss: 's_boss' } },
      { id: 'maou', name: '魔王セイスウガルドを破りし覇者', cond: { boss: 'maou' } }, { id: 'meikyu', name: '失われた整数を継ぐ者', cond: { boss: 'guard' } },
      { id: 'combo10', name: '十連撃の達人', cond: { combo: 10 } }, { id: 'streak7', name: '毎日の求道者', cond: { streak: 7 } }]
  }
});
})();
