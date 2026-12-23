/* ============================================================
 * 修行(ダンジョンの 入口の「修行する」): ブラウザでの 検査
 *   node tests/shugyo.js                     … 全コース
 *   node tests/shugyo.js suu2-3gakki-gakunenmatsu   … 1つのコースだけ
 * index.html?course=<ID>&debug=shugyo を 開く(開発用表示なので セーブは さわらない)。engine.js が 発展 以外の 全部の ダンジョンで、
 * 本物の 入口の 画面から「修行する」を えらび、1戦目の 1問目を まちがえ、ほかは 正解して、「もう一度 修行する」→「やめる」と 進める。
 * 調べること: その ダンジョンの ザコ(ボスでない)と 戦う / その ザコの 型の 問題が 出る / まちがえた 次は 同じ型で 数字が ちがう /
 *   解説に ポイント欄が 出る / 経験値・ゴールドが ダンジョンの ザコと 同じ(経験値は リベンジ 1回ぶんの 上乗せが つく) / 修行の あとも 入口の 前に いる(ダンジョンに 入らない)
 * Chrome(または Edge)を 画面なしで 動かす(tests/layout.js と 同じ しくみ。外部ライブラリは 使わない)。
 * Chrome が 見つからないときは「とばす」と 表示して 終わる(失敗には しない)。
 * ============================================================ */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process'), { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..'), M = require('../engine.js');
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

async function main() {
  const only = process.argv[2];
  const exe = findChrome();
  if (!exe) { console.log('■ 修行(ブラウザ): Chrome / Edge が 見つからないので とばす'); return 0; }
  if (typeof WebSocket === 'undefined') { console.log('■ 修行(ブラウザ): この Node には WebSocket が ないので とばす'); return 0; }
  const courses = fs.readdirSync(path.join(ROOT, 'courses')).filter(function (f) { return f.endsWith('.js'); }).map(function (f) { return f.slice(0, -3); }).filter(function (id) { return !only || id === only; });
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'mathrpg-shugyo-'));
  const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--allow-file-access-from-files', '--hide-scrollbars', '--force-device-scale-factor=1', 'about:blank'], { stdio: 'ignore' });
  let fails = 0, checks = 0;
  const ok = function (c, msg) { checks++; if (!c) { fails++; console.log('  ✗ ' + msg); } return c; };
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
    const ev = async function (expr) { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true }); return r.result && r.result.value; };
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });

    courses.forEach(function (id) { require('../courses/' + id + '.js'); });
    console.log('\n■ 修行(ダンジョンの 入口の「修行する」。' + path.basename(exe) + ')');
    for (const id of courses) {
      await send('Page.navigate', { url: pathToFileURL(path.join(ROOT, 'index.html')).href + '?course=' + id + '&debug=shugyo' });
      let out = null; const t0 = Date.now();
      while (!out && Date.now() - t0 < 180000) { await sleep(250); try { out = await ev('window.__shugyo && window.__shugyo.done ? JSON.stringify(window.__shugyo) : null'); } catch (e) { /* 読みこみ中 */ } }
      if (!ok(!!out, id + ': 結果が 出ない(180秒)')) continue;
      const res = JSON.parse(out).res, before = fails;
      ok(res.length > 0, id + ': 修行できる ダンジョンが ある');
      res.forEach(function (r) {
        const L = id + ' ' + r.id;
        if (!ok(!r.error, L + ': 動かない ' + r.error)) return;
        ok(r.battles.length === 2 && r.battles.every(function (b) { return /:win$/.test(b); }), L + ': 「修行する」で 1戦 →「もう一度」で もう 1戦 → やめる(' + r.battles.join(' ') + ')');
        ok(r.foesOk, L + ': その ダンジョンの ザコ(ボスでない)と 戦う');
        ok(r.typesOk, L + ': その ザコの 型の 問題が 出る');
        ok(r.retry && r.newNums, L + ': まちがえた 次は 同じ型で 数字が ちがう(同じ型=' + r.retry + ' 数字が ちがう=' + r.newNums + ')');
        ok(r.point, L + ': まちがえたあとの 解説に ポイント欄が 出る');
        /* 1戦目の 1問目を まちがえ、同じ型に 正解する → その敵の 1問ぶん(経験値 ÷ hp。hp は 1 以上に)の 半分が 1回だけ 上乗せ(リベンジ)。2戦目は 上乗せなし */
        const foe = r.battles.map(function (b) { return M.courses[id].enemies[b.split(':')[0]]; }), plus = Math.round(M.rules.xpOf(foe[0]) / Math.max(1, foe[0].hp || 1) / 2);
        const want = foe.reduce(function (s, E) { return s + M.rules.xpOf(E); }, plus);
        ok(r.xp === want && plus > 0, L + ': 経験値は ダンジョンの ザコと 同じ + リベンジ 1回ぶん(' + r.xp + ' / ' + want + '、うち リベンジ ' + plus + ')');
        ok(r.gold === r.goldWant && r.gold > 0, L + ': ゴールドは ダンジョンの ザコと 同じ(' + r.gold + ' / ' + r.goldWant + ')');
        ok(r.stay, L + ': 修行の あとも 入口の 前に いる(ダンジョンに 入らない)');
      });
      if (fails === before) console.log('  ✓ ' + id + ': ' + res.length + ' か所の 入口で 修行(' + res.map(function (r) { return r.id; }).join('・') + ')');
    }
    ws.close();
  } catch (e) { fails++; console.log('  ✗ 検査が 動かない: ' + (e.stack || e.message)); }
  finally {
    proc.kill();
    await sleep(300);
    try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* Chrome が まだ つかんでいる */ }
  }
  console.log(fails ? '  ✗ 修行(ブラウザ): ' + fails + ' 件の 失敗' : '  ✓ 修行(ブラウザ): すべて合格(' + checks + ' 件)');
  return fails;
}

/* コースの 指定が ないとき: コースごとに この ファイルを 別に 動かす(同時に 4つまで。調べることは 1つずつ 動かすときと 同じ) */
async function all() {
  if (!findChrome() || typeof WebSocket === 'undefined') return main();
  const ids = fs.readdirSync(path.join(ROOT, 'courses')).filter(function (f) { return f.endsWith('.js'); }).map(function (f) { return f.slice(0, -3); });
  let next = 0, fails = 0, checks = 0;
  console.log('\n■ 修行(ダンジョンの 入口の「修行する」。' + path.basename(findChrome()) + ')');
  const worker = async function () {
    while (next < ids.length) {
      const id = ids[next++];
      const r = await new Promise(function (res) {
        const p = spawn(process.execPath, [__filename, id], { stdio: ['ignore', 'pipe', 'inherit'] }); let out = '';
        p.stdout.setEncoding('utf8'); p.stdout.on('data', function (d) { out += d; }); p.on('close', function (code) { res({ code: code, out: out }); });
      });
      const m = /すべて合格\((\d+) 件\)/.exec(r.out); if (m) checks += Number(m[1]);
      if (r.code !== 0 || !m) fails++;
      console.log(r.out.split('\n').filter(function (l) { return /^  [✓✗]/.test(l) && !/^  ✓ 修行\(/.test(l); }).join('\n') || '  ✗ ' + id + ': 検査が 終わらなかった');
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(4, Math.floor(os.cpus().length / 2))) }, worker));
  console.log(fails ? '  ✗ 修行(ブラウザ): ' + fails + ' コースで 失敗' : '  ✓ 修行(ブラウザ): すべて合格(' + checks + ' 件)');
  return fails;
}

if (require.main === module) (process.argv[2] ? main() : all()).then(function (f) { process.exit(f ? 1 : 0); });
module.exports = main;
