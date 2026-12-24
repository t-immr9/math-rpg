/* ============================================================
 * 有理化していない 答え(1/√2・1/√3 など): ブラウザでの 検査(2026-12-24 先生の決定:√2/2・√3/3 と 同じく 正解)
 *   node tests/unrat.js
 * RPG の 戦闘(index.html)と ペットの ごはん(pet.html)を 開き、問題を 決めた ものに さしかえて、画面の キーを 押して 答える。
 *   正解に なる・ごほうび(経験値・コイン)が √2/2 と 同じ・約分前の 形は 入れ直し・ちがう 値は 不正解・「けってい」が 1行、を 調べる。
 * 画面は 320×568。MATHRPG_SHOTS=フォルダ で 画面写真も 残す。Chrome が 見つからないときは「とばす」。セーブは さわらない(&debug=…)。
 * ============================================================ */
'use strict';
const fs = require('fs'), path = require('path');
const { inChrome, findChrome } = require('./revenge.js');
const CID = 'suu1-3gakki-gakunenmatsu';
const sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
/* [名前, もとの 型, 正しい 答え(answers), 打つ 答え, 結果] */
const CASES = [
  ['1/√2', 'g-fam', ['√2/2'], ['1/√2'], 'ok'], ['√2/2', 'g-fam', ['√2/2'], ['√2/2'], 'ok'],
  ['1/√3', 'g-fam', ['√3/3'], ['1/√3'], 'ok'], ['√3/3', 'g-fam', ['√3/3'], ['√3/3'], 'ok'],
  ['負の数 -1/√3', 'g-obt', ['-√3/3'], ['-1/√3'], 'ok'],
  ['2つ 答える 1/√2・-1/√2', 'ob-value', ['√2/2', '-√2/2'], ['1/√2', '-1/√2'], 'ok'],
  ['2/√5', 'ac-ratio', ['2√5/5'], ['2/√5'], 'ok'],
  ['約分前 2/4', 'g-fam', ['1/2'], ['2/4'], 'again'], ['2/2√3', 'g-fam', ['√3/3'], ['2/2√3'], 'again'], ['√の中 3/√27', 'g-fam', ['√3/3'], ['3/√27'], 'again'],
  ['ちがう値 1/√2', 'g-fam', ['√3/3'], ['1/√2'], 'ng'], ['符号ちがい 1/√3', 'g-obt', ['-√3/3'], ['1/√3'], 'ng']
];
/* ページの 中で:コースの どの型も、決めた 問題を 出すように する(本物の 型 tid が 作った 問題の うち、答えが want の もの) */
function hook(tid, want) {
  return '(function () { let M; Object.defineProperty(window, "MathRPG", { configurable: true, get: function () { return M; }, set: function (v) { M = v; const reg = v.registerCourse; v.registerCourse = function (c) {' +
    'const g = c.types[' + JSON.stringify(tid) + '].gen, want = ' + JSON.stringify(want.join()) + ';' +
    'const make = function () { for (let s = 1; s < 5000; s++) { const q = g(M.util.makeRng(s), {}); if (q.answers.join() === want) return q; } throw new Error("その 答えの 問題が ない"); };' +
    'Object.keys(c.types).forEach(function (k) { c.types[k].gen = make; }); return reg(c); }; } }); })();';
}
async function one(c, ok, page, cs) {
  const pet = page === 'pet.html', where = (pet ? 'ペット ' : 'RPG ') + cs[0], ev = c.ev, until = c.until;
  const h = await c.send('Page.addScriptToEvaluateOnNewDocument', { source: hook(cs[1], cs[2]) });
  await c.go('?course=' + CID + '&debug=' + (pet ? 'feed' : 'battle:yumogu'), page);
  await c.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: h.identifier });
  const enter = function () { return ev('document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }))'); };
  if (pet) { if (!ok(!!await until('document.querySelector(\'[data-a="meal"]\')'), where + ': ごはんの 画面が 出る')) return; await ev('document.querySelector(\'[data-a="meal"]\').click()'); }
  else {
    for (let i = 0; i < 200 && !await ev('!!document.querySelector("#choices .ch")'); i++) { await enter(); await sleep(60); }
    await ev('document.querySelector("#choices .ch").click()');
  }
  if (!ok(!!await until('document.querySelector("#keys .k")'), where + ': 入力画面が 出る')) return;
  const tap = function (k) { return ev('(function () { const b = document.querySelector(\'#keys .k[data-k="' + k + '"]\'); if (!b) return false; b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); return true; })()'); };
  for (let i = 0; i < cs[3].length; i++) {
    if (i) await ev('document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }))');
    for (const ch of cs[3][i]) ok(await tap(ch === '/' ? '分数' : ch), where + ': キー ' + ch + ' が ある');
  }
  const okKey = JSON.parse(await ev('(function () { const b = document.querySelector(\'#keys .k[data-k="ok"]\'), r = document.createRange(); r.selectNodeContents(b); const t = r.getBoundingClientRect(), k = b.getBoundingClientRect(); return JSON.stringify({ h: t.height, l: t.left - k.left, r: k.right - t.right, fs: parseFloat(getComputedStyle(b).fontSize) }); })()'));
  ok(okKey.h < okKey.fs * 1.9 && okKey.l >= 0 && okKey.r >= 0, where + ': 「けってい」が 1行で ボタンに 入る ' + JSON.stringify(okKey));
  const dir = process.env.MATHRPG_SHOTS, shot = async function (n) { if (!dir) return; const p = await c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(dir, 'unrat-' + (pet ? 'pet-' : 'rpg-') + cs[3].join('_').replace(/\//g, 'w').replace(/√/g, 'r') + '-' + n + '.png'), Buffer.from(p.data, 'base64')); };
  await shot('in'); await tap('ok');
  const RIGHT = pet ? '!!document.getElementById("pok")' : '/正解! /.test(document.getElementById("msg").textContent)', WRONG = pet ? '/おしい!/.test(document.getElementById("pqsay").textContent)' : '/不正解/.test(document.getElementById("msg").textContent)';
  const res = await until('(' + RIGHT + ') ? "ok" : (' + WRONG + ') ? "ng" : /値は 合っている!/.test(document.body.textContent) && document.querySelector("#keys .k") ? "again" : null', 4000);
  ok(res === cs[4], where + ': ' + { ok: '正解', again: '入れ直し', ng: '不正解' }[cs[4]] + '(' + res + ')');
  if (res !== 'ok') { await shot(res); return null; }
  await sleep(pet ? 350 : 900); await shot('ok');
  if (pet) return (await ev('document.getElementById("pok").textContent')).replace(/\s+/g, ' ');
  for (let i = 0; i < 100; i++) { const t = await ev('document.getElementById("msg").textContent'); const m = /\d+の 経験値と \d+ゴールド/.exec(t); if (m) return m[0]; await enter(); await sleep(80); }
  return ok(false, where + ': 経験値の 文が 出ない');
}
async function main() {
  const exe = findChrome();
  if (!exe || typeof WebSocket === 'undefined') { console.log('\n■ 有理化していない 答え(ブラウザ): Chrome か WebSocket が ないので とばす'); return 0; }
  console.log('\n■ 有理化していない 答え(ブラウザ。' + path.basename(exe) + ')');
  let fails = 0, checks = 0;
  const ok = function (x, msg) { checks++; if (!x) { fails++; console.log('  ✗ ' + msg); } return x; };
  await Promise.all(['index.html', 'pet.html'].map(function (page) {
    return inChrome(exe, async function (c) {
      await c.size(320, 568, 2); const got = {}, f0 = fails;
      for (const cs of CASES) got[cs[0]] = await one(c, ok, page, cs);
      ok(!!got['1/√2'] && got['1/√2'] === got['√2/2'] && got['1/√3'] === got['√3/3'], page + ': ごほうびが 同じ ' + JSON.stringify(got));
      if (fails === f0) console.log('  ✓ ' + page + ': ' + CASES.length + ' とおり(1/√2 → ' + got['1/√2'] + '、√2/2 → ' + got['√2/2'] + ')');
    }, ok);
  }));
  console.log(fails ? '  ✗ 有理化していない 答え: ' + fails + ' 件の 失敗' : '  ✓ 有理化していない 答え: すべて合格(' + checks + ' 件)');
  return fails;
}
if (require.main === module) main().then(function (f) { process.exit(f ? 1 : 0); });
module.exports = main;