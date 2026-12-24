/* ============================================================
 * おとも(仲間モンスター): ブラウザでの 検査
 *   node tests/otomo.js                     … 全コース
 *   node tests/otomo.js suu2-3gakki-gakunenmatsu   … 1つのコースだけ
 * 1. index.html?course=<ID>&debug=otomo(開発用表示。セーブは さわらない)で、本物の 戦闘を 決めた 順に 進め、
 *    ひそひそ・たて・てあてが 1回の 戦闘で 1度だけ 働くこと、まもりの札と 重ならないこと、特訓では 働かないこと、
 *    仲間に なるところ、マップで 後ろを 歩くこと、記録のことばからの 再開、メニューの 並びを 調べる。
 * 2. ひそひその 1行目が 320 の はばで 横に 切れないこと(&debug=otomo:lines)。
 * 3. ふつうの 画面(セーブあり)で、古い セーブ・こわれた おともの 値から 始められること、
 *    名前 6文字・2けたの コンボでも「メニュー」「♪」が 画面の 中に あることを 調べる。
 * 4. 仲間に なった所・マップ・戦闘中の 助け・図鑑の 画面(MATHRPG_SHOTS=フォルダ で 画面写真も 残す)。
 * Chrome(または Edge)を 画面なしで 動かす(tests/revenge.js と 同じ しくみ)。見つからないときは「とばす」。
 * ============================================================ */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process'), { pathToFileURL } = require('url');
const M = require('../engine.js'), R = M.rules;
const ROOT = path.join(__dirname, '..');
const sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

function findChrome() {
  const c = [process.env.MATHRPG_CHROME,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe'),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];
  return c.find(function (p) { try { return p && fs.statSync(p).isFile(); } catch (e) { return false; } }) || null;
}

/* 1つのコースの 戦闘の 記録(debug=otomo)を 調べる。ok(条件, 文) */
function checkBattles(C, res, ok) {
  const L = C.id, by = {}; res.forEach(function (r) { if (r.name) by[r.name] = r; });
  const err = res.filter(function (r) { return r.error; })[0];
  if (!ok(!err, L + ': 動かない ' + (err && err.error))) return;
  const name = function (id) { return C.enemies[id].name; }, n = function (r, re) { return r.says.filter(function (s) { return re.test(s); }).length; };
  const hits = function (r) { return r.says.map(function (s) { const m = /の こうげき! .* (\d+)の ダメージ/.exec(s); return m ? +m[1] : null; }).filter(function (x) { return x !== null; }); };
  const HISO = /が ひそひそ……/, TATE = /が 前に 出た! 反撃が 半分に なった。$/, TEATE = /の てあて! HPが \d+ 回復した。$/, any = function (r) { return n(r, HISO) + n(r, TATE) + n(r, TEATE); };
  let r = by['ひそひそ'];
  ok(r.result === 'win' && n(r, HISO) === 1 && any(r) === 1 && r.says.some(function (s) { return s.indexOf(name(r.mate) + 'が ひそひそ……') === 0; }), L + ': ひそひそは 2回 まちがえても 1回だけ(' + n(r, HISO) + ')');
  ok(!r.seen[0].line && !r.seen[0].hint && (r.seen[1].line ? r.seen[1].shown : r.seen[1].hint) !== (r.seen[3].line ? r.seen[3].shown : r.seen[3].hint) && !r.seen[2].line && !r.seen[2].hint, L + ': ひそひそは リベンジ問題の どちらか 1つだけで、問題の 下にも 残る ' + JSON.stringify(r.seen.slice(0, 4)));
  r = by['たて']; let h = hits(r);
  ok(r.result === 'win' && n(r, TATE) === 1 && any(r) === 1 && h[0] === r.half && h.filter(function (x) { return x === r.dmg; }).length === 1, L + ': たては 1つ目の 反撃だけ 半分(' + h.join(',') + ' / ふつう ' + r.dmg + '・半分 ' + r.half + ')');
  ok(!r.says.some(function (s, i) { return /怒りの波動/.test(s) && TATE.test(r.says[i + 1] || ''); }), L + ': たては 怒りの波動では 働かない');
  r = by['たてと 札']; h = hits(r);
  ok(n(r, /まもりの札が 光った/) === 1 && n(r, TATE) === 1 && r.says.findIndex(function (s) { return /まもりの札/.test(s); }) < r.says.findIndex(function (s) { return TATE.test(s); }) && h.every(function (x) { return x === r.half; }), L + ': まもりの札が 光った ときは たてを とっておき、次の 反撃で 使う(4分の1に ならない。' + h.join(',') + ')');
  r = by['てあて']; const heal = r.says.map(function (s) { const m = /HPが (\d+) 回復した。$/.exec(s); return m && +m[1]; }).filter(Boolean);
  ok(r.result === 'win' && n(r, TEATE) === 1 && any(r) === 1 && heal[0] >= 1 && heal[0] <= Math.round(r.max * 0.1), L + ': てあては リベンジ成功 2回でも 1回だけ、最大HPの 1割まで(' + heal[0] + ' / ' + r.max + ')');
  ok(any(by['まんたん']) === 0, L + ': まちがえなければ 助けは 出ない');
  r = by['持ちこし']; ok(n(r, HISO) === 1 && (r.seen[0].line || r.seen[0].hint), L + ': 持ちこした リベンジ問題でも ひそひそ');
  ['hiso', 'tate', 'teate'].forEach(function (k) { const t = by['特訓 ' + k]; ok(t.result === 'win' && any(t) === 0 && t.seen.every(function (s) { return !s.line && !s.hint; }), L + ': にがて特訓では 働かない(' + k + ')'); });
  r = by['仲間になる']; ok(r.says.some(function (s) { return s.indexOf(name(r.eid) + 'が ついてきた! 旅の おともに なった。') === 0; }) && r.otomo.cur === r.eid && r.otomo.dex[r.eid] === 1, L + ': 勝つと 仲間に なり、いっしょに 歩く');
  ok(n(by['もう 図鑑に いる'], /ついてきた/) === 0, L + ': 図鑑に いる 敵は あらためて 仲間に ならない');
  ok(n(by['ボスは ならない'], /ついてきた/) === 0 && Object.keys(by['ボスは ならない'].otomo.dex).length === 0, L + ': ボスは 仲間に ならない');
  const w = res.filter(function (x) { return x.walk; })[0].walk;
  ok(w.steps >= 2 && w.prev === w.steps && w.back >= 1 && w.keep === 1, L + ': マップでは いつも 1つ前の マスに いて、おともの いる マスへも 通れる ' + JSON.stringify(w));
  const p = res.filter(function (x) { return x.word; })[0]; ok(p.word === 27 && p.cur === p.want && p.dex.join() === p.want, L + ': 記録のことばで 再開すると、連れていた 1体が 図鑑にも 入る ' + JSON.stringify(p));
  const m = res.filter(function (x) { return x.menu; })[0].menu; ok(m.length === 10 && m[2] === 'おとも' && !m.some(function (x) { return /^音/.test(x); }), L + ': メニューは「音」の かわりに「おとも」(' + m.join('/') + ')');
}

/* 自分だけの Chrome(プロフィールも 別 = セーブも 別)を 1つ 起動して job を 動かし、かならず 閉じる */
async function inChrome(exe, job, ok) {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'mathrpg-otomo-'));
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
    const shot = async function (name) { if (!process.env.MATHRPG_SHOTS) return; const p = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(process.env.MATHRPG_SHOTS, 'otomo-' + name + '.png'), Buffer.from(p.data, 'base64')); };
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

const battlesJob = function (id) {
  return async function (c, ok) {
    await c.go('?course=' + id + '&debug=otomo');
    const out = await c.until('window.__otomo && window.__otomo.done ? JSON.stringify(window.__otomo) : null', 180000);
    if (!ok(!!out, id + ': 結果が 出ない(180秒)')) return;
    checkBattles(M.courses[id], JSON.parse(out).res, ok);
    await c.size(320, 568); await c.go('?course=' + id + '&debug=otomo:lines');
    const l = JSON.parse(await c.until('window.__lines ? JSON.stringify(window.__lines) : null', 120000) || 'null');
    ok(l && l.n > 0 && !l.bad.length, id + ': ひそひその 文が 320 の はばで 横に 切れない(' + (l && l.n) + ' 通り。' + (l && l.bad.slice(0, 3).join(' / ')) + ')');
    ok.done(id + ': 助けは 1回だけ・仲間になる・マップ・ことば・メニュー・ひそひその 文 ' + (l && l.n) + ' 通り');
  };
};

/* ふつうの 画面(セーブあり) */
const realJob = async function (c, ok) {
  const cid = 'suu1-3gakki-gakunenmatsu', C = M.courses[cid], KEY = 'mathrpg:' + cid, A = M.otomo.list(C)[0], ev = c.ev;
  const base = M.newState({ name: 'あいうえおか', gender: 0, job: 'warrior' }); base.lv = 40; base.hp = R.maxHp(40, 'warrior'); base.gold = 99999; base.combo = 12; base.pos = Object.assign({}, C.start);
  const start = async function (st) {
    await c.go('?date=2026-12-24'); await ev('localStorage.setItem(' + JSON.stringify(KEY) + ',' + JSON.stringify(JSON.stringify(st)) + ')');
    await c.go('?course=' + cid); await c.until('document.querySelector(\'#ov button[data-a="continue"]\')'); await ev('window.__err = 0; window.addEventListener("error", function () { window.__err++; }); document.querySelector(\'#ov button[data-a="continue"]\').click()'); await sleep(500);
    await ev('(function () { const b = document.querySelector("#ov .nws #clb"); if (b) b.click(); })()');      // 前からの セーブには「あたらしく なったよ」が 出る → とじる
  };
  const saved = async function () { return JSON.parse(await ev('localStorage.getItem(' + JSON.stringify(KEY) + ')')); };
  // 上の らん: 名前 6文字・Lv40・99999G・コンボ 2けた
  for (const w of [320, 360, 375, 390]) {
    await c.size(w, w === 320 ? 568 : 740); await start(base);
    const r = JSON.parse(await ev('(function () { const s = document.getElementById("snd").getBoundingClientRect(), m = document.getElementById("mnu").getBoundingClientRect(), h = document.getElementById("hudl"), b = document.getElementById("hud").getBoundingClientRect(), l = h.getBoundingClientRect(); return JSON.stringify({ snd: s.right, mnu: m.left, hl: l.right, over: h.scrollWidth - h.clientWidth, top: l.top - b.top, bot: b.bottom - l.bottom, text: h.textContent, w: innerWidth }); })()'));
    ok(r.snd <= r.w && r.hl <= r.mnu && r.over <= 0 && r.top >= 0 && r.bot >= 0 && /12コンボ/.test(r.text), 'はば ' + w + ': 名前 6文字・12コンボでも「♪」まで 画面に 入る ' + JSON.stringify(r));
    if (w === 320) await c.shot('hud-320x568');
  }
  await c.size(390, 844);
  // 古い セーブ(おともの 項目なし)と こわれた 値
  const old = Object.assign({}, base, { gold: 321, combo: 0 }); delete old.otomo; await start(old); let st = await saved();
  ok(st.gold === 321 && st.lv === 40 && st.otomo.cur === null && Object.keys(st.otomo.dex).length === 0, '古い セーブから「おともなし」で つづきが できる');
  for (const bad of ['x', 7, [], [1], { cur: 5 }, { cur: 'nai', dex: { nai: 1 } }, { cur: '__proto__', dex: 'x', wins: 3, first: -1 }, { cur: 'constructor', dex: { constructor: 1 } }, { cur: 'm_boss', dex: { m_boss: 1 } }]) {
    await start(Object.assign({}, base, { otomo: bad })); await ev('document.getElementById("mnu").click()'); await sleep(60);
    await ev('document.querySelectorAll("#choices .ch")[2].click()'); await sleep(60);
    const t = await ev('document.getElementById("ov").textContent'), e = await ev('window.__err');
    ok(/おとも図鑑0 \/ /.test(t) && e === 0, 'こわれた おともの 値 ' + JSON.stringify(bad) + ' でも 始まり、図鑑が 開く(' + String(t).slice(0, 20) + ')');
  }
  // 入れかえて 閉じる → 開き直しても 同じ
  const L = M.otomo.list(C); await start(Object.assign({}, base, { otomo: { cur: A, dex: { [A]: 1, [L[3]]: 1 }, wins: {}, first: 1 } }));
  await ev('document.getElementById("mnu").click()'); await sleep(60); await ev('document.querySelectorAll("#choices .ch")[2].click()'); await sleep(60);
  const y = JSON.parse(await ev('(function () { const n = document.querySelectorAll("#ov .otl .yet"); return JSON.stringify({ yet: n.length, all: document.querySelectorAll("#ov .otl button").length, q: Array.from(n).every(function (b) { return b.textContent === "？？？" && b.disabled; }) }); })()'));
  ok(y.all === L.length && y.yet === L.length - 2 && y.q, '図鑑: まだ 会っていない 敵は「？？？」で えらべない ' + JSON.stringify(y));
  await ev('document.querySelector(\'#ov button[data-o="' + L[3] + '"]\').click()'); st = await saved(); ok(st.otomo.cur === L[3] && st.otomo.dex[A] === 1, 'タップで 入れかえて、すぐ セーブに 残る');
  ok.done('ふつうの 画面: 上の らん・古い セーブ・こわれた 値・入れかえ');
};

/* 画面写真と、重ならないことの 検査 */
const shotJob = function (cid, sz) {
  return async function (c, ok) {
    const C = M.courses[cid], L = M.otomo.list(C), tag = sz.join('x'), of = function (k) { return L.filter(function (id) { return C.otomo[id] === k; })[0]; }, foe = L.filter(function (id) { return C.enemies[id].level > 4 && C.enemies[id].level < 9; })[0];
    const fits = function () { return c.ev('(function () { const m = document.getElementById("msg"), s = document.getElementById("snd").getBoundingClientRect(); return m.scrollWidth <= m.clientWidth + 1 && s.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; })()'); };
    await c.size(sz[0], sz[1], 2);
    for (const k of [['hiso', 'ひそひそ……', 'xo'], ['tate', '前に 出た!', 'xo'], ['teate', 'てあて!', 'xo']]) {
      await c.go('?course=' + cid + '&debug=otomo:show:' + foe + ':' + k[2] + '&otomo=' + of(k[0]));
      const on = await c.until('document.getElementById("msg").textContent.indexOf(' + JSON.stringify(k[1]) + ') >= 0', 60000); await sleep(1000);
      ok(!!on && await fits(), tag + ': 戦闘中の「' + k[1] + '」が 切れない'); await c.shot(k[0] + '-' + tag);
      if (k[0] === 'hiso') {
        /* 敵の 名前・HP の 棒と、おともの 絵(240×112 の 中の 10〜42, 74〜106。はねると 66 から)が 重ならない */
        const g = JSON.parse(await c.ev('(function () { const v = document.getElementById("cv").getBoundingClientRect(), k = v.width / 240, r = document.createRange(); r.selectNodeContents(document.getElementById("ename")); const e = r.getBoundingClientRect(); return JSON.stringify({ top: v.top + 66 * k, name: e.bottom, right: v.left + 42 * k, foe: v.left + 88 * k, bottom: v.top + 106 * k, vb: v.bottom }); })()'));
        ok(g.name <= g.top && g.right <= g.foe && g.bottom <= g.vb, tag + ': おともの 絵が 敵の 名前・HP・敵の 絵に 重ならない ' + JSON.stringify(g));
      }
      if (k[0] === 'teate') {
        const j = await c.until('/ついてきた!/.test(document.getElementById("msg").textContent)', 60000); await sleep(1400);
        ok(!!j && await fits(), tag + ': 仲間に なった 文が 切れない'); await c.shot('join2-' + tag);
      }
    }
    await c.go('?course=' + cid + '&debug=otomo:show:' + foe + ':o');
    ok(!!await c.until('/ついてきた!/.test(document.getElementById("msg").textContent)', 60000), tag + ': 仲間に なる'); await sleep(1400); await c.shot('join-' + tag);
    await c.go('?course=' + cid + '&debug=dun:' + Object.keys(C.dungeons)[0] + ':0&otomo=' + foe); await sleep(300);
    const d = 'ArrowRight';
    for (let i = 0; i < 3; i++) { await c.ev('document.dispatchEvent(new KeyboardEvent("keydown", { key: "' + d + '" }))'); await sleep(120); await c.ev('document.dispatchEvent(new KeyboardEvent("keyup", { key: "' + d + '" }))'); await sleep(260); }
    await c.shot('map-' + tag);
    await c.go('?course=' + cid + '&debug=otomo:dex&otomo=' + [L[2], L[0], L[4], L[7], foe].join(',')); await sleep(400);
    const x = JSON.parse(await c.ev('(function () { const o = document.getElementById("ov"); return JSON.stringify({ over: o.scrollWidth - o.clientWidth, cut: Array.from(o.querySelectorAll(".otl button")).filter(function (b) { return b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1; }).length }); })()'));
    ok(x.over <= 0 && x.cut === 0, tag + ': 図鑑の 名前が 切れない ' + JSON.stringify(x)); await c.shot('dex-' + tag);
    ok.done('画面 ' + sz.join('×') + ': 助け・仲間に なった所・図鑑');
  };
};

/* すうがくペットに おともが 出ない */
const petJob = async function (c, ok) {
  await c.go('?course=suu1-3gakki-gakunenmatsu&debug=feed', 'pet.html'); await c.until('document.querySelector(".qans")', 20000);
  const t = await c.ev('document.body.innerText'), n = await c.ev('document.querySelectorAll(".qw, .otl").length');
  ok(!!t && !/ひそひそ|おとも|ついてきた/.test(t) && n === 0, 'ペットの 問題の 画面に おともは 出ない'); ok.done('すうがくペット: 変わらない');
};

async function main() {
  const only = process.argv[2], exe = findChrome();
  if (!exe) { console.log('■ おとも(ブラウザ): Chrome / Edge が 見つからないので とばす'); return 0; }
  if (typeof WebSocket === 'undefined') { console.log('■ おとも(ブラウザ): この Node には WebSocket が ないので とばす'); return 0; }
  const all = fs.readdirSync(path.join(ROOT, 'courses')).filter(function (f) { return f.endsWith('.js'); }).map(function (f) { return f.slice(0, -3); });
  all.forEach(function (id) { require('../courses/' + id + '.js'); });
  const jobs = [];
  if (!only) jobs.push(realJob, petJob);
  all.filter(function (id) { return !only || id === only; }).forEach(function (id) { jobs.push(battlesJob(id)); });
  [[320, 568], [390, 844]].forEach(function (sz) { jobs.push(shotJob(only || 'suu1-3gakki-gakunenmatsu', sz)); });
  console.log('\n■ おとも(ブラウザ。' + path.basename(exe) + ')');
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
  await Promise.all(Array.from({ length: Math.max(1, Math.min(4, Math.floor(os.cpus().length / 2))) }, worker));      // 同時に 動かす Chrome は 4つまで
  console.log(fails ? '  ✗ おとも(ブラウザ): ' + fails + ' 件の 失敗' : '  ✓ おとも(ブラウザ): すべて合格(' + checks + ' 件)');
  return fails;
}

if (require.main === module) main().then(function (f) { process.exit(f ? 1 : 0); });
module.exports = main;
