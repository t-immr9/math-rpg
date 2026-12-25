/* ============================================================
 * リベンジ(まちがえた 次の 同じ型の問題): ブラウザでの 検査
 *   node tests/revenge.js                     … 全コース
 *   node tests/revenge.js suu2-3gakki-gakunenmatsu   … 1つのコースだけ
 * 1. index.html?course=<ID>&debug=revenge(開発用表示。セーブは さわらない)で、本物の 戦闘を 決めた 順に 進め、
 *    リベンジ問題・「リベンジ成功!」・経験値の 上乗せ・次の 戦闘への 持ちこし・にがて特訓を 調べる。
 * 2. ふつうの 画面(セーブあり)で、古い セーブ・こわれた セーブから 始め、まちがえた 直後と 力つきた 直後に 閉じて(読み直して)、
 *    マップから 始まること・HP が 0 で ないこと・持ちこしが 1回だけ 出ることを 調べる。
 * 3. 「リベンジ成功!」が 320×568 と 390×844 で 画面から はみ出さないことを 調べる(MATHRPG_SHOTS=フォルダ で 画面写真も 残す)。
 * Chrome(または Edge)を 画面なしで 動かす(tests/layout.js と 同じ しくみ)。Chrome が 見つからないときは「とばす」。
 * ============================================================ */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process'), { pathToFileURL } = require('url');
const M = require('../engine.js'), R = M.rules;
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
const NEXT = 'リベンジ問題!', CARRY = '前の まちがいに リベンジ!', WIN = 'リベンジ成功!';
const count = function (a, x) { return a.filter(function (e) { return e === x; }).length; };

/* 1つのコースの 戦闘の 記録(debug=revenge)を 調べる。ok(条件, 文) */
function checkBattles(C, res, ok) {
  const L = C.id, H = res[0], by = {}; res.slice(1).forEach(function (r) { by[r.name] = r; });
  const err = res.filter(function (r) { return r.error; })[0];
  if (!ok(!err, L + ': 動かない ' + (err && err.error))) return;
  const base = function (r) { return R.xpOf(C.enemies[r.eid]); }, hp = function (r) { return Math.max(1, C.enemies[r.eid].hp || 1); };
  /* 経験値の 正しい 数(エンジンの 計算を 使わずに 出す)。n = 成功の 回数、wrongs = まちがえた 数 */
  const want = function (r, n, wrongs) { const b = base(r); return b + (n ? Math.min(Math.round(n * b / hp(r) / 2), Math.floor(n * b / (r.asked.length - wrongs))) : 0); };
  const won = function (name, n, wrongs) {
    const r = by[name];
    ok(r.result === 'win' && r.left === '', L + ' ' + name + ': 戦いに 勝つ(' + r.result + ')');
    ok(count(r.evs, WIN) === n, L + ' ' + name + ': 「' + WIN + '」は ' + n + ' 回(' + count(r.evs, WIN) + ')');
    ok(r.xp === want(r, n, wrongs), L + ' ' + name + ': 経験値の 上乗せは 成功 ' + n + ' 回ぶんだけ(' + r.xp + ' / ' + want(r, n, wrongs) + '、もとは ' + base(r) + ')');
    return r;
  };
  const same = function (r, i) { return r.asked.length > i + 1 && r.asked[i].t === r.asked[i + 1].t && r.asked[i].s !== r.asked[i + 1].s; };
  /* 重い問題(コースの heavy)が 2問 続いた あとの リベンジも 重い ときは、軽い問題を 1問 はさんでから 出る(3問 続けない 決まり)。
     重い型は かならず はさむ、重くない型は かならず すぐ 出る。軽い・重いの 両方が ある 型(ID では 見分けられない)は どちらでも よい */
  const afterTwo = function (r, i) {
    const id = function (x) { return x.type || x; }, refs = C.enemies[r.eid].types, a = r.asked, t = a[i].t, mine = refs.filter(function (x) { return id(x) === t; }), heavy = mine.filter(function (x) { return M.heavy.is(C, x); }).length;
    const light = refs.filter(function (x) { return !M.heavy.is(C, x); }).map(id);
    const put = a.length > i + 2 && light.indexOf(a[i + 1].t) >= 0 && a[i + 2].t === t && a[i + 2].s !== a[i].s;
    return !heavy || !light.length ? same(r, i) : heavy === mine.length ? put : same(r, i) || put;
  };
  // その戦闘の 中
  let r = won('ザコ', 1, 1); ok(same(r, 0) && count(r.evs, NEXT) === 1 && r.revenge === null, L + ': まちがえた 次は 同じ型の 数字ちがいが「' + NEXT + '」で 出る。成功したら 持ちこさない');
  r = won('くりかえし', 1, 2); ok(same(r, 0) && afterTwo(r, 1) && count(r.evs, NEXT) === 2, L + ': リベンジ問題も まちがえたら もう一度 出る。上乗せは 1回だけ');
  won('ボス', 1, 1); won('ボス2回', 2, 2);
  // 負けた → 次の 戦闘の 1問目に 1回だけ
  const carried = function (from, to) {
    const a = by[from], b = by[to], last = a.asked[a.asked.length - 1];
    ok(!!a.revenge && a.revenge.t === last.t && a.hp > 0 && a.mode === 'map', L + ' ' + from + ': 持ちこしが 残り、HP は 0 でなく、マップに いる(HP ' + a.hp + ')');
    if (b.asked.length) ok(b.asked[0].t === last.t && b.asked[0].s !== last.s && H.typesB.indexOf(last.t) < 0, L + ' ' + to + ': その 敵が 出さない 型でも 1問目に 数字を 変えて 出る');
    ok(b.evs[0] === CARRY && b.revenge === null, L + ' ' + to + ': 「' + CARRY + '」と 出て、もう 持ちこさない(' + b.evs.join(' ') + ')');
  };
  const none = function (name) { const x = won(name, 0, 0); ok(!x.evs.some(function (e) { return /リベンジ/.test(e); }) && x.revenge === null && x.asked.every(function (q) { return H.typesB.indexOf(q.t) >= 0; }), L + ' ' + name + ': 2回目の 持ちこしは ない'); };
  ok(by['負ける'].result === 'lose' && by['負ける'].xp === 0, L + ': 負けたら 経験値も 上乗せも ない'); carried('負ける', '負けたあと'); won('負けたあと', 1, 0); none('そのあと');
  // にげた → 持ちこし → まちがえる
  ok(by['にげる'].result === 'flee', L + ': にげられる'); carried('にげる', '持ちこして まちがえる');
  r = won('持ちこして まちがえる', 0, 1); ok(count(r.evs, NEXT) === 0 && H.typesB.indexOf(r.asked[1].t) >= 0, L + ': 持ちこした 問題を まちがえたら、2問目からは いつもの 敵の 問題'); none('もう 出ない');
  // 持ちこした 問題を 見て にげる
  carried('にげる2', '持ちこして にげる'); ok(by['持ちこして にげる'].result === 'flee' && by['持ちこして にげる'].xp === 0, L + ': 持ちこした 戦闘から にげる'); none('もう 出ない2');
  r = won('にげるのに 失敗', 1, 1); ok(afterTwo(r, 0) && count(r.evs, NEXT) === 2, L + ': にげるのに 失敗したら、答えていない リベンジ問題が もう一度 出る');
  // にがて特訓
  const t = by['特訓'], tx = R.xpOf({ level: 10, hp: 1 });
  ok(t.result === 'win' && t.xp === tx && count(t.evs, WIN) === 1, L + ': にがて特訓は 演出だけで 上乗せが ない(' + t.xp + ' / ' + tx + ')');
  ok(count(t.evs, CARRY) === 0 && !!t.revenge && JSON.stringify(t.revenge) === t.before, L + ': にがて特訓では 持ちこし中の リベンジが 出ず、消えない');
  ok(by['特訓のあと'].evs[0] === CARRY && by['特訓のあと'].revenge === null, L + ': 特訓の あとの 戦闘で 持ちこした リベンジが 出る'); won('特訓のあと', 1, 0);
  none('なくなった型');
}

/* 自分だけの Chrome(プロフィールも 別 = セーブも 別)を 1つ 起動して job を 動かし、かならず 閉じる */
async function inChrome(exe, job, ok) {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'mathrpg-revenge-'));
  const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--allow-file-access-from-files', '--hide-scrollbars', '--force-device-scale-factor=1', 'about:blank'], { stdio: 'ignore' });
  try {
    let port = null;
    for (let i = 0; i < 150 && !port; i++) { await sleep(100); try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0].trim(); } catch (e) { /* まだ */ } }
    if (!port) throw new Error('Chrome が 起動しない');
    let list = null;
    for (let i = 0; i < 50 && !(list && list.some(function (t) { return t.type === 'page'; })); i++) { try { list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json(); } catch (e) { /* まだ */ } if (!list) await sleep(100); }
    const ws = new WebSocket(list.find(function (t) { return t.type === 'page'; }).webSocketDebuggerUrl);
    await new Promise(function (res, rej) { ws.onopen = res; ws.onerror = function () { rej(new Error('DevTools に つながらない')); }; });
    let seq = 0; const wait = {};
    ws.onmessage = function (ev) { const m = JSON.parse(ev.data); if (m.id && wait[m.id]) { wait[m.id](m); delete wait[m.id]; } };
    const send = function (method, params) { return new Promise(function (res, rej) { const id = ++seq; wait[id] = function (m) { m.error ? rej(new Error(method + ': ' + m.error.message)) : res(m.result); }; ws.send(JSON.stringify({ id: id, method: method, params: params || {} })); }); };
    const ev = async function (expr) { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.result && r.result.value; };
    const until = async function (expr, ms) { const t0 = Date.now(); while (Date.now() - t0 < (ms || 15000)) { let v = null; try { v = await ev(expr); } catch (e) { /* 読みこみ中 */ } if (v) return v; await sleep(40); } return null; };
    const go = async function (q, page) { await send('Page.navigate', { url: 'about:blank' }); await until('location.href === "about:blank"'); await send('Page.navigate', { url: pathToFileURL(path.join(ROOT, page || 'index.html')).href + q }); await until('location.search === ' + JSON.stringify(q) + ' && document.readyState === "complete"'); };
    const size = function (w, h, d) { return send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: d || 1, mobile: true }); };
    await send('Page.enable'); await size(390, 844);
    await job({ send: send, ev: ev, until: until, go: go, size: size });
    ws.close();
  } catch (e) { ok(false, '検査が 動かない: ' + (e.stack || e.message)); }
  finally {
    proc.kill();
    await sleep(300);
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* Chrome が まだ つかんでいる */ }
  }
}

/* 1. 開発用表示で 本物の 戦闘を 決めた 順に */
const battlesJob = function (id) {
  return async function (c, ok) {
    await c.go('?course=' + id + '&debug=revenge');
    const out = await c.until('window.__revenge && window.__revenge.done ? JSON.stringify(window.__revenge) : null', 180000);
    if (!ok(!!out, id + ': 結果が 出ない(180秒)')) return;
    checkBattles(M.courses[id], JSON.parse(out).res, ok);
    ok.done(id + ': その戦闘・負けた・にげた・特訓・なくなった型');
  };
};
const realJob = function (part) {
  return async function (c, ok) {
    const ev = c.ev, until = c.until, go = c.go;
  /* 2. ふつうの 画面(セーブあり)。数を 入れる 問題だけが 出る ダンジョンの 入口の 前から 始め、「修行する」で 戦う。答えは いつも 999(まちがい) */
    const cid = 'suuA-3gakki-gakunenmatsu', C = M.courses[cid], KEY = 'mathrpg:' + cid, did = 'cave';
    let pos = null, dir = '';
    Object.keys(C.maps).forEach(function (mid) {
      const m = C.maps[mid], lg = Object.assign({}, M.BASE_LEGEND, C.legend || {}, m.legend || {});
      m.rows.forEach(function (row, y) { row.split('').forEach(function (ch, x) {
        const e = lg[ch].event; if (!e || e.type !== 'dungeon' || e.id !== did) return;
        [[0, 1, 'ArrowUp'], [0, -1, 'ArrowDown'], [1, 0, 'ArrowLeft'], [-1, 0, 'ArrowRight']].forEach(function (d) { const c = m.rows[y + d[1]] && lg[m.rows[y + d[1]][x + d[0]]]; if (!pos && c && !c.solid && !c.event) { pos = { map: mid, x: x + d[0], y: y + d[1] }; dir = d[2]; } });
      }); });
    });
    const old = M.newState({ name: 'ソラ', gender: 0, job: 'warrior' }); old.lv = 9; old.hp = R.maxHp(9, 'warrior'); old.gold = 321; old.pos = pos; old.flags = {}; delete old.revenge;      // リベンジを 足す前の 形の セーブ
    const saved = async function () { return JSON.parse(await ev('localStorage.getItem(' + JSON.stringify(KEY) + ')') || 'null'); };
    const key = async function (k) { await ev('document.dispatchEvent(new KeyboardEvent("keydown", { key: ' + JSON.stringify(k) + ' }))'); };
    const put = async function (st) { await go('?date=2026-12-24'); await ev('localStorage.setItem(' + JSON.stringify(KEY) + ',' + JSON.stringify(typeof st === 'string' ? st : JSON.stringify(st)) + ')'); };
    const resume = async function () {            // 閉じて 開き直す → つづきから → マップ
      await go('?course=' + cid); await until('document.querySelector(\'#ov button[data-a="continue"]\')');
      await ev('window.__toasts = []; new MutationObserver(function () { const t = document.getElementById("toast"); if (/^on/.test(t.className)) window.__toasts.push(t.textContent); }).observe(document.getElementById("toast"), { attributes: true, attributeFilter: ["class"] }); document.querySelector(\'#ov button[data-a="continue"]\').click()');
      await sleep(400); await ev('(function () { const b = document.querySelector("#ov .nws #clb"); if (b) b.click(); })()');      // 前からの セーブには「あたらしく なったよ」が 出る → とじる
      return JSON.parse(await ev('JSON.stringify({ map: document.getElementById("ename").style.display !== "block" && !document.querySelector("#choices .ch"), hud: document.getElementById("hudl").textContent })'));
    };
    const label = function () { return ev('(document.querySelector("#choices .ch") || {}).textContent || ""'); };
    const fight = async function () {             // 入口に 入って「修行する」→ 1問目の「とく」が 出るまで
      const step = async function (d) { await key(d); await sleep(100); await ev('document.dispatchEvent(new KeyboardEvent("keyup", { key: ' + JSON.stringify(d) + ' }))'); await sleep(320); };
      const p = (await saved()).pos; if (p.x !== pos.x || p.y !== pos.y) await step({ ArrowUp: 'ArrowDown', ArrowDown: 'ArrowUp', ArrowLeft: 'ArrowRight', ArrowRight: 'ArrowLeft' }[dir]);      // 入口の 上に いるときは いちど となりへ 出る
      await step(dir);
      for (let i = 0; i < 200; i++) { const l = await label(); if (l === 'とく') return true; if (l === 'はいる') await ev('document.querySelectorAll("#choices .ch")[1].click()'); else await key('Enter'); await sleep(60); }
      return false;
    };
    const wrong = async function () {             // すべての 空欄に 999 を 入れて けってい
      await ev('document.querySelector("#choices .ch").click()'); await until('document.querySelector("#keys .k")');
      const n = await ev('document.querySelectorAll(".qans .blank").length');
      for (let i = 0; i < n; i++) { if (i) await key('Tab'); for (let k = 0; k < 3; k++) await key('9'); }
      await key('Enter'); await until('!document.querySelector(".qans .blank")', 3000);
    };
    const toasts = function () { return ev('window.__toasts.join("|")'); };
    // 2a. 古い セーブ → まちがえた 直後(反撃の 前)に 閉じる
    if (part === 0) {
    ok(!!pos, '入口の となりの マスが ある');
    await put(old); let s = await resume(); ok(s.map && s.hud.indexOf('Lv9') >= 0 && s.hud.indexOf('321G') >= 0, '古い セーブ(リベンジの 項目なし)から つづきが できる(' + s.hud + ')');
    ok(await fight(), '修行の 戦いが 始まる'); ok((await toasts()).indexOf('リベンジ') < 0, '古い セーブでは はじめの 戦いに リベンジは 出ない');
    await wrong(); let st = await saved();
    ok(!!st.revenge && typeof st.revenge.t === 'string' && st.hp === old.hp && st.stats.wrong === 1 && st.review.length === 1, 'まちがえた 直後(反撃の 前)に 持ちこしと まちがいの 記録が 残る(HP ' + st.hp + ')');
    ok(!('bt' in st) && JSON.stringify(st.pos) === JSON.stringify(Object.assign({}, pos, st.pos)) && !st.dun, 'セーブに 戦闘の 途中の ようすは 入らない');
    const t1 = st.revenge.t;
    s = await resume(); ok(s.map, '閉じて 開き直すと マップから 始まる');
    ok((await saved()).revenge.t === t1, '開き直しても 持ちこしが 残っている');
    // 2b. 次の 戦い: 1問目に 持ちこし。出たら 消える(ここで 閉じても もう 出ない)
    ok(await fight() && (await toasts()).indexOf(CARRY) >= 0, '次の 戦いの 1問目に「' + CARRY + '」');
    ok((await saved()).revenge === null, '持ちこした 問題が 出たら、持ちこしは セーブから 消える(1回だけ)');
    await wrong(); st = await saved(); ok(st.revenge === null && st.stats.wrong === 2 && st.stats.types[t1][1] === 2, '持ちこした 問題を まちがえても もう 持ちこさない。にがて特訓の 記録(まちがえた 回数)には 残る');
    s = await resume(); ok(s.map && await fight() && (await toasts()).indexOf('リベンジ') < 0, 'そのあとの 戦いには 出ない');
    // 2c. 力つきた 直後(HP 0 の 画面)に ♪ を 押して 閉じても、HP 0 では 残らない
    const weak = Object.assign({}, old, { hp: 1 }); await put(weak); await resume(); await fight(); await wrong();
    await until('(function () { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); return / HP 0\\//.test(document.getElementById("hudl").textContent); })()', 10000);
    const zero = await ev('/ HP 0\\//.test(document.getElementById("hudl").textContent)'); await ev('document.getElementById("snd").click()'); st = await saved();
    ok(zero && st.hp > 0 && !!st.revenge, '力つきた 直後に 閉じても HP 0 の 記録は 残らない(HP ' + st.hp + ')。持ちこしは 残る');
    s = await resume(); ok(s.map && !/ HP 0\//.test(s.hud), 'そのあと 開き直すと マップから・HP は 0 でない(' + s.hud + ')');
    return ok.done('ふつうの 画面: 古い セーブ・閉じて 開き直し・力つきた 直後');
    }
    // 2d. HP 0・こわれた 持ちこしの セーブでも 止まらない
    const bads = ['x', 5, [], [1], {}, { t: 5 }, { t: 'nai' }, { t: 'constructor' }, { t: 'div-eq', o: 'x', s: 9 }, { t: 'div-eq', o: { a: 1 }, s: null }];
    for (const bad of bads.filter(function (_, i) { return i % 3 === part - 1; })) {
      await put(Object.assign({}, old, { hp: 0, revenge: bad })); const s = await resume();
      const good = !!(bad && (bad.t === 'div-eq')), f = await fight(), tx = await toasts();
      ok(s.map && f && !/ HP 0\//.test(s.hud) && (tx.indexOf(CARRY) >= 0) === good, 'こわれた 持ちこし ' + JSON.stringify(bad) + ' でも 戦える(' + tx + ')');
    }
    ok.done('ふつうの 画面: HP 0・こわれた 持ちこしの セーブ(' + part + '/3)');
  };
};
const shotJob = function (sid, sz) {
  return async function (c, ok) {
    const send = c.send, ev = c.ev, until = c.until, go = c.go, size = c.size;
  /* 3. 「リベンジ成功!」の 画面 */
  const shots = process.env.MATHRPG_SHOTS;
    await size(sz[0], sz[1], 2); await go('?course=' + sid + '&debug=revenge:show');
    await until('/^on/.test(document.getElementById("toast").className)', 20000); await sleep(400);
    const t = JSON.parse(await ev('(function () { const r = document.createRange(); r.selectNodeContents(document.getElementById("toast")); const t = r.getBoundingClientRect(), s = document.getElementById("stage").getBoundingClientRect(), e = document.getElementById("ename").getBoundingClientRect(); return JSON.stringify({ text: document.getElementById("toast").textContent, t: t.top, b: t.bottom, l: t.left, r: t.right, sl: s.left, sr: s.right, sb: s.bottom, eb: e.bottom }); })()'));
    ok(t.text === NEXT && t.t >= t.eb - 1 && t.b <= t.sb && t.l >= t.sl && t.r <= t.sr, sz.join('×') + ': 「' + NEXT + '」が 絵の 中に 入り、敵の 名前と HP の 棒に かからない ' + JSON.stringify(t));
    if (shots) { const p = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(shots, 'revenge-next-' + sz.join('x') + '.png'), Buffer.from(p.data, 'base64')); }
    const on = await until('document.querySelector("#banner.on.rv")', 20000); await sleep(850);
    const b = JSON.parse(await ev('(function () { const r = document.createRange(); r.selectNodeContents(document.querySelector("#banner .b1")); const t = r.getBoundingClientRect(), s = document.getElementById("stage").getBoundingClientRect(), m = document.getElementById("msg"), e = document.getElementById("ename").getBoundingClientRect(); return JSON.stringify({ l: t.left, r: t.right, t: t.top, b: t.bottom, sl: s.left, sr: s.right, st: s.top, sb: s.bottom, eb: e.bottom, w: innerWidth, text: document.querySelector("#banner .b1").textContent, lines: r.getClientRects().length, msg: m.textContent, over: m.scrollWidth - m.clientWidth }); })()'));
    ok(!!on && b.text === WIN && b.lines === 1 && b.l >= b.sl && b.r <= b.sr && b.t >= b.eb - 1 && b.b <= b.sb && b.over <= 1, sz.join('×') + ': 「' + WIN + '」が 1行で 絵の 中に 入り、敵の 名前に かからない ' + JSON.stringify(b));
    if (shots) { const p = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(shots, 'revenge-' + sz.join('x') + '.png'), Buffer.from(p.data, 'base64')); }
    await until('/うち リベンジ/.test(document.getElementById("msg").textContent)', 15000); await sleep(600);
    ok(/経験値と .*\(うち リベンジ \+\d+\)/.test(await ev('document.getElementById("msg").textContent')) && await ev('(function () { const m = document.getElementById("msg"); return m.scrollWidth <= m.clientWidth + 1; })()'), sz.join('×') + ': 勝ったときの 文に「(うち リベンジ +N)」');
    if (shots) { const p = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(shots, 'revenge-win-' + sz.join('x') + '.png'), Buffer.from(p.data, 'base64')); }
    ok.done('「' + WIN + '」の 画面 ' + sz.join('×'));
  };
};

async function main() {
  const only = process.argv[2];
  const exe = findChrome();
  if (!exe) { console.log('■ リベンジ(ブラウザ): Chrome / Edge が 見つからないので とばす'); return 0; }
  if (typeof WebSocket === 'undefined') { console.log('■ リベンジ(ブラウザ): この Node には WebSocket が ないので とばす'); return 0; }
  const all = fs.readdirSync(path.join(ROOT, 'courses')).filter(function (f) { return f.endsWith('.js'); }).map(function (f) { return f.slice(0, -3); });
  all.forEach(function (id) { require('../courses/' + id + '.js'); });
  const jobs = [];
  if (!only || only === 'suuA-3gakki-gakunenmatsu') [0, 1, 2, 3].forEach(function (k) { jobs.push(realJob(k)); });
  all.filter(function (id) { return !only || id === only; }).forEach(function (id) { jobs.push(battlesJob(id)); });
  [[320, 568], [390, 844]].forEach(function (sz) { jobs.push(shotJob(only || 'suu1-3gakki-gakunenmatsu', sz)); });
  console.log('\n■ リベンジ(ブラウザ。' + path.basename(exe) + ')');
  let fails = 0, checks = 0, next = 0;
  const worker = async function () {
    while (next < jobs.length) {
      const job = jobs[next++], lines = []; let bad = 0;
      const ok = function (c, msg) { checks++; if (!c) { bad++; lines.push('  ✗ ' + msg); } return c; };
      ok.done = function (msg) { if (!bad) lines.push('  ✓ ' + msg); };
      await inChrome(exe, function (c) { return job(c, ok); }, ok);
      fails += bad; if (lines.length) console.log(lines.join('\n'));
    }
  };
  const n = Math.max(1, Math.min(4, Math.floor(os.cpus().length / 2)));      // 同時に 動かす Chrome は 4つまで
  await Promise.all(Array.from({ length: n }, worker));
  console.log(fails ? '  ✗ リベンジ(ブラウザ): ' + fails + ' 件の 失敗' : '  ✓ リベンジ(ブラウザ): すべて合格(' + checks + ' 件)');
  return fails;
}

if (require.main === module) main().then(function (f) { process.exit(f ? 1 : 0); });
module.exports = main; main.inChrome = inChrome; main.findChrome = findChrome;      // tests/unrat.js も 使う
