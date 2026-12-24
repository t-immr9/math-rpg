/* ============================================================
 * 有理化していない 答え(2/√5・1/√3 など): ブラウザでの 検査(2026-12-24 先生の決定。場所によって ちがう)
 *   node tests/unrat.js
 * RPG(index.html)と ペット(pet.html)を 開き、問題を 決めた ものに さしかえて、画面の キーを 押して 答える。
 *   正解に なる所  : RPG の ザコ戦・にがて特訓、ペットの ごはん・おかわり・おやつの 基本と 標準
 *   入れ直しの 所  : RPG の ボス戦(魔王・隠しボスも)、ペットの おやつの 応用・伝説への挑戦。ただし 1/√2・1/√3(負も)は 正解
 * 1. PLACES … 場所ごとに 2/√5・1/√3 など
 * 2. bossFlow … ボス戦で 入れ直しを 3回 くり返しても、HP・コンボ・まちがいの 記録などが 変わらない。ちがう 値は 攻撃される
 * 3. petFlow  … ペットの 応用・伝説で 入れ直しを 3回 くり返しても、入力画面が 終わらない(記録に 進まない)・コインも 同じ
 * 4. bossTypes … 全コースの ボスの 型で、有理化していない 正しい 値が「まちがい」に ならない(数を かえた 検査は tests/check.js)
 * 画面は 320×568。MATHRPG_SHOTS=フォルダ で 画面写真も 残す。Chrome が 見つからないときは「とばす」。セーブは さわらない(&debug=…)。
 * ============================================================ */
'use strict';
const fs = require('fs'), path = require('path');
const { inChrome, findChrome } = require('./revenge.js');
const CID = 'suu1-3gakki-gakunenmatsu';
const RATMSG = '値は 合っている! 分母を 有理化して 答えよう', REDMSG = '値は 合っている! 約分できないか、√ の中を 簡単に できないか 見直そう';
const sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

/* 答え p√r/q の、分母に √ を のこした 書き方を 全部 作る(p√r/q = pg√(r/g) / q√g。エンジンの 判定は 使わない)。
   もどり値 [{ raw, want }]。want: 'any' どこでも 正解 / 'rat' 有理化だけが まだ / 'red' まだ 約分できる */
function variants(a) {
  const m = /^([-±]?)(\d*)√(\d+)(?:\/(\d+))?$/.exec(String(a)), out = []; if (!m) return out;
  const hcf = function (x, y) { return y ? hcf(y, x % y) : x; }, p = +(m[2] || 1), r = +m[3], q = +(m[4] || 1);
  for (let g = 2; g <= r; g++) {
    if (r % g) continue;
    const rest = r / g, h = hcf(p * g, q);
    (h > 1 ? [h, 1] : [1]).forEach(function (d) {
      const P = p * g / d, Q = q / d, raw = m[1] + (rest > 1 ? (P > 1 ? P : '') + '√' + rest : P) + '/' + (Q > 1 ? Q : '') + '√' + g;
      out.push({ raw: raw, want: d !== h || hcf(P, g) > 1 ? 'red' : /^[-±]?1\/√[23]$/.test(raw) ? 'any' : 'rat' });
    });
  }
  return out;
}

/* ページの 中で:コースの どの型も、決めた 問題を 出すように する(本物の 型 tid が 作った 問題の うち、答えが want の もの)。
   ペットの 入力画面(api.ask)は、有理化が いるかの 印(__rat)と、答え終わった 回数(__asks)を 数える */
function hook(tid, want, opt) {
  return '(' + function (tid, want, opt) {
    let M;
    Object.defineProperty(window, 'MathRPG', { configurable: true, get: function () { return M; }, set: function (v) {
      M = v; const reg = v.registerCourse; let st = v.start;
      Object.defineProperty(v, 'start', { configurable: true, get: function () { return st && function (a, b, host) {
        const api = st.apply(v, arguments); if (!host || !api) return api;
        window.__asks = 0; const ask = api.ask;
        api.ask = function (q, b) { window.__rat = b.rat === true; return ask.apply(this, arguments).then(function (r) { window.__asks++; return r; }); };
        return api;
      }; }, set: function (f) { st = f; } });
      v.registerCourse = function (c) {
        const g = c.types[tid].gen; let s = Math.floor(Math.random() * 1000);
        const make = function () { for (let k = 0; k < 9000; k++) { const q = g(M.util.makeRng(++s), opt); if ((q.answers || []).join() === want) return q; } throw new Error('その 答えの 問題が ない'); };
        Object.keys(c.types).forEach(function (k) { c.types[k].gen = make; }); return reg(c);
      };
    } });
  } + ')(' + [tid, want.join(), opt || {}].map(function (x) { return JSON.stringify(x); }).join(', ') + ');';
}
/* 1つの ページを 動かす 道具 */
function player(c, ok, pet, where) {
  const ev = c.ev, until = c.until, T = { ev: ev, until: until };
  const KEYS = '!!document.querySelector("#keys.on .k")';
  T.enter = function () { return ev('document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }))'); };
  T.open = async function (tid, want, q, opt, cid) {
    const h = await c.send('Page.addScriptToEvaluateOnNewDocument', { source: hook(tid, want, opt) });
    await c.go('?course=' + (cid || CID) + '&debug=' + q, pet ? 'pet.html' : 'index.html');
    await c.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: h.identifier });
  };
  /* 次の 入力画面まで 進める(せりふは Enter、えらぶ ところは いちばん上 =「とく」・「はい」) */
  T.ask = async function () { for (let i = 0; i < 300; i++) { if (await ev(KEYS)) return true; if (await ev('!!document.querySelector("#choices .ch")')) await ev('document.querySelector("#choices .ch").click()'); else await T.enter(); await sleep(50); } return false; };
  T.tap = function (k) { return ev('(function () { const b = document.querySelector(\'#keys.on .k[data-k="' + k + '"]\'); if (!b) return false; b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); return true; })()'); };
  T.type = async function (raws) {
    for (let i = 0; i < raws.length; i++) {
      if (i) await ev('document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }))');
      for (const ch of raws[i]) if (ch !== '(' && ch !== ')') ok(await T.tap(ch === '/' ? '分数' : ch), where + ': キー ' + ch + ' が ある');
    }
  };
  T.note = function () { return ev('(document.querySelector("#msg .qn") || {}).textContent'); };
  const RIGHT = pet ? '!!document.getElementById("pok")' : '/正解! /.test(document.getElementById("msg").textContent)', WRONG = pet ? '/おしい!/.test(document.getElementById("pqsay").textContent)' : '/不正解/.test(document.getElementById("msg").textContent)';
  /* けってい → 'ok' 正解 / 'ng' 不正解 / 'rat' 有理化の 入れ直し / 'red' 約分の 入れ直し / その ほかの 文 */
  T.submit = async function () {
    await T.tap('ok');
    const r = await until('(' + RIGHT + ') ? "ok" : (' + WRONG + ') ? "ng" : ' + KEYS + ' && (document.querySelector("#msg .qn") || {}).textContent || null', 4000);
    return r === RATMSG ? 'rat' : r === REDMSG ? 'red' : r;
  };
  T.cells = function () { return ev('JSON.stringify(Array.from(document.querySelectorAll("#msg .qf .blank")).map(function (b) { return b.textContent; }))'); };
  T.act = function () { return ev('Array.from(document.querySelectorAll("#msg .qf .blank")).findIndex(function (b) { return b.classList.contains("act"); })'); };
  T.state = function () { return ev(pet ? 'document.getElementById("pqprog").innerHTML + "|" + document.getElementById("pqsay").textContent + "|" + window.__asks' : 'window.__battle()'); };
  /* 2/√5 と 入っている 空欄を 2√5/5 に 直す: 分母を 消して 5、分子を タップして √5 を 足す */
  T.fix = async function () {
    await T.tap('⌫'); await T.tap('⌫'); await T.tap('5');
    await ev('document.querySelector("#msg .qf .blank.act .mn").dispatchEvent(new MouseEvent("click", { bubbles: true }))'); await T.tap('√'); await T.tap('5');
  };
  T.shot = async function (n) { const dir = process.env.MATHRPG_SHOTS; if (!dir) return; const p = await c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(dir, 'unrat-' + n + '.png'), Buffer.from(p.data, 'base64')); };
  return T;
}

/* 問題: [名前, もとの 型, 正しい 答え, 打つ 答え, 正解に なる所での 結果, 入れ直しの 所での 結果, 直す 空欄] */
const C5 = ['2/√5', 'ac-ratio', ['2√5/5'], ['2/√5'], 'ok', 'rat', 0], C3 = ['1/√3', 'g-fam', ['√3/3'], ['1/√3'], 'ok', 'ok'];
const CASES = [C5, C3,
  ['2√5/5', 'ac-ratio', ['2√5/5'], ['2√5/5'], 'ok', 'ok'], ['√3/3', 'g-fam', ['√3/3'], ['√3/3'], 'ok', 'ok'], ['1/√2', 'g-fam', ['√2/2'], ['1/√2'], 'ok', 'ok'],
  ['負の数 -1/√3', 'g-obt', ['-√3/3'], ['-1/√3'], 'ok', 'ok'], ['2つ 答える 1/√2・-1/√2', 'ob-value', ['√2/2', '-√2/2'], ['1/√2', '-1/√2'], 'ok', 'ok'],
  ['2つ 答える(1つ目が まだ)', 'rel-tan', ['√5/5', '2√5/5'], ['1/√5', '2√5/5'], 'ok', 'rat', 0], ['2つ 答える(2つ目が まだ)', 'rel-tan', ['√5/5', '2√5/5'], ['√5/5', '2/√5'], 'ok', 'rat', 1],
  ['2つ 答える(1つ目は 有理化、2つ目は 約分が まだ)', 'rel-tan', ['√5/5', '2√5/5'], ['1/√5', '4√5/10'], 'red', 'red', 1],
  ['約分前 2/4', 'g-fam', ['1/2'], ['2/4'], 'red', 'red', 0], ['2/2√3', 'g-fam', ['√3/3'], ['2/2√3'], 'red', 'red', 0], ['√の中 3/√27', 'g-fam', ['√3/3'], ['3/√27'], 'red', 'red', 0],
  ['ちがう値 1/√2', 'g-fam', ['√3/3'], ['1/√2'], 'ng', 'ng'], ['符号ちがい 1/√3', 'g-obt', ['-√3/3'], ['1/√3'], 'ng', 'ng']];
/* 場所: [名前, ペットか, 開く 表示, 有理化が いるか, 全部の 問題を ためすか, ペットの ボタン] */
const PLACES = [
  ['RPG ザコ戦', false, 'battle:yumogu', false, true], ['RPG にがて特訓', false, 'shop&rich=1', false, false],
  ['RPG ダンジョンの ボス', false, 'battle:m_boss', true, true], ['RPG 魔王', false, 'battle:maou', true, false], ['RPG 隠しボス', false, 'battle:guard', true, false],
  ['ペット ごはん', true, 'feed', false, true, '[data-a="meal"]'], ['ペット おかわり', true, 'feed&ok=1', false, false, '[data-a="okawari"]'],
  ['ペット おやつ 基本', true, 'feed&done=1', false, false, '[data-a="snack"][data-v="basic"]'], ['ペット おやつ 標準', true, 'feed&done=1', false, false, '[data-a="snack"][data-v="standard"]'],
  ['ペット おやつ 応用', true, 'feed&done=1', true, true, '[data-a="snack"][data-v="advanced"]'], ['ペット 伝説への挑戦', true, 'feed&done=1&st=4', true, false, '[data-a="legend"]']];

async function enterPlace(T, ok, pl, where) {
  const shop = /^shop/.test(pl[2]);
  if (pl[1]) {
    if (!ok(!!await T.until('document.querySelector(\'' + pl[5] + '\')'), where + ': ボタンが ある')) return false;
    await T.ev('document.querySelector(\'' + pl[5] + '\').click()');
  } else if (shop) {                                     // 道具屋 → にがて特訓 → はい
    const B = 'Array.from(document.querySelectorAll("#choices .ch")).find(function (b) { return /にがて特訓/.test(b.textContent); })';
    if (!ok(!!await T.until('!!' + B), where + ': 道具屋の メニュー')) return false;
    await T.ev(B + '.click()');
  }
  const r = await (pl[1] ? T.until('!!document.querySelector("#keys.on .k")') : T.ask());
  if (pl[1]) for (let i = 0; i < 5 && await T.ev('(function () { const b = document.querySelector("#pfx.on button"); if (b) b.click(); return !!b; })()'); i++) await sleep(60);      // はじめての「ひとこと」を とじる
  if (shop) ok(/特訓の まと/.test(await T.ev('document.body.textContent')), where + ': 相手は 特訓の まと');
  return ok(!!r, where + ': 入力画面が 出る');
}
async function one(c, ok, pl, cs) {
  const where = pl[0] + ' ' + cs[0], T = player(c, ok, pl[1], where), want = cs[pl[3] ? 5 : 4];
  await T.open(cs[1], cs[2], pl[2]); if (!await enterPlace(T, ok, pl, where)) return null;
  if (pl[1]) ok(await T.ev('window.__rat') === pl[3], where + ': 有理化が ' + (pl[3] ? 'いる' : 'いらない') + ' と 伝えている');
  await T.type(cs[3]);
  const k = JSON.parse(await T.ev('(function () { const b = document.querySelector(\'#keys.on .k[data-k="ok"]\'), r = document.createRange(); r.selectNodeContents(b); const t = r.getBoundingClientRect(), k = b.getBoundingClientRect(); return JSON.stringify({ h: t.height, l: t.left - k.left, r: k.right - t.right, fs: parseFloat(getComputedStyle(b).fontSize) }); })()'));
  ok(k.h < k.fs * 1.9 && k.l >= 0 && k.r >= 0, where + ': 「けってい」が 1行で ボタンに 入る ' + JSON.stringify(k));
  const before = await T.cells(), res = await T.submit(); await T.shot(PLACES.indexOf(pl) + '-' + CASES.indexOf(cs));
  ok(res === want, where + ': ' + want + ' に なる(' + res + ')');
  if (res === 'rat' || res === 'red') {
    ok(await T.cells() === before, where + ': 打った 答えが 残る');
    ok(await T.act() === cs[6], where + ': 直す 空欄が えらばれている');
    const n = JSON.parse(await T.ev('(function () { const r = document.querySelector("#msg .qn").getBoundingClientRect(), k = document.getElementById("keys").getBoundingClientRect(); return JSON.stringify({ t: r.top, b: r.bottom, k: k.top, r: r.right, w: innerWidth }); })()'));
    ok(n.t >= 0 && n.b <= n.k + 1 && n.r <= n.w, where + ': 入れ直しの 文が 画面に 見える ' + JSON.stringify(n));
  }
  if (res !== 'ok') return res;
  if (pl[1]) return (await T.ev('document.getElementById("pok").textContent')).replace(/\s+/g, ' ');
  if (pl[3] || /^shop/.test(pl[2])) return res;
  for (let i = 0; i < 100; i++) { const t = await T.ev('document.getElementById("msg").textContent'); const m = /\d+の 経験値と \d+ゴールド/.exec(t); if (m) return m[0]; await T.enter(); await sleep(60); }
  return ok(false, where + ': 経験値の 文が 出ない');
}

/* ボス戦を 続けて 4問: 正解(コンボ 1)→ 入れ直し 3回 → 直して 正解(コンボ 2)→ ちがう 値で 攻撃される → 入れ直し 3回 → 直して リベンジ成功 */
async function bossFlow(c, ok) {
  const where = 'ボス戦を 続ける', T = player(c, ok, false, where), st = async function () { return JSON.parse(await T.state()); };
  const hud = function () { return T.ev('document.body.innerText.split("\\n")[0]'); };
  await T.open('ac-ratio', ['2√5/5'], 'battle:m_boss&lv=8');
  const again = async function (n) {
    ok(await T.ask(), where + n + ': 入力画面が 出る'); const s0 = await T.state(), h0 = await hud();
    await T.type(['2/√5']); const c0 = await T.cells();
    for (let i = 1; i <= 3; i++) {
      ok(await T.submit() === 'rat', where + n + ': 入れ直し ' + i + '回目'); await sleep(150);
      ok(await T.state() === s0 && await hud() === h0, where + n + ': 入れ直し ' + i + '回目で HP・コンボ・記録が 変わらない(' + s0 + ' → ' + await T.state() + ')');
      ok(await T.cells() === c0 && await T.note() === RATMSG, where + n + ': 答えと 文が 残る');
    }
    await T.shot('boss-again' + n); await T.fix(); const a = JSON.parse(s0);
    ok(await T.submit() === 'ok', where + n + ': 有理化した 答えで 正解'); const b = await st();
    ok(b.combo === a.combo + 1 && b.stats.correct === a.stats.correct + 1 && b.stats.wrong === a.stats.wrong && b.rights === a.rights + 1 && b.hp === a.hp && b.foe < a.foe, where + n + ': 正解 1回ぶんだけ 進む');
    return [a, b];
  };
  ok(await T.ask(), where + ': 1問目'); await T.type(['2√5/5']); ok(await T.submit() === 'ok', where + ': 1問目 正解');
  const r2 = await again(2); ok(r2[0].combo === 1 && r2[1].combo === 2, where + ': コンボが 続く');
  ok(await T.ask(), where + ': 3問目'); const s3 = await st(); await T.type(['√5/2']); ok(await T.submit() === 'ng', where + ': ちがう 値は 不正解');
  ok(await T.ask(), where + ': 4問目'); const s4 = await st();
  ok(s4.hp < s3.hp && s4.combo === 0 && s4.stats.wrong === s3.stats.wrong + 1 && s4.review.length === s3.review.length + 1 && s4.retry === false, where + ': ちがう 値は 攻撃されて、記録に 残る(HP ' + s3.hp + ' → ' + s4.hp + ')');
  const r4 = await again(4); ok(r4[0].stats.wrong === s4.stats.wrong, where + ': まちがいは 1回の まま');
  ok(/リベンジ成功/.test(await T.ev('document.body.textContent')), where + ': 入れ直しの あとでも リベンジ成功に なる');
}
async function petFlow(c, ok, pl) {
  const where = pl[0] + ' を 続ける', T = player(c, ok, true, where);
  await T.open('ac-ratio', ['2√5/5'], pl[2]); if (!await enterPlace(T, ok, pl, where)) return;
  const s0 = await T.state(); await T.type(['2/√5']);
  for (let i = 1; i <= 3; i++) { ok(await T.submit() === 'rat', where + ': 入れ直し ' + i + '回目'); await sleep(150); ok(await T.state() === s0 && /\|0$/.test(s0), where + ': 入れ直しでは 記録に 進まず、コインも 同じ(' + s0 + ' → ' + await T.state() + ')'); }
  await T.shot('pet-again-' + PLACES.indexOf(pl)); await T.fix(); ok(await T.submit() === 'ok' && await T.ev('window.__asks') === 1, where + ': 有理化した 答えで 正解');
}
/* 全コースの ボスの 型の うち、有理化していない 書き方が できる もの: [コース, ボス, 型, opt, 答え, 打つ 答え, 結果] */
function bossTypes() {
  const M = require('../engine.js'), DIR = path.join(__dirname, '..', 'courses'), out = [], seen = {};
  fs.readdirSync(DIR).filter(function (f) { return /\.js$/.test(f); }).forEach(function (f) { require(path.join(DIR, f)); });
  Object.keys(M.courses).forEach(function (id) {
    const C = M.courses[id];
    Object.keys(C.enemies).forEach(function (e) {
      const E = C.enemies[e]; if (!E.boss) return;
      E.types.concat(E.phase2 ? E.phase2.types : []).forEach(function (ref) {
        const tid = typeof ref === 'string' ? ref : ref.type, key = id + JSON.stringify(ref); if (seen[key]) return; seen[key] = 1;
        for (let s = 1; s < 1500; s++) {
          const q = M.buildQuestion(C, ref, M.util.makeRng(s)); if (q.input !== 'form' || q.keys.indexOf('分数') < 0) continue;
          let want = null;
          const raws = q.answers.map(function (a) { const v = variants(a).filter(function (x) { return x.want !== 'red'; })[0]; if (v && want !== 'rat') want = v.want === 'any' ? 'ok' : 'rat'; return v ? v.raw : a; });
          if (want === 'rat' || (want && s > 1000)) { out.push([id, e, tid, ref.opt, q.answers, raws, want]); return; }
        }
      });
    });
  });
  return out;
}
async function bossType(c, ok, b) {
  const where = b[0] + ' ' + b[1] + ' ' + b[2] + ' ' + b[5].join('、'), T = player(c, ok, false, where);
  await T.open(b[2], b[4], 'battle:' + b[1], b[3], b[0]); if (!ok(await T.ask(), where + ': 入力画面が 出る')) return;
  const s0 = await T.state(); await T.type(b[5]); const r = await T.submit();
  ok(r === b[6], where + ': ' + b[6] + ' に なる(' + r + ')'); if (r === 'rat') ok(await T.state() === s0, where + ': 何も 変わらない');
}

async function main() {
  const exe = findChrome();
  if (!exe || typeof WebSocket === 'undefined') { console.log('\n■ 有理化していない 答え(ブラウザ): Chrome か WebSocket が ないので とばす'); return 0; }
  console.log('\n■ 有理化していない 答え(ブラウザ。' + path.basename(exe) + ')');
  let fails = 0, checks = 0; const table = {}, BT = bossTypes(), jobs = [];
  const ok = function (x, msg) { checks++; if (!x) { fails++; console.log('  ✗ ' + msg); } return x; };
  /* 仕事を ならべて、Chrome 5つで 分ける(長い ものから) */
  jobs.push(function (c) { return bossFlow(c, ok); });
  PLACES.filter(function (p) { return p[1] && p[3]; }).forEach(function (p) { jobs.push(function (c) { return petFlow(c, ok, p); }); });
  PLACES.forEach(function (pl) { table[pl[0]] = {}; (pl[4] ? CASES : [C5, C3]).forEach(function (cs) { jobs.push(async function (c) { table[pl[0]][cs[0]] = await one(c, ok, pl, cs); }); }); });
  BT.forEach(function (b) { jobs.push(function (c) { return bossType(c, ok, b); }); });
  await Promise.all([0, 1, 2, 3, 4].map(function () { return inChrome(exe, async function (c) { await c.size(320, 568, 2); while (jobs.length) await jobs.shift()(c); }, ok); }));
  ok(jobs.length === 0, '全部の 仕事が 終わる');
  ['RPG ザコ戦', 'ペット ごはん'].forEach(function (p) { const t = table[p]; ok(!!t['2/√5'] && t['2/√5'] === t['2√5/5'] && t['1/√3'] === t['√3/3'], p + ': ごほうびが 同じ ' + JSON.stringify(t)); });
  PLACES.forEach(function (p) { console.log('  ' + p[0] + ': 2/√5 → ' + table[p[0]]['2/√5'] + '、1/√3 → ' + table[p[0]]['1/√3']); });
  console.log('  ボスの 型(全コース): ' + BT.length + ' とおり(' + BT.map(function (b) { return b[2] + ' ' + b[5].join('、'); }).join(' / ') + ')');
  console.log(fails ? '  ✗ 有理化していない 答え: ' + fails + ' 件の 失敗' : '  ✓ 有理化していない 答え: すべて合格(' + checks + ' 件)');
  return fails;
}
if (require.main === module) main().then(function (f) { process.exit(f ? 1 : 0); });
module.exports = main; main.variants = variants;      // tests/check.js も 使う
