/* ============================================================
 * 休み課題の ごほうび: ブラウザでの 受け取りの 検査
 *   node tests/kyuka.js
 * コースを えらぶ画面(index.html・pet.html)を 開き、コースを えらんで ゲームを ひらくと ごほうびを 受け取れること、
 * 今のセーブが 消えないことを 調べる。
 * 2026-12-20 先生の指示:学年末の コースは 12/21 から いちばん上に 出し、ごほうびは 学年末の コースだけで 渡す
 * (2学期期末は kyuka: false。RPG は 復習用に 残し、ペットは 12/20 まで)。
 * 端末の 記録(localStorage)には 休み課題の 記録の 見本と、2学期期末で 遊んでいた人の セーブ(ごほうびを 足す前の 形)を 入れる。
 * ペットは 2学期期末で 育てた子が、学年末を はじめて 開いたときに 引き継がれる(pet.from)ことも 調べる。
 * Chrome(または Edge)を 画面なしで 動かす(tests/layout.js と 同じ しくみ。外部ライブラリは 使わない)。
 * Chrome が 見つからないときは「とばす」と 表示して 終わる(失敗には しない)。
 * ============================================================ */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process'), { pathToFileURL } = require('url');
const M = require('../engine.js'), P = require('../pet.js');
const ROOT = path.join(__dirname, '..');
const sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

function findChrome() {
  const env = process.env.MATHRPG_CHROME;
  const c = [env,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe'),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];
  return c.find(function (p) { try { return p && fs.statSync(p).isFile(); } catch (e) { return false; } }) || null;
}

/* 端末に 入れておく 記録 */
function seed() {
  const r = function (inP, outP) { const o = {}; inP.forEach(function (n) { o[n] = { done: true, at: '2026-12-22T19:05:12+09:00', day: '2026-12-22', inPeriod: true }; }); (outP || []).forEach(function (n) { o[n] = { done: true, at: '2027-01-08T08:00:00+09:00', day: '2027-01-08', inPeriod: false }; }); return o; };
  const rec = function (subject, rounds) { return JSON.stringify({ v: 1, kadai: '2026fuyu', subject: subject, title: '見本', total: 10, rounds: rounds, stamps: ['2026-12-22'], work: { cur: null, used: {} } }); };
  const rpg = M.newState({ name: 'ソラ', gender: 0, job: 'hero' });
  rpg.lv = 7; rpg.xp = 50; rpg.gold = 345; rpg.items.herb = 4; rpg.items.book = 1; rpg.flags = { 'boss:x': 1 }; rpg.days = { last: '2026-12-20', streak: 2 }; rpg.stats.correct = 77;
  delete rpg.kyuka; delete rpg.wardrobe; delete rpg.costume;                         // ごほうびを 足す前の 形の セーブ
  const pet = function (cid) { const S = P.newState(cid); P.adopt(S, 'mystic', [0, 1, 2, 3], 'もこ', new Date(2026, 11, 1)); S.pets[0].gp = 12; S.coins = 123; S.days.total = 9; delete S.kyuka; return S; };
  return {
    'kyukaKadai_2026fuyu_suu1': rec('suu1', r([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])),
    'kyukaKadai_2026fuyu_suu2': rec('suu2', r([1, 2, 3], [4])),                       // 第4回は 期間後(1/8)
    'kyukaKadai_2026fuyu_suu1_test': rec('suu1', r([1, 2, 3])),                       // 先生の 確認モード(読まない)
    'mathrpg:suu1-2gakki-kimatsu': JSON.stringify(rpg),
    'mathpet:suu1-2gakki-kimatsu': JSON.stringify(pet('suu1-2gakki-kimatsu')),
    'mathpet:suu2-2gakki-kimatsu': JSON.stringify(pet('suu2-2gakki-kimatsu'))
  };
}

async function main() {
  const exe = findChrome();
  if (!exe) { console.log('■ 休み課題の ごほうび(ブラウザ): Chrome / Edge が 見つからないので とばす'); return 0; }
  if (typeof WebSocket === 'undefined') { console.log('■ 休み課題の ごほうび(ブラウザ): この Node には WebSocket が ないので とばす'); return 0; }
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'mathrpg-kyuka-'));
  const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--allow-file-access-from-files', '--hide-scrollbars', '--force-device-scale-factor=1', 'about:blank'], { stdio: 'ignore' });
  let fails = 0, checks = 0;
  const ok = function (c, msg) { checks++; if (!c) { fails++; console.log('  ✗ ' + msg); } else console.log('  ✓ ' + msg); return c; };
  try {
    let port = null;
    for (let i = 0; i < 150 && !port; i++) { await sleep(100); try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0].trim(); } catch (e) { /* まだ */ } }
    if (!port) throw new Error('Chrome が 起動しない');
    let list = null;
    for (let i = 0; i < 50 && !(list && list.some(function (t) { return t.type === 'page'; })); i++) { try { list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json(); } catch (e) { /* まだ */ } if (!list) await sleep(100); }
    const page = list.find(function (t) { return t.type === 'page'; });
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise(function (res, rej) { ws.onopen = res; ws.onerror = function () { rej(new Error('DevTools に つながらない')); }; });
    let seq = 0; const wait = {};
    ws.onmessage = function (ev) { const m = JSON.parse(ev.data); if (m.id && wait[m.id]) { wait[m.id](m); delete wait[m.id]; } };
    const send = function (method, params) { return new Promise(function (res, rej) { const id = ++seq; wait[id] = function (m) { m.error ? rej(new Error(method + ': ' + m.error.message)) : res(m.result); }; ws.send(JSON.stringify({ id: id, method: method, params: params || {} })); }); };
    const ev = async function (expr) { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.result && r.result.value; };
    const until = async function (expr, ms) { const t0 = Date.now(); while (Date.now() - t0 < (ms || 15000)) { let v = null; try { v = await ev(expr); } catch (e) { /* 読みこみ中 */ } if (v) return v; await sleep(120); } return null; };
    const url = function (file, q) { return pathToFileURL(path.join(ROOT, file)).href + (q || ''); };
    const go = async function (file, q) { await send('Page.navigate', { url: url(file, q) }); await sleep(300); await until('document.readyState === "complete"'); };
    const save = async function (k) { return JSON.parse(await ev('localStorage.getItem(' + JSON.stringify(k) + ')') || 'null'); };
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

    console.log('\n■ 休み課題の ごほうび(ブラウザ。' + path.basename(exe) + ')');
    const data = seed();
    await go('index.html');
    await ev('localStorage.clear();' + Object.keys(data).map(function (k) { return 'localStorage.setItem(' + JSON.stringify(k) + ',' + JSON.stringify(data[k]) + ');'; }).join(''));
    const kyukaBefore = JSON.stringify(Object.keys(data).filter(function (k) { return /^kyukaKadai_/.test(k); }).map(function (k) { return data[k]; }));

    /* 1. コースを えらぶ画面(日付で 出す・かくす、並び、🎁 と「成績に関係ありません」) */
    const listOf = 'JSON.stringify({ links: Array.from(document.querySelectorAll(".courses a")).map(a => [a.getAttribute("href"), a.textContent]), note: (document.querySelector(".courses .kyk") || {}).textContent || "" })';
    const G = ['suu1-3gakki-gakunenmatsu', 'suu2-3gakki-gakunenmatsu', 'suuA-3gakki-gakunenmatsu'], K2 = ['suu1-2gakki-kimatsu', 'suu2-2gakki-kimatsu', 'suuA-2gakki-kimatsu'];
    for (const game of ['index.html', 'pet.html']) {
      const label = game === 'pet.html' ? 'ペット' : 'RPG', rpg = game === 'index.html';
      let L = null;
      const ids = function () { return L.links.map(function (l) { return l[0].replace('?course=', ''); }); }, gift = function (id) { return L.links.some(function (l) { return l[0] === '?course=' + id && l[1].indexOf('🎁') === 0; }); };
      await go(game, '?date=2026-12-20'); L = JSON.parse(await until(listOf));
      ok(JSON.stringify(ids()) === JSON.stringify(K2), label + ' 12/20: 2学期期末だけ(学年末は まだ 出ない)');
      ok(!L.links.some(function (l) { return l[1].indexOf('🎁') >= 0; }) && L.note === '', label + ' 12/20: 2学期期末には 🎁 を 付けない(ごほうびは 学年末だけ)');
      for (const d of ['2026-12-21', '2027-01-08']) {
        await go(game, '?date=' + d); L = JSON.parse(await until(listOf));
        ok(JSON.stringify(ids()) === JSON.stringify(rpg ? G.concat(K2) : G), label + ' ' + d + ': ' + (rpg ? '学年末が 上、2学期期末(復習用)が 下' : '学年末だけ(2学期期末は 出ない)'));
        ok(gift(G[0]) && gift(G[1]) && !gift(G[2]) && !K2.some(gift), label + ' ' + d + ': 課題の記録が ある 科目(数学I・II)の 学年末だけに 🎁');
        ok(L.note.indexOf(M.kyuka.NOTE) >= 0, label + ' ' + d + ': 「' + M.kyuka.NOTE + '」と 表示する');
      }
    }

    /* 2. RPG */
    const said = [];
    const talk = async function (done, ms) {          // 知らせを Enter で 進めながら、done() が true に なるまで 待つ
      for (let t0 = Date.now(); Date.now() - t0 < (ms || 30000);) {
        const m = await ev('(function(){ const b = document.querySelector("#msg .more"); return b ? document.querySelector("#msg .mt").textContent : null; })()');
        if (m) { if (said[said.length - 1] !== m) said.push(m); await ev('document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }))'); await sleep(150); continue; }
        if (await done()) return true;
        await sleep(200);
      }
      return false;
    };
    const r0 = JSON.parse(data['mathrpg:suu1-2gakki-kimatsu']);
    // 2a. 2学期期末(復習用)を つづきから → ごほうびは 渡さない
    await go('index.html', '?date=2026-12-21');
    await until('document.querySelector(\'a[href="?course=suu1-2gakki-kimatsu"]\')');
    await ev('document.querySelector(\'a[href="?course=suu1-2gakki-kimatsu"]\').click()');
    await until('location.search.indexOf("suu1-2gakki-kimatsu") >= 0 && document.querySelector(\'#ov button[data-a="continue"]\')');
    await ev('document.querySelector(\'#ov button[data-a="continue"]\').click()');
    await sleep(2500); await talk(async function () { return true; }, 3000);
    const k1 = await save('mathrpg:suu1-2gakki-kimatsu');
    ok(!said.some(function (s) { return s.indexOf('ごほうび') >= 0; }) && !!k1 && k1.items.herb === r0.items.herb && k1.items.book === r0.items.book && Object.keys(k1.kyuka || {}).length === 0 && !(k1.wardrobe || {}).fuyu,
      'RPG: 2学期期末では ごほうびを 渡さない(印も 付けない)');
    ok(!!k1 && ['name', 'job', 'lv', 'xp', 'gold', 'flags', 'titles'].every(function (k) { return JSON.stringify(k1[k]) === JSON.stringify(r0[k]); }) && k1.stats.correct === r0.stats.correct, 'RPG: 2学期期末の セーブ(レベル・経験値・ゴールド・ボス・称号・正解数)は そのまま');
    // 2b. 学年末を えらぶ → はじめから(2学期期末で 遊んでいた人も 学年末は 新しい 記録)→ ごほうびの 知らせ
    const KEYG = 'mathrpg:' + G[0];
    await go('index.html', '?date=2026-12-21');
    await until('document.querySelector(\'a[href="?course=' + G[0] + '"]\')');
    await ev('document.querySelector(\'a[href="?course=' + G[0] + '"]\').click()');
    await until('location.search.indexOf("' + G[0] + '") >= 0 && document.querySelector(\'#ov button[data-a="new"]\')');
    ok(!(await ev('!!document.querySelector(\'#ov button[data-a="continue"]\')')), 'RPG: 学年末は 2学期期末とは 別の 記録(つづきからは ない)');
    await ev('document.querySelector(\'#ov button[data-a="new"]\').click()');
    await until('document.getElementById("nm")');
    await ev('document.getElementById("nm").value = "ソラ"; document.getElementById("okb").click()');
    // はじめから 遊ぶと オープニングムービーが 流れる → タップで とばす
    ok(!!(await until('document.getElementById("mv")')), 'RPG 学年末: はじめからで オープニングが 流れる'); await sleep(400);
    await ev('["pointerdown", "pointerup"].forEach(function (n) { document.getElementById("mv").dispatchEvent(new PointerEvent(n, { bubbles: true, cancelable: true })); })'); await sleep(400);
    said.length = 0;
    await talk(async function () { const st = await save(KEYG); return !!(st && st.kyuka && st.kyuka['2026fuyu:all'] && said.some(function (s) { return s.indexOf(M.kyuka.NOTE) >= 0; })); });
    const g1 = await save(KEYG), base = M.newState({ name: 'ソラ', gender: 0, job: 'hero' });
    ok(said.some(function (s) { return s.indexOf('第1〜10回') >= 0 && s.indexOf('やくそう ×10') >= 0 && s.indexOf('ひらめきの書 ×3') >= 0; }), 'RPG 学年末: 「第1〜10回を 完了した ごほうび! やくそう ×10、ひらめきの書 ×3」');
    ok(said.some(function (s) { return s.indexOf('冬の衣装') >= 0; }), 'RPG 学年末: 10回 ぜんぶ 完了で 冬の衣装');
    ok(said.some(function (s) { return s.indexOf(M.kyuka.NOTE) >= 0; }), 'RPG 学年末: 「' + M.kyuka.NOTE + '」');
    ok(!!g1 && g1.items.herb === base.items.herb + 10 && g1.items.book === base.items.book + 3 && g1.wardrobe.fuyu === 1 && g1.costume === 'fuyu', 'RPG 学年末: セーブに 道具と 衣装が 入った');
    ok(!!g1 && Object.keys(g1.kyuka).length === 11, 'RPG 学年末: 受け取りずみの印(10回 + 全部の回)');
    const k2 = await save('mathrpg:suu1-2gakki-kimatsu');
    ok(JSON.stringify(k2) === JSON.stringify(k1), 'RPG: 学年末を 遊んでも 2学期期末の セーブは 変わらない');
    // 2c. 開き直しても 2回目は もらわない
    await go('index.html', '?course=' + G[0]);
    await until('document.querySelector(\'#ov button[data-a="continue"]\')'); await ev('document.querySelector(\'#ov button[data-a="continue"]\').click()');
    await sleep(2500);
    const again = await ev('(document.querySelector("#msg") || {}).textContent || ""'), g2 = await save(KEYG);
    ok(again.indexOf('ごほうび') < 0 && g2.items.herb === g1.items.herb && g2.items.book === g1.items.book, 'RPG 学年末: 開き直しても 同じ ごほうびは もらわない');

    /* 3. ペット: 2学期期末で 育てた子が 学年末に 引き継がれ、ごほうびは 学年末で 1回だけ */
    const petRun = async function (cid, direct) {
      if (direct) await go('pet.html', '?course=' + cid);
      else {
        await go('pet.html', '?date=2026-12-21');
        await until('document.querySelector(\'a[href="?course=' + cid + '"]\')');
        await ev('document.querySelector(\'a[href="?course=' + cid + '"]\').click()');
      }
      await until('location.search.indexOf("' + cid + '") >= 0');
      const pops = [];
      for (let t0 = Date.now(); Date.now() - t0 < 8000;) {
        const t = await ev('(function(){ const p = document.querySelector("#pfx .pop"); return p ? p.textContent : null; })()');
        if (t) { pops.push(t); await ev('document.querySelector("#pfx .pop button").click()'); await sleep(200); continue; }
        if (pops.length) break;
        await sleep(200);
      }
      return pops;
    };
    // 見本の記録は 更新の前から 遊んでいる人なので、はじめに「あたらしく なったよ」(1回だけ)が 出る。ごほうびの 知らせは その あと
    // 見本の ペットは きのう ごはんが なかったので、はじめての「おかわり」の 案内も 出る(案内は どれも「💡 ひとこと」)
    const NEWS = 'あたらしく なったよ', TIP = '💡 ひとこと', news = function (ps) { return ps.filter(function (t) { return t.indexOf(NEWS) >= 0; }).length; }, gifts = function (ps) { return ps.filter(function (t) { return t.indexOf(TIP) < 0; }); };
    // 12/21 に 一覧から 学年末(数学I)を えらぶ → 2学期期末の 子が 引き継がれる(はじめて 開いたときに 1回だけ)
    let all = await petRun(G[0]), pops = gifts(all);
    ok(news(all) === 1 && all[0].indexOf(NEWS) >= 0, 'ペット(数学I): 更新のあと はじめて 開くと「' + NEWS + '」が 1回 出る');
    ok(all.filter(function (t) { return t.indexOf('おかわり') >= 0 && t.indexOf(TIP) >= 0 && t.indexOf(NEWS) < 0; }).length === 1 && all.indexOf(pops[0]) === all.length - 1, 'ペット(数学I): おかわりの 案内も 1回、ごほうびの 知らせは 案内の あと');
    const p0 = JSON.parse(data['mathpet:suu1-2gakki-kimatsu']), p1 = await save('mathpet:' + G[0]);
    ok(!!p1 && p1.from === K2[0] && !!(await ev('localStorage.getItem("mathpet:' + G[0] + ':moved")')), 'ペット(数学I): 2学期期末から 学年末へ 引き継いだ(印 :moved)');
    ok(!!p1 && JSON.stringify([p1.pets.length, p1.pets[0].gp, p1.pets[0].name, p1.pets[0].kind, p1.pets[0].look, p1.days.total, p1.titles]) === JSON.stringify([p0.pets.length, p0.pets[0].gp, p0.pets[0].name, p0.pets[0].kind, p0.pets[0].look, p0.days.total, p0.titles]),
      'ペット(数学I): 2学期期末の 子(なまえ・すがた・成長)・日数・称号が そのまま 学年末に 来た');
    ok(pops.length === 1 && pops[0].indexOf('冬休み課題') >= 0 && pops[0].indexOf('第1〜10回') >= 0 && pops[0].indexOf('コイン +100') >= 0, 'ペット(数学I): 学年末で「冬休み課題の ごほうび 第1〜10回を 完了! おやつ コイン +100」');
    ok(pops.length === 1 && pops[0].indexOf('限定の 品物') >= 0 && pops[0].indexOf(M.kyuka.NOTE) >= 0, 'ペット(数学I): 冬の 品物と「' + M.kyuka.NOTE + '」');
    ok(!!p1 && p1.coins === p0.coins + 100 && p1.owned.k_yukiusa === 1 && p1.owned.k_yukidaruma === 1 && p1.pets[0].acc.head === 'k_yukiusa' && p1.room.placed.some(function (x) { return x.id === 'k_yukidaruma'; }), 'ペット(数学I): コイン・ニットぼう(かぶる)・ゆきだるま(部屋に 置く)');
    ok(await ev('localStorage.getItem("mathpet:suu1-2gakki-kimatsu")') === data['mathpet:suu1-2gakki-kimatsu'], 'ペット(数学I): 2学期期末の 記録は 読むだけ(1文字も 変えない)');
    all = await petRun(G[1]); pops = gifts(all);
    ok(news(all) === 1, 'ペット(数学II): 「' + NEWS + '」が 1回 出る');
    const q0 = JSON.parse(data['mathpet:suu2-2gakki-kimatsu']), q1 = await save('mathpet:' + G[1]);
    ok(!!q1 && q1.from === K2[1] && q1.pets[0].name === q0.pets[0].name && q1.pets[0].gp === q0.pets[0].gp, 'ペット(数学II): 2学期期末の 子が 学年末に 来た');
    ok(pops.length === 1 && pops[0].indexOf('第1〜3回') >= 0 && pops[0].indexOf('第4') < 0 && !!q1 && q1.coins === q0.coins + 30 && !q1.owned.k_yukiusa && !q1.kyuka['2026fuyu:4'], 'ペット(数学II): 期間後(1/8)に 完了した 第4回は 対象外(3回ぶん コイン +30)');
    all = await petRun(G[0]); pops = gifts(all);
    const p2 = await save('mathpet:' + G[0]);
    ok(pops.length === 0 && p2.coins === p1.coins, 'ペット: 開き直しても 同じ ごほうびは もらわない');
    ok(news(all) === 0 && !!p2.seen && p2.seen.news === 1, 'ペット: 開き直すと「' + NEWS + '」は もう 出ない(印は セーブの seen)');
    // ブックマークなどで 2学期期末の ペットを 直接 開いても、ごほうびは 渡さない
    all = await petRun(K2[0], true); pops = gifts(all);
    const k3 = await save('mathpet:' + K2[0]);
    ok(pops.length === 0 && !!k3 && k3.coins === p0.coins && !k3.owned.k_yukiusa && Object.keys(k3.kyuka || {}).length === 0, 'ペット: 2学期期末を 直接 開いても ごほうびは 渡さない(二重に ならない)');

    /* 4. 課題の記録は 1文字も 変えない */
    const after = await ev('JSON.stringify(Object.keys(localStorage).filter(k => /^kyukaKadai_/.test(k)).sort().map(k => localStorage.getItem(k)))');
    const want = JSON.stringify(Object.keys(data).filter(function (k) { return /^kyukaKadai_/.test(k); }).sort().map(function (k) { return data[k]; }));
    ok(after === want && kyukaBefore.length > 0, '課題の記録(kyukaKadai_…)は 1文字も 変えない');

    /* 5. 見た目の 確認用(開発用表示。セーブは しない)の 画面写真を 残す(MATHRPG_SHOTS=フォルダ) */
    const dirShots = process.env.MATHRPG_SHOTS;
    if (dirShots) {
      const cs = '?course=' + G[0];
      for (const s of [['rpg-kyuka', 'index.html', cs + '&debug=kyuka', 'document.querySelector("#ov .card")', 9000], ['pet-kyuka-pop', 'pet.html', cs + '&debug=kyuka', 'document.querySelector("#pfx .pop")', 4000],
        ['pet-kyuka-sheet', 'pet.html', cs + '&debug=kyuka', 'document.querySelector("#pfx .pop") && (document.querySelector("#pfx .pop button").click(), false) || document.querySelector("#psheet.on")', 6000],
        ['pet-shop', 'pet.html', cs + '&debug=shop:acc', 'document.querySelector("#psheet.on")', 4000], ['pet-items', 'pet.html', cs + '&debug=items', 'document.querySelector("#psheet.on")', 4000],
        ['select-rpg', 'index.html', '?date=2026-12-21', 'document.querySelector(".courses")', 4000], ['select-pet', 'pet.html', '?date=2026-12-21', 'document.querySelector(".courses")', 4000]]) {
        await go(s[1], s[2]); await until(s[3], s[4]); await sleep(s[0] === 'rpg-kyuka' ? 300 : 600);
        const shot = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(dirShots, s[0] + '.png'), Buffer.from(shot.data, 'base64'));
      }
      console.log('  (画面写真: ' + dirShots + ')');
    }
    ws.close();
  } catch (e) { fails++; console.log('  ✗ 検査が 動かない: ' + (e.stack || e.message)); }
  finally {
    proc.kill();
    await sleep(300);
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* Chrome が まだ つかんでいる */ }
  }
  console.log(fails ? '  ✗ 休み課題の ごほうび(ブラウザ): ' + fails + ' 件の 失敗' : '  ✓ 休み課題の ごほうび(ブラウザ): すべて合格(' + checks + ' 件)');
  return fails;
}

if (require.main === module) main().then(function (f) { process.exit(f ? 1 : 0); });
module.exports = main;
