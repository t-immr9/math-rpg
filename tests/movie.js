/* ============================================================
 * オープニングムービー・メニュー・お知らせ: ブラウザでの 検査
 *   node tests/movie.js                          … 全コース
 *   node tests/movie.js suu2-3gakki-gakunenmatsu … 1つのコースだけ
 * 1. 全コース × 4つの 画面の 大きさで、5つの 場面の 文と 絵が 切れないこと、点滅が 1秒に 3回 以下で あること、
 *    「動きを 減らす」設定では 静止画に なること(&debug=movie:hold で 時間を 止めて 調べる)。
 * 2. メニューの 10項目と 上の 文が、十字キーを 出していても 切れないこと。
 * 3. ふつうの 画面(セーブあり)で、自動で 流れるのは 初回だけ・どの 場面で とばしても 同じ 状態で 始まる・
 *    とばした タップが 次の 画面の ボタンを 押さない・エラーでも 始まる・音が オフなら 鳴らない・お知らせは 1回だけ。
 * MATHRPG_SHOTS=フォルダ で 画面写真も 残す。Chrome(または Edge)を 画面なしで 動かす。見つからないときは「とばす」。
 * ============================================================ */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process'), { pathToFileURL } = require('url');
const M = require('../engine.js'), V = M.movie;
const ROOT = path.join(__dirname, '..');
const ALL = fs.readdirSync(path.join(ROOT, 'courses')).filter(function (f) { return f.endsWith('.js'); }).map(function (f) { return f.slice(0, -3); });
ALL.forEach(function (id) { require('../courses/' + id + '.js'); });
const SIZES = [[390, 844], [375, 667], [360, 740], [320, 568]];
const sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); }, J = JSON.stringify;

function findChrome() {
  const c = [process.env.MATHRPG_CHROME,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe'),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];
  return c.find(function (p) { try { return p && fs.statSync(p).isFile(); } catch (e) { return false; } }) || null;
}

/* 自分だけの Chrome(プロフィールも 別 = セーブも 別)を 1つ 起動して job を 動かし、かならず 閉じる */
async function inChrome(exe, job, ok) {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'mathrpg-movie-'));
  const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio',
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
    const send = function (method, params) { return new Promise(function (res, rej) { const id = ++seq; wait[id] = function (m) { m.error ? rej(new Error(method + ': ' + m.error.message)) : res(m.result); }; ws.send(J({ id: id, method: method, params: params || {} })); }); };
    const ev = async function (expr) { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result && r.result.value; };
    const until = async function (expr, ms) { const t0 = Date.now(); while (Date.now() - t0 < (ms || 15000)) { let v = null; try { v = await ev(expr); } catch (e) { /* 読みこみ中 */ } if (v) return v; await sleep(30); } return null; };
    const go = async function (q, page) { await send('Page.navigate', { url: 'about:blank' }); await until('location.href === "about:blank"'); await send('Page.navigate', { url: pathToFileURL(path.join(ROOT, page || 'index.html')).href + q }); await until('location.search === ' + J(q) + ' && document.readyState === "complete"'); };
    const size = function (w, h, d) { return send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: d || 1, mobile: true }); };
    const shot = async function (name) { if (!process.env.MATHRPG_SHOTS) return; const p = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(process.env.MATHRPG_SHOTS, 'movie-' + name + '.png'), Buffer.from(p.data, 'base64')); };
    await send('Page.enable'); await size(390, 844);
    await job({ send: send, ev: ev, until: until, go: go, size: size, shot: shot });
    ws.close();
  } catch (e) { ok(false, '検査が 動かない: ' + (e.stack || e.message)); }
  finally {
    proc.kill();
    await sleep(300);
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* Chrome が まだ つかんでいる */ }
  }
}

const NAME6 = 'ヴァミリオン';        // はばの 広い 6文字
/* 場面の 文と 絵の 置き場所。文の 四角が 画面の 中に あり、「タップで とばす」・絵と 重ならない */
const MEASURE = '(function () { const R = function (n) { const r = document.createRange(); r.selectNodeContents(n); const b = r.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }, q = function (s) { return document.querySelector("#mv " + s); }, c = q("canvas").getBoundingClientRect(), m = q(".mvc"), t = q(".mvt"), k = q(".mvk");' +
  ' return JSON.stringify({ w: innerWidth, h: innerHeight, cv: [c.left, c.top, c.right, c.bottom], cap: m.textContent ? R(m) : null, capT: m.textContent, ti: t.textContent ? R(t) : null, tiT: t.textContent, skip: R(k), skipT: k.textContent, over: Math.max(m.scrollWidth - m.clientWidth, t.scrollWidth - t.clientWidth, document.getElementById("mv").scrollHeight - document.getElementById("mv").clientHeight, document.documentElement.scrollWidth - innerWidth) }); })()';
const inside = function (r, w, h) { return r[0] >= -0.5 && r[1] >= -0.5 && r[2] <= w + 0.5 && r[3] <= h + 0.5; };

const fitJob = function (cid) {
  return async function (c, ok) {
    const C = M.courses[cid], cast = V.cast(C), plan = V.plan(cast);
    for (const sz of SIZES) {
      const tag = cid + ' ' + sz.join('×'); await c.size(sz[0], sz[1], 2); await c.go('?course=' + cid + '&debug=movie:hold&nm=' + encodeURIComponent(NAME6));
      if (!ok(!!await c.until('window.__movie && document.querySelector("#mv canvas")'), tag + ': ムービーが 出ない')) continue;
      for (const s of plan) for (const dt of [300, s.ms - 300]) {
        await c.ev('window.__movie.seek(' + (s.at + dt) + ')'); const m = JSON.parse(await c.ev(MEASURE)), at = tag + ' ' + s.id + ' ';
        ok(m.capT === V.text(s.id, cast, NAME6) && m.tiT === (s.id === 'title' ? C.title : ''), at + '文 ' + m.capT + m.tiT);
        ok(inside(m.cv, m.w, m.h) && m.over <= 0, at + '絵が 画面の 中・はみ出しなし ' + J(m));
        if (m.cap) ok(inside(m.cap, m.w, m.h) && m.cap[1] >= m.cv[3] && (m.cap[3] <= m.skip[1] || m.cap[2] <= m.skip[0]), at + '文が 切れない・重ならない ' + J(m));
        if (m.ti) { const k = (m.cv[3] - m.cv[1]) / V.H; ok(inside(m.ti, m.w, m.h) && m.ti[1] >= m.cv[1] && m.ti[3] <= m.cv[1] + 78 * k + 1, at + '題名が 切れない・城に 重ならない ' + J(m)); }
        ok(m.skipT === 'タップで とばす' && inside(m.skip, m.w, m.h) && m.skip[1] >= m.cv[3], at + '「タップで とばす」');
      }
    }
    /* 明るさの 変わり方: 50ミリ秒ごとに 絵の 平均の 明るさを 測り、1割 以上 上がって 下がる(下がって 上がる)くりかえしが どの 1秒でも 3回 以下 */
    const total = V.total(plan);
    const lum = JSON.parse(await c.ev('(function () { const cv = document.querySelector("#mv canvas"), g = cv.getContext("2d"), out = [], f = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; for (let t = 0; t < ' + total + '; t += 50) { window.__movie.seek(t); const d = g.getImageData(0, 0, cv.width, cv.height).data; let s = 0, n = 0; for (let i = 0; i < d.length; i += 28) { s += 0.2126 * f(d[i]) + 0.7152 * f(d[i + 1]) + 0.0722 * f(d[i + 2]); n++; } out.push(s / n); } return JSON.stringify(out); })()'));
    const turns = []; let ext = lum[0], dir = 0;
    lum.forEach(function (v, i) { if (dir >= 0 && v > ext || dir <= 0 && v < ext) { if (dir) ext = v; } if (Math.abs(v - ext) >= 0.1) { const d = v > ext ? 1 : -1; if (d !== dir) { turns.push(i * 50); dir = d; } ext = v; } });
    let worst = 0; turns.forEach(function (t) { worst = Math.max(worst, turns.filter(function (u) { return u >= t && u < t + 1000; }).length); });
    ok(worst / 2 <= 3 && Math.max.apply(null, lum) > 0.15, cid + ': 点滅は 1秒に 3回 以下(いちばん 多い 1秒で 明暗の 変わり目 ' + worst + ' 回)');
    /* 端末の「動きを 減らす」 */
    await c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await c.go('?course=' + cid + '&debug=movie:hold'); await c.until('window.__movie');
    const st = JSON.parse(await c.ev('JSON.stringify({ still: window.__movie.still, same: window.__movie.plan.map(function (s) { const cv = document.querySelector("#mv canvas"), a = [1, 300, s.ms / 2, s.ms - 1].map(function (d) { window.__movie.seek(s.at + d); return cv.toDataURL() + document.querySelector("#mv .mvc").textContent; }); return a.every(function (x) { return x === a[0]; }); }) })'));
    ok(st.still && st.same.length === plan.length && st.same.every(Boolean), cid + ': 「動きを 減らす」では 場面ごとに 静止画と 文 ' + J(st));
    await c.send('Emulation.setEmulatedMedia', { features: [] });
    /* メニュー */
    for (const sz of SIZES) for (const pad of [0, 1]) {
      await c.size(sz[0], sz[1], 2); await c.go('?course=' + cid + '&debug=menu&pad=' + pad); await c.until('document.querySelectorAll("#choices .ch").length > 5');
      const m = JSON.parse(await c.ev('(function () { const g = document.getElementById("msg"), b = Array.from(document.querySelectorAll("#choices .ch")), p = document.getElementById("panel").getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(g.querySelector(".mt")); const t = r.getBoundingClientRect(), v = g.getBoundingClientRect(); return JSON.stringify({ names: b.map(function (x) { return x.textContent; }), bad: b.filter(function (x) { const q = x.getBoundingClientRect(); return q.bottom > p.bottom + 0.5 || q.right > innerWidth || x.scrollWidth > x.clientWidth || x.scrollHeight > x.clientHeight + 1; }).length, h: Math.min.apply(null, b.map(function (x) { return x.getBoundingClientRect().height; })), msg: [t.top - v.top, v.bottom - t.bottom, g.scrollHeight - g.clientHeight], p: p.bottom, w: innerHeight }); })()')), at = cid + ' メニュー ' + sz.join('×') + (pad ? '(十字キー あり)' : '');
      ok(m.names.length === 10 && m.names[8] === 'オープニング' && m.names[2] === 'おとも' && m.names[9] === 'とじる', at + ': 10項目 ' + m.names.join('/'));
      ok(m.bad === 0 && m.h >= 40 && m.p <= m.w + 0.5 && m.msg[0] >= 0 && m.msg[1] >= 0 && m.msg[2] <= 0, at + ': 全部 見え、上の 文も 切れない ' + J(m));
    }
    ok.done(cid + ': ' + plan.length + '場面 × 4つの 大きさ・点滅・静止画・メニュー 10項目');
  };
};

/* ふつうの 画面(セーブあり) */
const CID = 'suu1-3gakki-gakunenmatsu', KEY = 'mathrpg:' + CID;
const tools = function (c) {
  const T = {
    put: async function (o) { await c.go('?date=2026-12-24'); await c.ev('localStorage.clear();' + Object.keys(o || {}).map(function (k) { return 'localStorage.setItem(' + J(k) + ',' + J(o[k]) + ');'; }).join('')); },
    saved: async function () { return JSON.parse(await c.ev('localStorage.getItem(' + J(KEY) + ')') || 'null'); },
    open: async function (btn, before) { await c.go('?course=' + CID); await c.until('document.querySelector(\'#ov button[data-a="' + btn + '"]\')'); await c.ev('window.confirm = function () { return true; }; window.__err = []; window.addEventListener("error", function (e) { window.__err.push(e.message); }); window.addEventListener("unhandledrejection", function (e) { window.__err.push(String(e.reason)); });' + (before || '')); await c.ev('document.querySelector(\'#ov button[data-a="' + btn + '"]\').click()'); },
    make: async function () { await c.until('document.getElementById("nm")'); await c.ev('document.getElementById("nm").value = "ソラ"; document.getElementById("okb").click()'); },
    tap: async function (x, y) { await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x, y: y, button: 'left', clickCount: 1 }); await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x, y: y, button: 'left', clickCount: 1 }); },
    touch: async function (x, y) { await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x, y: y }] }); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); },
    key: async function (k) { await c.ev('document.dispatchEvent(new KeyboardEvent("keydown", { key: ' + J(k) + ', bubbles: true })); document.dispatchEvent(new KeyboardEvent("keyup", { key: ' + J(k) + ', bubbles: true }))'); },
    msg: function () { return c.ev('(document.querySelector("#msg .mt") || {}).textContent || ""'); },
    mv: function () { return c.ev('!!document.getElementById("mv")'); },
    news: function () { return c.ev('!!document.querySelector("#ov .nws")'); },
    /* 知らせを 最後まで 進めて、出た 順に 返す(お知らせの カードは「とじる」)。マップで 動けるように なるまで */
    drain: async function (ms) {
      const got = []; let idle = 0;
      for (const t0 = Date.now(); Date.now() - t0 < (ms || 30000);) {
        const s = JSON.parse(await c.ev('JSON.stringify({ mv: !!document.getElementById("mv"), news: !!document.querySelector("#ov .nws"), say: document.querySelector("#msg .more") ? document.querySelector("#msg .mt").textContent : null })'));
        if (s.mv) { idle = 0; await sleep(50); continue; }
        if (s.news) { got.push('NEWS'); await c.ev('document.getElementById("clb").click()'); idle = 0; }
        else if (s.say !== null) { if (got[got.length - 1] !== s.say) got.push(s.say); await T.key('Enter'); idle = 0; }
        else if (++idle > 12) return got;                  // 知らせの 間の 見出し(1.5秒)より 短いが、見出しの 間は 下の banner を 見る
        if (await c.ev('/^on/.test(document.getElementById("banner").className)')) idle = 0;
        await sleep(50);
      }
      return got;
    }
  };
  return T;
};
const intro = M.courses[CID].intro.map(function (l) { return l.replace('{n}', 'ソラ').replace(/\n/g, ''); });
const oldSave = function () { const s = M.newState({ name: 'ソラ', gender: 0, job: 'warrior' }); s.lv = 9; s.hp = M.rules.maxHp(9, 'warrior'); s.gold = 321; s.pos = Object.assign({}, M.courses[CID].start); delete s.seen; return s; };      // ムービーを 足す前の 形
const strip = function (s) { const o = JSON.parse(J(s)); delete o.days; return J(o); };

/* 初回だけ・とばしても 最後まで 見ても 同じ */
const startJob = function (part) {
  return async function (c, ok) {
    const T = tools(c), plan = V.plan(V.cast(M.courses[CID])), want = M.newState({ name: 'ソラ', gender: 0, job: 'hero' });
    const begin = async function () { await T.put({}); await T.open('new'); await T.make(); return c.until('document.getElementById("mv")', 5000); };
    const check = async function (label) {
      const got = await T.drain(), s = await T.saved(), e = await c.ev('JSON.stringify(window.__err)');
      ok(J(got) === J(intro.slice(-1)), label + ': あとの 文は 行き先と 操作だけ ' + J(got));
      ok(!!s && s.seen.movie === 1 && s.seen.news === 1 && s.lv === 1 && s.gold === want.gold && s.name === 'ソラ' && J(s.pos) === J(M.courses[CID].start) && e === '[]', label + ': 正しく 始まる ' + e);
      return strip(s);
    };
    if (part === 0) {
      ok(!!await begin(), 'はじめから: ムービーが 自動で 流れる'); const t0 = Date.now(); await c.until('!document.getElementById("mv")', 30000); const ms = Date.now() - t0;
      ok(ms > 11500 && ms < 16500, '最後まで 見ると 12〜14秒(測った 値 ' + ms + 'ms)'); const full = await check('最後まで 見る');
      for (const s of plan) {
        const lab = '場面 ' + s.id + ' で とばす'; await begin();
        if (!ok(!!await c.until('document.querySelector(\'#mv[data-s="' + s.id + '"]\')', 20000), lab)) continue;
        await sleep(350); await (s.id === 'maou' ? T.touch(195, 700) : T.tap(195, 700));
        ok(!await T.mv(), lab + ': すぐ 終わる'); await sleep(120);
        ok(await c.ev('document.querySelector("#msg .more") && !document.getElementById("msg").classList.contains("done")'), lab + ': とばした タップで 次の 文が 進まない'); await sleep(400);
        ok(await check(lab) === full, lab + ': 最後まで 見たときと 同じ 状態');
      }
      ok.done('はじめから: 自動で 流れ、' + plan.length + '場面の どこで とばしても 最後まで 見ても 同じ 状態で 始まる');
      return;
    }
    /* 初回だけ */
    await begin(); await sleep(350); await T.key('Enter'); ok(!await T.mv(), 'Enter でも とばせる'); await sleep(450); await T.drain();
    await T.open('new'); await T.make(); await sleep(300); ok(!await T.mv(), 'やり直し: 前に 見ていれば 流れない'); let got = await T.drain(), s = await T.saved();
    ok(J(got) === J(intro) && s.seen.movie === 1 && s.lv === 1, 'やり直し: 流さなかったときは 今までの 文を 全部 出す・印を 引きつぐ ' + J(got));
    await T.open('continue'); await sleep(300); ok(!await T.mv(), 'つづきから: 流れない'); got = await T.drain(); ok(!got.length && !await T.news(), '新しく 始めた人には お知らせが 出ない ' + J(got));
    /* ムービーを 足す前の セーブ */
    const old = oldSave(); await T.put({ [KEY]: J(old) }); await T.open('continue'); await sleep(300); ok(!await T.mv(), '前からの セーブで つづきから: 流れない');
    got = await T.drain(); s = await T.saved(); ok(J(got) === '["NEWS"]' && s.seen.news === 1 && !s.seen.movie && s.gold === 321 && s.lv === 9, '前からの セーブ: お知らせが 出て、記録は そのまま ' + J(got));
    await T.open('continue'); got = await T.drain(); ok(!got.length, 'お知らせは 1回だけ ' + J(got));
    /* 記録のことば(おとも・ムービーを 足す前と 同じ 作り) */
    const word = M.password.encode(M.courses[CID], Object.assign(oldSave(), { days: { last: '', streak: 0 } }));
    const byWord = async function () { await T.open('pw'); await c.until('document.getElementById("pwi")'); await c.ev('document.getElementById("pwi").value = ' + J(word) + '; document.getElementById("okb").click()'); await sleep(300); };
    await T.put({}); await byWord(); ok(!await T.mv(), 'ことばでの 再開: 流れない'); got = await T.drain(); s = await T.saved(); ok(J(got) === '["NEWS"]' && s.lv === 9 && s.gold === 321, 'ことばでの 再開: お知らせが 出る ' + J(got));
    await byWord(); got = await T.drain(); ok(!got.length, 'ことばで もう一度 再開しても、お知らせは 出ない ' + J(got));
    /* お知らせは 休み課題の ごほうびの あと */
    const rounds = {}; [1, 2, 3].forEach(function (n) { rounds[n] = { done: true, at: '2026-12-22T19:05:12+09:00', day: '2026-12-22', inPeriod: true }; });
    await T.put({ [KEY]: J(old), kyukaKadai_2026fuyu_suu1: J({ v: 1, kadai: '2026fuyu', subject: 'suu1', title: '見本', total: 10, rounds: rounds, stamps: [], work: { cur: null, used: {} } }) });
    await T.open('continue'); got = await T.drain(); ok(got.length >= 3 && /冬休み課題/.test(got[0]) && got[got.length - 1] === 'NEWS' && got.filter(function (x) { return x === 'NEWS'; }).length === 1, 'お知らせは 休み課題の ごほうびの あと ' + J(got));
    /* こわれた 印 */
    for (const bad of ['x', 7, [1], null, { movie: 0, nai: 1 }, { news: 'a' }]) {
      await T.put({ [KEY]: J(Object.assign(oldSave(), { seen: bad })) }); await T.open('continue'); got = await T.drain(); s = await T.saved();
      ok(s.lv === 9 && s.seen.news === 1 && got.length === (bad && bad.news ? 0 : 1) && await c.ev('window.__err.length') === 0, 'こわれた 印 ' + J(bad) + ' でも 始まる ' + J(got));
    }
    ok.done('自動で 流れるのは 初回だけ・お知らせは 1回だけ・古い セーブと 古い ことば・ごほうびの あと');
  };
};

/* メニューから・エラー・音 */
const menuJob = async function (c, ok) {
  const T = tools(c), base = Object.assign(oldSave(), { seen: { news: 1 } }), openMv = async function () { await c.ev('document.getElementById("mnu").click()'); await c.until('document.querySelectorAll("#choices .ch").length === 10'); await c.ev('document.querySelectorAll("#choices .ch")[8].click()'); return c.until('document.getElementById("mv")', 3000); };
  const HOOK = 'window.__osc = 0; window.__ac = 0; (function () { const A = window.AudioContext; window.AudioContext = function () { window.__ac++; return new A(); }; const o = A.prototype.createOscillator, b = Object.getPrototypeOf(A.prototype); (b.createOscillator ? b : A.prototype).createOscillator = function () { window.__osc++; return o.apply(this, arguments); }; })();';
  /* とばした タップが メニューの ボタンに とどかない(ボタンの 真上を タップ)・場所は そのまま */
  for (const st of [base, Object.assign(oldSave(), { seen: { news: 1 }, dun: { id: Object.keys(M.courses[CID].dungeons)[0], floor: 0, seed: 5, opened: {}, met: { 0: 2 }, x: 0, y: 0, ret: M.courses[CID].start } })]) {
    const lab = st.dun ? 'ダンジョンの 中' : '町'; await T.put({ [KEY]: J(st) }); await T.open('continue'); await sleep(400); const s0 = await T.saved();
    for (const how of ['tap', 'touch']) for (let i = 0; i < 10; i++) {
      ok(!!await openMv(), lab + ': メニューの「オープニング」で 流れる'); await sleep(330);
      const p = JSON.parse(await c.ev('(function () { return JSON.stringify(window.__pt || null); })()'));
      if (!p) { await T.key('Escape'); await sleep(420); await c.ev('window.__pt = Array.from(document.querySelectorAll("#choices .ch")).map(function (b) { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })'); i--; await T.key('Escape'); await sleep(60); continue; }
      await T[how](p[i][0], p[i][1]); await sleep(60);
      const r = JSON.parse(await c.ev('JSON.stringify({ mv: !!document.getElementById("mv"), n: document.querySelectorAll("#choices .ch").length, ov: document.getElementById("ov").className })'));
      ok(!r.mv && r.n === 10 && !r.ov, lab + ' ' + how + ': とばした タップで 下の「' + i + '番」の ボタンが 押されない ' + J(r));
      await sleep(400); await T.key('Escape'); await sleep(60);
    }
    const s1 = await T.saved(); s0.seen.movie = 1; ok(J(s1) === J(s0), lab + ': 見たあとも 場所と 記録は そのまま');
  }
  /* エラーが 出ても ふつうに 始まる */
  for (const e of ['MathRPG.movie.items = function () { throw new Error("テスト"); };', 'MathRPG.movie.cast = function () { throw new Error("テスト"); };', 'MathRPG.movie.plan = function () { return []; };', '(function () { const f = MathRPG.movie.items; let n = 0; MathRPG.movie.items = function () { if (++n > 20) throw new Error("テスト"); return f.apply(this, arguments); }; })();', 'window.performance.now = function () { return NaN; };']) {
    await T.put({}); await T.open('new', e); await T.make(); await c.until('document.querySelector("#msg .more")', 20000); const got = await T.drain(), s = await T.saved();
    ok(got[got.length - 1] === intro[2] && s.lv === 1 && !await T.mv() && !await T.news(), 'エラー(' + e.slice(0, 40) + '…)でも ふつうに 始まる ' + J(got.length));
    if (/throw/.test(e)) ok(J(got) === J(intro), 'エラーで 流せなかったときは 今までの 文を 全部 出す ' + J(got));
    await c.ev('document.getElementById("mnu").click()'); await sleep(60); ok(await c.ev('document.querySelectorAll("#choices .ch").length') === 10, 'エラーの あとも メニューが 開く');
  }
  /* 音 */
  for (const on of [false, true]) {
    await T.put({ [KEY]: J(Object.assign({}, base, { sound: on })) }); await T.open('continue', HOOK); await sleep(400); await openMv(); await c.ev('window.__osc = 0'); await sleep(1200);
    const r = JSON.parse(await c.ev('JSON.stringify([window.__ac, window.__osc])')); ok(on ? r[1] > 0 : r[0] === 0 && r[1] === 0, '音が ' + (on ? 'オンなら 鳴る' : 'オフなら 鳴らない') + ' ' + J(r)); await T.key('Escape'); await sleep(400);
  }
  await T.put({}); await T.open('new', HOOK); await T.make(); await sleep(1500); ok(await T.mv() && await c.ev('window.__ac + window.__osc') === 0, '新しく 始めた人(音は はじめ オフ)では 鳴らない');
  ok.done('メニューから: 元の 場所に もどる・下の ボタンが 押されない・エラーでも 始まる・音は 設定どおり');
};

/* すうがくペットには 出ない */
const petJob = async function (c, ok) {
  for (const q of ['?course=' + CID, '?course=' + CID + '&debug=feed', '?course=' + CID + '&debug=menu']) {
    await c.go(q, 'pet.html'); await sleep(900); ok(await c.ev('document.body.innerText.length > 0 && !document.querySelector("#mv, .nws") && !/オープニング|リベンジ|おとも/.test(document.body.innerText)'), 'ペットに ムービー・お知らせは 出ない ' + q);
  }
  ok.done('すうがくペット: 変わらない');
};

/* 画面写真 */
const shotJob = async function (c, ok) {
  for (const sz of [[320, 568], [390, 844]]) {
    const tag = sz.join('x'); await c.size(sz[0], sz[1], 2); await c.go('?course=' + CID + '&debug=movie:hold'); await c.until('window.__movie');
    let i = 0; for (const s of V.plan(V.cast(M.courses[CID]))) { await c.ev('window.__movie.seek(' + (s.at + s.ms - 350) + ')'); await c.shot(++i + '-' + tag); }
    await c.go('?course=' + CID + '&debug=menu'); await c.until('document.querySelectorAll("#choices .ch").length > 5'); await sleep(200); await c.shot('menu-' + tag);
    await c.go('?course=' + CID + '&debug=menu&pad=1'); await c.until('document.querySelectorAll("#choices .ch").length > 5'); await sleep(200); await c.shot('menupad-' + tag);
    await c.go('?course=' + CID + '&debug=news'); await c.until('document.querySelector(".nws")');
    ok(await c.ev('(function () { const o = document.getElementById("ov"), b = document.getElementById("clb").getBoundingClientRect(); return o.scrollWidth <= o.clientWidth && b.bottom <= innerHeight; })()') && await c.ev('Array.from(document.querySelectorAll(".nws p")).map(function (p) { return p.textContent; }).join()') === V.NEWS.map(function (l) { return '・' + l; }).join(), tag + ': お知らせが 1画面に 入る');
    await c.shot('news-' + tag);
  }
  ok.done('お知らせの 画面');
};

async function main() {
  const only = process.argv[2], exe = findChrome();
  if (!exe) { console.log('■ オープニング(ブラウザ): Chrome / Edge が 見つからないので とばす'); return 0; }
  if (typeof WebSocket === 'undefined') { console.log('■ オープニング(ブラウザ): この Node には WebSocket が ないので とばす'); return 0; }
  const jobs = [];
  if (!only) jobs.push(startJob(0), menuJob, startJob(1), petJob);
  if (!only || only === 'shots') jobs.push(shotJob);
  ALL.filter(function (id) { return !only || id === only; }).forEach(function (id) { jobs.push(fitJob(id)); });
  console.log('\n■ オープニング・メニュー・お知らせ(ブラウザ。' + path.basename(exe) + ')');
  let fails = 0, checks = 0, next = 0;
  const worker = async function () {
    while (next < jobs.length) {
      const job = jobs[next++], lines = []; let bad = 0;
      const ok = function (c, msg) { checks++; if (!c) { bad++; if (bad <= 12) lines.push('  ✗ ' + msg); } return c; };
      ok.done = function (msg) { if (!bad) lines.push('  ✓ ' + msg); };
      await inChrome(exe, function (c) { return job(c, ok); }, ok);
      fails += bad; if (lines.length) console.log(lines.join('\n'));
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(4, Math.floor(os.cpus().length / 2))) }, worker));      // 同時に 動かす Chrome は 4つまで
  console.log(fails ? '  ✗ オープニング(ブラウザ): ' + fails + ' 件の 失敗' : '  ✓ オープニング(ブラウザ): すべて合格(' + checks + ' 件)');
  return fails;
}

if (require.main === module) main().then(function (f) { process.exit(f ? 1 : 0); });
module.exports = main;
