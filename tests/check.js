/* ============================================================
 * tests/check.js — 自動テスト     実行: node tests/check.js
 *   0. 止まらないこと(別プロセスで 型ごとに 20000 問・階ごとに 2000 回。時間切れなら 場所を報告)
 *   1. エンジンの判定・数式表示・図(SVG)・新しい入力(選ぶ/並べ替え/不等式/小数)・記録のことば・こわれたデータへの そなえ
 *   2. すべての問題の型(各 400 問): 正解・表示・誤答データ
 *   3. ダンジョン生成(1200 回 × 3 階)と 隠し通路
 *   4. コースのデータ(マップ・敵・ドット絵・称号・強さのバランス)
 * courses/ にあるコースを すべて検査する。
 * ============================================================ */
'use strict';
const fs = require('fs'), path = require('path');
const M = require('../engine.js');
const dir = path.join(__dirname, '..', 'courses');
fs.readdirSync(dir).filter(f => f.endsWith('.js')).forEach(f => require(path.join(dir, f)));
const U = M.util, D = M.dungeon, R = M.rules;
/* KaTeX(公式カードの 数式だけに 使う。katex/ フォルダ。ブラウザと 同じ ファイルを Node でも 読む) */
const KX = (function () { try { return require('../katex/katex.min.js'); } catch (e) { return null; } })();

/* 「止まらないこと」の確認は 別プロセスで 最初に行う(終わらないループがあっても、時間切れで 打ち切って 場所を報告できる) */
const { spawnSync } = require('child_process');
const FUZZ_TYPES = 20000, FUZZ_FLOORS = 2000;       // 型ごとの問題数、階ごとの生成回数
function runFuzz() {
  const post = m => fs.appendFileSync(process.argv[3], JSON.stringify(m) + '\n'), now = () => Number(process.hrtime.bigint()) / 1e6;
  const seeds = U.makeRng(20261114);
  Object.keys(M.courses).forEach(function (cid) {
    const C = M.courses[cid], refs = Object.keys(C.types);
    Object.keys(C.enemies).forEach(id => { const E = C.enemies[id]; E.types.concat(E.phase2 ? E.phase2.types : []).forEach(r => { if (typeof r !== 'string') refs.push(r); }); });
    refs.forEach(function (ref) {
      const label = cid + ' 型 ' + (typeof ref === 'string' ? ref : ref.type + JSON.stringify(ref.opt));
      post({ start: label });
      let max = 0, total = 0, errs = 0, bad = 0, first = '';
      for (let i = 0; i < FUZZ_TYPES; i++) {
        const seed = Math.floor(seeds.next() * 4294967296), t0 = now(); let q = null;
        try { q = M.buildQuestion(C, ref, U.makeRng(seed)); } catch (e) { errs++; first = first || 'seed ' + seed + ': ' + e.message; }
        const dt = now() - t0; total += dt; if (dt > max) max = dt;
        // 画面に出せる形か(図の組み立てを含むので 時間がかかる)は 10 問に 1 問 調べる。生成そのものは 全問 調べている
        if (q && i % 10 === 0) { const e = M.checkQuestion(q); if (e) { bad++; first = first || 'seed ' + seed + ': ' + e; } }
        if (!q && errs === 0) { bad++; first = first || 'seed ' + seed + ': 問題が 作られなかった'; }
      }
      post({ done: label, kind: 'type', n: FUZZ_TYPES, max: max, avg: total / FUZZ_TYPES, errs: errs, bad: bad, first: first });
    });
    Object.keys(C.dungeons).forEach(function (did) {
      const d = C.dungeons[did];
      for (let fl = 0; fl < d.floors.length; fl++) {
        const label = cid + ' ダンジョン ' + did + ' ' + (fl + 1) + '階';
        post({ start: label });
        let max = 0, total = 0, errs = 0, bad = 0, safe = 0, pmax = 0, first = '';
        for (let i = 0; i < FUZZ_FLOORS; i++) {
          const entry = Math.floor(seeds.next() * 2147483647), t0 = now(); let f = null;
          try { f = D.genFloor(D.floorSeed(entry, fl)); } catch (e) { errs++; first = first || 'seed ' + entry + ': ' + e.message; }
          const dt = now() - t0; total += dt; if (dt > max) max = dt;
          if (!f) continue;
          if (f.safe) safe++;
          const dist = D.bfs(f.grid, f.start);
          if (dist[f.exit.y][f.exit.x] <= 0 || f.chests.some(c => dist[c.y][c.x] <= 0)) { bad++; first = first || 'seed ' + entry + ': 階段か宝箱に 行けない'; }
          const t1 = now(), solid = (x, y) => D.isSolid(f.grid[y][x]);
          const r = M.path.find(f.w, f.h, solid, f.start, f.exit, (x, y) => f.grid[y][x] === D.T.NEXT), r2 = M.path.find(f.w, f.h, solid, f.start, { x: 0, y: 0 });
          pmax = Math.max(pmax, now() - t1);
          if (r.goal.x !== f.exit.x || r.goal.y !== f.exit.y || solid(r2.goal.x, r2.goal.y)) { bad++; first = first || 'seed ' + entry + ': 道探しが 階段に着かない'; }
        }
        post({ done: label, kind: 'floor', n: FUZZ_FLOORS, max: max, avg: total / FUZZ_FLOORS, errs: errs, bad: bad, safe: safe, pmax: pmax, first: first });
      }
    });
  });
  post({ end: true });
}
if (process.argv[2] === '--fuzz') { runFuzz(); return; }

let fails = 0, checks = 0;
const seen = {};
function ok(cond, msg) {
  checks++;
  if (cond) return true;
  fails++;
  const key = msg.replace(/\d+/g, '#');
  seen[key] = (seen[key] || 0) + 1;
  if (seen[key] <= 3) console.log('  ✗ ' + msg);
  return false;
}
function section(name) { console.log('\n■ ' + name); }
function tryDo(msg, fn) { try { return fn(); } catch (e) { ok(false, msg + ' → ' + e.message); return undefined; } }

/* HTML が くずれていないか(タグの対応、マークアップ記号の残り) */
function htmlOk(html) {
  const stack = [], re = /<(\/?)([a-z]+)[^>]*?(\/?)>/g; let m;
  while ((m = re.exec(html))) {
    if (m[2] === 'br' || m[2] === 'path' || m[3] === '/') continue;
    if (m[1]) { if (stack.pop() !== m[2]) return 'タグの対応が おかしい'; } else stack.push(m[2]);
  }
  if (stack.length) return 'タグが 閉じていない';
  const text = html.replace(/<[^>]*>/g, '');
  if (/[{}^_□]/.test(text)) return 'マークアップの記号が 残っている: ' + text;
  if (/undefined|NaN|null|\[object/.test(text)) return '表示に undefined / NaN などが まじっている: ' + text;
  return null;
}
function renderOk(label, src, withBlanks) {
  if (typeof src !== 'string' || !src.length) return ok(false, label + ' が 空');
  const html = tryDo(label + ' の表示「' + src + '」', () => U.mathHTML(src, withBlanks === true));
  if (html === undefined) return false;
  const e = htmlOk(html);
  return ok(!e, label + '「' + src + '」: ' + e);
}
/* 図(SVG)が くずれていないか: タグの対応、NaN など、枠の外への はみ出し */
function figOk(svg) {
  if (typeof svg !== 'string') return '図が 作れない';
  const e = htmlOk(svg); if (e) return e;
  if (/NaN|Infinity/.test(svg)) return '図に 計算できない数がある';
  const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg); if (!vb) return 'viewBox がない';
  const W = +vb[1], H = +vb[2]; let bad = null;
  if (!(W === 300 && H >= 20 && H <= 320)) return '図の大きさが おかしい(' + W + '×' + H + ')';
  svg.replace(/ (x|x1|x2|cx|y|y1|y2|cy)="(-?[\d.]+)"/g, function (m, k, v) { const lim = /y/.test(k) ? H : W; if (+v < -1 || +v > lim + 1) bad = k + '=' + v; return m; });
  svg.replace(/ points="([^"]*)"/g, function (m, list) { list.split(' ').forEach(function (pr) { const q = pr.split(','); if (+q[0] < -1 || +q[0] > W + 1 || +q[1] < -1 || +q[1] > H + 1) bad = 'points ' + pr; }); return m; });
  return bad ? '図が 枠の外に はみ出している(' + bad + ')' : null;
}
/* 順列を すべて作る */
function perms(n) { const out = []; (function rec(rest, acc) { if (!rest.length) return out.push(acc); rest.forEach((x, i) => rec(rest.slice(0, i).concat(rest.slice(i + 1)), acc.concat([x]))); })(Array.from({ length: n }, (_, i) => i), []); return out; }
/* その答えを キーで打てるか */
function typeable(raw, keys) {
  if (raw === '*') return true;
  if (raw === '-') return true;
  if (raw === '+' || raw === '<' || raw === '>' || raw === 'α' || raw === 'β') return keys.indexOf(raw) >= 0;
  if (!/^[-0-9√π/.+±()]+$/.test(raw)) return false;
  const pf = /^\((.+)\)\/(.+)$/.exec(raw), parts = pf ? [pf[1], pf[2]] : raw.split('/');
  if (parts.length > 1 && keys.indexOf('分数') < 0) return false;
  if (raw.indexOf('√') >= 0 && keys.indexOf('√') < 0) return false;
  if (raw.indexOf('π') >= 0 && keys.indexOf('π') < 0) return false;
  if (raw.indexOf('.') >= 0 && keys.indexOf('.') < 0) return false;
  if (raw.indexOf('±') >= 0 && keys.indexOf('±') < 0) return false;
  const joined = /[+±]/.test(parts[0]) || parts[0].indexOf('-', 1) > 0;          // 2つの項を つないだ形
  if (joined && keys.indexOf('±') < 0 && keys.indexOf('+') < 0) return false;
  if (parts[0].indexOf('+') >= 0 && keys.indexOf('+') < 0) return false;
  return parts.every(p => p.length >= 1 && p.length <= 10);
}

/* ---------- 0. 止まらないこと・時間がかかりすぎないこと(最初に行う) ---------- */
section('止まらないこと・時間がかかりすぎないこと(型ごとに ' + FUZZ_TYPES + ' 問、階ごとに ' + FUZZ_FLOORS + ' 回)');
(function () {
  const LIMIT = parseInt(process.env.MATHRPG_FUZZ_LIMIT || '120000', 10), SLOW_MS = 250, AVG_MS = 2;     // 全体で 120秒 かかったら 打ち切り。1回 250ms、平均 2ms を こえたら 失敗
  const tmp = path.join(require('os').tmpdir(), 'mathrpg-fuzz-' + process.pid + '.jsonl');   // 結果は 一時ファイルで 受け取る
  fs.writeFileSync(tmp, '');
  const res = spawnSync(process.execPath, [__filename, '--fuzz', tmp], { stdio: 'ignore', timeout: LIMIT });
  const out = fs.readFileSync(tmp, 'utf8'); try { fs.unlinkSync(tmp); } catch (e) { /* 消せなくても よい */ }
  let current = '(開始前)', ended = false, nType = 0, nFloor = 0, slowT = null, slowF = null, pmax = 0, safe = 0;
  out.split('\n').forEach(function (line) {
    let m; try { m = JSON.parse(line); } catch (e) { return; }
    if (m.start) { current = m.start; return; }
    if (m.end) { ended = true; return; }
    ok(m.errs === 0, m.done + ': 例外が出た(' + m.errs + ' 回) ' + m.first);
    ok(m.bad === 0, m.done + ': こわれた結果(' + m.bad + ' 回) ' + m.first);
    ok(m.max < SLOW_MS, m.done + ': 1回に ' + m.max.toFixed(1) + 'ms かかった');
    ok(m.avg < AVG_MS, m.done + ': 平均 ' + m.avg.toFixed(3) + 'ms');
    if (m.kind === 'type') { nType++; if (!slowT || m.max > slowT.max) slowT = m; }
    else {
      nFloor++; safe += m.safe; pmax = Math.max(pmax, m.pmax);
      ok(m.safe <= m.n / 100, m.done + ': 安全な階への 作り直しが 多すぎる(' + m.safe + ')'); ok(m.pmax < SLOW_MS, m.done + ': 道探しに ' + m.pmax.toFixed(1) + 'ms');
      if (!slowF || m.max > slowF.max) slowF = m;
    }
  });
  if (slowT) console.log('  型 ' + nType + ' 種類 × ' + FUZZ_TYPES + ' 問: いちばん遅い 1問 ' + slowT.max.toFixed(2) + 'ms(' + slowT.done + '、平均 ' + slowT.avg.toFixed(4) + 'ms)');
  if (slowF) console.log('  階 ' + nFloor + ' 個 × ' + FUZZ_FLOORS + ' 回: いちばん遅い 生成 ' + slowF.max.toFixed(2) + 'ms(' + slowF.done + '、平均 ' + slowF.avg.toFixed(4) + 'ms)、道探し 最大 ' + pmax.toFixed(2) + 'ms、安全な階への作り直し ' + safe + ' 回');
  if (!ended) {
    const why = res.error && res.error.code === 'ETIMEDOUT' ? LIMIT / 1000 + '秒たっても 終わらない(終わらないループの うたがい)' : 'とちゅうで 止まった(終了コード ' + res.status + ')';
    ok(false, why + ' → 止まった場所: ' + current);
    console.log('\n✗ 止まる場所があるため、ほかの検査は 行いません(' + current + ' を 先に直してください)');
    process.exit(1);
  }
})();

/* ---------- 1. エンジン ---------- */
section('エンジン: 答えの判定');
(function () {
  const q = { answers: ['√3/2'] };
  ok(U.judge(q, ['√3/2']).result === 'correct', '√3/2 は正解');
  ok(U.judge(q, ['2√3/4']).result === 'unsimplified', '2√3/4 は「約分しよう」');
  ok(U.judge(q, ['3/2√3']).result === 'unsimplified', '3/2√3 は 有理化すると まだ 約分できるので「直そう」');
  ok(U.judge(q, ['√12/4']).result === 'unsimplified', '√12/4 は「簡単にしよう」');
  ok(U.judge(q, ['1/2']).result === 'wrong', '1/2 は不正解');
  ok(U.judge(q, ['√']).result === 'invalid', '√ だけは 書き方の誤り');
  ok(U.judge({ answers: ['-√3/3'] }, ['-1/√3']).result === 'correct', '-1/√3 は 正解(2026-12-24 先生の決定。前は 有理化を 促していた)');
  /* 有理化していない形も 正解(全コースと ペット)。約分・√ の中の 整理が まだの形は 入れ直し、値が ちがえば 不正解 */
  const J1 = (a, x) => U.judge({ answers: [a] }, [x]).result;
  [['√3/3', '1/√3'], ['√2/2', '1/√2'], ['-√2/2', '-1/√2'], ['2√5/5', '2/√5'], ['-2√5/5', '-2/√5'], ['√6/3', '√2/√3'], ['√2/4', '1/2√2'], ['3√2/2', '3/√2'], ['40√6/3', '40√2/√3'], ['±√3/3', '±1/√3']].forEach(p => {
    ok(J1(p[0], p[1]) === 'correct', p[1] + ' は ' + p[0] + ' と 同じく 正解'); ok(J1(p[0], p[0]) === 'correct', p[0] + ' は 今までどおり 正解');
    if (p[0][0] !== '±') ok(J1(p[0], p[1][0] === '-' ? p[1].slice(1) : '-' + p[1]) === 'wrong', p[1] + ' の 符号ちがいは 不正解');
  });
  [['1/2', '2/4'], ['2√2', '√8'], ['√2/4', '1/√8'], ['√2', '2/√2'], ['√3', '3/√3'], ['√3/3', '√2/√6'], ['√2', '√6/√3'], ['√3/3', '2/2√3'], ['1/2', '1/√4'], ['√3/3', '3/√27'], ['√3/3', '3√3/9']].forEach(p => ok(J1(p[0], p[1]) === 'unsimplified', p[1] + ' は 入れ直し(' + J1(p[0], p[1]) + ')'));
  [['√3/3', '1/√2'], ['√3/3', '√3'], ['√3/3', '-1/√3'], ['√2/2', '1/2'], ['√2/2', '1/√3'], ['2√5/5', '1/√5'], ['2√5/5', '√5/2'], ['√6/3', '√3/√2']].forEach(p => ok(J1(p[0], p[1]) === 'wrong', p[1] + ' は ' + p[0] + ' の 不正解'));
  ok(U.judge({ answers: ['√5/5', '-2√5/5'] }, ['1/√5', '-2/√5']).result === 'correct' && U.judge({ answers: ['√5/5', '-2√5/5'] }, ['1/√5', '-2√5/5']).result === 'correct', '2つ 答える: 有理化していない形・まぜた形');
  ok(U.judge({ answers: ['√5/5', '1/2'] }, ['1/√5', '2/4']).result === 'unsimplified' && U.judge({ answers: ['√5/5', '1/2'] }, ['1/√5', '1/3']).result === 'wrong', '2つ 答える: 片方が 約分前なら 入れ直し、ちがえば 不正解');
  ok(U.judge({ answers: ['√3/3', '√2/2'], unordered: [[0, 1]] }, ['1/√2', '1/√3']).result === 'correct', '順不同でも 有理化していない形は 正解');
  ok(U.judge({ answers: ['√3/3'], accept: v => Math.abs(v[0] * v[0] - 1 / 3) < 1e-9 }, ['-1/√3']).result === 'correct', 'accept の 問題でも 正解');
  ok(M.judgeAny({ input: 'ineq', sol: { kind: 'between', eq: true, a: '-√2/2', b: '√3/3' }, mistakes: [] }, { kind: 'between', eq: true, raws: ['-1/√2', '1/√3'] }).result === 'correct', '不等式の 境界でも 正解');
  /* 有理化が いる所(ボス戦、ペットの 応用と 伝説。judge の 3つ目が true)。1/√2・1/√3 は どこでも 正解。約分・√ の中を 先に 言う */
  const J2 = (a, x) => { const r = U.judge({ answers: [].concat(a) }, [].concat(x), true); return r.result === 'unsimplified' ? (r.rat ? 'rat' : 'red') + r.index : r.result; };
  [['√3/3', '1/√3'], ['-√3/3', '-1/√3'], ['√2/2', '1/√2'], ['-√2/2', '-1/√2'], ['±√3/3', '±1/√3'], ['√3/3', '√3/3'], ['2√5/5', '2√5/5'], ['1/2', '1/2']].forEach(p => ok(J2(p[0], p[1]) === 'correct', '有理化が いる所でも ' + p[1] + ' は 正解'));
  [['2√5/5', '2/√5'], ['-2√5/5', '-2/√5'], ['√5/5', '1/√5'], ['√6/3', '√2/√3'], ['√2/4', '1/2√2'], ['3√2/2', '3/√2'], ['2√3/3', '2/√3'], ['±√6/3', '±√2/√3']].forEach(p => ok(J2(p[0], p[1]) === 'rat0', '有理化が いる所: ' + p[1] + ' は 有理化の 入れ直し(' + J2(p[0], p[1]) + ')'));
  [['1/2', '2/4'], ['2√2', '√8'], ['√2', '2/√2'], ['√3', '3/√3'], ['√2', '√6/√3'], ['√3/3', '2/2√3'], ['√2/4', '1/√8'], ['2√5/5', '4/2√5'], ['√3/3', '3/√27']].forEach(p => ok(J2(p[0], p[1]) === 'red0', '有理化が いる所: ' + p[1] + ' は 約分・√ の中を 先に 言う(' + J2(p[0], p[1]) + ')'));
  [['2√5/5', '1/√5'], ['2√5/5', '-2/√5'], ['√3/3', '1/√2']].forEach(p => ok(J2(p[0], p[1]) === 'wrong', '有理化が いる所: ' + p[1] + ' は 不正解'));
  ok(J2(['√5/5', '1/2'], ['1/√5', '1/2']) === 'rat0' && J2(['√5/5', '2√5/5'], ['√5/5', '2/√5']) === 'rat1' && J2(['√5/5', '1/2'], ['1/√5', '2/4']) === 'red1' && J2(['√3/3', '2√5/5'], ['1/√3', '2/√5']) === 'rat1' && J2(['√5/5', '1/2'], ['1/√5', '1/3']) === 'wrong', '2つ 答える: 直す 空欄の 番号と、言う 順');
  ok(J1('±√2/2', '(±√2)/2') === 'correct' && J2('±√2/2', '(±1)/√2') === 'correct' && J2('±2√3/3', '(±2)/√3') === 'rat0' && J2('±√2/2', '(±2)/√8') === 'red0' && J1('±√2/2', '(±√3)/2') === 'wrong', '± の 分数を 画面の キーで 入れた 形(分子に ±)');
  const q3 = { answers: ['2√5/5'], accept: v => Math.abs(v[0] * v[0] - 4 / 5) < 1e-9 }, q4 = { input: 'ineq', sol: { kind: 'between', eq: true, a: '-√3/3', b: '2√5/5' }, mistakes: [] };
  ok(U.judge(q3, ['-2/√5'], true).rat === true && U.judge(q3, ['-2/√5']).result === 'correct', 'accept の 問題も 場所で ちがう');
  const r4 = M.judgeAny(q4, { kind: 'between', eq: true, raws: ['-1/√3', '2/√5'] }, true); ok(r4.rat === true && r4.index === 1 && M.judgeAny(q4, { kind: 'between', eq: true, raws: ['-1/√3', '2/√5'] }).result === 'correct', '不等式の 境界も 場所で ちがう');
  /* 有理化が いる所の 表示: 有理化した形が 最後。どこでも 正解の 1/√2 は そのまま。√ の ない「(= …)」は さわらない */
  ok(U.ratLast('sin A = {2/√5}(= {2√5/5}), cos A = -{1/2√2}(= -{√2/4})') === 'sin A = {2/√5} = {2√5/5}, cos A = -{1/2√2} = -{√2/4}' && U.ratLast('-{1/√2}(= -{√2/2})、∠BAC(= 180° - 60°)') === '-{1/√2}(= -{√2/2})、∠BAC(= 180° - 60°)', 'ratLast');
  /* 分数の 前の マイナスと かっこは 改行で 切れない */
  const mh = U.mathHTML('A = -{1/√2}(= -{√2/2})、B'); ok(mh.split('white-space:nowrap').length === 3 && /nowrap">−<span class="mf">/.test(mh) && /<span class="mfe">.*<span class="mfc">= <span style="white-space:nowrap">−<span class="mf">.*<\/svg><\/span>、B$/.test(mh), 'マイナスの あとで 改行しない');
  /* 記号の 大きさ(2026-12-29 先生の指示): ∫・[ ]_{a}^{b}・分数を 囲む かっこは 高く かく。文字は 消さない。日本語の 文の かっこは ふつうの まま */
  const plainT = s => U.mathHTML(s).replace(/<[^>]*>/g, ''), cnt = (s, c) => U.mathHTML(s).split('class="' + c).length - 1;
  ok(cnt('∫_{1}^{3} (x^2 - 4x) dx', 'mint') === 1 && cnt('∫_{1}^{3} (x^2 - 4x) dx', 'mlm') === 1 && cnt('∫_{1}^{3} (x^2 - 4x) dx', 'mfe') === 0 && plainT('∫_{1}^{3} (x + 1) dx') === '∫31 (x + 1) dx', '∫ は 高く、上端・下端は はし');
  ok(cnt('[x^3]_{0}^{2}', 'mfe mbl') === 1 && cnt('({1/2})^3 + |{1/2}|', 'mfe') === 2 && cnt('({1/2})^3', 'msp') === 1 && plainT('f((x + {1/2}))') === 'f((x + 12))' && cnt('f((x + {1/2}))', 'mfe') === 2, '分数を 囲む かっこは 高く');
  ok(cnt('(半分の {1/2} の こと)', 'mfe') === 0 && cnt('(x + 1)(x - 2)、[発展]、|x|', 'mfe') === 0 && plainT('a) (b] |c [d') === 'a) (b] |c [d', 'ふつうの かっこ・相手の ない かっこは そのまま');
  ok(U.mathHTML('∫_{0}^{□} ({□/2}) dx', true).replace(/[^]*?data-i="(\d+)"[^]*?(?=data-i|$)/g, '$1') === '01', '空欄の 番号は 左から');
  ok(U.mathHTML('3 - {1/2}').indexOf('nowrap') < 0 && U.mathHTML('(-√3, 1)').replace(/<[^>]*>/g, '') === '(−3, 1)' && U.mathHTML('a(= {1/2})b').replace(/<[^>]*>/g, '') === 'a(= 12)b', '引き算は そのまま・文字は 消えない');
  ok(U.fillForm('a = □, b = □', ['√2/2', '3'], ['{1/√2}(= {√2/2})', null]) === 'a = {1/√2}(= {√2/2}), b = 3', 'answerShow は 表示だけを 変える');
  ok(U.judge({ answers: ['5π/6'] }, ['5π/6']).result === 'correct', '5π/6');
  ok(U.judge({ answers: ['5π/6'] }, ['10π/12']).result === 'unsimplified', '10π/12');
  ok(U.judge({ answers: ['0'] }, ['0']).result === 'correct', '0');
  ok(U.judge({ answers: ['0'] }, ['-0']).result === 'unsimplified', '-0');
  ok(U.judge({ answers: ['2'] }, ['4/2']).result === 'unsimplified', '4/2');
  ok(U.judge({ answers: ['6', '+', '2', '4'], unordered: [[0, 2]] }, ['2', '+', '6', '4']).result === 'correct', '順不同の正解');
  ok(U.judge({ answers: ['6', '-', '2', '4'], unordered: [] }, ['2', '-', '6', '4']).result === 'wrong', '引き算は順不同にしない');
  ok(U.judge({ answers: ['<', '-2'] }, ['<', '-2']).result === 'correct', '不等号つきの答え');
  ok(U.judge({ answers: ['<', '-2'] }, ['>', '-2']).result === 'wrong', '不等号の向きちがい');
  const j = U.judge({ answers: ['1/8'], mistakes: [{ answers: ['-8'], tag: 't', msg: 'm' }] }, ['-8']);
  ok(j.result === 'wrong' && j.mistake && j.mistake.tag === 't', 'よくある誤答を 見分ける');
  ok(!U.judge({ answers: ['1/8'], mistakes: [{ answers: ['-8'], tag: 't', msg: 'm' }] }, ['7']).mistake, '当てはまらない誤答は 診断なし');
  ok(U.fracStr(-6, 4) === '-3/2' && U.fracStr(4, 2) === '2' && U.fracStr(3, -6) === '-1/2', 'fracStr');
  ok(U.piStr(5, 6) === '5π/6' && U.piStr(2, 2) === 'π' && U.piStr(0, 3) === '0' && U.piStr(-3, 12) === '-π/4' && U.piStr(24, 12) === '2π', 'piStr');
  ok(Math.abs(U.parseValue('-2√3/3').num + 2 * Math.sqrt(3) / 3) < 1e-12, 'parseValue の数値');
})();
section('エンジン: 数式の表示');
(function () {
  ['sin 75° = {√6 + √2/4}', '2^{-3} = {1/8}', '8^{{2/3}}', '8^{-{2/3}}', '[3]√{27} = 3', 'log_2 8', 'log_{{1/2}} (x - 1) > -2', '□ sin(θ □ □)', '{√□ □ √□/□}', 'a\nb', '0 ≦ θ < 2π']
    .forEach(s => renderOk('見本', s, true));
  ok(U.mathHTML('□ に入る数').indexOf('class="blank"') < 0 && U.mathHTML('□ に入る数').indexOf('□') >= 0, '問題文の □ は 空欄にせず ただの文字で出す');
  ok(U.mathHTML('{1/2}').indexOf('class="mf"') >= 0, '分数は 縦に組む');
  ok(U.mathHTML('2^3').indexOf('<sup>3</sup>') >= 0, '指数は 上付き');
  ok(U.mathHTML('√3').indexOf('class="mr"') >= 0 && U.mathHTML('√3').indexOf('<svg') >= 0, '√ は 根号を描く');
  ok(U.mathHTML('[3]√8').indexOf('class="mi"') >= 0, '累乗根の 左肩の数');
  ok(U.mathHTML('-1').indexOf('−1') >= 0, '- は − で表示');
  ok(U.countBlanks('□ sin(θ □ □)') === 3 && (U.mathHTML('□ sin(θ □ □)', true).match(/class="blank"/g) || []).length === 3, '空欄の数');
  ok(U.fillForm('□ sin(θ □ □)', ['2', '-', 'π/6']) === '2 sin(θ - {π/6})', '答えを 式に はめる');
  let threw = false; try { U.mathHTML('{1/2'); } catch (e) { threw = true; } ok(threw, '} の不足は エラーにする');
})();

section('エンジン: 小数・選ぶ・並べ替え・不等式の答え');
(function () {
  ok(U.judge({ answers: ['7.5'] }, ['7.5']).result === 'correct' && U.judge({ answers: ['-0.87'] }, ['-0.87']).result === 'correct', '小数の答え');
  ok(U.judge({ answers: ['7.5'] }, ['7.50']).result === 'correct' && U.judge({ answers: ['7.5'] }, ['7.6']).result === 'wrong', '7.50 は 7.5 と同じ、7.6 は ちがう');
  ok(U.judge({ answers: ['0.5'] }, ['1/2']).result === 'correct' && U.judge({ answers: ['3'] }, ['3.0']).result === 'correct', '0.5 と 1/2、3 と 3.0 は 同じ値');
  ['3.', '.5', '1.5/2', '1/2.5', '1.5√2', '1.5π', '1.2.3'].forEach(r => ok(U.parseValue(r) === null, r + ' は 書き方の誤り'));
  ok(Math.abs(U.parseValue('-12.75').num + 12.75) < 1e-12, '小数の数値');
  // 選ぶ
  const qc = { input: 'choice', choice: [{ text: 'a', ok: false, tag: 't1', msg: 'm1' }, { text: 'b', ok: true }, { text: 'c', ok: false }] };
  ok(M.judgeAny(qc, [1]).result === 'correct' && M.judgeAny(qc, [0]).mistake.tag === 't1' && M.judgeAny(qc, [2]).result === 'wrong' && !M.judgeAny(qc, [2]).mistake, '選ぶ: 正解・診断つきの誤答・診断なしの誤答');
  ok(M.judgeAny(qc, [0, 1]).result === 'wrong' && M.judgeAny(qc, []).result === 'wrong', '選ぶ: 2つ選ぶ・何も選ばないは 不正解');
  const qm = { input: 'choice', multi: true, choice: [{ text: 'a', ok: true }, { text: 'b', ok: false }, { text: 'c', ok: true }] };
  ok(M.judgeAny(qm, [2, 0]).result === 'correct' && M.judgeAny(qm, [0]).mistake.tag === 'choice-missing' && M.judgeAny(qm, [0, 1, 2]).result === 'wrong', 'すべて選ぶ: 順番は問わない・足りない・多すぎる');
  // 並べ替え
  const qo = { input: 'order', order: ['p', 'q', 'r'], orderShow: [2, 0, 1], mistakes: [{ order: [0, 2, 1], tag: 'o', msg: 'm' }] };
  ok(M.judgeAny(qo, [0, 1, 2]).result === 'correct' && M.judgeAny(qo, [0, 2, 1]).mistake.tag === 'o' && M.judgeAny(qo, [1, 0, 2]).result === 'wrong' && M.judgeAny(qo, [0, 1]).result === 'wrong', '並べ替えの判定');
  ok(M.answerText(qo) === 'イ → ウ → ア', '並べ替えの正解の表示(' + M.answerText(qo) + ')');
  // 不等式
  const S = (kind, eq, a, b) => ({ input: 'ineq', sol: { kind: kind, eq: eq, a: a, b: b } }), I = (kind, eq, raws) => ({ kind: kind, eq: eq, raws: raws });
  ok(M.judgeAny(S('outside', false, '1', '3'), I('outside', false, ['1', '3'])).result === 'correct', 'x<1, 3<x');
  ok(M.judgeAny(S('outside', false, '1', '3'), I('outside', true, ['1', '3'])).result === 'wrong', '等号の有無が ちがえば 不正解');
  ok(M.judgeAny(S('outside', false, '1', '3'), I('between', false, ['1', '3'])).result === 'wrong', '内側と外側が 逆なら 不正解');
  ok(M.judgeAny(S('outside', false, '1', '3'), I('outside', false, ['3', '1'])).result === 'wrong', '値の順が 逆なら 不正解');
  ok(M.judgeAny(S('between', true, '-1/2', '√3'), I('between', true, ['-1/2', '√3'])).result === 'correct', '分数・根号の入った範囲');
  ok(M.judgeAny(S('between', true, '-1/2', '3'), I('between', true, ['-2/4', '3'])).result === 'unsimplified', '約分していない範囲は 入れ直し');
  ok(M.judgeAny(S('all'), I('all', false, [])).result === 'correct' && M.judgeAny(S('all'), I('none', false, [])).result === 'wrong', 'すべての実数 / 解なし');
  ok(M.judgeAny(S('except', false, '2'), I('except', false, ['2'])).result === 'correct' && M.judgeAny(S('except', false, '2'), I('outside', false, ['2', '2'])).result === 'correct', '2 以外のすべての実数 = x<2, 2<x');
  ok(M.judgeAny(S('point', false, '2'), I('point', true, ['2'])).result === 'correct' && M.judgeAny(S('point', false, '2'), I('between', true, ['2', '2'])).result === 'correct', 'x=2 = 2≦x≦2');
  ok(M.judgeAny(S('gt', true, '1/3'), I('gt', true, ['1/3'])).result === 'correct' && M.judgeAny(S('gt', true, '1/3'), I('lt', true, ['1/3'])).result === 'wrong', 'm≧1/3 と 向きちがい');
  ok(M.judgeAny(S('lt', false, '1'), I('lt', false, ['√'])).result === 'invalid', '書きかけは 書き方の誤り');
  const qi = Object.assign(S('outside', false, '1', '3'), { mistakes: [{ sol: { kind: 'between', a: '1', b: '3' }, tag: 'io', msg: 'm' }, { sol: { kind: 'all' }, tag: 'al', msg: 'm' }] });
  ok(M.judgeAny(qi, I('between', true, ['1', '3'])).mistake.tag === 'io' && M.judgeAny(qi, I('all', false, [])).mistake.tag === 'al' && !M.judgeAny(qi, I('between', false, ['0', '3'])).mistake, '不等式の よくある誤答');
  ok(M.sol.markup({ kind: 'outside', a: '1', b: '3' }) === 'x < 1, 3 < x' && M.sol.markup({ kind: 'between', eq: true, a: '-1/2', b: '3' }, 'm') === '-{1/2} ≦ m ≦ 3' && M.sol.markup({ kind: 'none' }) === '解なし', '不等式の表示');
  ok(M.sol.contains({ kind: 'outside', eq: true, a: '1', b: '3' }, 1) && !M.sol.contains({ kind: 'outside', a: '1', b: '3' }, 1) && M.sol.contains({ kind: 'except', a: '2' }, 5) && !M.sol.contains({ kind: 'except', a: '2' }, 2), '範囲に入るかどうか');
  // 問題にしたときの 並べ替え(毎回 変わる・種が同じなら同じ)
  const fake = { types: {
    c: { gen: () => ({ text: 't', choices: ['正解', '誤答1', '誤答2', '誤答3'], hint: 'h', explain: ['a', 'b'] }) },
    o: { gen: () => ({ text: 't', order: ['1つ目', '2つ目', '3つ目'], hint: 'h', explain: ['a', 'b'] }) },
    i: { gen: () => ({ text: 't', sol: { kind: 'between', a: '1', b: '3' }, hint: 'h', explain: ['a', 'b'] }) },
    badC: { gen: () => ({ text: 't', choices: ['同じ', '同じ'], hint: 'h', explain: ['a', 'b'] }) },
    badI: { gen: () => ({ text: 't', sol: { kind: 'between', a: '3', b: '1' }, hint: 'h', explain: ['a', 'b'] }) },
    badF: { gen: () => ({ text: 't', form: '□', answers: ['1'], fig: { type: 'geo', items: [{ t: 'circle', c: [0, 0], r: NaN }] }, hint: 'h', explain: ['a', 'b'] }) } } };
  const pos = {}, ord = {};
  for (let i = 0; i < 200; i++) {
    const c = M.buildQuestion(fake, 'c', U.makeRng(i)), o = M.buildQuestion(fake, 'o', U.makeRng(i));
    pos[c.choice.findIndex(x => x.ok)] = 1; ord[o.orderShow.join('')] = 1;
    ok(c.input === 'choice' && c.choice.filter(x => x.ok).length === 1 && c.choice.find(x => x.ok).text === '正解' && M.checkQuestion(c) === null, '選ぶ問題: 1つ目が正解・並べ替えても 正解は変わらない');
    ok(o.input === 'order' && o.orderShow.join('') !== '012' && M.checkQuestion(o) === null, '並べ替え問題: はじめから 正しい順では 出さない');
    ok(JSON.stringify(M.buildQuestion(fake, 'c', U.makeRng(i)).choice) === JSON.stringify(c.choice), '同じ種なら 同じ並び');
  }
  ok(Object.keys(pos).length === 4, '選択肢は 毎回 並べ替える(正解の位置が 4通り 出る)');
  ok(Object.keys(ord).length === 5, '並べ替えの 出し方が 5通り 出る');
  ok(M.buildQuestion(fake, 'i', U.makeRng(1)).input === 'ineq' && M.checkQuestion(M.buildQuestion(fake, 'i', U.makeRng(1))) === null, '不等式の問題');
  ['badC', 'badI', 'badF'].forEach(b => ok(typeof M.checkQuestion(M.buildQuestion(fake, b, U.makeRng(1))) === 'string' && M.safeQuestion(fake, [b], b, () => 1) === null, 'こわれた問題(' + b + ')は 出さない'));
})();

section('エンジン: 和・差の形の値(2±√7 など)');
(function () {
  const J = (ans, inp) => U.judge({ answers: [ans] }, [inp]).result, V = U.parseValue;
  ok(J('2±√7', '2±√7') === 'correct' && J('(3±√5)/2', '(3±√5)/2') === 'correct' && J('-1±2√3', '-1±2√3') === 'correct' && J('±3', '±3') === 'correct' && J('±√3/2', '±√3/2') === 'correct', '± の答え');
  ok(J('2±√7', '2+√7') === 'wrong' && J('2±√7', '2-√7') === 'wrong' && J('2±√7', '-2±√7') === 'wrong' && J('2±√7', '2±√5') === 'wrong' && J('(3±√5)/2', '3±√5') === 'wrong', '± の 片方だけ・符号ちがい・√ の中身ちがい・分母の わすれは 不正解');
  ok(J('2±√7', '(4±2√7)/2') === 'unsimplified' && J('2±√7', '2±√28') === 'wrong' && J('2±2√7', '2±√28') === 'unsimplified' && J('(3±√5)/2', '(6±2√5)/4') === 'unsimplified', '約分していない・√ の中を 簡単にしていない形は 入れ直し');
  ok(J('2+√7', '2+√7') === 'correct' && J('2-√7', '2-√7') === 'correct' && J('2+√7', '2-√7') === 'wrong' && J('(3-√5)/2', '(3-√5)/2') === 'correct' && J('2+√7', '√7+2') === 'correct', '+ − の値(項の順は どちらでも)');
  ok(J('√6+√2', '√2+√6') === 'correct' && J('(√6-√2)/4', '(√6-√2)/4') === 'correct' && J('(√6-√2)/4', '(√2-√6)/4') === 'wrong', '√ どうしの 和・差');
  ok(J('5', '2+3') === 'unsimplified' && J('4', '2+√4') === 'unsimplified' && J('3√2', '√2+2√2') === 'unsimplified' && J('2', '2±√0') === 'unsimplified', '1つの数に まとまる書き方は 入れ直し');
  ['2±', '±', '2±3', '3±√5/2', '(3±√5)', '(3)/2', '2+√7+1', '2±√7±1', '(3±√5)/√2', '2±π', '1.5±√2', '±-3', '(3±√5)/0'].forEach(r => ok(V(r) === null, r + ' は 書き方の誤り'));
  ok(Math.abs(V('2-√7').num - (2 - Math.sqrt(7))) < 1e-12 && Math.abs(V('(3+√5)/2').num - (3 + Math.sqrt(5)) / 2) < 1e-12, '+ − の値の数値');
  const pm = V('(3±√5)/2'); ok(pm.pm && isNaN(pm.num) && Math.abs(pm.nums[0] - (3 - Math.sqrt(5)) / 2) < 1e-12 && Math.abs(pm.nums[1] - (3 + Math.sqrt(5)) / 2) < 1e-12, '± の値は 2つの数の組');
  ok(V('2±√7').simple && V('(3±√5)/2').simple && !V('(4±2√6)/2').simple && !V('0±√3').simple && V('±√3').key === V('0±√3').key, '最も簡単な形かどうか');
  ok(U.am('2±√7') === '2 ± √7' && U.am('(3±√5)/2') === '{3 ± √5/2}' && U.am('-1-2√3') === '-1 - 2√3' && U.am('±√3/2') === '±{√3/2}' && U.am('-√7') === '-√7', '和・差の値の表示');
  renderOk('± の表示', U.am('(-1±√13)/2')); renderOk('+ の表示', 'x < ' + U.am('2-√7') + ', ' + U.am('2+√7') + ' < x');
  // 不等式の境界
  const S = (kind, eq, a, b) => ({ input: 'ineq', sol: { kind: kind, eq: eq, a: a, b: b }, mistakes: [], explain: ['a', 'b'], text: 't', hint: 'h', keys: ['+', '√'] }), I = (kind, eq, raws) => ({ kind: kind, eq: eq, raws: raws });
  const q = S('outside', false, '2-√7', '2+√7');
  ok(M.checkQuestion(q) === null && M.judgeAny(q, I('outside', false, ['2-√7', '2+√7'])).result === 'correct' && M.answerText(q) === 'x < 2 - √7, 2 + √7 < x', 'x < 2−√7, 2+√7 < x(' + M.answerText(q) + ')');
  ok(M.judgeAny(q, I('outside', false, ['2+√7', '2-√7'])).result === 'wrong' && M.judgeAny(q, I('between', false, ['2-√7', '2+√7'])).result === 'wrong' && M.judgeAny(q, I('outside', false, ['(4-2√7)/2', '2+√7'])).result === 'unsimplified', '境界の 左右が逆・内外が逆は 不正解、約分前は 入れ直し');
  const ql = { input: 'ineq', sol: { kind: 'outside', a: 'α', b: 'β' }, letters: { α: 1, β: 4 }, mistakes: [], explain: ['a', 'b'], text: 't', hint: 'h', keys: ['α', 'β'] };
  ok(M.checkQuestion(ql) === null && M.judgeAny(ql, { kind: 'outside', eq: false, raws: ['α', 'β'] }).result === 'correct' && M.judgeAny(ql, { kind: 'outside', eq: false, raws: ['β', 'α'] }).result === 'wrong' && M.judgeAny(ql, { kind: 'between', eq: false, raws: ['α', 'β'] }).result === 'wrong' && M.answerText(ql) === 'x < α, β < x' && M.sol.contains(ql.sol, 0, ql.letters) && !M.sol.contains(ql.sol, 2, ql.letters), '文字 α、β で答える不等式');
  ok(typeof M.checkQuestion(Object.assign({}, ql, { letters: undefined })) === 'string' && typeable('α', ['α', 'β']) && !typeable('α', ['√']), '文字の答えには letters と キーが必要');
  ok(M.sol.contains(q.sol, -1) && !M.sol.contains(q.sol, 0) && M.sol.contains(q.sol, 5) && !M.sol.contains(q.sol, 2 - Math.sqrt(7)), '境界が √ を含む範囲に 入るかどうか');
  ok(typeof M.checkQuestion(S('between', false, '2+√7', '2-√7')) === 'string' && typeof M.checkQuestion(S('gt', false, '2±√7')) === 'string', '境界が 大小逆・± の不等式は 問題として 出さない');
  ok(typeable('(3±√5)/2', ['±', '√', '分数']) && !typeable('(3±√5)/2', ['±', '√']) && !typeable('2±√7', ['+', '√']) && typeable('2-√7', ['+', '√']) && !typeable('2-√7', ['√']) && !typeable('2+√7', ['±', '√']), 'キーで入力できるかの 判定');
})();

section('エンジン: 図(SVG)');
(function () {
  const G = M.geo, R = U.makeRng(77), fig = f => tryDo('図 ' + f.type, () => M.figure.svg(f));
  // 図形の計算
  for (let i = 0; i < 300; i++) {
    const c = [R.int(-5, 5), R.int(-5, 5)], r = R.int(1, 9), d1 = R.int(0, 359), p = G.on(c, r, d1), tl = G.tangentAt(c, p, 3, 4);
    ok(Math.abs(G.dist(c, p) - r) < 1e-9, '円周上の点');
    ok(Math.abs((tl[1][0] - tl[0][0]) * (p[0] - c[0]) + (tl[1][1] - tl[0][1]) * (p[1] - c[1])) < 1e-9 && Math.abs(G.dist(tl[0], p) - 3) < 1e-9 && Math.abs(G.dist(tl[1], p) - 4) < 1e-9, '接線は 半径に垂直');
    const P = G.on(c, r + R.int(1, 9), R.int(0, 359)), tf = G.tangentFrom(c, r, P);
    ok(tf && tf.every(t => Math.abs(G.dist(c, t) - r) < 1e-9 && Math.abs((t[0] - c[0]) * (t[0] - P[0]) + (t[1] - c[1]) * (t[1] - P[1])) < 1e-7), '外の点からの接線の接点');
    ok(G.tangentFrom(c, r, G.on(c, r * 0.5, d1)) === null, '円の中の点からは 接線が引けない');
    const a = G.on(c, r, d1), b = G.on(c, r, d1 + R.int(40, 140)), e = G.on(c, r, d1 + R.int(180, 320)), cc = G.circum(a, b, e);
    ok(cc && G.dist(cc.c, c) < 1e-7 && Math.abs(cc.r - r) < 1e-7, '3点を通る円');
    const ft = G.foot(P, a, b); ok(Math.abs((ft[0] - P[0]) * (b[0] - a[0]) + (ft[1] - P[1]) * (b[1] - a[1])) < 1e-7, '垂線の足');
    const mt = G.meet(a, e, b, P); if (mt) ok(Math.abs((mt[0] - a[0]) * (e[1] - a[1]) - (mt[1] - a[1]) * (e[0] - a[0])) < 1e-6, '2直線の交点');
    ok(Math.abs(G.angleDeg(c, G.on(c, 1, 10), G.on(c, 3, 10 + 73)) - 73) < 1e-9, '角の大きさ');
  }
  ok(G.circum([0, 0], [1, 1], [2, 2]) === null && G.meet([0, 0], [1, 1], [0, 1], [1, 2]) === null, '一直線上の3点・平行な2直線は null');
  // 図の種類ごと(数値を ランダムに変えても くずれない)
  for (let i = 0; i < 300; i++) {
    const c = [R.int(-20, 20), R.int(-20, 20)], r = R.int(1, 40) / 4, A = G.on(c, r, R.int(0, 359)), B = G.on(c, r, R.int(0, 359)), P = G.on(c, r * (1.2 + R.next() * 3), R.int(0, 359)), tf = G.tangentFrom(c, r, P), tl = G.tangentAt(c, A, r, r * 1.5);
    const svg = fig({ type: 'geo', items: [{ t: 'circle', c: c, r: r }, { t: 'seg', a: A, b: B, label: 'x', color: 'acc' }, { t: 'line', a: P, b: tf[0] }, { t: 'seg', a: P, b: tf[1], dash: true, label: R.int(1, 99), side: -1 },
      { t: 'seg', a: tl[0], b: tl[1] }, { t: 'poly', pts: [A, B, tf[0]], fill: true }, { t: 'angle', at: P, a: tf[0], b: tf[1], label: R.int(10, 170) + '°' }, { t: 'right', at: tf[0], a: c, b: P },
      { t: 'point', p: A, label: 'A', away: c }, { t: 'point', p: P, label: 'P', pos: 'ne' }, { t: 'point', p: c, label: 'O', dir: 200 }, { t: 'text', p: G.mid(A, B), s: 'ℓ' }] });
    const e = figOk(svg); ok(!e, '図 geo(円・接線・弦・三角形): ' + e);
    if (i === 0) ok((svg.match(/<circle/g) || []).length === 4 && (svg.match(/<line/g) || []).length === 4 && (svg.match(/<text/g) || []).length === 7 && svg.indexOf('stroke-dasharray') > 0, '図 geo: 部品が そろっている');
    const a2 = R.pick([1, -1, 0.5, 2]), p2 = R.int(-3, 3), q2 = R.int(-4, 4);
    const e2 = figOk(fig({ type: 'geo', view: [p2 - 4, -6, p2 + 4, 6], items: [{ t: 'axis', x: [p2 - 4, p2 + 4], y: [-6, 6] }, { t: 'curve', pts: G.parabola(a2, -2 * a2 * p2, a2 * p2 * p2 + q2, p2 - 4, p2 + 4), color: 'acc' }, { t: 'point', p: [p2, q2], label: '頂点', pos: q2 > 0 ? 'n' : 's' }] }));
    ok(!e2, '図 geo(放物線と軸): ' + e2);
    // 箱ひげ図
    const v = [R.int(-50, 50)]; for (let k = 0; k < 4; k++) v.push(v[k] + R.int(0, 30) / 2);
    const bs = fig({ type: 'boxplot', rows: [{ label: 'A組', v: v, out: [v[4] + R.int(1, 9)] }, { label: 'B組', v: v.map(x => x + 3) }], unit: '(点)' }), eb = figOk(bs); ok(!eb, '図 箱ひげ図: ' + eb);
    const xs = []; bs.replace(/<rect x="([\d.]+)"[^>]*width="([\d.]+)"/g, (m, x, w) => { xs.push(+x, +x + +w); return m; });
    ok(xs.length === 4 && xs[0] <= xs[1] + 1e-9 && Math.abs((xs[1] - xs[0]) - (xs[3] - xs[2])) < 0.3, '図 箱ひげ図: 箱の幅が Q3−Q1 に 比例する');
    ok(!figOk(fig({ type: 'boxplot', rows: [{ v: [10, 20, 30, 45, 60] }], axis: [0, 70, 10], minor: 5 })), '図 箱ひげ図: 目盛りを 指定');
    // 散布図・ヒストグラム・表
    const pts = []; for (let k = R.int(1, 30); k > 0; k--) pts.push([R.int(-100, 100) / 4, R.int(0, 1000) / 7]);
    const ss = fig({ type: 'scatter', pts: pts, xl: '数学(点)', yl: '英語(点)' }), es = figOk(ss); ok(!es, '図 散布図: ' + es);
    ok((ss.match(/<circle/g) || []).length === pts.length, '図 散布図: 点の数が データの数と同じ');
    const fr = []; for (let k = R.int(1, 12); k > 0; k--) fr.push(R.int(0, 40));
    const hs = fig({ type: 'hist', start: R.int(0, 9) * 10, width: R.pick([1, 5, 10, 0.5]), freqs: fr, xl: '(点)', yl: '(人)' }), eh = figOk(hs); ok(!eh, '図 ヒストグラム: ' + eh);
    const hts = []; hs.replace(/<rect [^>]*height="([\d.]+)"/g, (m, h) => { hts.push(+h); return m; });
    const mx = Math.max.apply(null, fr), hm = Math.max.apply(null, hts);
    ok(hts.length === fr.length && fr.every((f, k) => mx === 0 || Math.abs(hts[k] / (hm || 1) - f / mx) < 0.02), '図 ヒストグラム: 柱の高さが 度数に 比例する');
    const et = figOk(fig({ type: 'table', head: ['階級(点)', '度数(人)'], rows: fr.slice(0, 6).map((f, k) => [k * 10 + '以上 ' + (k * 10 + 10) + '未満', f]) })); ok(!et, '図 表: ' + et);
    // 見取り図
    [M.solids.cuboid(R.int(1, 9), R.int(1, 9), R.int(1, 9)), M.solids.prism(R.int(3, 6), R.int(1, 5), R.int(1, 9)), M.solids.pyramid(R.int(3, 6), R.int(1, 5), R.int(1, 9))].forEach(function (sd) {
      const sv = fig(Object.assign({}, sd, { mark: [sd.edges[R.int(0, sd.edges.length - 1)]], shade: [sd.faces[0]], segs: [[Object.keys(sd.verts)[0], Object.keys(sd.verts)[2]]] })), ev = figOk(sv);
      ok(!ev, '図 見取り図: ' + ev);
      ok((sv.match(/<text/g) || []).length === Object.keys(sd.verts).length && (sv.match(/<line/g) || []).length === sd.edges.length + 1, '図 見取り図: 頂点の名前と 辺が そろっている');
    });
  }
  // 見取り図の 頂点の名前が、辺・対角線・ほかの名前に 重ならない
  const dseg = (pt, a, b) => { const vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy, t = L2 ? Math.max(0, Math.min(1, ((pt[0] - a[0]) * vx + (pt[1] - a[1]) * vy) / L2)) : 0; return Math.hypot(pt[0] - a[0] - vx * t, pt[1] - a[1] - vy * t); };
  let worst = 99, nSolid = 0;
  for (let i = 0; i < 400; i++) {
    const sd = [M.solids.cuboid(R.int(2, 9), R.int(2, 9), R.int(2, 9)), M.solids.prism(R.int(3, 6), R.int(2, 5), R.int(2, 9)), M.solids.pyramid(R.int(3, 6), R.int(2, 5), R.int(2, 9))][i % 3], vn = Object.keys(sd.verts);
    const sv = M.figure.svg(Object.assign({}, sd, i % 2 ? { segs: [[vn[0], vn[vn.length - 1]]], mark: [sd.edges[R.int(0, sd.edges.length - 1)]] } : {})), lines = [], texts = [];
    sv.replace(/<line x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"/g, (m, a, b, c, d) => { lines.push([[+a, +b], [+c, +d]]); return m; });
    sv.replace(/<text x="([-\d.]+)" y="([-\d.]+)"/g, (m, a, b) => { texts.push([+a, +b]); return m; });
    let near = 99; texts.forEach((t, k) => { lines.forEach(l => { near = Math.min(near, dseg(t, l[0], l[1])); }); texts.forEach((o, j) => { if (j !== k) near = Math.min(near, Math.hypot(t[0] - o[0], t[1] - o[1]) - 6); }); });
    worst = Math.min(worst, near); nSolid++;
    ok(texts.length === vn.length && near >= 6.5, '見取り図: 頂点の名前が 線や ほかの名前から 6.5px 以上 離れている(いちばん近い所 ' + near.toFixed(1) + 'px、' + ['直方体', '角柱', '角錐'][i % 3] + ')');
    ok(!figOk(sv), '見取り図: 名前を置いても 枠から はみ出さない');
  }
  console.log('  見取り図 ' + nSolid + ' 個: 頂点の名前と 線の いちばん近い所 ' + worst.toFixed(1) + 'px');
  const cube = M.figure.svg(M.solids.cuboid(4, 4, 4));
  ok((cube.match(/stroke-dasharray/g) || []).length === 3 && (cube.match(/<line/g) || []).length === 12 && 'ABCDEFGH'.split('').every(n => cube.indexOf('>' + n + '</text>') > 0), '立方体: 辺 12本のうち かくれた 3本が 破線、頂点 A〜H');
  const pr = M.solids.prism(3, 3, 5); ok(Object.keys(pr.verts).join('') === 'ADBECF' && pr.edges.length === 9 && pr.faces.length === 5, '三角柱 ABC-DEF: 辺 9、面 5');
  const py = M.solids.pyramid(4, 3, 5); ok(Object.keys(py.verts).length === 5 && py.edges.length === 8 && py.faces.length === 5, '四角錐: 頂点 5、辺 8、面 5');
  ['x', null, { type: 'nai' }, { type: 'geo', items: [{ t: 'nai' }] }, { type: 'scatter', pts: [[NaN, 1]] }, { type: 'solid', verts: { A: [0, 0, 0] }, edges: ['AZ'] }].forEach(function (b) {
    let threw = false; try { M.figure.svg(b); } catch (e) { threw = true; } ok(threw, 'こわれた図のデータは エラーにする(問題は 出さずに 作り直す)');
  });
  const ax = M.figure.niceAxis(3, 97, 5); ok(ax.lo === 0 && ax.hi === 100 && ax.step === 20 && ax.ticks.length === 6, 'きりのよい目盛り');
})();

section('エンジン: 図をかく入力・表の空欄・図を選ぶ4択');
(function () {
  const DR = M.draw, R = U.makeRng(4242), J = (q, inp) => M.judgeAny(q, inp);
  // 箱ひげ図
  const qb = { input: 'boxplot', plot: { type: 'boxplot', axis: [10, 30, 5], step: 1, v: [12, 15, 21, 27, 30] }, mistakes: [{ v: [12, 16, 21, 26, 30], tag: 'inc', msg: 'm' }] };
  ok(J(qb, [12, 15, 21, 27, 30]).result === 'correct', '箱ひげ図: 5つの値が 合えば 正解');
  ok(J(qb, [12, 16, 21, 26, 30]).mistake.tag === 'inc', '箱ひげ図: コースの誤答を 見分ける');
  ok(J(qb, [12, 14, 21, 27, 30]).mistake.tag === 'box-q1' && J(qb, [12, 15, 20, 27, 30]).mistake.tag === 'box-med' && J(qb, [11, 15, 21, 27, 30]).mistake.tag === 'box-min' && J(qb, [12, 15, 21, 28, 29]).mistake.tag === 'box-q3', '箱ひげ図: どの値が ちがうかを 見分ける');
  ok(J(qb, [12, 21, 15, 27, 30]).mistake.tag === 'box-order' && J(qb, [12, 15, null, 27, 30]).result === 'invalid' && J(qb, [12, 15, 21]).result === 'invalid', '箱ひげ図: 順番が おかしい・置いていない値がある');
  // ヒストグラム
  const qh = { input: 'hist', plot: { type: 'hist', start: 40, width: 10, freqs: [2, 5, 8, 4, 1], max: 10 }, mistakes: [] };
  ok(J(qh, [2, 5, 8, 4, 1]).result === 'correct' && J(qh, [0, 2, 5, 8, 4]).mistake.tag === 'hist-shift' && J(qh, [5, 8, 4, 1, 0]).mistake.tag === 'hist-shift', 'ヒストグラム: 正解・階級 1つぶんの ずれ');
  ok(J(qh, [2, 5, 8, 4, 2]).mistake.tag === 'hist-total' && J(qh, [2, 5, 7, 5, 1]).mistake.tag === 'hist-class' && /60 以上 70 未満/.test(J(qh, [2, 5, 7, 5, 1]).mistake.msg) && J(qh, [2, 5, 8]).result === 'invalid', 'ヒストグラム: 合計ちがい・ちがう階級を 知らせる');
  // 散布図
  const qs = { input: 'scatter', plot: { type: 'scatter', xr: [0, 8, 1], yr: [0, 8, 1], pts: [[1, 2], [3, 3], [4, 6], [6, 5], [7, 7]] }, mistakes: [] };
  ok(J(qs, [[7, 7], [6, 5], [4, 6], [3, 3], [1, 2]]).result === 'correct', '散布図: 置く順番は 問わない');
  ok(J(qs, [[2, 1], [3, 3], [6, 4], [5, 6], [7, 7]]).mistake.tag === 'scatter-swap' && J(qs, [[1, 2], [3, 3], [4, 6], [6, 5]]).mistake.tag === 'scatter-count' && J(qs, [[1, 2], [3, 3], [4, 6], [6, 5], [7, 6]]).mistake.tag === 'scatter-point', '散布図: x と y が逆・点の数ちがい・位置ちがい');
  // 位置 ⇔ 値(ランダムな目盛りで、タップした位置から もとの値に もどる)
  for (let i = 0; i < 300; i++) {
    const lo = R.int(-20, 50), st = R.pick([0.5, 1, 2, 5]), n = R.int(8, 40), pb = { type: 'boxplot', axis: [lo, lo + st * n, st * R.pick([2, 5])], step: st };
    const k = R.int(0, n), v = lo + st * k; ok(Math.abs(DR.boxHit(pb, DR.boxX(pb, v)) - v) < 1e-9 && DR.boxHit(pb, -50) === lo && DR.boxHit(pb, 999) === lo + st * n, '箱ひげ図: 位置 → 値(はしを こえたら はしの値)');
    const ph = { type: 'hist', start: 0, width: 10, freqs: Array.from({ length: R.int(2, 8) }, () => 0), max: R.pick([10, 15, 20]) }, ci = R.int(0, ph.freqs.length - 1), cv = R.int(0, ph.max), hp = DR.histPos(ph, ci, cv), hh = DR.histHit(ph, hp[0], hp[1]);
    ok(hh && hh.i === ci && hh.v === cv && DR.histHit(ph, 5, 100) === null && DR.histHit(ph, hp[0], 999).v === 0 && DR.histHit(ph, hp[0], -99).v === ph.max, 'ヒストグラム: 位置 → 階級と高さ(下の はしは 0)');
    const sx = R.pick([1, 2, 5, 10]), nx = R.int(4, 10), ny = R.int(4, 10), ps = { type: 'scatter', xr: [0, sx * nx, sx], yr: [10, 10 + 2 * ny, 2] }, px = sx * R.int(0, nx), py = 10 + 2 * R.int(0, ny), sp = DR.scPos(ps, px, py), sh = DR.scHit(ps, sp[0] + 3, sp[1] - 3);
    ok(sh && sh[0] === px && sh[1] === py && DR.scHit(ps, 2, 150) === null && DR.scHit(ps, 150, 299) === null, '散布図: 位置 → 方眼の交点(方眼の外は 無視)');
  }
  // かいている途中の図・正しい図
  [[qb, [null, 15, null, null, 30]], [qb, [12, 15, 21, 27, 30]], [qh, [0, 3, 10, 0, 1]], [qs, []], [qs, [[0, 0], [8, 8], [4, 4]]]].forEach(function (c) {
    const e = figOk(DR.svg(c[0].plot, c[1], 1)); ok(!e, 'かいている途中の図(' + c[0].input + '): ' + e);
    const e2 = figOk(M.figure.svg(DR.answerFig(c[0]))); ok(!e2, '正しい図(' + c[0].input + '): ' + e2);
  });
  ok(DR.svg(qb.plot, [12, 15, 21, 27, 30], 0).indexOf('<rect') > 0 && DR.svg(qb.plot, [12, 21, 15, 27, 30], 0).indexOf('<rect') < 0, '箱ひげ図: 5つの値が 順に そろったときだけ 箱を かく');
  ok((DR.svg(qs.plot, [[1, 2], [3, 3]], -1).match(/<circle/g) || []).length === 2 && (DR.svg(qh.plot, [2, 0, 8, 0, 0], 0).match(/fill="rgba\(60/g) || []).length === 2, '散布図の点・ヒストグラムの柱の数');
  // 表の空欄
  const fake = { types: {
    t: { gen: () => ({ text: 't', table: { head: ['階級', '度数'], rows: [['40 以上 50 未満', { a: '3' }], ['50 以上 60 未満', { a: '7' }], ['計', '10']] }, hint: 'h', explain: ['a', 'b'], mistakes: [{ answers: ['7', '3'], tag: 'sw', msg: 'm' }] }) },
    dev: { gen: () => ({ text: 't', table: { head: ['x', 'x - 平均', '(x - 平均)^2'], rows: [['4', { a: '-1.5' }, { a: '2.25' }]] }, keys: ['.'], hint: 'h', explain: ['a', 'b'] }) },
    badT: { gen: () => ({ text: 't', table: { rows: [['a', 'b'], ['c']] }, hint: 'h', explain: ['a', 'b'] }) },
    noBlank: { gen: () => ({ text: 't', table: { rows: [['a', 'b']] }, hint: 'h', explain: ['a', 'b'] }) },
    badBox: { gen: () => ({ text: 't', plot: { type: 'boxplot', axis: [0, 10, 5], step: 1, v: [1, 5, 3, 7, 9] }, hint: 'h', explain: ['a', 'b'] }) },
    offBox: { gen: () => ({ text: 't', plot: { type: 'boxplot', axis: [0, 10, 5], step: 1, v: [1, 2.5, 3, 7, 12] }, hint: 'h', explain: ['a', 'b'] }) },
    badHist: { gen: () => ({ text: 't', plot: { type: 'hist', start: 0, width: 10, freqs: [3, 12, 1], max: 10 }, hint: 'h', explain: ['a', 'b'] }) },
    badSc: { gen: () => ({ text: 't', plot: { type: 'scatter', xr: [0, 8, 1], yr: [0, 8, 1], pts: [[1, 1], [1, 1]] }, hint: 'h', explain: ['a', 'b'] }) },
    bigSc: { gen: () => ({ text: 't', plot: { type: 'scatter', xr: [0, 30, 1], yr: [0, 8, 1], pts: [[1, 1]] }, hint: 'h', explain: ['a', 'b'] }) },
    fc: { gen: () => ({ text: 't', choices: [{ fig: DR.plotFig(qh.plot, [2, 5, 8, 4, 1]), ok: true }, { fig: DR.plotFig(qh.plot, [1, 4, 8, 5, 2]), tag: 'x', msg: 'm' }, { fig: DR.plotFig(qh.plot, [8, 5, 2, 4, 1]) }, { text: 'どれでもない' }], hint: 'h', explain: ['a', 'b'] }) },
    fcDup: { gen: () => ({ text: 't', choices: [{ fig: DR.plotFig(qh.plot, [2, 5, 8, 4, 1]), ok: true }, { fig: DR.plotFig(qh.plot, [2, 5, 8, 4, 1]) }], hint: 'h', explain: ['a', 'b'] }) } } };
  const qt = M.buildQuestion(fake, 't', U.makeRng(1));
  ok(qt.input === 'table' && qt.answers.join() === '3,7' && M.checkQuestion(qt) === null && J(qt, ['3', '7']).result === 'correct' && J(qt, ['7', '3']).mistake.tag === 'sw' && J(qt, ['3', '8']).result === 'wrong' && J(qt, ['3', '']).result === 'invalid', '表の空欄: 答えは 表から集め、ふつうの空欄と 同じように 判定する');
  const th = DR.tableHTML(qt.table, 'input'), ta = DR.tableHTML(qt.table, 'answer');
  ok(!htmlOk(th) && !htmlOk(ta) && (th.match(/class="blank"/g) || []).length === 2 && ta.indexOf('class="blank"') < 0 && ta.indexOf('<b>3</b>') > 0 && (th.match(/<tr>/g) || []).length === 4, '表の表示(入力用は 空欄 2つ、答えは 数が入る)');
  const qd = M.buildQuestion(fake, 'dev', U.makeRng(1)); ok(M.checkQuestion(qd) === null && J(qd, ['-1.5', '2.25']).result === 'correct' && DR.tableHTML(qd.table, 'input').indexOf('<sup>2</sup>') > 0, '偏差の表(小数・負の数・見出しの数式)');
  ['badT', 'noBlank', 'badBox', 'offBox', 'badHist', 'badSc', 'bigSc', 'fcDup'].forEach(b => ok(typeof M.checkQuestion(M.buildQuestion(fake, b, U.makeRng(1))) === 'string', 'こわれたデータ(' + b + ')は 問題として 出さない'));
  // 図を選ぶ4択
  const pos = {};
  for (let i = 0; i < 200; i++) {
    const c = M.buildQuestion(fake, 'fc', U.makeRng(i)), oi = c.choice.findIndex(x => x.ok); pos[oi] = 1;
    ok(M.checkQuestion(c) === null && J(c, [oi]).result === 'correct' && c.choice.every((x, k) => k === oi || J(c, [k]).result === 'wrong') && JSON.stringify(DR.answerFig(c)) === JSON.stringify(c.choice[oi].fig), '図の4択: 正しい図だけが 正解(図と 文の選択肢を まぜてもよい)');
    [qb, qh, qs].forEach(function (q0) {
      const fc = DR.asFigChoice(Object.assign({ text: 't', hint: 'h', explain: ['a', 'b'], keys: [] }, q0), U.makeRng(i));
      ok(fc && fc.input === 'choice' && !fc.plot && fc.choice.length === 4 && M.checkQuestion(fc) === null && new Set(fc.choice.map(x => JSON.stringify(x.fig))).size === 4 && fc.choice.filter(x => x.ok).length === 1, '図をかく問題(' + q0.input + ')を 図の4択に 作りかえる');
    });
  }
  ok(Object.keys(pos).length === 4, '図の4択も 毎回 並べ替える');
  const fb = DR.asFigChoice(Object.assign({ text: 't', hint: 'h', explain: ['a', 'b'], keys: [] }, qb), U.makeRng(1));
  ok(fb.choice.some(c => c.tag === 'inc') && fb.cols === 1 && /正しい図/.test(fb.text), '4択にするとき、コースの誤答の図を 先に使う');
  ok(M.newState({ name: 'あ', gender: 0, job: 'hero' }).figChoice === false, '「図の問題:えらぶ」の設定は はじめ オフ(かく)');
})();

section('エンジン: 開発用表示ではセーブしない');
(function () {
  const src = fs.readFileSync(path.join(__dirname, '..', 'engine.js'), 'utf8');
  const sets = src.match(/localStorage\.(setItem|removeItem|clear)\(/g) || [];
  ok(sets.length === 1, 'localStorage に書くのは save() の1か所だけ(' + sets.length + ' か所)');
  ok(/function save\(\) \{ if \(!S \|\| DEV\) return;/.test(src), 'save() は 開発用表示(DEV)なら 何もしない');
  ok(/const DEV = \[[^\]]*'debug'[^\]]*'pad'[^\]]*\]\.some/.test(src), '&debug= や &pad= などがあれば DEV になる');
  ok(/\(DEV \? debugMain\(\) : main\(\)\)/.test(src), '開発用表示では セーブを読まない debugMain で始める');
  const dm = src.slice(src.indexOf('async function debugMain'), src.indexOf('requestAnimationFrame(frame);\n  (DEV'));
  ok(dm.length > 0 && dm.indexOf('load()') < 0 && dm.indexOf('localStorage') < 0, 'debugMain は セーブデータを 読み書きしない');
})();

section('エンジン: こわれた問題・こわれた階でも 止まらない');
(function () {
  // ダンジョン: 作り直しの上限に達したら「安全な階」になる
  const sf = D.genFloor(123, { tries: 0 }), sd = D.bfs(sf.grid, sf.start);
  ok(sf.safe === true && sd[sf.exit.y][sf.exit.x] > 0 && sf.chests.length === 1 && sd[sf.chests[0].y][sf.chests[0].x] > 0, '上限に達したら 安全な階(階段と宝箱に 行ける)');
  ok(sf.grid[sf.start.y][sf.start.x] === D.T.BACK && sf.grid[sf.exit.y][sf.exit.x] === D.T.NEXT, '安全な階にも 入口と 次の階段がある');
  let threw = false; try { D.genFloor(NaN); D.genFloor(-1); D.genFloor(1e15); D.genFloor(5, { w: 27, h: 21, tries: 3 }); } catch (e) { threw = true; }
  ok(!threw, 'ダンジョン生成は どんな種でも 例外を出さない');
  // 問題: 例外を出す型・□ が問題文にある型は 使わず、同じ敵の ほかの型にする
  const good = { text: 'つぎの値を求めよ。', expr: '2^3', form: '□', answers: ['8'], hint: 'h', explain: ['a', 'b'], mistakes: [] };
  const fake = { types: {
    boom: { gen: function () { throw new Error('boom'); } },
    blankText: { gen: function () { return Object.assign({}, good, { text: '□ に入る数を答えよ。' }); } },
    count: { gen: function () { return Object.assign({}, good, { form: '□ + □' }); } },
    badAns: { gen: function () { return Object.assign({}, good, { answers: ['8//2'] }); } },
    badMark: { gen: function () { return Object.assign({}, good, { explain: ['{1/2', 'b'] }); } },
    nothing: { gen: function () { return null; } },
    fine: { gen: function () { return Object.assign({}, good); } } } };
  let k = 0; const seedFn = () => ++k;
  ['boom', 'blankText', 'count', 'badAns', 'badMark', 'nothing'].forEach(function (bad) {
    let q = null, t = false; try { q = M.safeQuestion(fake, [bad, 'fine'], bad, seedFn); } catch (e) { t = true; }
    ok(!t && q && q.type === 'fine', 'こわれた型(' + bad + ')は とばして 別の型の問題にする');
    let q2 = 'x', t2 = false; try { q2 = M.safeQuestion(fake, [bad], bad, seedFn); } catch (e) { t2 = true; }
    ok(!t2 && q2 === null, 'こわれた型(' + bad + ')しかなければ null(戦闘は 安全に終わる)');
  });
  ok(M.checkQuestion(M.buildQuestion(fake, 'fine', U.makeRng(1))) === null, '正しい問題は 通る');
  ok(/□/.test(M.checkQuestion(M.buildQuestion(fake, 'blankText', U.makeRng(1))) || ''), '問題文の □ を 見つける');
  // 道探し: 囲まれている・盤の外・1マスだけ でも 止まらない
  const wall = (x, y) => !(x === 2 && y === 2);
  const r1 = M.path.find(5, 5, wall, { x: 2, y: 2 }, { x: 4, y: 4 });
  ok(r1.path.length === 0 && r1.goal.x === 2 && r1.goal.y === 2, '囲まれていたら その場に とどまる');
  const r2 = M.path.find(1, 1, () => false, { x: 0, y: 0 }, { x: 99, y: -99 });
  ok(r2.path.length === 0, '1マスだけの盤でも 止まらない');
  const r3 = M.path.find(40, 40, () => false, { x: 0, y: 0 }, { x: 1000, y: 1000 }, () => true);
  ok(r3.path.length <= 78 && r3.goal.x >= 0 && r3.goal.y >= 0, '盤の外をタップしても 盤の中で止まる');
})();

/* ---------- 敵の出現(2026-12: 1つの階で 出会う敵は ENCOUNTER.floorFoes 体まで)---------- */
/* 階段まで まっすぐ 進んだときに 1つの階で 出会う敵の数を、本物の階(genFloor)と engine.js の 出現の決まりで 数える。
   engine.js の encounter と 同じ数え方: 階に 入ると floorStart 歩、出会うたびに dungeon 歩。にげても 1体。floorFoes 体で 出なくなる。乱数は 種で 固定 */
const EN = M.ENCOUNTER;
function floorBattles(steps, rng) {
  const pick = r => r[0] + Math.floor(rng.next() * (r[1] - r[0] + 1));
  let left = pick(EN.floorStart), n = 0;
  for (let s = 0; s < steps && n < EN.floorFoes; s++) if (--left <= 0) { n++; left = pick(EN.dungeon); }
  return n;
}
const STRAIGHT = (function () {
  section('敵の出現');
  const rng = U.makeRng(20261219); let sum = 0, max = 0; const N = 2000;
  for (let i = 0; i < N; i++) { const f = D.genFloor((i * 2654435761) >>> 0), st = D.bfs(f.grid, f.start)[f.exit.y][f.exit.x], b = floorBattles(st, rng); sum += b; max = Math.max(max, b); }
  const avg = sum / N;
  ok(EN.floorFoes >= 1 && EN.floorFoes <= 4, '1つの階で 出会う敵は 1〜4体まで(' + EN.floorFoes + ')');
  ok(EN.field[0] >= 8 && EN.dungeon[0] >= 6 && EN.floorStart[0] >= 4, '敵の間隔が 前(4〜9歩)より 広い(草原 ' + EN.field.join('〜') + '、ダンジョン ' + EN.dungeon.join('〜') + ' 歩)');
  ok(max <= EN.floorFoes, '1つの階で 出会う敵は ' + EN.floorFoes + '体まで(最大 ' + max + ')');
  ok(avg >= 1.5 && avg <= EN.floorFoes, '階段まで まっすぐ 進むと 1つの階で 平均 ' + avg.toFixed(2) + ' 体(1.5〜' + EN.floorFoes + ')');
  console.log('  階段まで まっすぐ: 1つの階で 平均 ' + avg.toFixed(2) + ' 体 / ザコの 経験値・ゴールド ×' + M.FOE_REWARD);
  ok(R.xpOf({ level: 5, hp: 1 }) === Math.round(19 * M.FOE_REWARD) && R.xpOf({ level: 5, hp: 1, boss: true }) === 19, 'ザコだけ 経験値が ×' + M.FOE_REWARD + '(ボスは そのまま)');
  return avg;
})();

/* ---------- 2〜4. コースごと ---------- */
const ids = Object.keys(M.courses);
ok(ids.length > 0, 'コースが 1つ以上ある');
let cardTex = 0;                     // 公式カードの KaTeX の 数式の 数(全コースの 合計)
/* 図(geo)の 中の 文字の 一覧 [{ s: 図の 文字, tex: KaTeX の 書き方 }](公式カードの 図の 検査用。角の 印の 空の ラベルは のぞく) */
function figLabels(f) {
  const out = [];
  (f.items || []).forEach(it => {
    if (it.t === 'text') out.push({ s: String(it.s), tex: it.tex });
    else if ((it.t === 'point' || it.t === 'seg' || it.t === 'angle') && it.label !== undefined && String(it.label) !== '') out.push({ s: String(it.label), tex: it.tex });
    else if (it.t === 'axis') { const tx = it.tex || {}; out.push({ s: it.xl || 'x', tex: tx.x }); if (it.y) out.push({ s: it.yl || 'y', tex: tx.y }, { s: 'O', tex: tx.O }); }
  });
  return out;
}
function figTexOf(f) { return figLabels(f).filter(l => l.tex !== undefined); }
ids.forEach(function (cid) {
  const C = M.courses[cid];
  console.log('\n══════ コース: ' + cid + '(' + C.title + ') ══════');

  section('問題の型(各 400 問)');
  const usedTypes = {};
  Object.keys(C.enemies).forEach(id => { const E = C.enemies[id]; E.types.concat(E.phase2 ? E.phase2.types : []).forEach(r => { usedTypes[typeof r === 'string' ? r : r.type] = 1; }); });
  const refs = [];
  Object.keys(C.types).forEach(id => refs.push(id));
  Object.keys(C.enemies).forEach(id => { const E = C.enemies[id]; E.types.concat(E.phase2 ? E.phase2.types : []).forEach(r => { if (typeof r !== 'string') refs.push(r); }); });
  refs.forEach(function (ref) {
    const id = typeof ref === 'string' ? ref : ref.type, label = typeof ref === 'string' ? id : id + JSON.stringify(ref.opt);
    const t = C.types[id];
    if (!ok(!!t, '型 ' + id + ' が 定義されている')) return;
    ok(typeof t.name === 'string' && typeof t.level === 'number', label + ': name と level がある');
    if (typeof ref === 'string') ok(usedTypes[id], label + ': どの敵にも 使われていない');
    let withMistake = 0; const variety = {}, before = fails, kinds = {}, shown = {}, fcPos = {};
    for (let i = 0; i < 400 && fails - before < 6; i++) {
      const q = tryDo(label + ' #' + i + ' の生成', () => M.buildQuestion(C, ref, U.makeRng(1000 + i * 7919)));
      if (!q) continue;
      const tag = label + ' #' + i;
      renderOk(tag + ' text', q.text);
      if (q.expr !== undefined) renderOk(tag + ' expr', q.expr);
      const cq = M.checkQuestion(q);
      if (!ok(cq === null, tag + ': 画面に出せる形(' + cq + ')')) continue;
      renderOk(tag + ' hint', q.hint);
      ok(Array.isArray(q.explain) && q.explain.length >= 2 && q.explain.length <= 3, tag + ': 解説は 2〜3行');
      (q.explain || []).forEach((l, k) => renderOk(tag + ' 解説' + (k + 1), l));
      // 「{ × 180°/4}」のように、かける数の ない × が 分数・行の はじめに 来ていない(2026-12 deg-rad の 表示の 不具合。「÷ a = × {1/a}」のような 書き方は よい)
      (q.explain || []).forEach((l, k) => ok(!/(^|\{)\s*×/.test(String(l)), tag + ' 解説' + (k + 1) + ': かける数の ない ×(' + l + ')'));
      if (q.fig) { const fe = figOk(tryDo(tag + ' 図', () => M.figure.svg(q.fig))); ok(!fe, tag + ' 図: ' + fe); }
      ok(q.keys.length <= (q.input === 'ineq' ? 3 : 4) && q.keys.every(k => ['√', 'π', '分数', '+', '<', '>', '.', '±', 'α', 'β'].indexOf(k) >= 0), tag + ': 追加キーは 4つまで(不等式は 3つまで)・決まった名前');
      renderOk(tag + ' 正解の表示', M.answerText(q));
      /* 有理化がいる 答え: 1/√3 の形でも 正解。answerShow は answers と 同じ値 */
      if (q.input === 'form') {
        const alt = q.answers.map(a => { const m = /^(-?)(\d*)√(\d+)\/(\d+)$/.exec(a); if (!m) return a; const h = (x, y) => y ? h(y, x % y) : x, g = h(+m[3], +m[4]), r = m[3] / g, k = m[4] / g; return g === 1 ? a : m[1] + (r > 1 ? m[2] + '√' + r : m[2] || '1') + '/' + (k > 1 ? k : '') + '√' + g; });
        if (alt.join() !== q.answers.join()) ok(M.judgeAny(q, alt).result === 'correct', tag + ': ' + alt.join('、') + ' も 正解');
        if (q.answerShow) { ok(q.answerShow.length === q.answers.length, tag + ': answerShow の 数'); q.answerShow.forEach((x, i) => { if (x) x.replace(/\)$/, '').split('(= ').forEach(y => { const v = U.parseValue(y.replace(/[{}]/g, '')), w = U.parseValue(q.answers[i]); ok(v && w && v.key === w.key, tag + ': 表示 ' + x + ' は 答え ' + q.answers[i] + ' と 同じ値'); }); }); }
      }
      ok(M.judgeAny(q, M.correctInput(q)).result === 'correct', tag + ': 正解を入れると 正解になる');
      ok(M.judgeAny(q, M.wrongInput(q)).result === 'wrong', tag + ': まちがいを入れると 不正解になる');
      kinds[q.input] = 1;
      if (q.input === 'form' || q.input === 'table') {
        if (q.input === 'form' && !renderOk(tag + ' form', q.form, true)) continue;
        if (q.input === 'table') ['input', 'answer'].forEach(md => { const te = htmlOk(M.draw.tableHTML(q.table, md)); ok(!te, tag + ' 表: ' + te); });
        // 入力画面と同じ組み立てで、空欄の数が 答えの数と 同じ(ちがうと 入力画面が止まる)
        const ui = U.mathHTML(q.text) + (q.expr ? U.mathHTML(q.expr) : '') + (q.input === 'form' ? U.mathHTML(q.form, true) : M.draw.tableHTML(q.table, 'input')) + U.mathHTML(q.hint || '');
        ok((ui.match(/class="blank"/g) || []).length === q.answers.length, tag + ': 入力画面の空欄の数が 答えの数と ちがう');
        const vals = q.answers.map(U.parseValue);
        if (!ok(vals.every(v => v), tag + ': 答えの書き方が正しい ' + JSON.stringify(q.answers))) continue;
        ok(vals.every(v => v.simple), tag + ': 答えは 最も簡単な形 ' + JSON.stringify(q.answers));
        ok(q.answers.every(a => typeable(a, q.keys)), tag + ': 答えを キーで入力できる ' + JSON.stringify(q.answers) + ' keys=' + q.keys.join(''));
        // 正解の数値を、別の計算(Math の関数)と つきあわせる
        if (q.num) {
          ok(q.num.length === vals.length && q.num.every((x, k) => x === null || (isFinite(x) && Math.abs(vals[k].num - x) <= 1e-7 * Math.max(1, Math.abs(x)))),
            tag + ': 正解の値が 検算と合う ' + JSON.stringify(q.answers) + ' ≠ ' + JSON.stringify(q.num) + '  ' + (q.expr || q.form));
        } else if (q.verify) {
          ok(tryDo(tag + ' verify', () => q.verify(vals.map(v => v.num), q.answers)) === true, tag + ': 正解が 検算(verify)を通る ' + JSON.stringify(q.answers) + '  ' + (q.expr || q.form));
        } else ok(t.noNum === true, tag + ': num か verify が必要(公式の穴うめなどは noNum:true)');
        // よくある誤答
        if (q.mistakes.length) withMistake++;
        q.mistakes.forEach(function (m, k) {
          const mt = tag + ' 誤答' + (k + 1);
          if (!ok(m && Array.isArray(m.answers) && m.answers.length === q.answers.length && typeof m.tag === 'string' && m.tag && typeof m.msg === 'string', mt + ': answers・tag・msg がある')) return;
          renderOk(mt + ' ひとこと', m.msg);
          const full = m.answers.map((a, x) => a === '*' ? q.answers[x] : a);
          if (!ok(full.every(a => U.parseValue(a)), mt + ': 書き方が正しい ' + JSON.stringify(m.answers))) return;
          ok(m.answers.every(a => typeable(a, q.keys)), mt + ': キーで入力できる ' + JSON.stringify(m.answers));
          const r = U.judge(q, full).result;
          ok(r === 'wrong', mt + ': 正解と同じ値に なっている ' + JSON.stringify(m.answers) + ' (正解 ' + JSON.stringify(q.answers) + ')');
          if (r === 'wrong') { const jm = U.judge(q, full).mistake; ok(!!jm, mt + ': 入力すると 診断が出る'); }
        });
      } else if (q.input === 'choice') {
        const it = q.choice, okIdx = M.correctInput(q);
        shown[it.findIndex(c => c.ok) + ':' + it.map(c => c.text || 'fig').join('|')] = 1;
        it.forEach(function (c, k) {
          if (c.text) renderOk(tag + ' 選択肢' + (k + 1), c.text);
          if (c.fig) { const fe = figOk(tryDo(tag + ' 選択肢の図', () => M.figure.svg(c.fig))); ok(!fe, tag + ' 選択肢' + (k + 1) + 'の図: ' + fe); }
          ok(!!(c.text || c.fig), tag + ': 選択肢に 文か 図がある');
          if (c.ok) return;
          const j = M.judgeAny(q, [k]);
          ok(j.result === 'wrong', tag + ': まちがいの選択肢「' + c.text + '」だけを選ぶと 不正解');
          if (c.tag) { ok(j.mistake && j.mistake.tag === c.tag && typeof c.msg === 'string' && c.msg.length > 0, tag + ': 選択肢「' + c.text + '」に ひとこと(msg)がある'); renderOk(tag + ' 選択肢のひとこと', c.msg); }
        });
        if (it.some(c => !c.ok && c.tag)) withMistake++;
        ok(M.judgeAny(q, it.map((_, k) => k)).result === 'wrong', tag + ': 全部選ぶと 不正解');
        if (q.multi) { if (okIdx.length > 1) ok(M.judgeAny(q, okIdx.slice(1)).result === 'wrong', tag + ': 一部だけ選ぶと 不正解'); }
        else ok(okIdx.length === 1, tag + ': 正解は 1つ(複数なら multi になる)');
        if (q.verify) ok(tryDo(tag + ' verify', () => q.verify()) === true, tag + ': 正解の選択肢が 検算(verify)を通る');
      } else if (q.input === 'order') {
        const n = q.order.length;
        shown[q.orderShow.join('')] = 1;
        q.order.forEach((x, k) => renderOk(tag + ' 手順' + (k + 1), x));
        if (n <= 5) perms(n).forEach(pm => ok((M.judgeAny(q, pm).result === 'correct') === pm.every((x, k) => x === k), tag + ': 正しい順だけが 正解'));
        if (q.mistakes.length) withMistake++;
        q.mistakes.forEach(function (m, k) {
          const mt = tag + ' 誤答' + (k + 1);
          if (!ok(Array.isArray(m.order) && typeof m.tag === 'string' && m.tag && typeof m.msg === 'string' && m.msg, mt + ': order・tag・msg がある')) return;
          renderOk(mt + ' ひとこと', m.msg);
          const j = M.judgeAny(q, m.order);
          ok(j.result === 'wrong' && !!j.mistake, mt + ': 正解と同じ順に なっている、または 診断が出ない');
        });
      } else if (q.plot) {
        /* 図をかく入力(箱ひげ図・ヒストグラム・散布図) */
        const pl = q.plot, ci = M.correctInput(q), DR = M.draw, g = DR.geom;
        kinds.draw = 1; withMistake++;                         // まちがいの種類は エンジンが 自動で見分ける
        const e1 = figOk(DR.svg(pl, pl.type === 'boxplot' ? [null, null, null, null, null] : pl.type === 'hist' ? pl.freqs.map(() => 0) : [], 0)), e2 = figOk(DR.svg(pl, ci, 1)), e3 = figOk(M.figure.svg(DR.answerFig(q)));
        ok(!e1 && !e2 && !e3, tag + ': かく図・正しい図が くずれている ' + (e1 || e2 || e3));
        // 目盛りから 少しずれた所(間隔の 4割)を タップしても、正しい値が入る
        [-0.4, 0, 0.4].forEach(function (off) {
          let tapped;
          if (pl.type === 'boxplot') { const sp = DR.boxX(pl, pl.axis[0] + DR.step(pl)) - DR.boxX(pl, pl.axis[0]); tapped = ci.map(v => DR.boxHit(pl, DR.boxX(pl, v) + off * sp)); ok(sp >= 4.4, tag + ': 箱ひげ図の 置ける位置の間隔が せますぎる(' + sp.toFixed(1) + ')'); }
          else if (pl.type === 'hist') {
            const bw = (g.hist.W - g.hist.l - g.hist.r) / pl.freqs.length, un = (g.hist.H - g.hist.t - g.hist.b) / DR.histMax(pl);
            tapped = ci.map((v, k) => { const ps = DR.histPos(pl, k, v), h = DR.histHit(pl, ps[0] + off * bw, ps[1] + off * un); return h && h.i === k ? h.v : -1; });
            ok(bw >= 30 && un >= 9, tag + ': ヒストグラムの 柱の幅・1目盛りの高さが 小さすぎる(' + bw.toFixed(0) + '、' + un.toFixed(1) + ')');
          } else {
            const sx = DR.scPos(pl, pl.xr[0] + pl.xr[2], pl.yr[0])[0] - DR.scPos(pl, pl.xr[0], pl.yr[0])[0], sy = DR.scPos(pl, pl.xr[0], pl.yr[0])[1] - DR.scPos(pl, pl.xr[0], pl.yr[0] + pl.yr[2])[1];
            tapped = ci.map(pt => { const ps = DR.scPos(pl, pt[0], pt[1]); return DR.scHit(pl, ps[0] + off * sx, ps[1] - off * sy) || [NaN, NaN]; });
            ok(sx >= 25 && sy >= 25, tag + ': 散布図の 方眼の間隔が せますぎる(' + sx.toFixed(0) + ')');
          }
          ok(M.judgeAny(q, tapped).result === 'correct', tag + ': 図の上をタップして 正解を かける(ずれ ' + off + ')');
        });
        const jw = M.judgeAny(q, M.wrongInput(q));
        ok(jw.mistake && jw.mistake.tag && jw.mistake.msg, tag + ': まちがえた図には ひとことが出る') && renderOk(tag + ' 図のひとこと', jw.mistake.msg);
        q.mistakes.forEach(function (m, k) {
          const mv = m.v || m.freqs || m.pts, j = M.judgeAny(q, mv);
          ok(typeof m.tag === 'string' && m.tag && typeof m.msg === 'string' && m.msg && j.result === 'wrong' && j.mistake === m, tag + ' 誤答' + (k + 1) + ': 正解と同じ図に なっている、または 診断が出ない');
          renderOk(tag + ' 誤答' + (k + 1) + ' ひとこと', m.msg);
        });
        // 図を選ぶ4択に 作りかえられる(かくのが むずかしい端末用)
        const fc = DR.asFigChoice(q, U.makeRng(i * 13 + 3));
        if (ok(!!fc && M.checkQuestion(fc) === null, tag + ': 図を選ぶ4択に 作りかえられる(' + (fc ? M.checkQuestion(fc) : 'まちがいの図が 3つ 作れない') + ')')) {
          const oi = fc.choice.findIndex(c => c.ok); fcPos[oi] = 1;
          ok(fc.choice.length === 4 && fc.choice.filter(c => c.ok).length === 1 && new Set(fc.choice.map(c => JSON.stringify(c.fig))).size === 4, tag + ': 4つの図が すべて ちがい、正解は 1つ');
          ok(JSON.stringify(fc.choice[oi].fig) === JSON.stringify(DR.answerFig(q)) && M.judgeAny(fc, [oi]).result === 'correct' && fc.choice.every((c, k) => k === oi || (M.judgeAny(fc, [k]).result === 'wrong' && !!M.judgeAny(fc, [k]).mistake)), tag + ': 4択でも 正しい図だけが 正解');
          fc.choice.forEach(c => { const fe = figOk(M.figure.svg(c.fig)); ok(!fe, tag + ' 4択の図: ' + fe); });
        }
        if (q.verify) ok(tryDo(tag + ' verify', () => q.verify()) === true, tag + ': 正しい図のデータが 検算(verify)を通る');
        else ok(t.noNum === true, tag + ': 図をかく問題には verify が必要');
      } else {
        const sl = q.sol, LT = q.letters, vs = [sl.a, sl.b].filter(x => x !== undefined), nums = vs.map(x => U.parseValue(x).letter ? LT[x] : U.parseValue(x).num);
        ok(vs.every(x => U.parseValue(x).simple && typeable(x, q.keys)), tag + ': 不等式の値は 最も簡単な形で、キーで入力できる ' + JSON.stringify(vs));
        const xs = [0, -1000, 1000, 0.123];
        // 境界ちょうどの数は、√ を含まない値のときだけ 代入する(√ を含む値は 小数にすると ごくわずかに ずれるため、すぐ前後の数で 確かめる)
        nums.forEach((v, k) => { if (vs[k].indexOf('√') < 0) xs.push(v); xs.push(v - 1e-6, v + 1e-6, v - 0.5, v + 0.5, v - 7, v + 7); });
        if (nums.length === 2) xs.push((nums[0] + nums[1]) / 2);
        // 正解の範囲を、もとの不等式に 数を代入して 確かめる
        if (typeof q.inside === 'function') xs.forEach(x => ok(M.sol.contains(sl, x, LT) === !!q.inside(x), tag + ': x = ' + x + ' が 答えの範囲に 入るかどうかが、もとの不等式と 合わない  ' + (q.expr || '') + ' → ' + M.answerText(q)));
        else ok(t.noNum === true, tag + ': 不等式の問題には inside(x)(もとの条件を 代入して確かめる関数)が必要');
        // ほかの形・等号の有無を 入れたとき、同じ範囲のときだけ 正解になる
        const a0 = vs[0] || '0', b0 = vs[1] || (Number.isInteger(nums[0] === undefined ? 0 : nums[0]) ? String((nums[0] === undefined ? 0 : nums[0]) + 1) : null);
        M.sol.shapes.forEach(k => [false, true].forEach(function (eq) {
          if (b0 === null && ['between', 'outside'].indexOf(k) >= 0) return;
          const inp = { kind: k, eq: eq, raws: ['between', 'outside'].indexOf(k) >= 0 ? [a0, b0] : ['all', 'none'].indexOf(k) >= 0 ? [] : [a0] };
          const mine = { kind: k, eq: eq, a: inp.raws[0], b: inp.raws[1] }, nv = r => (U.parseValue(r).letter ? LT[r] : U.parseValue(r).num), pts = xs.concat([nv(a0), b0 === null ? 0 : nv(b0), nv(a0) + 1e-6, nv(a0) - 1e-6]);
          const same = pts.every(x => M.sol.contains(mine, x, LT) === M.sol.contains(sl, x, LT));
          ok((M.judgeAny(q, inp).result === 'correct') === same, tag + ': 「' + M.sol.markup(mine, q.solVar) + '」の判定が おかしい(正解 ' + M.answerText(q) + ')');
        }));
        if (q.mistakes.length) withMistake++;
        q.mistakes.forEach(function (m, k) {
          const mt = tag + ' 誤答' + (k + 1);
          if (!ok(m.sol && typeof m.tag === 'string' && m.tag && typeof m.msg === 'string' && m.msg, mt + ': sol・tag・msg がある')) return;
          renderOk(mt + ' ひとこと', m.msg);
          const pickV = (x, d) => (x !== undefined && x !== '*') ? x : d;
          const inp = { kind: m.sol.kind, eq: m.sol.eq === undefined ? !!sl.eq : !!m.sol.eq, raws: [pickV(m.sol.a, a0), pickV(m.sol.b, b0 || '1')].slice(0, { between: 2, outside: 2, all: 0, none: 0 }[m.sol.kind] === undefined ? 1 : { between: 2, outside: 2, all: 0, none: 0 }[m.sol.kind]) };
          ok(inp.raws.every(x => typeable(x, q.keys)), mt + ': キーで入力できる ' + JSON.stringify(inp.raws));
          const j = M.judgeAny(q, inp);
          ok(j.result === 'wrong' && !!j.mistake, mt + ': 正解と同じ範囲に なっている、または 診断が出ない(' + M.sol.markup({ kind: inp.kind, eq: inp.eq, a: inp.raws[0], b: inp.raws[1] }) + ')');
        });
      }
      variety[(q.expr || '') + '|' + q.text + '|' + M.answerText(q) + '|' + (q.fig ? JSON.stringify(q.fig).length : '')] = 1;
    }
    if (kinds.choice) ok(Object.keys(shown).length >= 2, label + ': 選択肢の並びが 毎回 変わる');
    if (kinds.order) ok(Object.keys(shown).length >= 2, label + ': 並べ替えの 出し方が 毎回 変わる');
    if (kinds.draw) ok(Object.keys(fcPos).length >= 3, label + ': 図を選ぶ4択にしたとき、正解の位置が 毎回 変わる');
    ok(withMistake > 0, label + ': よくある誤答のデータが 1つもない');
    ok(Object.keys(variety).length >= 4, label + ': 問題の種類が 少なすぎる(' + Object.keys(variety).length + ' 通り)');
  });
  console.log('  型 ' + Object.keys(C.types).length + ' 種類を 検査');

  /* 図の索引の「効くつまずき」から 足した ひとこと(2026-12-23 先生の承認ずみ):必ず 入れる 4つ。誤答を 打つと その ひとことが 出る */
  Object.entries({ 'tr-cang': 'eq-sign', 't-from-a': 'from-point', 'z-root': 'root-ext', 'gj-gcd': 'gj-quot' }).forEach(e => {
    if (!C.types[e[0]] || !/3gakki/.test(C.id)) return;
    const two = { 'tr-cang': ['paper'], 't-from-a': ['boss', 'paper'] }[e[0]];      // 1手の 問題では その まちがいが 起きない 型は、ボスと 紙の 問題で 調べる(tr-cang の 1手は 式の 空欄か cos の 値だけ。t-from-a の 1手は 方程式を 解くだけ)
    (two ? two.map(k => ({ type: e[0], opt: { [k]: 1 } })) : [e[0]]).forEach(er => {
    let hit = 0, bad = '';
    for (let s = 1; s <= 200; s++) {
      const q = M.buildQuestion(C, er, U.makeRng(s)), m = q.mistakes.find(x => x.tag === e[1]); if (!m) continue;
      const j = U.judge(q, m.answers.map((a, k) => a === '*' ? q.answers[k] : a));
      if (j.mistake !== m) bad = '種 ' + s; else hit++;
    }
    ok(hit > 50 && !bad, e[0] + ': 誤答 ' + e[1] + ' の ひとことが 出る(' + hit + ' / 200 問 ' + bad + ')');
    });
  });

  /* 公式カード(cards。書き方は docs/course-format.md)。カードの ある コースだけ 調べる */
  if (C.cards) {
    section('公式カード');
    const cm = M.cardMap(C), cids = Object.keys(C.cards);
    cids.forEach(function (id) {
      const c = C.cards[id];
      ok(!!C.dungeons[id] || Object.keys(C.cardOf || {}).some(t => [].concat(C.cardOf[t]).indexOf(id) >= 0), 'カード ' + id + ': ダンジョンID か cardOf で 使われている');
      ok(typeof c.name === 'string' && c.name.length > 0, 'カード ' + id + ': name がある');
      ok(Array.isArray(c.lines) && c.lines.length >= 1 && c.lines.length <= 8, 'カード ' + id + ': 公式(lines)は 1〜8行');
      ok(c.ex === undefined || (Array.isArray(c.ex) && c.ex.length <= 4), 'カード ' + id + ': 例(ex)は 4行まで');
      // 文面は KaTeX の 書き方: $…$ の 中が 数式(KaTeX で 表示できる。日本語は \text{…} の 中だけ)、外は 文字(数式の 記号を 残さない)
      (c.lines || []).concat(c.ex || []).forEach((l, k) => {
        const tag = 'カード ' + id + ' ' + (k + 1) + '行目';
        if (!ok(typeof l === 'string' && l.length > 0, tag + ': 文字列が ある')) return;
        ok(!/□/.test(l), tag + ': □ を 書かない');
        const parts = l.split('$');
        if (!ok(parts.length % 2 === 1, tag + ': $ が 2つずつ 対に なっている「' + l + '」')) return;
        parts.forEach((s, i) => {
          if (i % 2) {
            ok(s.trim().length > 0, tag + ': 空の $$ が ある');
            if (KX) { try { KX.renderToString(s, { throwOnError: true, strict: 'error' }); cardTex++; } catch (e) { ok(false, tag + ': KaTeX で 表示できない「' + s + '」(' + e.message + ')'); } }
          } else ok(!/[\\^_{}]/.test(s) && !/undefined|NaN/.test(s), tag + ': $ の 外に 数式の 記号(\\ ^ _ { })が 残っている「' + s + '」');
        });
        if (KX) { const h = M.cardLineHTML(l, KX); ok(h.indexOf('katex-error') < 0 && (parts.length === 1 || h.indexOf('class="katex"') >= 0), tag + ': エンジンの 表示(cardLineHTML)で 数式が 出る'); }
      });
      // カードの 図(figs。なくてもよい):問題の図と 同じ しくみ(figureSVG)で かける。2つまで
      if (c.figs !== undefined && ok(Array.isArray(c.figs) && c.figs.length >= 1 && c.figs.length <= 2, 'カード ' + id + ': 図(figs)は 1〜2個の 配列')) {
        c.figs.forEach((f, k) => {
          let s = ''; try { s = M.figure.svg(f); } catch (e) { s = 'ERR ' + e.message; }
          ok(/^<svg /.test(s) && !/NaN|undefined|Infinity/.test(s), 'カード ' + id + ' の 図 ' + (k + 1) + ': かける(' + s.slice(0, 60) + ')');
          ok(!/□/.test(JSON.stringify(f)), 'カード ' + id + ' の 図 ' + (k + 1) + ': □ を 書かない');
          // 図の 文字の KaTeX(tex)は strict で 表示できる(日本語は \text の 中だけ)。KaTeX が なくても 読めるよう ふつうの 文字も 図に かく
          figTexOf(f).forEach(l => {
            const tag = 'カード ' + id + ' の 図 ' + (k + 1) + ' の 文字「' + l.s + '」';
            if (!ok(typeof l.tex === 'string' && l.tex.trim().length > 0 && l.tex.indexOf('$') < 0, tag + ': tex は $ の ない 文字列')) return;
            if (KX) { try { KX.renderToString(l.tex, { throwOnError: true, strict: 'error' }); cardTex++; } catch (e) { ok(false, tag + ': KaTeX で 表示できない「' + l.tex + '」(' + e.message + ')'); } }
            ok(s.indexOf('data-tex="' + l.tex.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') + '"') >= 0, tag + ': 図の 文字に KaTeX の 印(data-tex)が 付く');
          });
          // カードの 図の 文字は 全部 KaTeX(2026-12-19 先生の指示。角の 印の 空の ラベルは のぞく)。点の 名前は 立てた字、日本語は \text(太字)の 中
          const all = figLabels(f), tx = figTexOf(f), fg = 'カード ' + id + ' の 図 ' + (k + 1);
          ok(all.length > 0 && all.length === tx.length, fg + ': 文字が 全部 KaTeX(' + tx.length + ' / ' + all.length + '。ない文字: ' + all.filter(l => !l.tex).map(l => l.s).join(',') + ')');
          tx.forEach(l => {
            if (/^[A-Z]$/.test(l.s) && l.s !== 'R') ok(l.tex === '\\mathrm{' + l.s + '}', fg + ': 点 ' + l.s + ' は 立てた字(\\mathrm)');
            const jp = (l.s.match(/[ぁ-んァ-ン一-龥ー]/g) || []).join(''), inText = (String(l.tex).match(/\\text\{[^}]*\}/g) || []).join('');
            if (jp) ok(jp.split('').every(ch => inText.indexOf(ch) >= 0), fg + ': 「' + l.s + '」の 日本語は \\text の 中(太字)');
          });
        });
        const fh = M.cardFigsHTML(c);
        ok(/^<div class="cfig">/.test(fh) && (fh.match(/<div class="cfw"/g) || []).length === c.figs.length && !/visibility/.test(fh), 'カード ' + id + ': 図は KaTeX が なくても ふつうの 文字で 出る(cardFigsHTML)');
      }
    });
    /* 数学I 学年末の カードの 図(2026-12-19 先生の承認ずみ):①③④ に 図、向きは 問題の図と 同じ */
    if (C.id === 'suu1-3gakki-gakunenmatsu') {
      ok(['mori', 'tower', 'shinden'].every(id => (C.cards[id].figs || []).length > 0) && !C.cards.cave.figs, '数学I 学年末: 図は ①③④ の カードだけ');
      const pt = (f, l) => { const it = f.items.find(i => i.t === 'point' && (i.label === l || i.name === l)); return it && it.p; };   // name は 文字を 別に 置いた 点(③ の P)
      const m = C.cards.mori.figs[0], A = pt(m, 'A'), B = pt(m, 'B'), Cc = pt(m, 'C');
      ok(A && B && Cc && A[0] < Cc[0] && Math.abs(A[1] - Cc[1]) < 1e-9 && Math.abs(B[0] - Cc[0]) < 1e-9 && B[1] > Cc[1] && m.items.some(i => i.t === 'right' && i.at === Cc),
        '数学I ① の 図: A が 左下・C が 右下で 直角・B が C の 真上(問題の図 rightFig と 同じ 向き)');
      ok(C.cards.mori.figs.length === 2 && ['30°', '60°', '45°', '√3', '√2'].every(s => JSON.stringify(C.cards.mori.figs[1]).indexOf(s) >= 0), '数学I ① の 図: 30°・60°・90° と 45°・45°・90° の 三角形と 辺の比');
      const s = C.cards.shinden.figs[0], sA = pt(s, 'A'), sB = pt(s, 'B'), sC = pt(s, 'C');
      ok(sA && sB && sC && Math.abs(sB[1] - sC[1]) < 1e-9 && sB[0] < sC[0] && sA[1] > sB[1] && s.items.some(i => i.t === 'circle'), '数学I ④ の 図: BC が 下・A が 上・外接円(問題の図 triFig と 同じ 向き)');
      const t = C.cards.tower.figs[0], P = pt(t, 'P');
      ok(P && Math.abs(P[0] + 1) < 1e-9 && Math.abs(P[1] - Math.sqrt(3)) < 1e-9 && pt(t, 'A') && JSON.stringify(t).indexOf('θ = 120°') >= 0 && JSON.stringify(t).indexOf('P(x, y)') >= 0, '数学I ③ の 図: 半径 2・P(−1, √3)・θ = 120°(カードの 例と 同じ)・A がある');
      // 図の 中の 文字が 全部 KaTeX かは 上の カードごとの 検査(全コース)。数学I の 日本語は 文字 全体が \text
      ['mori', 'tower', 'shinden'].forEach(id => C.cards[id].figs.forEach(f => figTexOf(f).forEach(l => {
        if (/[ぁ-んァ-ン一-龥]/.test(l.s)) ok(l.tex === '\\text{' + l.s + '}', '数学I ' + id + ': 「' + l.s + '」は \\text(太字)');
      })));
    }
    /* 数学II 学年末の カードの 図(2026-12-19 先生の承認ずみ):②接線・③増減。数は カードの 例と 同じ */
    if (C.id === 'suu2-3gakki-gakunenmatsu') {
      ok(['cave', 'tower'].every(id => (C.cards[id].figs || []).length > 0) && !C.cards.mori.figs && !C.cards.shinden.figs, '数学II 学年末: 図は ②③ の カードだけ');
      const near = (a, b) => Math.abs(a - b) < 1e-9, txt = f => f.items.filter(i => i.t === 'text');
      const has = (f, list) => list.every(s => txt(f).some(i => i.s === s));
      /* ② y = x^2 上の 点 (1, 1) の 接線 y = 2x − 1(縦は k 倍に 縮めてある。点 (1, 1) の 高さが k) */
      const cv = C.cards.cave.figs[0], P = cv.items.find(i => i.t === 'point' && i.name === 'P'), k2 = P && P.p[1];
      const par = cv.items.find(i => i.t === 'curve'), tan = cv.items.find(i => i.t === 'seg' && i.color === 'acc2');
      ok(P && near(P.p[0], 1) && k2 > 0 && par && par.pts.every(q => near(q[1], q[0] * q[0] * k2)) && tan && [tan.a, tan.b].every(q => near(q[1], (2 * q[0] - 1) * k2)),
        '数学II ② の 図: 放物線 y = x²・点 (1, 1)・接線 y = 2x − 1(カードの 例と 同じ)');
      ok(has(cv, ['(1, 1)', 'y = x²', 'y = 2x − 1', "傾き f'(1) = 2", '1', '2']), '数学II ② の 図: 点・曲線・接線・傾きの 文字');
      /* ③ f(x) = x^3 − 3x の グラフ(極大 (−1, 2)、極小 (1, −2))と 増減表(見出しは f'(x)・f(x)) */
      const g = C.cards.tower.figs[0], mx = g.items.find(i => i.name === 'max'), mn = g.items.find(i => i.name === 'min'), k3 = mx && mx.p[1] / 2;
      const cu = g.items.find(i => i.t === 'curve');
      ok(mx && mn && near(mx.p[0], -1) && near(mn.p[0], 1) && near(mn.p[1], -2 * k3) && cu.pts.every(q => near(q[1], (q[0] * q[0] * q[0] - 3 * q[0]) * k3)) && has(g, ['極大値 2', '極小値 −2']),
        '数学II ③ の 図: y = x³ − 3x・極大値 2(x = −1)・極小値 −2(x = 1)(カードの 例と 同じ)');
      const tb = C.cards.tower.figs[1], rowOf = y => txt(tb).filter(i => near(i.p[1], y)).sort((a, b) => a.p[0] - b.p[0]).map(i => i.s);
      const ys = [...new Set(txt(tb).map(i => i.p[1]))].sort((a, b) => b - a);
      ok(C.cards.tower.figs.length === 2 && JSON.stringify(rowOf(ys[0])) === JSON.stringify(['x', '…', '−1', '…', '1', '…']) && JSON.stringify(rowOf(ys[1])) === JSON.stringify(["f'(x)", '+', '0', '−', '0', '+']) &&
        has(tb, ['f(x)', '↗', '↘', '極大', '2', '極小', '−2']), '数学II ③ の 増減表: x・f\'(x)・f(x) の 3行(関数が f(x) = … なので f\'(x)・f(x))');
      ok(C.cards.tower.lines.some(l => l.indexOf('増減表の 見出し') >= 0 && l.indexOf("f'(x)") >= 0 && l.indexOf("y'") >= 0), '数学II ③ の カード: 増減表の 見出しの 決まり(f(x) = … なら f\'(x)・f(x)、y = … なら y\'・y)の 行');
      /* 書き方の 決まり(授業プリント。2026-12-19 先生):問題が「y = …」で、ヒント・解説に f'(a)・f(a) などを 使う 型は、
         ヒントと 解説の 最初に「f(x) = (問題の式) と すると」(教科書の 例題2・3)。増減表(表・解説の 表)の 見出しは y'・y。
         まちがえたときの ひとことと 積分の 公式の f(x)(s-area)は 対象外(先生の指示) */
      Object.keys(C.types).forEach(id => {
        let bad = '';
        for (let s = 1; s <= 40 && !bad; s++) {
          const q = M.buildQuestion(C, id, U.makeRng(s)), T = String(q.text || '') + ' ' + String(q.expr || '');
          if (/f\(x\) = /.test(T) || !/(^|[^a-zA-Z'])y = /.test(T)) continue;
          const ex = q.explain || [], m = /y = (.+?)(?: 上の| の| に|\s*\()/.exec(T), def = m && 'f(x) = ' + m[1].trim() + ' と すると';
          if (/f'\(|f\((?!x\))/.test(String(q.hint || '') + ex.join(' '))) {
            if (!def || String(q.hint || '').indexOf(def) !== 0 || ex[0] !== def) bad = '種 ' + s + ': ヒント「' + q.hint + '」/ 解説「' + ex[0] + '」';
          }
          [q.table, q.exTable].forEach(tb => { if (tb && /f'?\(x\)/.test(JSON.stringify(tb))) bad = bad || '種 ' + s + ': 増減表の 見出しが f(x)(問題は y = …)'; });
        }
        ok(!bad, '数学II ' + id + ': 問題が y = … なら ヒント・解説の 最初に「f(x) = … と すると」、増減表は y\'・y(' + bad + ')');
      });
    }
    /* 数学A 学年末の カードの 図(2026-12-23 先生の承認ずみ):②互除法。数は カードの 例(91 と 65)と 同じ、65・26・13 は 例の 式と 同じ色 */
    if (C.id === 'suuA-3gakki-gakunenmatsu') {
      const cc = C.cards.cave, ex = (cc.ex || []).join(' ');
      ok((cc.figs || []).length === 2 && ['mori', 'tower', 'shinden'].every(id => !C.cards[id].figs), '数学A 学年末: 図は ②(互除法)の カードだけ');
      const cols = {};
      (ex.match(/\\textcolor\{#[0-9a-f]{6}\}\{\d+\}/g) || []).forEach(m => { const x = /\{(#[0-9a-f]{6})\}\{(\d+)\}/.exec(m); (cols[x[2]] = cols[x[2]] || {})[x[1]] = 1; });
      ok(Object.keys(cols).sort().join(',') === '13,26,65' && Object.values(cols).every(o => Object.keys(o).length === 1) && new Set(Object.values(cols).map(o => Object.keys(o)[0])).size === 3, '数学A ② の 例: 65・26・13 に ちがう 3つの 色(' + JSON.stringify(cols) + ')');
      ok(!/(^|[^{\d])(65|26|13)(?![\d}])/.test((cc.ex || [''])[0]), '数学A ② の 例の 式: 色の ない 65・26・13 が ない');
      let nTx = 0, badTx = '';
      (cc.figs || []).forEach(f => (M.figure.svg(f).match(/<text [^>]*>[^<]*</g) || []).forEach(t => {
        const n = /(65|26|13)<$/.exec(t), fill = /fill="(#[0-9a-f]{6})"/.exec(t); if (!n) return;
        nTx++; if (!fill || !cols[n[1]] || !cols[n[1]][fill[1]]) badTx = t;
      }));
      ok(nTx === 9 && !badTx, '数学A ② の 図: 65・26・13 の 文字が 例の 式と 同じ色(' + nTx + ' 個 ' + badTx + ')');
      const sq = (cc.figs || []).map(f => f.items.filter(i => i.t === 'poly').map(i => [i.pts[1][0] - i.pts[0][0], i.pts[2][1] - i.pts[1][1]].join('x')).sort().join(','));
      ok(sq[0] === '26x65,65x65' && sq[1] === '13x13,13x13,26x26,26x26,65x65', '数学A ② の 図: 四角の 大きさが 数と 同じ(' + sq.join(' / ') + ')');
    }
    /* 公式の巻物は、同じ ID の カードを 開く(2026-12-20 先生の承認ずみ)。カードの ある コースでは 巻物と カードが 1対1 */
    if ((C.scrolls || []).length) {
      const si = C.scrolls.map(s => s.id).sort().join(','), ci = Object.keys(C.cards).sort().join(',');
      ok(si === ci, C.id + ': 巻物と 公式カードが 1対1(巻物 ' + si + ' / カード ' + ci + ')');
      ok(C.scrolls.every(s => Array.isArray(s.lines) && s.lines.length > 0), C.id + ': 巻物の 文も 残す(カードの ない とき・KaTeX が 読みこめない ときに 出す)');
    }
    // 発展(隠しダンジョン)だけの型を のぞいて、草原・ダンジョン・魔王の城の 全部の型に カードが ある
    const inExtra = {}, inMain = {};
    const mark = (o, e) => { const E = C.enemies[e]; if (E) E.types.concat(E.phase2 ? E.phase2.types : []).forEach(r => { o[typeof r === 'string' ? r : r.type] = 1; }); };
    Object.keys(C.dungeons).forEach(did => { const d = C.dungeons[did]; [d.boss].concat(...d.floors.map(f => f.enemies)).forEach(e => mark(d.extra ? inExtra : inMain, e)); });
    Object.keys(C.zones || {}).forEach(z => C.zones[z].enemies.forEach(e => mark(inMain, e)));
    const miss = Object.keys(inMain).filter(t => !cm[t]);
    ok(miss.length === 0, '発展以外の 全部の型に 公式カードが ある(ない型: ' + miss.join(',') + ')');
    Object.keys(cm).forEach(t => ok(!!C.types[t] && cm[t].every(id => !!C.cards[id]), '型 ' + t + ' の カードが ある'));
    console.log('  カード ' + cids.length + ' 枚 / カードの ある型 ' + Object.keys(cm).length + ' / 発展だけの型 ' + Object.keys(inExtra).filter(t => !inMain[t]).length + ' / KaTeX の 数式 ' + cardTex + ' 個(ここまでの 合計)');
  }

  section('ダンジョン生成(1200 回 × 3 階)');
  let stepSum = 0, n = 0;
  for (let s = 0; s < 1200; s++) {
    const entry = (s * 2654435761) >>> 0;
    for (let fl = 0; fl < 3; fl++) {
      const f = tryDo('ダンジョン生成 seed=' + entry, () => D.genFloor(D.floorSeed(entry, fl)));
      if (!f) continue;
      const dist = D.bfs(f.grid, f.start);
      ok(dist[f.exit.y][f.exit.x] > 0, '階段に たどり着ける seed=' + entry + ' 階=' + fl);
      ok(f.grid[f.start.y][f.start.x] === D.T.BACK && f.grid[f.exit.y][f.exit.x] === D.T.NEXT, '入口と 次の階段が ある');
      ok(f.chests.length >= 1 && f.chests.length <= 2 && f.chests.every(c => dist[c.y][c.x] > 0 && f.grid[c.y][c.x] === D.T.CHEST), '宝箱は 1〜2個で 取りに行ける');
      ok(f.grid.every((row, y) => row.every((t, x) => (y > 0 && y < f.h - 1 && x > 0 && x < f.w - 1) || t === D.T.WALL)), '外周は 壁');
      ok(dist[f.exit.y][f.exit.x] >= 6 && dist[f.exit.y][f.exit.x] <= 80, '階段までの 歩数が ほどよい(' + dist[f.exit.y][f.exit.x] + ')');
      const again = D.genFloor(D.floorSeed(entry, fl));
      ok(JSON.stringify(again.grid) === JSON.stringify(f.grid), '同じ種なら 同じ形(中にいる間は変わらない)');
      stepSum += dist[f.exit.y][f.exit.x]; n++;
    }
    const a = D.genFloor(D.floorSeed(entry, 0)), b = D.genFloor(D.floorSeed(entry + 1, 0));
    if (s < 50) ok(JSON.stringify(a.grid) !== JSON.stringify(b.grid), '入り直すと 形が変わる');
  }
  console.log('  階段までの平均 ' + (stepSum / n).toFixed(1) + ' 歩');
  section('ボス部屋と 隠し通路');
  [[true, false, false], [false, false, false], [false, true, false], [false, true, true], [true, true, false], [true, true, true]].forEach(function (v) {
    const f = D.bossRoom({ bossAlive: v[0], hasHidden: v[1], hiddenOpen: v[2] }), dist = D.bfs(f.grid, f.start), h = f.hidden;
    ok(JSON.stringify(D.bossRoom({ bossAlive: v[0], hasHidden: v[1], hiddenOpen: v[2] }).grid) === JSON.stringify(f.grid), 'ボス部屋は 毎回同じ形');
    ok([[1, 0], [-1, 0], [0, 1], [0, -1]].some(d => dist[f.boss.y + d[1]][f.boss.x + d[0]] > 0), 'ボスの となりまで 行ける');
    ok(v[0] ? f.grid[f.boss.y][f.boss.x] === D.T.BOSS : dist[f.warp.y][f.warp.x] > 0 && f.grid[f.warp.y][f.warp.x] === D.T.WARP, 'ボスがいる / 倒したあとは 帰りの魔法陣');
    if (v[1] && v[2]) ok(f.grid[h.y][h.x] === D.T.HIDDEN && dist[h.y][h.x] > 0, '条件を満たすと 隠し通路に 入れる');
    else ok(dist[h.y][h.x] < 0 && D.isSolid(f.grid[h.y][h.x]), '条件を満たすまで 隠し通路は 通れない');
  });

  section('タップ移動の道探し');
  (function () {
    /* 1つの盤面で、いろいろなマスをタップして確かめる */
    function checkBoard(label, w, h, solid, avoid, from, rng, taps) {
      const grid = []; for (let y = 0; y < h; y++) { grid.push([]); for (let x = 0; x < w; x++) grid[y].push(solid(x, y) ? D.T.WALL : D.T.FLOOR); }
      const dist = D.bfs(grid, from);
      for (let k = 0; k < taps; k++) {
        const to = { x: rng.int(-1, w), y: rng.int(-1, h) }, cx = Math.max(0, Math.min(w - 1, to.x)), cy = Math.max(0, Math.min(h - 1, to.y));
        const tag = label + ' (' + from.x + ',' + from.y + ')→(' + to.x + ',' + to.y + ')';
        [null, avoid].forEach(function (av) {
          const r = tryDo(tag, () => M.path.find(w, h, solid, from, to, av)); if (!r) return;
          let px = from.x, py = from.y, good = true, through = false;
          r.path.forEach(function (p, i) {
            if (Math.abs(p.x - px) + Math.abs(p.y - py) !== 1 || p.x < 0 || p.y < 0 || p.x >= w || p.y >= h || solid(p.x, p.y)) good = false;
            if (av && i < r.path.length - 1 && av(p.x, p.y)) through = true;
            px = p.x; py = p.y;
          });
          ok(good, tag + ': 1マスずつ進み、壁を通らない');
          ok(px === r.goal.x && py === r.goal.y && !solid(r.goal.x, r.goal.y), tag + ': 道の終わりが 行き先(通れるマス)');
          const reachable = !solid(cx, cy) && dist[cy][cx] >= 0;
          if (reachable) {
            ok(r.goal.x === cx && r.goal.y === cy, tag + ': 行けるマスには 必ずたどり着く');
            if (!av) ok(r.path.length === dist[cy][cx], tag + ': 最短の道(' + r.path.length + ' 歩、最短は ' + dist[cy][cx] + ')');
            else ok(r.path.length >= dist[cy][cx], tag + ': 最短より短くは ならない');
          } else {
            let best = 1e9;
            for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (dist[y][x] >= 0 && !(av && av(x, y) && !(x === from.x && y === from.y))) best = Math.min(best, Math.abs(x - cx) + Math.abs(y - cy));
            ok(Math.abs(r.goal.x - cx) + Math.abs(r.goal.y - cy) === best, tag + ': 行けないマスなら いちばん近い行けるマスへ');
            ok(!through, tag + ': 階段などを 通り道にしない');
          }
          ok(r.adjacent === (Math.abs(r.goal.x - cx) + Math.abs(r.goal.y - cy) === 1), tag + ': となりかどうかの判定');
        });
      }
    }
    let boards = 0;
    for (let s = 0; s < 150; s++) {
      const f = D.genFloor(D.floorSeed(s * 97 + 3, s % 3)), rng = U.makeRng(s + 77);
      const solid = (x, y) => D.isSolid(f.grid[y][x]), avoid = (x, y) => f.grid[y][x] === D.T.NEXT || f.grid[y][x] === D.T.BACK;
      checkBoard('ダンジョン#' + s, f.w, f.h, solid, avoid, f.start, rng, 25); boards++;
      // 次の階段をタップしたら、階段まで行ける
      const r = M.path.find(f.w, f.h, solid, f.start, f.exit, avoid);
      ok(r.goal.x === f.exit.x && r.goal.y === f.exit.y && r.path.length > 0, 'ダンジョン#' + s + ': 階段をタップすると 階段に着く');
      f.chests.forEach(c => { const rc = M.path.find(f.w, f.h, solid, f.start, c, avoid); ok(rc.goal.x === c.x && rc.goal.y === c.y, 'ダンジョン#' + s + ': 宝箱をタップすると 宝箱に着く'); });
    }
    [true, false].forEach(function (alive) {
      const f = D.bossRoom({ bossAlive: alive, hasHidden: true, hiddenOpen: !alive }), solid = (x, y) => D.isSolid(f.grid[y][x]);
      const avoid = (x, y) => [D.T.BACK, D.T.WARP, D.T.HIDDEN].indexOf(f.grid[y][x]) >= 0;
      checkBoard('ボス部屋', f.w, f.h, solid, avoid, f.start, U.makeRng(alive ? 1 : 2), 200); boards++;
      const r = M.path.find(f.w, f.h, solid, f.start, alive ? f.boss : f.hidden, avoid);
      if (alive) ok(r.adjacent && r.path.length > 0, 'ボスをタップすると となりまで歩く(そこで調べる)');
      else ok(r.goal.x === f.hidden.x && r.goal.y === f.hidden.y && !r.path.slice(0, -1).some(p => avoid(p.x, p.y)), '隠し通路をタップすると、魔法陣を ふまずに 通路へ着く');
    });
    Object.keys(C.maps).forEach(function (mid) {
      const m = C.maps[mid], lg = Object.assign({}, M.BASE_LEGEND, C.legend || {}, m.legend || {}), w = m.rows[0].length, h = m.rows.length;
      const cell = (x, y) => lg[m.rows[y][x]], solid = (x, y) => !!cell(x, y).solid, avoid = (x, y) => !cell(x, y).solid && !!cell(x, y).event;
      const walk = []; m.rows.forEach((r, y) => r.split('').forEach((ch, x) => { if (!lg[ch].solid) walk.push({ x: x, y: y }); }));
      const rng = U.makeRng(mid.length + 9);
      for (let k = 0; k < 12; k++) { checkBoard('マップ ' + mid, w, h, solid, avoid, rng.pick(walk), rng, 60); boards++; }
      // 町の人・看板をタップしたら となりまで歩ける
      const from = mid === C.start.map ? C.start : walk[0];
      m.rows.forEach((r, y) => r.split('').forEach((ch, x) => {
        if (lg[ch].solid && lg[ch].event && mid === C.start.map) ok(M.path.find(w, h, solid, from, { x: x, y: y }, avoid).adjacent, 'マップ ' + mid + ' の「' + ch + '」をタップすると となりまで歩く');
      }));
    });
    console.log('  盤面 ' + boards + ' 枚で 検査');
    ok(M.MOVE_MS >= 200 && M.MOVE_MS <= 400, '移動の速さ MOVE_MS(' + M.MOVE_MS + ')が ゆっくりめ(200〜400)');
  })();

  section('コースのデータ');
  /* 公式の巻物(なくてもよい)。記録のことばに 入るのは 5つまで */
  if (C.scrolls !== undefined) {
    ok(Array.isArray(C.scrolls) && C.scrolls.length >= 1 && C.scrolls.length <= 5, '公式の巻物は 1〜5 個');
    ok(new Set(C.scrolls.map(s => s.id)).size === C.scrolls.length, '公式の巻物の id が 重ならない');
    C.scrolls.forEach(s => {
      ok(typeof s.id === 'string' && s.id && typeof s.name === 'string' && s.name && Number.isInteger(s.price) && s.price > 0, '巻物 ' + s.id + ': id・name・price がある');
      ok(Array.isArray(s.lines) && s.lines.length >= 1, '巻物 ' + s.id + ': lines がある');
      (s.lines || []).forEach((l, k) => renderOk('巻物 ' + s.id + ' の ' + (k + 1) + ' 行目', l));
    });
  }
  const legendOf = m => Object.assign({}, M.BASE_LEGEND, C.legend || {}, m.legend || {});
  const tileOk = name => !!(M.art.TILES[name] || (C.tiles && C.tiles[name]));
  const entrances = {};
  Object.keys(C.maps).forEach(function (mid) {
    const m = C.maps[mid], lg = legendOf(m), w = m.rows[0].length;
    m.rows.forEach((r, y) => {
      ok(r.length === w, 'マップ ' + mid + ' の ' + y + ' 行目の長さ(' + r.length + ')が ' + w + ' と ちがう');
      r.split('').forEach(ch => ok(!!lg[ch], 'マップ ' + mid + ': 文字「' + ch + '」が legend にない'));
    });
    Object.keys(lg).forEach(ch => ok(tileOk(lg[ch].tile), 'legend「' + ch + '」の tile ' + lg[ch].tile + ' が ない'));
    // 歩いて行ける範囲
    const start = mid === C.start.map ? C.start : null;
    const from = start || (function () {
      let p = null; Object.keys(C.maps).forEach(o => { const l2 = legendOf(C.maps[o]); Object.keys(l2).forEach(ch => { const ev = l2[ch].event; if (ev && ev.type === 'map' && ev.map === mid) p = { x: ev.x, y: ev.y }; }); }); return p;
    })();
    if (!ok(!!from, 'マップ ' + mid + ' に 入る方法がある')) return;
    const cell = (x, y) => (m.rows[y] && lg[m.rows[y][x]]) || null;
    ok(cell(from.x, from.y) && !cell(from.x, from.y).solid, 'マップ ' + mid + ' の 出現位置が 歩ける場所');
    const reach = {}, queue = [[from.x, from.y]]; reach[from.x + ',' + from.y] = 1;
    while (queue.length) {
      const p = queue.shift();
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(d => {
        const x = p[0] + d[0], y = p[1] + d[1], c = cell(x, y); if (!c) return;
        if (c.solid) { if (c.event) reach['ev:' + x + ',' + y] = 1; return; }
        if (!reach[x + ',' + y]) { reach[x + ',' + y] = 1; queue.push([x, y]); }
      });
    }
    m.rows.forEach((r, y) => r.split('').forEach((ch, x) => {
      const c = lg[ch]; if (!c) return;
      if (c.event) {
        ok(reach[x + ',' + y] || reach['ev:' + x + ',' + y], 'マップ ' + mid + ' の (' + x + ',' + y + ')「' + ch + '」に たどり着ける');
        if (c.event.type === 'dungeon') { ok(!!C.dungeons[c.event.id], 'ダンジョン ' + c.event.id + ' がある'); entrances[c.event.id] = 1; }
        if (c.event.type === 'map') ok(!!C.maps[c.event.map], '行き先マップ ' + c.event.map + ' がある');
      }
      if (c.zone) ok(!!C.zones[c.zone], 'zone ' + c.zone + ' がある');
    }));
  });
  ok(C.maps[C.start.map], 'はじまりの場所のマップがある');
  Object.keys(C.zones).forEach(z => C.zones[z].enemies.forEach(e => ok(C.enemies[e] && !C.enemies[e].boss, 'zone ' + z + ' の敵 ' + e)));

  // ドット絵
  function spriteOk(label, def, map) {
    const rows = M.art.expandSprite(def);
    ok(rows.length === rows[0].length || rows[0].length === 8 && rows.length === 8, label + ': 正方形(' + rows[0].length + '×' + rows.length + ')');
    rows.forEach((r, y) => {
      ok(r.length === rows[0].length, label + ' の ' + y + ' 行目の長さが ' + r.length);
      r.split('').forEach(ch => { const c = map && map[ch] !== undefined ? map[ch] : ch; ok(c === '.' || !!M.art.PAL[c], label + ': 色「' + ch + '」が パレットにない'); });
    });
  }
  Object.keys(M.art.TILES).forEach(n => spriteOk('タイル ' + n, M.art.TILES[n]));
  M.JOBS.forEach(j => [0, 1].forEach(g => spriteOk('主人公 ' + j.id + g, { rows: M.art.heroRows(j.id, g) }, M.art.heroPal(j.id, g))));
  const looks = {}; M.JOBS.forEach(j => [0, 1].forEach(g => { looks[M.art.heroRows(j.id, g).join('') + JSON.stringify(M.art.heroPal(j.id, g))] = 1; }));
  ok(Object.keys(looks).length === 12, '主人公の見た目が 12通り');
  spriteOk('NPC', M.art.NPC, { h: 'n', s: 'S', e: 'K', k: 'n', 1: 'B', 2: 'g' });
  Object.keys(C.sprites).forEach(n => spriteOk('敵の絵 ' + n, C.sprites[n]));

  // 敵
  const names = {};
  Object.keys(C.enemies).forEach(function (id) {
    const E = C.enemies[id];
    ok(typeof E.name === 'string' && !names[E.name], '敵 ' + id + ' の名前が 重複していない'); names[E.name] = 1;
    ok(!!C.sprites[E.sprite], '敵 ' + id + ' の絵 ' + E.sprite + ' がある');
    ok(E.level >= 1 && E.types.length >= 1, '敵 ' + id + ' に level と types がある');
    E.types.concat(E.phase2 ? E.phase2.types : []).forEach(r => ok(!!C.types[typeof r === 'string' ? r : r.type], '敵 ' + id + ' の型 ' + JSON.stringify(r) + ' がある'));
    const hits = Math.ceil(R.enemyMaxHp(E) / R.playerDamage(E.level, 1, 'hero'));
    if (E.boss) { ok(hits >= 5 && hits <= 8, 'ボス ' + id + ' は 5〜8問で倒せる(' + hits + ')'); ok(typeof E.line === 'string', 'ボス ' + id + ' に セリフがある'); }
    else ok(hits >= 1 && hits <= 2, 'ザコ ' + id + ' は 1〜2問で倒せる(' + hits + ')');
    if (E.swap) spriteOk('敵 ' + id + ' の色ちがい', C.sprites[E.sprite], E.swap);
    if (E.phase2) { ok(E.phase2.name && E.phase2.types.length, '変身後の名前と型'); if (E.phase2.swap) spriteOk('変身後 ' + id, C.sprites[E.sprite], E.phase2.swap); }
  });
  ok(M.bossIds(C).length <= 12, 'ボスは 12体まで(記録のことばの都合)');

  // ダンジョンと 開放の順番
  Object.keys(C.dungeons).forEach(function (id) {
    const d = C.dungeons[id];
    ok(d.name && d.unit && d.level >= 1, 'ダンジョン ' + id + ': 名前・単元・目安レベル');
    ok(d.floors.length >= 1 && d.floors.length <= 3, 'ダンジョン ' + id + ': 1〜3階 + ボス部屋');
    ok(C.enemies[d.boss] && C.enemies[d.boss].boss, 'ダンジョン ' + id + ' の ボス');
    d.floors.forEach((f, k) => f.enemies.forEach(e => {
      ok(C.enemies[e] && !C.enemies[e].boss, 'ダンジョン ' + id + ' ' + (k + 1) + '階の敵 ' + e);
      if (C.enemies[e]) ok(C.enemies[e].level >= d.level && C.enemies[e].level <= C.enemies[d.boss].level, 'ダンジョン ' + id + ' の敵 ' + e + ' の level が 目安〜ボスの間');
    }));
    (d.need || []).concat(d.hidden ? d.hidden.need : []).forEach(f => ok(/^boss:/.test(f) && C.enemies[f.slice(5)] && C.enemies[f.slice(5)].boss, 'ダンジョン ' + id + ' の条件 ' + f));
    if (d.hidden) ok(!!C.dungeons[d.hidden.to] && d.hidden.need.length > 0, 'ダンジョン ' + id + ' の 隠し通路の行き先');
    if (d.need) ok(typeof d.needText === 'string', 'ダンジョン ' + id + ': 入れないときの説明');
  });
  const flags = {}, open = {}; let changed = true;
  const has = list => (list || []).every(f => flags[f]);
  while (changed) {
    changed = false;
    Object.keys(C.dungeons).forEach(function (id) {
      const d = C.dungeons[id];
      const can = (entrances[id] && has(d.need)) || Object.keys(C.dungeons).some(o => open[o] && C.dungeons[o].hidden && C.dungeons[o].hidden.to === id && has(C.dungeons[o].hidden.need));
      if (can && !open[id]) { open[id] = 1; flags['boss:' + d.boss] = 1; changed = true; }
    });
  }
  Object.keys(C.dungeons).forEach(id => ok(open[id], 'ダンジョン ' + id + ' に いつか 入れる(開放条件が 壊れていない)'));
  Object.keys(C.dungeons).forEach(id => { const d = C.dungeons[id]; if (d.hidden) ok(!has.call(null, []) || d.hidden.need.every(f => f !== 'boss:' + C.dungeons[d.hidden.to].boss), '隠し通路 ' + id + ' の条件が 行き先のボスに なっていない'); });

  // 称号
  ok(C.titles.level.length >= 1 && C.titles.level[0].lv === 1, 'Lv1 の称号がある');
  ok(C.titles.special.length <= 16, '特別称号は 16個まで(記録のことばの都合)');
  C.titles.special.forEach(t => {
    const c = t.cond || {};
    ok(t.id && t.name && (c.boss ? !!(C.enemies[c.boss] && C.enemies[c.boss].boss) : (c.combo > 0 || c.streak > 0)), '特別称号 ' + t.id + ' の条件');
  });

  section('強さのバランス');
  Object.keys(C.dungeons).forEach(function (id) {
    const d = C.dungeons[id], A = d.level, E = { level: A, atk: 1 };
    const at = Math.ceil(R.maxHp(A, 'hero') / R.enemyDamage(E, A));
    ok(at >= 3 && at <= 4, id + ': 目安レベルちょうどで 不正解 3〜4回(' + at + ')');
    if (A > 5) { const low = Math.ceil(R.maxHp(A - 5, 'hero') / R.enemyDamage(E, A - 5)); ok(low >= 1 && low <= 2, id + ': 5レベル低いと 不正解 1〜2回(' + low + ')'); }
    const B = C.enemies[d.boss], bl = B.level - 5;
    if (bl >= 1) {
      // 5レベル低い状態で ボスに全問正解しても、怒りの波動(3ターンごと)で 力つきる
      let hp = R.maxHp(bl, 'hero'), ehp = R.enemyMaxHp(B), turn = 0, combo = 0;
      while (ehp > 0 && hp > 0) { turn++; combo++; ehp -= R.playerDamage(bl, combo, 'hero'); if (ehp > 0 && turn % 3 === 0) hp -= Math.max(1, Math.round(R.enemyDamage(B, bl) * 0.5)); }
      const wrongOk = Math.ceil(hp / R.enemyDamage(B, bl));
      ok(hp <= 0 || wrongOk <= 1, id + ' のボス: 5レベル低いと まず勝てない(全問正解でも のこりHP ' + hp + ')');
    }
  });
  Object.keys(C.zones).forEach(z => C.zones[z].enemies.forEach(e => {
    const w = Math.ceil(R.maxHp(1, 'hero') / R.enemyDamage(C.enemies[e], 1));
    ok(w >= 5, '草原の ' + e + ': Lv1 でも 不正解 5回まで 耐えられる(' + w + ')');
    ok(R.enemyMaxHp(C.enemies[e]) <= R.playerDamage(1, 1, 'hero'), '草原の ' + e + ': Lv1 の 1問正解で 倒せる');
  }));
  section('修行(入口の「修行する」で 戦う 敵)');
  Object.keys(C.dungeons).filter(id => !C.dungeons[id].extra).forEach(function (id) {
    const d = C.dungeons[id], tf = M.trainFoes(C, id), all = [].concat(...tf);
    ok(tf.length > 0 && tf.length <= d.floors.length, id + ': 修行で 戦う ザコが いる(' + tf.length + ' 階ぶん)');
    ok(all.every(e => C.enemies[e] && !C.enemies[e].boss && d.floors.some(f => f.enemies.indexOf(e) >= 0)), id + ': 修行の 敵は その ダンジョンの 階の ザコだけ(ボスは 出ない)');
    ok(all.every(e => R.xpOf(C.enemies[e]) === Math.round((4 + 3 * C.enemies[e].level) * (C.enemies[e].hp || 1) * M.FOE_REWARD)), id + ': 修行の 経験値は ダンジョンの ザコと 同じ(×' + M.FOE_REWARD + ')');
  });

  section('出会う敵の数と レベル');
  /* 「階段まで まっすぐ進み、草原では 戦わない」でも、各ボスの 目安レベル(ボスの level)に 届くこと。
     順番は 入る条件(need)の ない ダンジョンを 目安レベルの 低い順 → need の ある ダンジョン(魔王の城)。発展(extra)は のぞく。経験値の 職業の 上乗せは 入れない */
  (function () {
    const ds = Object.keys(C.dungeons).filter(id => !C.dungeons[id].extra);
    const order = ds.filter(id => !C.dungeons[id].need).sort((a, b) => C.dungeons[a].level - C.dungeons[b].level).concat(ds.filter(id => C.dungeons[id].need));
    const lvOf = xp => { let lv = 1; while (xp >= R.needXp(lv)) { xp -= R.needXp(lv); lv++; } return lv; };
    let xp = 0; const line = [];
    order.forEach(function (id) {
      const d = C.dungeons[id], B = C.enemies[d.boss];
      d.floors.forEach(f => { xp += STRAIGHT * f.enemies.reduce((a, e) => a + R.xpOf(C.enemies[e]), 0) / f.enemies.length; });
      const lv = lvOf(xp);
      ok(lv >= B.level, id + ': 階段まで まっすぐでも ボスの 目安 Lv' + B.level + ' に 届く(Lv' + lv + ')');
      line.push(id + ' Lv' + lv + '/' + B.level);
      xp += R.xpOf(B);
    });
    console.log('  まっすぐ 進んだときの ボス前の レベル / ボスの 目安: ' + line.join('、'));
  })();
  let total = 0; for (let lv = 1; lv < 20; lv++) total += R.needXp(lv);
  console.log('  Lv20 までの経験値 ' + total + '(Lv10 のザコ約 ' + Math.round(total / R.xpOf({ level: 10, hp: 1.2 })) + ' 体ぶん)');
  ok(R.levelCap(C, {}) === C.levelCap.base && R.levelCap(C, { [C.levelCap.extendFlag]: 1 }) === C.levelCap.extended, 'レベル上限の 切りかえ');

  section('記録のことば');
  ok(Array.from(M.password.alphabet).length === 64 && new Set(Array.from(M.password.alphabet)).size === 64, '文字は 64種類');
  for (let i = 0; i < 300; i++) {
    const r = U.makeRng(i + 5), st = M.newState({ name: r.pick(['ソラ', 'あいうえおか', 'ヴァーミリ', 'ー', 'つむぎ']), gender: r.int(0, 1), job: r.pick(M.JOBS).id });
    st.lv = r.int(1, 40); st.xp = r.int(0, 900); st.gold = r.int(0, 16383); st.items.herb = r.int(0, 63); st.items.bell = r.int(0, 15);
    M.bossIds(C).forEach(b => { if (r.chance(0.5)) st.flags['boss:' + b] = 1; });
    st.titles = C.titles.special.filter(() => r.chance(0.5)).map(t => t.id); st.title = st.titles[0] || null;
    st.days.streak = r.int(0, 7); st.stats.maxCombo = r.int(0, 127);
    /* 版 2: 公式の巻物・服の色・ひらめきの書・まもりの札(半分の回だけ 持たせる) */
    const extra = i % 2 === 1;
    if (extra) { (C.scrolls || []).forEach(s => { if (r.chance(0.5)) st.scrolls[s.id] = 1; }); st.color = r.int(0, 7); st.items.book = r.int(0, 3); st.items.charm = r.int(0, 3); }
    const hasEx = Object.keys(st.scrolls).length > 0 || st.color > 0 || st.items.book > 0 || st.items.charm > 0;
    const pw = M.password.encode(C, st), o = M.password.decode(C, pw);
    ok(pw.length === (hasEx ? 29 : 27), '記録のことばは 27文字(巻物などを 持つときは 29文字)');
    ok(o && JSON.stringify(o.scrolls) === JSON.stringify((C.scrolls || []).filter(s => st.scrolls[s.id]).map(s => s.id)) && o.color === st.color && o.book === st.items.book && o.charm === st.items.charm, '記録のことばで 巻物・服の色・道具も 元にもどる #' + i);
    ok(o && o.name === st.name && o.gender === st.gender && o.job === st.job && o.lv === st.lv && o.xp === st.xp && o.gold === st.gold && o.herb === st.items.herb && o.bell === st.items.bell &&
      JSON.stringify(o.titles) === JSON.stringify(st.titles) && o.title === st.title && o.streak === st.days.streak && o.maxCombo === st.stats.maxCombo &&
      JSON.stringify(o.bosses) === JSON.stringify(M.bossIds(C).filter(b => st.flags['boss:' + b])), '記録のことばで 元にもどる #' + i);
    const ch = Array.from(pw), k = r.int(0, pw.length - 1); ch[k] = M.password.alphabet[(M.password.alphabet.indexOf(ch[k]) + 1 + r.int(0, 62)) % 64];
    if (i < 100) ok(M.password.decode(C, ch.join('')) === null || i < 0, '1文字 ちがうと 受けつけない #' + i);
  }
});

/* ============================================================
 * 5. 育成ゲーム(pet.js): 成長の段階・1日5問までの成長・放置しても死なない/退化しない・進化の分かれ道・
 *    見た目の組み合わせ・問題の出し方・記録のことば・セーブが消えない
 * ============================================================ */
const P = require('../pet.js');
(function petTests() {
  const DAY0 = new Date(2026, 10, 16, 8), day = k => new Date(DAY0.getTime() + k * 86400000);
  const strip = s => s.replace(/(pc|lg|au)\d+/g, '$1').replace(/\d+ic/g, 'ic');
  const svgOk = function (svg) {
    if (typeof svg !== 'string' || svg.indexOf('<svg') !== 0) return 'SVG が 作れない';
    if (/NaN|undefined|Infinity|null|\[object/.test(svg)) return 'NaN / undefined が まじっている';
    const stack = [], re = /<(\/?)([a-zA-Z]+)[^>]*?(\/?)>/g; let m;
    while ((m = re.exec(svg))) { if (m[3] === '/') continue; if (m[1]) { if (stack.pop() !== m[2]) return 'タグの対応が おかしい'; } else stack.push(m[2]); }
    return stack.length ? 'タグが 閉じていない' : null;
  };
  const mainCourses = Object.keys(M.courses).filter(id => P.units(M.courses[id]).length === 4);
  const feed = (S, units, k, unit, n) => { let ev = null; for (let i = 0; i < (n || P.MEAL); i++) ev = P.record(S, units, { mode: 'meal', type: 't', unit: unit || units[0].id }, true, null, day(k)); return ev; };
  const fresh = function (kind) { const S = P.newState('x'); P.adopt(S, kind || 'mystic', [0, 1, 2, 3, 4], 'もこ', day(0)); return S; };
  const U4 = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];

  section('育成ゲーム: 見た目の組み合わせ・絵');
  ok(P.KINDS.length === 3, 'キャラクターは 3種類');
  P.KINDS.forEach(function (K) {
    ok(P.lookCount(K.id) >= 300, K.name + ': 見た目の組み合わせが 数百通り(' + P.lookCount(K.id) + ')');
    ok(K.stages.length === 5 && new Set(K.stages).size === 5, K.name + ': 段階の名前が 5つ');
    K.parts.forEach(pt => ok(pt.opts.length >= 3 && pt.opts.length <= 6 && new Set(pt.opts).size === pt.opts.length, K.name + ' の部品「' + pt.label + '」は 3〜6 通り'));
    const base = K.parts.map((pt, i) => (i + 1) % pt.opts.length), mk = (look, st, br) => { const p = P.newPet(K.id, look, 'てすと'); p.gp = [0, 5, 15, 35, 35][st - 1]; p.branch = st >= 4 ? br : null; p.legend = st >= 5; return p; };
    // 部品を 1つずつ 変えると、絵が 変わる(育った姿で)。どの段階・気分でも 絵が くずれない
    K.parts.forEach(function (pt, pi) {
      const seen = new Set();
      pt.opts.forEach(function (_, oi) {
        const look = base.slice(); look[pi] = oi;
        for (let st = 1; st <= 5; st++) ['fine', 'happy', 'eat', 'hungry', 'lonely', 'sleep'].forEach(function (md, mi) { const e = svgOk(P.art.pet(mk(look, st, (oi + mi) % 4), { mood: md })); ok(!e, K.name + ' ' + pt.label + oi + ' 段階' + st + ' ' + md + ': ' + e); });
        seen.add(strip(P.art.pet(mk(look, 3, 0), {})));
      });
      ok(seen.size === pt.opts.length, K.name + ' の「' + pt.label + '」を 変えると 見た目が 変わる(' + seen.size + '/' + pt.opts.length + ')');
    });
    const stg = [1, 2, 3, 4, 5].map(st => strip(P.art.pet(mk(base, st, 1), {})));
    ok(new Set(stg).size === 5, K.name + ': 5つの段階で 姿が ちがう');
    const brs = [0, 1, 2, 3].map(b => strip(P.art.pet(mk(base, 4, b), {})));
    ok(new Set(brs).size === 4, K.name + ': 分かれ道の 4通りで 姿が ちがう');
    ok(new Set([0, 1, 2, 3].map(b => strip(P.art.pet(mk(base, 5, b), {})))).size === 4 && brs.indexOf(strip(P.art.pet(mk(base, 5, 0), {}))) < 0, K.name + ': 伝説の姿は 別の絵');
    P.ITEMS.filter(it => it.cat === 'acc').forEach(function (it) {
      [2, 4].forEach(function (st) { const p = mk(base, st, 2), plain = strip(P.art.pet(p, {})); p.acc[it.slot] = it.id; const s = P.art.pet(p, {}); ok(!svgOk(s) && strip(s) !== plain, K.name + ' 段階' + st + ' に 小物 ' + it.id + ' を つけられる'); ok(strip(P.art.pet(p, { acc: false })) === plain, '小物なしの 絵に もどせる'); });
    });
    ok(P.zukanKeys().filter(k => k.indexOf(K.id + ':') === 0).length === 5, K.name + ': ずかんは 分かれ道 4 + 伝説 1');
  });
  ok(P.zukanKeys().length === 15 && new Set(P.zukanKeys()).size === 15, 'ずかんは 15 種類');
  ok(P.ITEMS.length <= 48 && new Set(P.ITEMS.map(i => i.id)).size === P.ITEMS.length, '品物の ID が 重ならない・48個まで(記録のことばの都合)');
  ok(P.TITLES.length <= 16 && new Set(P.TITLES.map(t => t.id)).size === P.TITLES.length, '称号の ID が 重ならない・16個まで');
  P.ITEMS.forEach(function (it) {
    ok(!svgOk(P.art.itemIcon(it.id)), '品物 ' + it.id + ' の絵');
    ok(it.limited ? P.STREAK_REWARDS.some(r => r.item === it.id && r.days === it.limited) : it.season ? (P.KYUKA.items[it.season] || []).indexOf(it.id) >= 0 && it.price === undefined : (it.price === 0 || (it.price >= 20 && it.price <= 300)), '品物 ' + it.id + ' の 値段(20〜300)か 限定品(れんぞく・休み課題)の設定');
    if (it.cat === 'acc') ok(P.SLOTS.indexOf(it.slot) >= 0 && typeof P.art.ACC[it.id] === 'function', '小物 ' + it.id + ' の つける場所と絵');
    if (it.cat === 'furn') ok(typeof P.art.FURN[it.id] === 'function' && it.w > 0 && it.h > 0 && (it.on === 'wall' || it.on === 'floor'), '家具 ' + it.id + ' の 大きさと絵');
  });
  ['acc', 'furn', 'wall', 'floor'].forEach(c => ok(P.ITEMS.filter(i => i.cat === c && !i.limited && !i.season).length >= 4, '品物の種類 ' + c + ' が 4つ以上'));
  P.STREAK_REWARDS.forEach(r => ok(P.itemOf(r.item) && P.itemOf(r.item).limited === r.days, r.days + '日の ごほうびの 限定品'));
  (function () {
    const S = fresh(); P.ITEMS.forEach(it => { S.owned[it.id] = 1; });
    P.ITEMS.filter(it => it.cat === 'furn').forEach((it, i) => { const pl = P.place(S, it.id, i * 53 % 400 - 40, i * 71 % 300 - 20); ok(pl.x - it.w / 2 >= 0 && pl.x + it.w / 2 <= P.ROOM.w && pl.y <= P.ROOM.h && pl.y - it.h >= 0 && (it.on === 'wall' ? pl.y <= P.ROOM.floorY : pl.y >= P.ROOM.floorY), '家具 ' + it.id + ' は 部屋の中(' + it.on + ')に おさまる'); });
    P.ITEMS.filter(it => it.cat === 'wall').forEach(function (w, i) { ok(P.setRoom(S, w.id), '壁紙 ' + w.id + ' に かえられる'); P.setRoom(S, ['y_wood', 'y_check', 'y_shiba', 'y_tile'][i % 4]); [3, 12, 17, 22].forEach(h => { const e = svgOk(P.art.room(S, { hour: h, sel: 'f_bed' })); ok(!e, '部屋の絵(' + w.id + ' ' + h + '時): ' + e); }); });
    const n0 = S.room.placed.length; P.place(S, 'f_bed', 100, 200); ok(S.room.placed.length === n0, '同じ家具を 置き直しても 増えない(動くだけ)'); P.unplace(S, 'f_bed'); ok(S.room.placed.length === n0 - 1, '家具を しまえる');
  })();

  section('育成ゲーム: 成長の段階・1日5問までの成長');
  P.KINDS.forEach(function (K) {
    const S = fresh(K.id), pet = S.pets[0], seen = [P.stageOf(pet)];
    for (let k = 0; k < 7; k++) { const ev = feed(S, U4, k); seen.push(P.stageOf(pet)); ok(ev.mealDone && S.today.done && pet.gp === (k + 1) * P.MEAL, K.name + ': ' + (k + 1) + '日目の ごはんで 成長 ' + (k + 1) * P.MEAL); }
    ok(seen.join() === '1,2,2,3,3,3,3,4', K.name + ': 段階は 1日目で 2、3日ぶんで 3、7日ぶんで 4(' + seen.join() + ')');
    ok(P.stageName(pet) === K.stages[3] && S.days.total === 7 && S.days.streak === 7 && S.days.stamps.length === 7, K.name + ': 7日で ' + K.stages[3] + '・スタンプ 7');
  });
  (function () {
    const S = fresh(), pet = S.pets[0];
    for (let i = 0; i < 4; i++) { const ev = P.record(S, U4, { mode: 'meal', type: 't', unit: 'a' }, true, null, day(0)); ok(ev.grew && !ev.mealDone && pet.gp === i + 1 && S.today.fed === i + 1, (i + 1) + '問目: 成長ゲージが 1 進む'); }
    const e5 = P.record(S, U4, { mode: 'meal', type: 't', unit: 'a' }, true, null, day(0));
    ok(e5.grew && e5.mealDone && S.today.done && S.days.stamps.length === 1 && S.days.streak === 1, '5問目で「今日のごはん」完了・スタンプ');
    const coins = S.coins;
    for (let i = 0; i < 30; i++) { const ev = P.record(S, U4, { mode: i % 2 ? 'meal' : 'snack', type: 't', unit: 'a' }, true, null, day(0)); ok(!ev.grew && pet.gp === P.MEAL, '6問目から: 成長しない'); ok(ev.coins >= P.COIN.base, '6問目から: コインは もらえる'); }
    ok(S.coins > coins && S.days.stamps.length === 1 && S.days.total === 1, 'おやつ: コインだけ 増える(スタンプ・日数は 1日 1回)');
    const S2 = fresh(); let c2 = 0;
    for (let i = 0; i < 3; i++) { const g = S2.pets[0].gp, ev = P.record(S2, U4, { mode: 'meal', type: 't', unit: 'a' }, false, 'tag', day(0)); ok(!ev.grew && ev.coins === 0 && S2.pets[0].gp === g && S2.coins === c2, 'まちがい: 何も へらない・増えない'); c2 = S2.coins; }
    ok(S2.stats.wrong === 3 && S2.stats.mistakes.tag === 3 && S2.review.length === 3 && S2.today.fed === 0, 'まちがいは 記録だけ される(型・まちがい方)');
    feed(S2, U4, 0, 'a', 2); const g2 = S2.pets[0].gp; P.touch(S2, day(1)); ok(S2.today.fed === 0 && !S2.today.done && S2.pets[0].gp === g2, '日付が かわると 今日のごはんは 0 から(成長は そのまま)');
    feed(S2, U4, 1); ok(S2.pets[0].gp === g2 + P.MEAL, 'つぎの日は また 5問ぶん 成長できる');
    const S3 = fresh(); let cb = []; for (let i = 0; i < 6; i++) cb.push(P.record(S3, U4, { mode: 'snack', type: 't', unit: 'a' }, true, null, day(0)).coins);
    ok(cb.join() === [2, 2, 3, 3, 4, 4].map(x => x + P.COIN.base - 2).join(), '連続正解で コインが 少し増える(' + cb.join() + ')');
  })();

  section('育成ゲーム: 放置しても 死なない・退化しない');
  [1, 2, 3, 10, 100, 1000].forEach(function (gap) {
    const S = fresh('animal'); for (let k = 0; k < 4; k++) feed(S, U4, k);
    const pet = S.pets[0], gp = pet.gp, st = P.stageOf(pet), coins = S.coins, total = S.days.total, best = S.days.best;
    const r = P.touch(S, day(3 + gap));
    ok(S.pets.length === 1 && pet.gp === gp && P.stageOf(pet) === st && S.coins === coins && S.days.total === total && S.days.best === best, gap + '日 放置: なかま・成長・段階・コイン・合計日数は そのまま');
    // 1日だけ 休んだ おやすみの日は「おなかがすいた」(2026-12-19 先生の指示)。2日 以上は「さみしそう」
    ok(r.away === gap && P.mood(S, day(3 + gap)) === (gap >= 3 ? 'lonely' : 'hungry'), gap + '日 放置: 気分は ' + (gap >= 3 ? 'さみしそう' : gap === 2 ? 'おなかがすいた(おやすみの日)' : 'おなかがすいた'));
    // 1日だけ 休んだとき(gap = 2)は おやすみで 連続が つづく(1週間に 1回まで。2026-12-19 先生の承認)
    ok(S.days.streak === (gap >= 3 ? 0 : 4), gap + '日 放置: 連続日数は ' + (gap >= 3 ? 'とぎれる' : gap === 2 ? 'おやすみで つづく' : 'つづく'));
    feed(S, U4, 3 + gap);
    ok(P.mood(S, day(3 + gap)) === 'fine' && pet.gp === gp + P.MEAL && S.days.total === total + 1 && S.days.streak === (gap >= 3 ? 1 : 5) && S.days.best >= best, gap + '日 放置のあと ごはん: すぐ 元気・成長は つづきから');
  });
  (function () {
    const S = fresh(); feed(S, U4, 5); const gp = S.pets[0].gp;
    tryDo('時計を もどしても 止まらない', () => { P.touch(S, day(-30)); feed(S, U4, -30); P.touch(S, day(5)); });
    ok(S.pets[0].gp >= gp && S.pets.length === 1, '時計を もどしても 成長は へらない');
    ok(P.mood(P.newState('x'), day(0)) === 'fine', 'なかまが いないときも 気分の計算で 止まらない');
    // でたらめな操作を くり返しても、成長・段階・なかま・合計日数は へらない。1日の成長は 5問まで
    for (let t = 0; t < 120; t++) {
      const r = U.makeRng(900 + t); let S2 = fresh(r.pick(['mystic', 'animal', 'human'])), k = 0, gained = 0, today = 0;
      for (let i = 0; i < 160; i++) {
        const before = S2.pets.map(p => [p.gp, P.stageOf(p)]), n = S2.pets.length, tot = S2.days.total, best = S2.days.best, op = r.int(0, 11);
        if (op === 0) {
          const j = r.pick([1, 1, 1, 2, 3, 9, 40]), fedY = S2.days.last === P.dayKey(day(k + j - 1)); k += j; today = k; gained = 0; P.touch(S2, day(k));
          if (!ok(!fedY || S2.today.bonus === 0, 'でたらめな操作 #' + t + ': きのう ごはんを あげた日は おかわり なし')) break;
        }
        else if (op <= 6) { const g0 = S2.pets[S2.cur].gp; P.record(S2, U4, { mode: r.pick(['meal', 'meal', 'okawari', 'okawari', 'snack', 'legend']), type: 'ty' + r.int(0, 5), unit: r.pick(U4).id }, r.chance(0.75), 'tg', day(k)); gained += S2.pets[S2.cur].gp - g0; }
        else if (op === 7) P.buy(S2, r.pick(P.ITEMS).id);
        else if (op === 8) { P.wear(S2, S2.cur, r.pick(P.ITEMS).id); P.place(S2, r.pick(P.ITEMS).id, r.int(-50, 400), r.int(-50, 400)); P.setRoom(S2, r.pick(P.ITEMS).id); }
        else if (op === 9) { P.adopt(S2, r.pick(P.adoptInfo(S2).kinds), [r.int(0, 5), r.int(0, 5), r.int(0, 5), r.int(0, 5), r.int(0, 5)], 'にごう', day(k)); if (S2.pets.length > n) { before.push([0, 1]); } S2.cur = r.int(0, S2.pets.length - 1); gained = Math.min(gained, P.MEAL); }
        else if (op === 10) P.restyle(S2.pets[S2.cur], [r.int(0, 9), r.int(0, 9), r.int(0, 9), r.int(0, 9), r.int(0, 9)], 'かえた');
        else S2 = P.restore(JSON.stringify(S2), 'x');
        if (!ok(S2 && S2.pets.length >= n && S2.pets.length <= P.MAX_PETS && S2.days.total >= tot && S2.days.best >= best && S2.coins >= 0 && before.every((b, j) => S2.pets[j].gp >= b[0] && P.stageOf(S2.pets[j]) >= b[1]), 'でたらめな操作 #' + t + ': 何も へらない(操作 ' + op + ')')) break;
        // 1日の成長は ごはん 5問 + おかわり(きのう ごはんが なかった日だけ 5問)まで
        if (!ok(gained <= P.MEAL + S2.today.bonus && S2.today.fed <= P.MEAL && S2.today.bonus <= P.MEAL && S2.today.bfed <= S2.today.bonus, 'でたらめな操作 #' + t + ': 1日の成長は 5問(おかわりの日は 10問)まで(' + gained + ')')) break;
      }
    }
  })();

  section('育成ゲーム: おかわり・おやすみ・あそびかた(2026-12-19 先生の承認)');
  (function () {
    const rec = (S, mode, k) => P.record(S, U4, { mode: mode, type: 't', unit: 'a' }, true, null, day(k));
    // おかわり: きのう ごはんが なかった日だけ、ごはんのあとに 5問 もっと 育つ(1日 10問ぶんまで)
    const S = fresh(), pet = S.pets[0];
    P.touch(S, day(0)); ok(S.today.bonus === 0, '生まれた日は おかわり なし');
    feed(S, U4, 0); P.touch(S, day(1)); ok(S.today.bonus === 0, 'きのう ごはんを あげた日は おかわり なし');
    feed(S, U4, 1);
    const r3 = P.touch(S, day(3)); ok(S.today.bonus === P.MEAL && r3.bonus, 'きのう ごはんが なかった日は おかわり ' + P.MEAL + '問');
    const g0 = pet.gp, e0 = rec(S, 'okawari', 3); ok(!e0.grew && pet.gp === g0 && S.today.bfed === 0, 'ごはんの 前の おかわりは 成長しない(おやつと 同じ)');
    feed(S, U4, 3); ok(pet.gp === g0 + P.MEAL && S.today.done, 'おかわりの日も まず ごはん 5問');
    const st0 = S.days.stamps.length, sk0 = S.days.streak, tot0 = S.days.total; let last = null;
    for (let i = 0; i < P.MEAL; i++) { last = rec(S, 'okawari', 3); ok(last.grew && S.today.bfed === i + 1, 'おかわり ' + (i + 1) + '問目: 成長ゲージが 1 進む'); }
    ok(last.okawariDone && pet.gp === g0 + 2 * P.MEAL, 'おかわり 5問で 完了(きのうの ぶんも 育つ)');
    for (let i = 0; i < 12; i++) { const ev = rec(S, ['okawari', 'meal', 'snack'][i % 3], 3); ok(!ev.grew && ev.coins >= P.COIN.base, 'おかわりのあと: 成長しない・コインは もらえる'); }
    ok(pet.gp === g0 + 2 * P.MEAL && S.days.stamps.length === st0 && S.days.streak === sk0 && S.days.total === tot0, '1日 10問ぶんまで。おかわりで スタンプ・連続・合計は 増えない');
    P.touch(S, day(4)); ok(S.today.bonus === 0 && S.today.bfed === 0, 'おかわりの つぎの日は(きのう ごはんが あれば)おかわり なし');
    const N = fresh(); const rn = P.touch(N, day(1)); ok(N.today.bonus === P.MEAL && rn.bonus, '生まれた つぎの日に まだ ごはんが なければ おかわり あり');
    // 進化までの ことば(日数で 言う)
    const L = fresh(), lp = L.pets[0]; P.touch(L, day(0));
    ok(P.growLabel(L, lp) === 'つぎの姿まで あと 5問(きょう しんか!)', '成長ゲージ: きょう 進化できるとき(' + P.growLabel(L, lp) + ')');
    feed(L, U4, 0); ok(P.growLabel(L, lp) === 'つぎの姿まで あと 2日(ごはん 10問)', '成長ゲージ: ごはんの あと(' + P.growLabel(L, lp) + ')');
    P.touch(L, day(1)); ok(P.growLabel(L, lp) === 'つぎの姿まで あと 2日(ごはん 10問)', '成長ゲージ: つぎの日(今日も 数える)(' + P.growLabel(L, lp) + ')');
    P.touch(L, day(3)); ok(L.today.bonus === P.MEAL && P.growLabel(L, lp) === 'つぎの姿まで あと 10問(きょう しんか!)', '成長ゲージ: おかわりの日は 10問ぶん 数える(' + P.growLabel(L, lp) + ')');
    lp.gp = P.GROW[3]; ok(P.growLabel(L, lp) === P.gauge(lp).label, '成長ゲージ: おとなは 今までどおり(伝説まで)');

    // おやすみ: 1日 休んでも 連続は つづく(1週間に 1回まで)。休んだ日は 数えない
    const A = fresh(); for (let k = 0; k < 4; k++) feed(A, U4, k);
    const ra = P.touch(A, day(5)); ok(ra.rest && A.days.streak === 4, 'おやすみ: 1日 休んだ つぎの日も 連続 4日の まま');
    ok(P.mood(A, day(5)) === 'hungry', 'おやすみの日の 気分は「おなかがすいた」(さみしそう ではない)');
    const ea = feed(A, U4, 5); ok(ea.rest && A.days.streak === 5 && A.days.rest === P.dayKey(day(4)) && A.days.total === 5 && A.days.stamps.indexOf(P.dayKey(day(4))) < 0, 'おやすみ: ごはんで 連続 5日(休んだ日は 数えない・スタンプも 押さない)');
    for (let k = 6; k < 8; k++) feed(A, U4, k);
    const rb = P.touch(A, day(9)); ok(!rb.rest && A.days.streak === 0, 'おやすみ: 1週間の うちに 2回目は とぎれる');
    ok(P.mood(A, day(9)) === 'lonely', 'おやすみ: 2回目で とぎれた日の 気分は「さみしそう」');
    feed(A, U4, 9); ok(A.days.streak === 1 && A.days.rest === P.dayKey(day(4)), 'おやすみ: とぎれたら 1日目から');
    const B = fresh(); for (let k = 0; k < 4; k++) feed(B, U4, k); feed(B, U4, 5); for (let k = 6; k < 11; k++) feed(B, U4, k);
    const rc = P.touch(B, day(12)); feed(B, U4, 12); ok(rc.rest && B.days.streak === 11 && B.days.rest === P.dayKey(day(11)), 'おやすみ: 前の おやすみから 7日 たてば また つづく(連続 ' + B.days.streak + ')');
    const C = fresh(); for (let k = 0; k < 4; k++) feed(C, U4, k);
    const rd = P.touch(C, day(6)); ok(!rd.rest && C.days.streak === 0, 'おやすみ: 2日 休むと とぎれる');
    const D = fresh(); const rf = P.touch(D, day(2)); feed(D, U4, 2); ok(!rf.rest && D.days.streak === 1 && D.days.rest === null, 'おやすみ: まだ 連続が ないときは 関係ない');

    // セーブ: 新しい項目は 読み直しても 同じ。おかしな値は 直す。古い記録には 初期値を 補う
    const R = fresh(); P.touch(R, day(2)); R.today.bfed = 3; R.days.rest = P.dayKey(day(-5));
    const R2 = P.restore(JSON.stringify(R), 'x'); ok(R2.today.bonus === P.MEAL && R2.today.bfed === 3 && R2.days.rest === P.dayKey(day(-5)), '保存 → 読み直し: おかわり・おやすみの 記録は そのまま');
    [[{ bonus: 99, bfed: 99 }, P.MEAL, P.MEAL], [{ bonus: 3, bfed: 9 }, 3, 3], [{ bonus: -1, bfed: -1 }, 0, 0], [{ bonus: 'x', bfed: null }, 0, 0]].forEach(function (c) {
      const j = JSON.parse(JSON.stringify(R)); Object.assign(j.today, c[0]); const X = P.restore(JSON.stringify(j), 'x');
      ok(X.today.bonus === c[1] && X.today.bfed === c[2], 'おかしな おかわりの 値を 直す(' + JSON.stringify(c[0]) + ' → ' + X.today.bonus + '/' + X.today.bfed + ')');
    });
    ['abc', 5, null, {}].forEach(function (v) { const j = JSON.parse(JSON.stringify(R)); j.days.rest = v; ok(P.restore(JSON.stringify(j), 'x').days.rest === null, 'おかしな おやすみの 日付を 直す(' + JSON.stringify(v) + ')'); });
    const old = JSON.parse(JSON.stringify(R)); delete old.today.bonus; delete old.today.bfed; delete old.days.rest;
    const O = P.restore(JSON.stringify(old), 'x'); ok(O && O.today.bonus === 0 && O.today.bfed === 0 && O.days.rest === null, '古い記録(おかわり・おやすみの 項目が ない)にも 初期値を 補う');
    const kp = Object.keys(P.newToday('2026-1-1')).sort().join(); ok(kp === Object.keys(O.today).sort().join(), '今日の記録の 項目が そろっている(' + kp + ')');
    const CP = M.courses[mainCourses[0]], pw = P.password.encode(CP, A), back = P.password.decode(CP, pw, day(9));
    ok(back && back.today.bonus === 0 && back.today.bfed === 0 && back.days.rest === null && back.days.streak === A.days.streak, '記録のことば: おかわり・おやすみは 入れない(初期値で 読める)');

    // あそびかたの 文面(先生の承認どおり)
    ok(P.HOWTO.top.length === 3 && P.HOWTO.top[0] === 'まずは「ごはん」5問 → ペットが 育つ。' && P.HOWTO.top[2] === 'こまったら 💡ヒント と 📖公式。', 'あそびかた: いちばん上の 3行の まとめ');
    ok(P.HOWTO.items.length === 10 && P.HOWTO.items.map(x => x[0].split(' ')[0].replace(/\uFE0F/g, '')).join('') === '🍚🌱🍪🍽🔥🛍📖💡💤📱', 'あそびかた: 10項目が 承認の 順番');
    ok(P.HOWTO.items[8][1] === 'いなくならないし、もとの姿に もどらない。2日 以上 休むと、れんぞく日数だけ 0 に もどる。', 'あそびかた: 💤 放っておいても の 文面');
    ['welcome', 'news', 'meal', 'snack', 'evo', 'okawari', 'rest', 'mealDone', 'mealDoneOk', 'roomDone', 'roomOk', 'snackNote'].forEach(k => ok(P.TIPS[k] && !/[□]/.test(typeof P.TIPS[k] === 'function' ? P.TIPS[k](3) : P.TIPS[k]), 'はじめての案内・おしまいの表示: ' + k));
  })();

  section('育成ゲーム: 進化の分かれ道・伝説・なかま・ごほうび');
  P.KINDS.forEach(function (K) {
    [0, 1, 2, 3].forEach(function (b) {
      const S = fresh(K.id), pet = S.pets[0]; let ev = null;
      for (let k = 0; k < 7; k++) { for (let i = 0; i < P.MEAL; i++) ev = P.record(S, U4, { mode: 'meal', type: 't', unit: U4[i < 3 ? b : (b + 1 + i + k) % 4].id }, true, null, day(k)); if (k < 6) ok(pet.branch === null, K.name + ': おとなに なるまでは 分かれ道は 決まらない'); }
      ok(P.stageOf(pet) === 4 && pet.branch === b && ev.branch === b && ev.stageFrom === 3 && ev.stageTo === 4, K.name + ': 単元 ' + (b + 1) + ' を いちばん解くと 分かれ道 ' + b);
      ok(!!S.zukan[K.id + ':' + b] && ev.zukan.indexOf(K.id + ':' + b) >= 0 && Object.keys(S.zukan).length === 1, K.name + ': ずかんに 登録(' + P.formName(K.id, b, false) + ')');
      for (let i = 0; i < 40; i++) P.record(S, U4, { mode: 'snack', type: 't', unit: U4[(b + 1) % 4].id }, true, null, day(6));
      ok(pet.branch === b, K.name + ': 一度 決まった姿は あとから 変わらない');
      for (let i = 0; i < P.LEGEND_NEED - 1; i++) ev = P.record(S, U4, { mode: 'legend', type: 'hx', unit: null }, true, null, day(6));
      ok(!pet.legend && pet.lg === P.LEGEND_NEED - 1 && P.gauge(pet).now === P.LEGEND_NEED - 1, K.name + ': 発展問題 ' + (P.LEGEND_NEED - 1) + '問では まだ');
      P.record(S, U4, { mode: 'legend', type: 'hx', unit: null }, false, null, day(6)); ok(pet.lg === P.LEGEND_NEED - 1, 'まちがえても 伝説への 進み具合は へらない');
      ev = P.record(S, U4, { mode: 'legend', type: 'hx', unit: null }, true, null, day(6));
      ok(pet.legend && ev.legend && P.stageOf(pet) === 5 && ev.stageTo === 5 && !!S.zukan[K.id + ':L'] && P.stageName(pet) === K.stages[4], K.name + ': 発展問題 ' + P.LEGEND_NEED + '問で 伝説の姿');
    });
  });
  (function () {
    const S = fresh(); for (let i = 0; i < 12; i++) P.record(S, U4, { mode: 'legend', type: 'hx', unit: null }, true, null, day(0));
    ok(!S.pets[0].legend && S.pets[0].lg === 0, 'おとなに なる前は 伝説への挑戦が 数えられない');
    ok(P.decideBranch({ unitOk: { b: 3, c: 3 } }, U4) === 1 && P.decideBranch({ unitOk: {} }, U4) === 0, '同じ数のときは 並び順で 先の単元');
    ok(!P.adoptInfo(S).can && P.adopt(S, 'animal', [0], 'にごう', day(0)) === null, 'おとなに なる前は 2人目を むかえられない');
    for (let k = 0; k < 7; k++) feed(S, U4, k);
    const info = P.adoptInfo(S); ok(info.can && info.kinds.join() === 'animal,human', 'おとなに なると 別の種類を むかえられる');
    ok(P.adopt(S, 'mystic', [0], 'だめ', day(7)) === null && !!P.adopt(S, 'animal', [1, 2, 3, 4], 'にごう', day(7)) && S.pets.length === 2 && S.cur === 1 && P.stageOf(S.pets[0]) === 4, '2人目を むかえても 1人目は 部屋に のこる');
    const gp0 = S.pets[0].gp; feed(S, U4, 7); ok(S.pets[1].gp === P.MEAL && S.pets[0].gp === gp0, 'ごはんは おせわ中の子が 育つ');
    const p = S.pets[0], look = p.look.slice(); P.restyle(p, [2, 3, 4, 1], 'あたらし'); ok(p.gp === gp0 && P.stageOf(p) === 4 && p.look.join() !== look.join() && p.name === 'あたらし', 'かがみ: 見た目だけ 変わる(成長は そのまま)');
    // 連続日数の ごほうび・称号
    const T = fresh(), got = [];
    for (let k = 0; k < 31; k++) { const ev = feed(T, U4, k); ev.rewards.forEach(r => got.push(r.days + ':' + (k + 1))); }
    ok(got.join() === '3:3,7:7,14:14,30:30', '連続 3・7・14・30日で ごほうび(' + got.join() + ')');
    P.STREAK_REWARDS.forEach(r => ok(T.owned[r.item] === 1, r.days + '日の 限定品を 持っている'));
    ok(['s3', 's7', 's14', 's30', 'p1', 'd10', 'd30', 'c10'].every(t => T.titles.indexOf(t) >= 0) && T.title === T.titles[0], '称号が もらえる(' + T.titles.join() + ')');
    ok(!P.buy(T, 'l_niji').ok && !P.buy(T, 'nai').ok, '限定品・ない品物は 買えない');
    T.coins = 39; ok(!P.buy(T, 'a_mugi').ok && T.coins === 39, 'コインが 足りないと 買えない'); T.coins = 40; ok(P.buy(T, 'a_mugi').ok && T.coins === 0 && !P.buy(T, 'a_mugi').ok, '買うと コインが へる・2回は 買えない');
    ok(P.wear(T, 0, 'a_mugi') && T.pets[0].acc.head === 'a_mugi' && P.wear(T, 0, 'a_mugi') && !T.pets[0].acc.head && !P.wear(T, 0, 'a_beret'), '小物を つける・はずす(持っていない物は つけられない)');
  })();

  section('育成ゲーム: 問題の出し方(コースから 自動で 取り出す)');
  ok(mainCourses.length >= 3, '単元が 4つ とれるコースが 3つ以上(' + mainCourses.join() + ')');
  Object.keys(M.courses).forEach(id => tryDo(id + ': 単元の取り出しで 止まらない', () => { P.units(M.courses[id]); P.legendPool(M.courses[id]); }));
  mainCourses.forEach(function (cid) {
    const C = M.courses[cid], units = P.units(C), tid = P.typeId, lp = P.legendPool(C), r = U.makeRng(31);
    const extraTypes = {}; Object.keys(C.dungeons).filter(d => C.dungeons[d].extra).forEach(d => [].concat.apply([C.dungeons[d].boss], C.dungeons[d].floors.map(f => f.enemies)).forEach(e => C.enemies[e].types.forEach(t => { extraTypes[tid(t)] = 1; })));
    units.forEach(function (u) {
      ['basic', 'standard', 'advanced'].forEach(function (tier) {
        ok(u[tier].length >= 1, cid + ' 単元 ' + u.id + ': ' + tier + ' の型が ある');
        u[tier].forEach(function (ref) { ok(!!C.types[tid(ref)] && !extraTypes[tid(ref)], cid + ' ' + u.id + ' ' + tier + ': 型 ' + tid(ref) + ' が ある(発展の型は まぜない)'); ok(!!M.safeQuestion(C, [ref], ref, () => Math.floor(r.next() * 4294967296)), cid + ' ' + tid(ref) + ': 問題を 作れる'); });
      });
      ok(typeof u.name === 'string' && u.name.length > 0 && !!C.dungeons[u.id] && !C.dungeons[u.id].extra && !C.dungeons[u.id].need, cid + ' 単元 ' + u.id + ' は 4つのダンジョンの 1つ');
    });
    if (C.pet && C.pet.basic) Object.keys(C.pet.basic).forEach(t => ok(!!C.types[t] && [].concat(C.pet.basic[t]).every(u => units.some(x => x.id === u)), cid + ' の pet.basic: ' + t));
    ok(lp.length >= 1 && lp.every(ref => extraTypes[tid(ref)]), cid + ': 発展(伝説への挑戦)は 隠しダンジョンの型');
    for (let i = 0; i < 300; i++) {
      const sel = units.filter(() => r.chance(0.6)), us = sel.length ? sel : [r.pick(units)], S = P.newState(cid); units.forEach(u => { if (us.indexOf(u) < 0) S.units[u.id] = false; });
      ok(P.selectedUnits(S, units).map(u => u.id).join() === us.map(u => u.id).join(), '外した単元は 出ない(えらんだ単元だけ)');
      const meal = P.pickMeal(us, r, P.MEAL, i % 3 ? [] : [tid(us[0].basic[0])]), nb = meal.filter(m => m.tier === 'basic').length;
      ok(meal.length === P.MEAL && meal.every(m => us.some(u => u.id === m.unit && u[m.tier].indexOf(m.ref) >= 0)), cid + ': ごはんは 5問・えらんだ単元から #' + i);
      ok(nb >= 3 && nb <= 4, cid + ': ごはんは 基本 3〜4問 + 標準 1〜2問(基本 ' + nb + ')#' + i);
      ok(meal.every((m, k) => k === 0 || tid(m.ref) !== tid(meal[k - 1].ref)), cid + ': 同じ型が 続かない #' + i + ' ' + meal.map(m => tid(m.ref)).join());
      const rest = r.int(1, 4); ok(P.pickMeal(us, r, rest, []).length === rest, cid + ': とちゅうから(のこり ' + rest + '問)');
      ['basic', 'standard', 'advanced'].forEach(function (tier) { const a = P.pickSnack(us, tier, r, null, []), b = a && P.pickSnack(us, tier, r, tid(a.ref), []); ok(a && a.tier === tier && us.some(u => u.id === a.unit) && b && (tid(b.ref) !== tid(a.ref) || new Set([].concat.apply([], us.map(u => u[tier].map(tid)))).size === 1), cid + ': おやつ(' + tier + ')'); });
      const lg = P.pickLegend(C, r, null, []); ok(lg && extraTypes[tid(lg.ref)] && lg.unit === null, cid + ': 伝説への挑戦の問題');
    }
  });

  section('育成ゲーム: 記録のことば・セーブが消えない');
  const names = ['もこ', 'ソラ', 'あいうえおか', 'ヴァーミリ', 'ー', 'ぷるる'];
  ok(P.nameOk('もこ') && P.nameOk('ヴァーミリ') && !P.nameOk('') && !P.nameOk('あいうえおかき') && !P.nameOk('abc') && !P.nameOk('漢字'), 'なまえは ひらがな・カタカナ 1〜6文字');
  const randomState = function (cid, r) {
    const C = M.courses[cid], units = P.units(C), S = P.newState(cid), np = r.int(1, P.MAX_PETS);
    for (let i = 0; i < np; i++) { const K = r.pick(P.KINDS), p = P.newPet(K.id, K.parts.map(pt => r.int(0, pt.opts.length - 1)), r.pick(names), day(0)); p.gp = r.pick([0, 3, 5, 14, 15, 34, 35, 35, 50]); if (p.gp >= 35) { p.branch = r.int(0, 3); p.legend = r.chance(0.3); p.lg = p.legend ? P.LEGEND_NEED : r.int(0, 9); } S.pets.push(p); }
    S.cur = r.int(0, np - 1); S.coins = r.int(0, 9999); S.days = { last: r.chance(0.8) ? P.dayKey(day(r.int(-300, 0))) : null, streak: r.int(0, 60), best: r.int(60, 200), total: r.int(0, 900), stamps: [] };
    P.ITEMS.forEach(it => { if (r.chance(0.4)) S.owned[it.id] = 1; }); P.STREAK_REWARDS.forEach(x => { if (r.chance(0.5)) S.rewards[x.days] = 1; });
    S.pets.forEach((p, i) => P.ITEMS.forEach(it => { if (it.cat === 'acc' && S.owned[it.id] && r.chance(0.3)) P.wear(S, i, it.id); }));
    P.ITEMS.forEach(it => { if (S.owned[it.id] && r.chance(0.5)) { P.setRoom(S, it.id); P.place(S, it.id, r.int(0, 300), r.int(0, 240)); } });
    units.forEach(u => { if (r.chance(0.3)) S.units[u.id] = false; });
    P.zukanKeys().forEach(k => { if (r.chance(0.3)) S.zukan[k] = { look: P.fixLook(k.split(':')[0], null), name: '' }; }); S.pets.forEach(p => { if (p.gp >= 35) S.zukan[p.kind + ':' + p.branch] = { look: p.look.slice(), name: p.name }; if (p.legend) S.zukan[p.kind + ':L'] = { look: p.look.slice(), name: p.name }; });
    S.titles = P.TITLES.filter(() => r.chance(0.4)).map(t => t.id); S.title = S.titles.length ? r.pick(S.titles) : null;
    S.stats.correct = r.int(0, 999); S.stats.types = { a: [3, 1] }; S.stats.maxCombo = r.int(0, 30); S.sound = r.chance(0.5); S.figChoice = r.chance(0.5);
    return S;
  };
  const core = S => JSON.stringify([S.pets.map(p => [p.kind, p.look, p.name, Math.min(p.gp, 63), p.branch, p.legend, Math.min(p.lg, 15), P.SLOTS.map(s => p.acc[s] || null)]), S.cur, S.coins, Math.min(S.days.streak, 63), S.days.total, S.days.last,
    P.zukanKeys().filter(k => S.zukan[k]), S.titles, S.title, P.STREAK_REWARDS.map(x => !!S.rewards[x.days]), P.ITEMS.filter(it => S.owned[it.id]).map(it => it.id), S.room.wall, S.room.floor]);
  mainCourses.forEach(function (cid, ci) {
    const C = M.courses[cid], other = M.courses[mainCourses[(ci + 1) % mainCourses.length]], units = P.units(C);
    for (let i = 0; i < 200; i++) {
      const r = U.makeRng(i * 13 + ci), S = randomState(cid, r), pw = P.password.encode(C, S), back = P.password.decode(C, pw, day(0)), chars = Array.from(pw);
      ok(chars.every(c => M.password.alphabet.indexOf(c) >= 0) && chars.length <= Math.ceil((164 + 100 * S.pets.length) / 6) + 2, cid + ': 記録のことばは ひらがな(' + chars.length + '文字・なかま ' + S.pets.length + '人)');
      if (!ok(!!back && core(back) === core(S), cid + ': 記録のことばで 元にもどる #' + i)) continue;
      ok(units.every(u => (back.units[u.id] === false) === (S.units[u.id] === false)), cid + ': えらんだ単元も 引きつぐ #' + i);
      ok(back.pets.every((p, j) => P.stageOf(p) === P.stageOf(S.pets[j])), cid + ': 段階は そのまま #' + i);
      if (i < 60) { const k = r.int(0, chars.length - 1), ch = chars.slice(); ch[k] = M.password.alphabet[(M.password.alphabet.indexOf(ch[k]) + 1 + r.int(0, 62)) % 64]; ok(P.password.decode(C, ch.join(''), day(0)) === null, cid + ': 1文字 ちがうと 受けつけない #' + i);
        // ほかのコースの ことばは 受けつけない(ただし pet.from で 引き継ぐ 前のコースの ことばは 受けつける。下の「前のコースからの引き継ぎ」で 調べる)
        if (P.petFrom(other) !== cid) ok(P.password.decode(other, pw, day(0)) === null, 'ほかのコースの ことばは 受けつけない'); }
      // セーブ: 保存 → 読み直しで 同じ。項目が 欠けた古い記録・新しい版の記録でも、なかま・成長・コインは 消えない
      const json = JSON.stringify(S), again = P.restore(json, cid);
      ok(!!again && core(again) === core(S) && again.days.streak === S.days.streak && again.days.best === S.days.best && JSON.stringify(again.stats) === JSON.stringify(S.stats) && again.sound === S.sound && again.figChoice === S.figChoice && again.room.placed.length === S.room.placed.length, cid + ': 保存 → 読み直しで 同じ #' + i);
      ok(JSON.stringify(P.restore(JSON.stringify(again), cid)) === JSON.stringify(again), cid + ': 何度 読み直しても 変わらない #' + i);
      const old = JSON.parse(json); ['days', 'today', 'units', 'stats', 'review', 'owned', 'room', 'zukan', 'titles', 'title', 'rewards', 'sound', 'figChoice', 'seen', 'combo', 'ver'].forEach(k => { if (r.chance(0.5)) delete old[k]; }); old.pets.forEach(p => { if (r.chance(0.5)) delete p.acc; if (r.chance(0.5)) delete p.unitOk; if (r.chance(0.3)) delete p.lg; });
      old.ver = 99; old.mirai = { a: 1 };
      const o2 = tryDo(cid + ': 古い・新しい版の記録の 読みこみ #' + i, () => P.restore(JSON.stringify(old), cid));
      ok(!!o2 && o2.pets.length === S.pets.length && o2.coins === S.coins && o2.pets.every((p, j) => p.gp === S.pets[j].gp && p.name === S.pets[j].name && p.kind === S.pets[j].kind && P.stageOf(p) >= Math.min(4, P.stageOf(S.pets[j]))), cid + ': 項目が 欠けた記録でも なかま・成長・コインは 残る #' + i);
      ok(!!o2 && !!o2.room.wall && !!o2.room.floor && Array.isArray(o2.days.stamps) && typeof o2.stats.correct === 'number' && o2.owned.w_cream === 1, cid + ': 欠けた項目は 初期値で 補う #' + i);
    }
  });
  section('育成ゲーム: はじめから やり直す(そのコースの ペットの記録だけ 消す)');
  (function () {
    const mem = function () { const d = {}; return { d: d, getItem: k => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); }, removeItem: k => { delete d[k]; } }; };
    const ids = Object.keys(M.courses);
    ids.forEach(function (cid) {
      const st = mem(), S = randomState(mainCourses[0], U.makeRng(7)), json = JSON.stringify(S);
      ids.forEach(id => { ['mathpet:' + id, 'mathpet:' + id + ':bak', 'mathpet:' + id + ':broken', 'mathrpg:' + id].forEach(k => st.setItem(k, json)); });
      st.setItem('mathpetx:' + cid, 'x'); st.setItem('other', 'y');
      const before = Object.keys(st.d).length, keys = P.wipeSave(st, cid);
      ok(keys.join() === ['mathpet:' + cid, 'mathpet:' + cid + ':bak', 'mathpet:' + cid + ':broken'].join() && keys.every(k => st.getItem(k) === null), cid + ': やり直すと このコースの ペットの記録(ひかえも)が 消える');
      ok(Object.keys(st.d).length === before - 3, cid + ': 消えるのは 3つだけ');
      ok(st.getItem('mathrpg:' + cid) === json && ids.every(id => id === cid || (st.getItem('mathpet:' + id) === json && st.getItem('mathpet:' + id + ':bak') === json)) && st.getItem('mathpetx:' + cid) === 'x' && st.getItem('other') === 'y', cid + ': RPG の記録・ほかのコースの ペットは そのまま');
      ok(P.restore(st.getItem('mathpet:' + cid), cid) === null, cid + ': 消したあとは 記録なし(キャラクター選びから)');
      const back = P.password.decode(M.courses[mainCourses[0]], P.password.encode(M.courses[mainCourses[0]], S), day(0));
      if (cid === mainCourses[0]) ok(!!back && core(back) === core(S), cid + ': 消す前に 控えた 記録のことばで もとに もどせる');
    });
    const bad = { removeItem: () => { throw new Error('x'); } };
    ok(tryDo('消せない端末でも 止まらない', () => P.wipeSave(bad, 'a')).length === 3, '消せない端末でも 止まらない');
  })();
  section('育成ゲーム: 前のコースからの引き継ぎ(pet.from)');
  (function () {
    const mem = function () { const d = {}; return { d: d, getItem: k => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); }, removeItem: k => { delete d[k]; } }; };
    const ids = Object.keys(M.courses), withFrom = ids.filter(id => P.petFrom(M.courses[id]));
    ok(withFrom.length >= 1, '引き継ぎ(pet.from)を 使うコースが ある(' + withFrom.join(', ') + ')');
    ids.forEach(function (cid) {
      const C = M.courses[cid], f = C.pet && C.pet.from;
      if (f !== undefined) ok(typeof f === 'string' && !!M.courses[f] && f !== cid && P.units(M.courses[f]).length === 4 && P.units(C).length === 4, cid + ': pet.from は 実在する ほかのコース(どちらも 単元 4つ)');
      if (!P.petFrom(C)) { const st = mem(); ids.forEach(id => st.setItem('mathpet:' + id, JSON.stringify(randomState(mainCourses[0], U.makeRng(3))))); const n = Object.keys(st.d).length;
        ok(P.migrateSave(st, C, day(0)) === null && Object.keys(st.d).length === n, cid + ': pet.from の ないコースは 引き継がない・何も 書かない'); }
    });
    // 引き継がれる 項目の 中身(なかま・成長・コイン・品物・部屋・ずかん・称号・日数・今日のごはん・設定・合計)
    const kept = S => JSON.stringify([core(S), S.days, S.today, S.rewards, S.owned, S.room, S.zukan, S.titles, S.title, S.sound, S.figChoice, S.seen, S.stats.correct, S.stats.wrong, S.stats.maxCombo,
      S.pets.map(p => [p.gp, p.lg, p.legend, p.branch, p.born, p.acc])]);
    withFrom.forEach(function (cid) {
      const C = M.courses[cid], fid = P.petFrom(C), F = M.courses[fid], fu = P.units(F), units = P.units(C);
      for (let i = 0; i < 120; i++) {
        const r = U.makeRng(5000 + i), src = randomState(fid, r);
        // 前のコースの コースごとの記録(単元ID・型ID)。cave・tower のように 名前が同じ単元の 正解数も 入れておく
        src.stats.units = {}; fu.forEach(u => { src.stats.units[u.id] = [r.int(1, 99), r.int(0, 9)]; }); src.stats.units.cave = [77, 1]; src.stats.units.tower = [55, 2];
        src.stats.mistakes = { 'tc-central': 3 }; src.review = [P.typeId(fu[0].basic[0]), P.typeId(fu[1].standard[0])]; src.combo = 4;
        src.pets.forEach(p => { p.unitOk = {}; fu.forEach(u => { p.unitOk[u.id] = r.int(0, 30); }); p.unitOk.cave = 99; p.unitOk.tower = 88; });
        src.today = { date: P.dayKey(day(0)), fed: r.int(0, P.MEAL), done: false, snack: r.int(0, 5) }; src.seen = { tip: 1 };
        const st = mem(), oldJson = JSON.stringify(src);
        st.setItem('mathpet:' + fid, oldJson); st.setItem('mathpet:' + fid + ':bak', oldJson); st.setItem('mathrpg:' + fid, 'rpg'); st.setItem('mathrpg:' + cid, 'rpg2');
        const before = Object.keys(st.d).length, S = tryDo(cid + ': 引き継ぎ #' + i, () => P.migrateSave(st, C, day(0)));
        if (!ok(!!S, cid + ': 前のコース(' + fid + ')の 記録を 引き継ぐ #' + i)) continue;
        ok(kept(S) === kept(P.restore(oldJson, fid)), cid + ': なかま・成長・コイン・品物・部屋・ずかん・称号・日数・今日のごはん・設定は そのまま #' + i);
        ok(S.course === cid && JSON.stringify(S.units) === '{}' && JSON.stringify(S.stats.types) === '{}' && JSON.stringify(S.stats.units) === '{}' && JSON.stringify(S.stats.mistakes) === '{}' && S.review.length === 0 && S.combo === 0 && S.pets.every(p => JSON.stringify(p.unitOk) === '{}'),
          cid + ': コースごとの記録(単元・型・まちがい・復習・なかまの単元ごとの正解数)は 初期値 #' + i);
        ok(!('cave' in S.stats.units) && !('tower' in S.stats.units) && S.pets.every(p => !('cave' in p.unitOk) && !('tower' in p.unitOk)), cid + ': 名前が同じ単元(cave・tower)の 正解数も 持ちこまない #' + i);
        ok(S.from === fid && typeof S.movedAt === 'string' && st.getItem(P.movedKey(cid)) === fid + '|' + S.movedAt, cid + ': 引き継いだ印(from・movedAt と :moved)を 残す #' + i);
        ok(st.getItem('mathpet:' + fid) === oldJson && st.getItem('mathpet:' + fid + ':bak') === oldJson && st.getItem('mathrpg:' + fid) === 'rpg' && st.getItem('mathrpg:' + cid) === 'rpg2', cid + ': 前のコースの記録・RPG の記録は 1文字も 変えない #' + i);
        ok(Object.keys(st.d).length === before + 2 && st.getItem('mathpet:' + cid) === JSON.stringify(S), cid + ': 書くのは このコースの記録と 印の 2つだけ #' + i);
        ok(JSON.stringify(P.restore(st.getItem('mathpet:' + cid), cid)) === JSON.stringify(S), cid + ': 引き継いだ記録を 読み直しても 同じ #' + i);
        const snap = JSON.stringify(st.d);
        ok(P.migrateSave(st, C, day(1)) === null && JSON.stringify(st.d) === snap, cid + ': 2回目は 引き継がない(二重にならない) #' + i);
        const back = P.password.decode(C, P.password.encode(C, S), day(0)); ok(!!back && core(back) === core(S), cid + ': 引き継いだ記録の ことばで 元にもどる #' + i);
        // 前のコースの ことばも 受けつける(同じ項目だけ 引き継ぐ)。逆(新しいコースの ことばを 前のコースで)は 受けつけない
        const oldPw = P.password.encode(F, src), viaPw = P.password.decode(C, oldPw, day(0));
        ok(!!viaPw && core(viaPw) === core(P.password.decode(F, oldPw, day(0))) && viaPw.course === cid && viaPw.from === fid && JSON.stringify(viaPw.units) === '{}' && JSON.stringify(viaPw.stats.units) === '{}' && viaPw.pets.every(p => JSON.stringify(p.unitOk) === '{}'),
          cid + ': 前のコースの ことばも 受けつけ、同じ項目だけ 引き継ぐ #' + i);
        ok(P.password.decode(F, P.password.encode(C, S), day(0)) === null, fid + ': 新しいコースの ことばは 前のコースでは 受けつけない #' + i);
        // はじめから やり直したあとは 引き継がない(:moved の印は 消さない)
        P.wipeSave(st, cid);
        ok(st.getItem('mathpet:' + cid) === null && st.getItem(P.movedKey(cid)) !== null && P.migrateSave(st, C, day(2)) === null && st.getItem('mathpet:' + cid) === null, cid + ': はじめから やり直したあとは 引き継がない #' + i);
      }
      // 段階4に なる前の子の 姿は、新しいコースの 成績だけで 決まる(前のコースの cave・tower の正解数は 入らない)
      const src = randomState(fid, U.makeRng(9)), young = P.newPet('animal', [0, 0, 0, 0, 0], 'まめ', day(0));
      young.gp = P.GROW[3] - P.MEAL; young.unitOk = { cave: 999, tower: 999 }; src.pets = [young]; src.cur = 0; src.today = { date: null, fed: 0, done: false, snack: 0 };
      const st = mem(); st.setItem('mathpet:' + fid, JSON.stringify(src));
      const S = P.migrateSave(st, C, day(0)), last = units[units.length - 1];
      feed(S, units, 1, last.id);
      ok(P.stageOf(S.pets[0]) === 4 && S.pets[0].branch === units.length - 1 && JSON.stringify(S.pets[0].unitOk) === JSON.stringify({ [last.id]: P.MEAL }), cid + ': 段階4に なる前の子の 姿は 新しいコースの 成績だけで 決まる');
      // 引き継がない場合: すでに このコースの記録がある / 前のコースの記録が こわれている(ひかえは使う)/ なかまが いない / 端末が 読み書きできない
      const have = mem(), mine = JSON.stringify(randomState(cid, U.makeRng(11))); have.setItem('mathpet:' + cid, mine); have.setItem('mathpet:' + fid, JSON.stringify(src));
      ok(P.migrateSave(have, C, day(0)) === null && have.getItem('mathpet:' + cid) === mine && have.getItem(P.movedKey(cid)) === null, cid + ': すでに このコースの記録が あれば 引き継がない(記録は そのまま)');
      const bk = mem(); bk.setItem('mathpet:' + fid, '{こわれた'); bk.setItem('mathpet:' + fid + ':bak', JSON.stringify(src));
      const viaBak = P.migrateSave(bk, C, day(0)); ok(!!viaBak && core(viaBak) === core(P.restore(JSON.stringify(src), fid)) && bk.getItem('mathpet:' + fid) === '{こわれた', cid + ': 前のコースの記録が こわれていれば ひかえ(:bak)から 引き継ぐ(こわれた記録も 消さない)');
      ['', '{', 'null', '[]', '{"v":0}', 'こわれた', '{"v":1}', '{"v":1,"pets":"x"}', '{"v":1,"pets":[null,3]}'].forEach(function (raw) {
        const b2 = mem(); b2.setItem('mathpet:' + fid, raw); b2.setItem('mathpet:' + fid + ':bak', raw);
        const res = tryDo(cid + ': こわれた前の記録「' + raw + '」', () => P.migrateSave(b2, C, day(0)));
        ok(res === null && Object.keys(b2.d).length === 2, cid + ': 前の記録が 読めない・なかまが いない「' + raw + '」なら 引き継がず、何も 書かない');
      });
      const empty = mem(); ok(P.migrateSave(empty, C, day(0)) === null && Object.keys(empty.d).length === 0, cid + ': 前のコースの記録が なければ 何もしない(キャラクター選びから)');
      const thrower = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } };
      ok(tryDo(cid + ': 読めない端末', () => P.migrateSave(thrower, C, day(0))) === null, cid + ': 読み書きできない端末でも 止まらない');
      const noWrite = mem(); noWrite.setItem('mathpet:' + fid, JSON.stringify(src)); noWrite.setItem = () => { throw new Error('full'); };
      const nw = tryDo(cid + ': 書けない端末', () => P.migrateSave(noWrite, C, day(0))); ok(!!nw && nw.pets.length === 1, cid + ': 書きこめない端末でも 引き継いだ なかまで 遊べる');
    });
    // ブラウザでの 読みこみ: 開発用表示(DEV)では 引き継がない。このコースの記録が ないときだけ 引き継ぐ
    const psrc = fs.readFileSync(path.join(__dirname, '..', 'pet.js'), 'utf8'), ld = psrc.slice(psrc.indexOf('function load() {'), psrc.indexOf('function load() {') + 400);
    ok(/function load\(\) \{\s*if \(DEV\) return null;/.test(ld) && ld.indexOf('migrateSave') > ld.indexOf('if (DEV) return null;') && /if \(!raw\) \{ const m = migrateSave/.test(ld), 'ブラウザ: 開発用表示では 引き継がない・このコースの記録が ないときだけ 引き継ぐ');
  })();
  ['', '{', 'null', '[]', '123', '{"v":0}', 'こわれた'].forEach(raw => ok(tryDo('こわれた記録「' + raw + '」', () => P.restore(raw, 'x')) === null, 'こわれた記録「' + raw + '」は 読まずに null(ひかえを使う)'));
  ['{"v":1}', '{"v":1,"pets":"x","days":5,"room":[1],"stats":null}', '{"v":1,"pets":[null,3,{"kind":"nai","look":"x","gp":"abc","acc":{"head":"f_bed"}},{"kind":"human","gp":-5,"branch":9,"legend":true}],"cur":77,"coins":-9,"today":{"fed":99}}'].forEach(function (raw) {
    const S = tryDo('おかしな記録の 読みこみ', () => P.restore(raw, 'x'));
    ok(!!S && S.pets.every(p => P.kindOf(p.kind).id === p.kind && p.gp >= 0 && !p.acc.head && (p.branch === null || p.branch < 4) && P.stageOf(p) >= 1 && !svgOk(P.art.pet(p, {}))) && S.cur >= 0 && S.cur <= Math.max(0, S.pets.length - 1) && S.coins >= 0 && S.today.fed <= P.MEAL && !svgOk(P.art.room(S, {})), 'おかしな値の 記録も 遊べる形に 直して 読む');
  });

  /* ============================================================
   * 6. 休み課題(kyuka-kadai)の ごほうび。課題の記録は 読むだけ。今のセーブデータが 消えない・変わらないこと
   * ============================================================ */
  section('休み課題の ごほうび: 課題の記録を 読む(読むだけで 書きかえない)');
  const K = M.kyuka;
  const store = function (obj) { const d = Object.assign({}, obj); return { d: d, get length() { return Object.keys(d).length; }, key: i => { const k = Object.keys(d)[i]; return k === undefined ? null : k; }, getItem: k => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); }, removeItem: k => { delete d[k]; } }; };
  const rounds = function (inP, outP) { const o = {}; (inP || []).forEach(n => { o[n] = { done: true, at: '2026-12-22T19:05:12+09:00', day: '2026-12-22', inPeriod: true }; }); (outP || []).forEach(n => { o[n] = { done: true, at: '2027-01-08T08:00:00+09:00', day: '2027-01-08', inPeriod: false }; }); return o; };
  const krec = (rs, extra) => JSON.stringify(Object.assign({ v: 1, kadai: '2026fuyu', subject: 'suu1', title: '数学Ⅰ 冬休み', total: 10, rounds: rs, stamps: ['2026-12-22'], work: { cur: null, used: {} } }, extra || {}));
  const ALL10 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  (function () {
    const st = store({
      'kyukaKadai_2026fuyu_suu1': krec(rounds([1, 2, 3, 4, 5, 6, 7, 8, 9], [10])),                // 第10回は 1/8(期間後)に 完了
      'kyukaKadai_2026fuyu_suu1_test': krec(rounds(ALL10)), 'kyukaKadai_2026fuyu_suu1_broken': '{こわれ',
      'kyukaKadai_2026fuyu_suu2': krec(rounds(ALL10), { subject: 'suu2' }),
      'kyukaKadai_2027haru_suu1': krec({ 1: { done: false, inPeriod: true }, 2: { done: true, inPeriod: true }, 3: { done: true }, x: { done: true, inPeriod: true }, 11: { done: true, inPeriod: true }, 0: { done: true, inPeriod: true }, 4: null }),
      'kyukaKadai_2027natsu_suuA': '[1,2]', 'kyukaKadai_2027fuyu_suuA': 'こわれた', 'kyukaKadai_2026fuyu_suuB': krec(rounds(ALL10)), 'mathrpg:x': 'keep', 'mathpet:x': 'keep2'
    }), snap = JSON.stringify(st.d);
    const s1 = K.read(st, 'suu1');
    ok(s1.length === 2 && s1[0].kadai === '2026fuyu' && s1[0].season === 'fuyu' && JSON.stringify(s1[0].rounds) === '[1,2,3,4,5,6,7,8,9]' && s1[0].total === 10, '期間の中に 完了した回だけ(1/8 に 完了した 第10回は 入らない)');
    ok(s1[1].kadai === '2027haru' && s1[1].season === 'haru' && JSON.stringify(s1[1].rounds) === '[2]', '完了していない回・inPeriod の ない回・番号が おかしい回は 入らない');
    const all = K.read(st);
    ok(all.length === 3 && all.some(r => r.subject === 'suu2' && r.rounds.length === 10) && !all.some(r => r.subject === 'suuA' || /_test|_broken/.test(r.key)), '確認モード(_test)・こわれた記録・形の ちがう記録・ほかの名前は 読まない');
    ok(JSON.stringify(st.d) === snap, '課題の記録・ゲームの記録は 1文字も 変えない');
    ok(JSON.stringify(tryDo('読めない端末', () => K.read({ get length() { throw new Error('x'); } }))) === '[]', '読めない端末でも 止まらない');
    ok(K.season('2026fuyu') === 'fuyu' && K.season('2027haru') === 'haru' && K.season('2027natsu') === 'natsu' && K.season('2027aki') === null, '季節は 休みの名前の 末尾で 決まる(春休み・夏休みも 同じ 決まりで 読む)');
    // ごほうびは 学年末の コースだけで 渡す(2026-12-20 先生の指示)。2学期期末は kyuka: false で 科目なし(null)。科目の 決まらない 試しのコースも null
    Object.keys(M.courses).filter(id => id !== 'tameshi-suu1a').forEach(id => {
      const want = /-3gakki-/.test(id) ? id.split('-')[0] : null;
      ok(K.subject(M.courses[id]) === want && (want === null) === (M.courses[id].kyuka === false), id + ': コースの 科目(' + K.subject(M.courses[id]) + (want ? '' : '。ごほうびを 渡さない') + ')');
    });
    ok(K.subject(M.courses['tameshi-suu1a']) === null && K.subject({ id: 'suu1-x', kyuka: false }) === null && K.subject({ id: 'suu1-x' }) === 'suu1' && K.subject({ id: 'x', kyuka: 'suu2' }) === 'suu2' && K.subject(null) === null, 'kyuka: false・科目の 決まらない コースは null(全部の 科目を 読まない)');
    ok(K.rounds([1, 2, 3, 5, 7, 8]) === '第1〜3・5・7・8回' && K.rounds([4]) === '第4回' && K.rounds([]) === '', '回の番号の 書き方(3つ以上 続けば 〜)');
    const pend = K.pending({ '2026fuyu:1': 1, '2026fuyu:all': 1 }, s1);
    ok(pend.length === 8 + 1 && pend.every(p => p.key !== '2026fuyu:1') && !pend.some(p => p.round === 'all'), 'まだ受け取っていない ごほうびだけ(全部の回が そろっていなければ all は ない)');
    ok(JSON.stringify(K.claims({ '2026fuyu:1': 1, '2026fuyu:all': true, 'x': 1, 'a:b': 1, '2026fuyu:2': 0 })) === '{"2026fuyu:1":1,"2026fuyu:all":1}' && JSON.stringify(K.claims('x')) === '{}' && JSON.stringify(K.claims([1])) === '{}', '受け取りずみの印の 読み直し');
  })();
  const recOf = (kadai, list, subject) => K.parse('kyukaKadai_' + kadai + '_' + (subject || 'suu1'), krec(rounds(list)));

  section('休み課題の ごほうび: すうがくRPG(今のセーブが 消えない)');
  (function () {
    const C = M.courses['suu1-2gakki-kimatsu'], fuyu = [recOf('2026fuyu', ALL10)];
    for (let i = 0; i < 80; i++) {
      const r = U.makeRng(900 + i), st = M.newState({ name: r.pick(['ソラ', 'つむぎ', 'ハル']), gender: r.int(0, 1), job: r.pick(M.JOBS).id });
      st.lv = r.int(1, 40); st.xp = r.int(0, 900); st.gold = r.int(0, 16000); st.hp = r.int(1, 99); st.items = { herb: r.int(0, 63), bell: r.int(0, 15), book: r.int(0, 3), charm: r.int(0, 3) };
      M.bossIds(C).forEach(b => { if (r.chance(0.5)) st.flags['boss:' + b] = 1; }); st.titles = C.titles.special.filter(() => r.chance(0.5)).map(t => t.id); st.title = st.titles[0] || null;
      st.color = r.int(0, 7); st.days = { last: '2026-12-1', streak: r.int(0, 9) }; st.stats.maxCombo = r.int(0, 40); st.stats.types = { a: [1, 2] }; st.pos = { x: 3, y: 4 }; st.review = ['a'];
      const old = JSON.parse(JSON.stringify(st)); delete old.kyuka; delete old.wardrobe; delete old.costume;          // ごほうびを 足す前の 形の セーブ
      const json = JSON.stringify(old), L = M.restoreState(JSON.parse(json));
      ok(!!L && Object.keys(old).every(k => JSON.stringify(L[k]) === JSON.stringify(old[k])), '今の RPG の セーブを 読んでも 項目が 1つも 変わらない #' + i);
      ok(!!L && JSON.stringify(L.kyuka) === '{}' && JSON.stringify(L.wardrobe) === '{}' && L.costume === null, '新しい項目は 初期値で 補う #' + i);
      const herb = L.items.herb, book = L.items.book, gold = L.gold, got = K.giveRpg(L, fuyu);
      ok(got.length === 11 && L.items.herb === Math.min(99, herb + 10) && L.items.book === Math.min(99, book + 3) && L.gold === gold && L.wardrobe.fuyu === 1 && got.filter(g => g.costume === 'fuyu').length === 1, '10回 完了: やくそう 10・ひらめきの書 3(3・6・9回目)・冬の衣装 #' + i);
      ok(Object.keys(old).filter(k => k !== 'items' && k !== 'gold').every(k => JSON.stringify(L[k]) === JSON.stringify(old[k])) && L.items.bell === old.items.bell && L.items.charm === old.items.charm && L.lv === old.lv && L.xp === old.xp, 'ごほうびで 変わるのは 道具と 印だけ(レベル・経験値・ボス・称号などは そのまま) #' + i);
      ok(K.giveRpg(L, fuyu).length === 0 && L.items.herb === Math.min(99, herb + 10), '同じ ごほうびは 1回だけ #' + i);
      ok(JSON.stringify(M.restoreState(JSON.parse(JSON.stringify(L)))) === JSON.stringify(L), '受け取ったあとの セーブも 読み直して 同じ #' + i);
      const o = M.password.decode(C, M.password.encode(C, L)); ok(!!o && o.lv === L.lv && o.gold === L.gold && o.herb === Math.min(L.items.herb, 63), '受け取ったあとも 記録のことばが 使える #' + i);
    }
    const st = M.newState({ name: 'ソラ', gender: 0, job: 'hero' }), h0 = st.items.herb;
    ok(K.giveRpg(st, [recOf('2026fuyu', [1, 2, 3, 4, 5, 6, 7, 8, 9])]).length === 9 && !st.wardrobe.fuyu && st.items.herb === h0 + 9, '9回(第10回は 期間後)なら 衣装は まだ');
    const g2 = K.giveRpg(st, [recOf('2027fuyu', ALL10)]); st.wardrobe.fuyu = 1;
    const g3 = K.giveRpg(st, [recOf('2028fuyu', ALL10)]), allG = g3.filter(g => g.round === 'all')[0];
    ok(g2.some(g => g.costume === 'fuyu') && allG && !allG.costume && allG.gold === M.kyuka.RPG.dupGold, '次の年の 冬休みも 同じ 冬の衣装。もう 持っていれば かわりに ゴールド');
    const hr = K.giveRpg(M.newState({ name: 'ソラ', gender: 0, job: 'hero' }), [recOf('2027haru', ALL10)]);
    ok(hr.filter(g => g.round === 'all')[0].gold === M.kyuka.RPG.dupGold && !hr.some(g => g.costume), '衣装の ない季節(春)は 全部の回で ゴールド');
    const pw = M.newState({ name: 'ソラ', gender: 0, job: 'hero' }); K.markRpg(pw, fuyu); const gp = K.giveRpg(pw, fuyu);
    ok(gp.length === 1 && gp[0].costume === 'fuyu' && pw.items.herb === 3, '記録のことばで 再開: 回ごとの ごほうびは 受け取りずみ、衣装は もらい直せる');
    const bad = M.restoreState({ v: 1, name: 'ソラ', kyuka: 'x', wardrobe: [1], costume: 'nai' }), bad2 = M.restoreState({ v: 1, name: 'ソラ', costume: 'fuyu' });
    ok(JSON.stringify(bad.kyuka) === '{}' && JSON.stringify(bad.wardrobe) === '{}' && bad.costume === null && bad2.costume === null, 'おかしな値は 直して 読む(持っていない衣装は 着られない)');
    ok(M.restoreState(null) === null && M.restoreState({}) === null, '読めない セーブは null');
    Object.keys(K.COSTUMES).forEach(c => ok(K.COSTUMES[c].dots.every(d => d[0] >= 0 && d[0] < 16 && d[1] >= 0 && d[1] < 16 && !!M.art.PAL[d[2]]) && /^(fuyu|haru|natsu)$/.test(K.COSTUMES[c].season), '衣装 ' + c + ' の ドット'));
  })();

  section('休み課題の ごほうび: すうがくペット(今のセーブが 消えない)');
  (function () {
    ok(P.ITEMS.length === 48, '品物は 48個(記録のことばの 上限。季節の 品物で ちょうど 埋まった)');
    ['fuyu', 'haru', 'natsu'].forEach(s => ok(P.KYUKA.items[s].length === 2 && P.KYUKA.items[s].every(id => P.itemOf(id) && P.itemOf(id).season === s), s + ': 季節の 品物 2つ'));
    ok(P.ITEMS.filter(it => it.season).length === 6, '季節の 品物は 冬・春・夏 2つずつ 合わせて 6つ');
    const sh = fresh(); sh.coins = 9999; ok(P.ITEMS.filter(it => it.season).every(it => !P.buy(sh, it.id).ok) && sh.coins === 9999, '季節の 品物は お店では 買えない');
    const cid = mainCourses[0], C = M.courses[cid], fuyu = [recOf('2026fuyu', ALL10)], items = P.KYUKA.items.fuyu;
    for (let i = 0; i < 80; i++) {
      const r = U.makeRng(700 + i), S = randomState(cid, r), old = JSON.parse(JSON.stringify(S)); delete old.kyuka;     // ごほうびを 足す前の 形の セーブ
      const L = P.restore(JSON.stringify(old), cid), ref = P.restore(JSON.stringify(old), cid);
      ok(!!L && core(L) === core(S) && JSON.stringify(L.kyuka) === '{}', '今の ペットの セーブ(kyuka なし)も そのまま 読める #' + i);
      const coins0 = L.coins, had = items.filter(id => L.owned[id]).length, got = P.kyukaGive(L, fuyu);
      ok(got.length === 11 && L.coins === Math.min(P.COIN.max, coins0 + 10 * P.KYUKA.roundCoins + had * P.KYUKA.dupCoins) && items.every(id => L.owned[id] === 1), '10回 完了: おやつコイン・冬の 品物 2つ(持っている品は コイン) #' + i);
      ok(JSON.stringify(L.pets) === JSON.stringify(ref.pets) && JSON.stringify([L.days, L.today, L.stats, L.zukan, L.titles, L.title, L.rewards, L.room, L.units, L.review]) === JSON.stringify([ref.days, ref.today, ref.stats, ref.zukan, ref.titles, ref.title, ref.rewards, ref.room, ref.units, ref.review]), 'なかま・成長・段階・ずかん・称号・日数・部屋は 変わらない #' + i);
      ok(Object.keys(ref.owned).every(id => L.owned[id]), '持っていた 品物は そのまま #' + i);
      const c1 = L.coins; ok(P.kyukaGive(L, fuyu).length === 0 && L.coins === c1, '同じ ごほうびは 1回だけ #' + i);
      const again = P.restore(JSON.stringify(L), cid); ok(JSON.stringify(again) === JSON.stringify(L), '受け取ったあとの セーブも 読み直して 同じ #' + i);
      const back = P.password.decode(C, P.password.encode(C, L), day(0)); ok(!!back && core(back) === core(L) && items.every(id => back.owned[id]), '受け取った 品物も 記録のことばで 元にもどる #' + i);
      if (back) { P.kyukaMark(back, fuyu); ok(P.kyukaGive(back, fuyu).length === 0, '記録のことばで 再開しても 同じ ごほうびを 2回 もらわない #' + i); }
    }
    const S = fresh(); P.kyukaGive(S, [recOf('2026fuyu', [1, 2, 3])]);
    ok(S.coins === 30 && !items.some(id => S.owned[id]), '3回なら おやつコイン 30 だけ');
    const S2 = fresh(); P.kyukaGive(S2, fuyu); const c2 = S2.coins, g = P.kyukaGive(S2, [recOf('2027fuyu', ALL10)]);
    ok(g.length === 11 && S2.coins === c2 + 10 * P.KYUKA.roundCoins + 2 * P.KYUKA.dupCoins && g.every(x => !x.items.length), '次の年の 冬休みも 同じ 冬の 品物(もう 持っていれば かわりに コイン)');
    const S3 = fresh(); P.kyukaGive(S3, [recOf('2027haru', ALL10)]); ok(P.KYUKA.items.haru.every(id => S3.owned[id]) && !items.some(id => S3.owned[id]), '春休みは 春の 品物');
    const S4 = fresh(), g4 = P.kyukaGive(S4, [K.parse('kyukaKadai_2027tokubetsu_suu1', krec(rounds(ALL10)))]);
    ok(g4.filter(x => x.round === 'all')[0].coins === P.KYUKA.dupCoins, '季節の わからない 休みは 全部の回で コイン');
    const P2 = fresh(); P.kyukaMark(P2, fuyu); ok(P.kyukaGive(P2, fuyu).map(x => x.round).join() === 'all', '記録のことばで 再開: 品物を 持っていなければ 全部の回の 品物は もらえる');
    // 2学期 → 学年末の 引き継ぎで 受け取りずみの印も 移る(二重に もらわない)
    const wf = Object.keys(M.courses).filter(id => P.petFrom(M.courses[id]));
    wf.forEach(function (to) {
      const from = P.petFrom(M.courses[to]), src = randomState(from, U.makeRng(77)); P.kyukaGive(src, fuyu);
      const st = { d: {}, getItem(k) { return k in this.d ? this.d[k] : null; }, setItem(k, v) { this.d[k] = String(v); } }; st.setItem('mathpet:' + from, JSON.stringify(src));
      const S5 = P.migrateSave(st, M.courses[to], day(0));
      ok(!!S5 && JSON.stringify(S5.kyuka) === JSON.stringify(src.kyuka) && P.kyukaGive(S5, fuyu).length === 0, to + ': 引き継ぎで 受け取りずみの印も 移る(二重に もらわない)');
    });
  })();

  section('コースを えらぶ画面: 学年末は 2026-12-21 から いちばん上に(ペットの 2学期期末は 2026-12-20 まで)');
  (function () {
    const vm = require('vm');
    const coursesOf = function (file) { const src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), m = /var COURSES = (\[[\s\S]*?\n\]);/.exec(src); ok(!!m && /MathRPG\.visibleCourses\(COURSES, MathRPG\.courseToday\(location\.search\)\)/.test(src), file + ': 一覧は 日付で しぼって 出す'); return m ? vm.runInNewContext(m[1]) : []; };
    const ri = coursesOf('index.html'), rp = coursesOf('pet.html'), ids = (l, d) => M.visibleCourses(l, d).map(c => c.id);
    const G = ['suu1-3gakki-gakunenmatsu', 'suu2-3gakki-gakunenmatsu', 'suuA-3gakki-gakunenmatsu'], K2 = ['suu1-2gakki-kimatsu', 'suu2-2gakki-kimatsu', 'suuA-2gakki-kimatsu'];
    // 2026-12-20 先生の指示:学年末は 冬休みの 初日 12/21 から(冬休みの 予習)。RPG の 2学期期末は 復習用に 下に 残す。ペットの 2学期期末は 12/20 まで
    ['2026-12-13', '2026-12-20'].forEach(function (d) {
      ok(G.every(g => ids(ri, d).indexOf(g) < 0 && ids(rp, d).indexOf(g) < 0), d + ': 学年末の コースは まだ 出さない');
      ok(K2.every(k => ids(ri, d).indexOf(k) >= 0 && ids(rp, d).indexOf(k) >= 0), d + ': 2学期期末は RPG・ペットとも 出す');
    });
    ['2026-12-21', '2027-01-07', '2027-01-08', '2027-03-31'].forEach(function (d) {
      ok(G.every(g => ids(ri, d).indexOf(g) >= 0 && ids(rp, d).indexOf(g) >= 0), d + ': 学年末の コースを RPG・ペットとも 出す');
      ok(JSON.stringify(ids(ri, d).slice(0, 3)) === JSON.stringify(G) && JSON.stringify(ids(rp, d).slice(0, 3)) === JSON.stringify(G), d + ': 学年末が いちばん上(数学I・II・A の 順)');
      ok(K2.every(k => ids(ri, d).indexOf(k) >= 0), d + ': RPG の 2学期期末は 残す(復習用。学年末の 下)');
      ok(K2.every(k => ids(rp, d).indexOf(k) < 0), d + ': ペットの 2学期期末は 出さない(学年末コースが 引き継ぐ)');
    });
    ok(ri.concat(rp).every(c => (c.kyuka === false) === ((M.courses[c.id] || {}).kyuka === false)), 'コース一覧の kyuka: false(🎁 を 付けない)は コースの ファイルと そろっている');
    ok(ri.concat(rp).every(c => !!M.courses[c.id] && (!c.from || /^\d{4}-\d{2}-\d{2}$/.test(c.from)) && (!c.to || /^\d{4}-\d{2}-\d{2}$/.test(c.to))), 'コース一覧の コースは courses/ に あり、日付の 書き方が 正しい');
    ok(M.courseToday('?date=2027-01-08', new Date(2026, 11, 13)) === '2027-01-08' && M.courseToday('', new Date(2026, 11, 3)) === '2026-12-03' && M.courseToday('?date=abc', new Date(2027, 0, 8)) === '2027-01-08', '今日の 日付(確認用の ?date= も)');
  })();
})();

/* KaTeX(公式カードの 数式だけに 使う。作業ルールの 例外:katex/ フォルダと 公式カードだけ) */
section('KaTeX(公式カードの 数式)');
(function () {
  const root = path.join(__dirname, '..'), kd = path.join(root, 'katex');
  ok(!!KX && typeof KX.renderToString === 'function', 'katex/katex.min.js が 読める');
  ok(!!KX && KX.version === '0.16.11', 'KaTeX の 版は 0.16.11(先生の ほかの 教材と 同じ。今は ' + (KX && KX.version) + ')');
  ['katex.min.js', 'katex.min.css', 'LICENSE'].forEach(f => ok(fs.existsSync(path.join(kd, f)), 'katex/' + f + ' が ある'));
  const css = fs.existsSync(path.join(kd, 'katex.min.css')) ? fs.readFileSync(path.join(kd, 'katex.min.css'), 'utf8') : '';
  const fonts = (css.match(/url\(fonts\/[^)]+\.woff2\)/g) || []).map(u => u.slice(4, -1));
  ok(fonts.length >= 20, 'CSS が 文字の形(woff2)を 読む(' + fonts.length + ' 個)');
  fonts.forEach(f => ok(fs.existsSync(path.join(kd, f)), 'katex/' + f + ' が ある'));
  ['index.html', 'pet.html'].forEach(function (g) {
    const src = fs.readFileSync(path.join(root, g), 'utf8'), head = src.split('</head>')[0];
    ok(head.indexOf('<link rel="stylesheet" href="katex/katex.min.css">') >= 0, g + ': head で katex/katex.min.css を 読む');
    ok(head.indexOf('<script defer src="katex/katex.min.js"></script>') >= 0, g + ': head で katex/katex.min.js を defer で 読む');
    ok(!/https?:\/\/[^"']*katex/i.test(src), g + ': KaTeX を CDN から 読まない');
  });
  ok(cardTex > 0, '公式カードの 数式を KaTeX で 確かめた(' + cardTex + ' 個)');
  // 図の 文字の KaTeX の 印(data-tex)は tex を 書いた 部品だけ(問題の図は 今までどおり ふつうの 文字)
  const g0 = M.figure.svg({ type: 'geo', items: [{ t: 'text', p: [0, 0], s: '√2' }, { t: 'point', p: [1, 1], label: 'A' }, { t: 'axis', x: [-1, 1], y: [0, 1] }] });
  const g1 = M.figure.svg({ type: 'geo', items: [{ t: 'text', p: [0, 0], s: '√2', tex: '\\sqrt{2}' }, { t: 'seg', a: [0, 0], b: [1, 0], label: 'a', tex: 'a' }, { t: 'axis', x: [-1, 1], y: [0, 1], tex: { x: 'x', y: 'y', O: '\\mathrm{O}' } }] });
  ok(g0.indexOf('data-tex') < 0 && (g1.match(/data-tex=/g) || []).length === 5 && g1.indexOf('data-tex="\\sqrt{2}"') > 0, '図の 文字: tex の ある 部品だけ KaTeX の 印が 付く(問題の図は 変わらない)');
  // カードの 1行の 表示(エンジン): $ の 外は エスケープ、数式は KaTeX、$ が 奇数なら 文字のまま、KaTeX が なければ 文字のまま
  if (KX) {
    const h = M.cardLineHTML('a < b の とき $x^2$', KX);
    ok(h.indexOf('a &lt; b の とき ') === 0 && h.indexOf('class="katex"') > 0, 'カードの 行: 文字は エスケープ、$…$ は KaTeX');
    ok(M.cardLineHTML('$x^2', KX) === '$x^2' && M.cardLineHTML('<b>$x$</b>', null) === '&lt;b&gt;$x$&lt;/b&gt;', 'カードの 行: $ が 対に ならない・KaTeX が ない ときは 文字のまま');
    ok(M.cardLineHTML('$\\frac{1}{$', KX).indexOf('katex-error') > 0, 'カードの 行: 書き方の まちがいでも 止まらない(赤い 文字で 出る)');
  }
})();

/* ============================================================
 * 問題の 重さ(2026-12-24 先生の指示):暗算で 解ける 数か。ザコは 1問1手、ボスは 2〜3手
 * WEIGHT に 書いた 型だけを 調べる(直した コースから 順に 足す)。答えは、問題文と 図の 文字だけから 別の 計算で 出し直す
 * ============================================================ */
const WEIGHT = {
  'suu1-3gakki-gakunenmatsu': {
    one: ['g-ratio', 'ac-side', 'ac-use', 'rel-pick', 'rel-sq', 'rel-root', 'rel-tan1', 'ob-sq', 'ob-root', 'ob-tan'],      // 1手(ザコに 出してよい)
    many: ['ac-ratio', 'ac-use{"boss":1}', 'rel-sc', 'rel-tan', 'ob-rel'],                                             // 2〜3手(ボス だけ)
    readOnly: ['g-ratio'],                                                                                          // 図を 読むだけ(分母の きまりの 外)
    shortRoot: ['rel-pick', 'rel-sq', 'rel-root', 'rel-tan1', 'ob-sq', 'ob-root', 'ob-tan'],                          // 答えに 2√2 のように √ の中を 簡単に する形を 出さない(種類は 15 以上)
    plainHalf: ['g-ratio', 'rel-pick|rel-sq|rel-root|rel-tan1', 'ob-sq|ob-root|ob-tan'], plainFoes: ['c_kani', 'c_golem', 'c_robo', 't_gar'], field: 'east'
  },
  /* 数学A(整数)は 数の きまりが ちがうので、下の weightTestsA で 調べる(own)。paper = 魔王の城だけに 出す 計算用紙の 問題 */
  'suuA-3gakki-gakunenmatsu': {
    own: true,
    one: ['soinsuu-big', 'kouyaku-big', 'fac-gcd', 'div-eq', 'gj-fill', 'gj-gcd', 'coprime-list', 'coprime-select', 'coprime-count'],
    many: ['soinsuu-big{"boss":1}', 'kouyaku-big{"boss":1}', 'gj-fill{"boss":1}', 'gj-gcd{"boss":1}', 'coprime-list{"boss":1}', 'coprime-select{"boss":1}', 'coprime-count{"boss":1}'], bossOne: ['fac-gcd', 'div-eq'],      // bossOne: ボスも 同じ 問題で よい 型
    paper: ['soinsuu-big{"paper":1}', 'kouyaku-big{"paper":1}', 'fac-gcd{"paper":1}', 'div-eq{"paper":1}', 'gj-fill{"paper":1}', 'gj-gcd{"paper":1}', 'coprime-select{"paper":1}', 'coprime-count{"paper":1}'],
    maouOne: ['fac-gcd', 'gj-fill', 'gj-gcd', 'coprime-count'],      // 魔王の 第1形態には 1手の 問題も 出す
    same: {'coprime-select':'8s3u5u','coprime-count':'ddr4s1'},      // 前の 版(2026-12-25 の 直す 前)の opt なしと 同じ 問題か(500 問の 指紋)
    light: ['mori', 'cave', 'tower'], last: 'castle'
  },
  /* 数学II(微分法と積分法)は 式の 問題なので、下の weightTestsB で 調べる(own)。積分の神殿の 型と 城は PAPER と paperTestsB */
  'suu2-3gakki-gakunenmatsu': {
    own: true,
    one: ['d-rate', 'd-lim', 'd-diff', 'd-t', 'd-fa', 'd-def', 't-on', 't-from-a', 't-from', 'z-table', 'z-ext', 'z-graph', 'z-max', 'z-root', 'z-coef'], bossOne: ['d-lim', 'd-t'], train: ['d-def', 'z-coef'],      // train: opt なしは にがて特訓だけに 出る 型
    many: ['d-rate{"boss":1}', 'd-diff{"boss":1}', 'd-fa{"boss":1}', 'd-def{"boss":1}', 't-on{"boss":1}', 't-from-a{"boss":1}', 't-from{"boss":1}', 'z-table{"boss":1}', 'z-ext{"boss":1}', 'z-graph{"boss":1}', 'z-max{"boss":1}', 'z-root{"boss":1}', 'z-coef{"boss":1}'],
    paper: ['d-rate{"paper":1}', 'd-diff{"paper":1}', 'd-fa{"paper":1}', 't-on{"paper":1}', 't-from{"paper":1}', 'z-ext{"paper":1}', 'z-max{"paper":1}', 'z-root{"paper":1}', 'z-coef{"paper":1}'], spare: ['d-def{"paper":1}', 't-from-a{"paper":1}', 'z-table{"paper":1}', 'z-graph{"paper":1}'],      // spare: 作って あるが、今は どの 敵も 出さない
    same: {'d-rate':'ubi13a','d-diff':'1loyc5z','d-fa':'mldzh7','d-def':'4vx1vs','t-from-a':'9sf2ad','t-from':'12deiw5'}, sameFrom: 2500,      // 前の 版(2026-12-25 の 直す 前)の opt なしと 同じ 問題か(2500 番から 500 問の 指紋。昨年度の 数を 引き直すように した 種を ふくまない 所)
    /* 塔と t-on も 同じ。解説の 書き方((x - (-3)) → (x + 3))だけは 変えたので、解説の ほかを くらべる。[指紋, 何番から] */
    sameZ: { 't-on': ['1vimchi', 2500], 'z-table': ['pov4yj', 500], 'z-ext': ['gwn9gg', 500], 'z-graph': ['1qx0qcl', 500], 'z-max': ['vrl1th', 1500], 'z-root': ['9sp0mx', 300] },
    maouOne: ['d-fa', 't-on', 'z-ext', 'z-root'],      // 魔王の 第1形態には 1手の 問題も 出す
    light: ['mori', 'cave', 'tower'], last: 'castle'
  }
};
(function weightTests() {
  const J = JSON.stringify, keyOf = r => typeof r === 'string' ? r : r.type + J(r.opt), idOf = r => typeof r === 'string' ? r : r.type;
  const val = s => { const v = U.parseValue(String(s).replace(/[{} ]/g, '')); return v ? v.num : NaN; }, near = (a, b) => Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b));
  /* 図の 直角三角形(A・B・C の 点)で、辺の まん中に いちばん 近い 文字を その 辺の 長さと 読む */
  const sidesOf = function (f) {
    const pt = {}, out = {}; f.items.forEach(i => { if (i.t === 'point') pt[i.label] = i.p; });
    f.items.filter(i => i.t === 'text').forEach(i => { let best = null; [['BC', 'B', 'C'], ['CA', 'C', 'A'], ['AB', 'A', 'B']].forEach(e => { const d = Math.hypot(i.p[0] - (pt[e[1]][0] + pt[e[2]][0]) / 2, i.p[1] - (pt[e[1]][1] + pt[e[2]][1]) / 2); if (!best || d < best.d) best = { d: d, n: e[0] }; }); out[best.n] = val(i.s); });
    return out;
  };
  /* 三平方の定理で 3辺を そろえる */
  const full = s => { const o = Object.assign({}, s); if (!('AB' in o)) o.AB = Math.sqrt(o.BC * o.BC + o.CA * o.CA); if (!('BC' in o)) o.BC = Math.sqrt(o.AB * o.AB - o.CA * o.CA); if (!('CA' in o)) o.CA = Math.sqrt(o.AB * o.AB - o.BC * o.BC); return o; };
  const trig = { sin: s => s.BC / s.AB, cos: s => s.CA / s.AB, tan: s => s.BC / s.CA };
  /* 「sin A = …」などの 条件に 合う 角を 0.001° ごとに さがして 二分法で つめ、きかれた 値を 角から 計算する(公式を 使わない) */
  const angleSolve = function (q) {
    const lo = /90° < θ/.test(q.text) ? 90 : 0, hi = lo + 90, F = { sin: d => Math.sin(d * Math.PI / 180), cos: d => Math.cos(d * Math.PI / 180), tan: d => Math.tan(d * Math.PI / 180) }, conds = [];
    q.text.split('のとき')[0].replace(/(sin|cos|tan)(\^2)?\s?[Aθ] = (-?(?:\{[^}]*\}|[\d√]+))/g, (m, f, p, v) => { conds.push([f, p ? 2 : 1, val(v)]); return m; });
    if (!conds.length) return null;
    const g = d => Math.pow(F[conds[0][0]](d), conds[0][1]) - conds[0][2]; let a = lo + 1e-6, b = hi - 1e-6; if (g(a) * g(b) > 0) return null;
    for (let i = 0; i < 80; i++) { const m = (a + b) / 2; if (g(a) * g(m) <= 0) b = m; else a = m; }
    const d = (a + b) / 2; if (!conds.every(c => Math.abs(Math.pow(F[c[0]](d), c[1]) - c[2]) < 1e-9)) return null;
    return q.form.split(',').map(p => { let m = /^\{1\/cos\^2A\}/.exec(p.trim()); if (m) return 1 / Math.pow(F.cos(d), 2); m = /^(sin|cos|tan)(\^2)?/.exec(p.trim()); return Math.pow(F[m[1]](d), m[2] ? 2 : 1); });
  };
  const solve = function (id, q) {
    if (id === 'ac-side') return [full(sidesOf(q.fig))[/辺 (BC|CA|AB)/.exec(q.text)[1]]];
    if (id === 'g-ratio' || id === 'ac-ratio') return [trig[/、(sin|cos|tan) A/.exec(q.text)[1]](full(sidesOf(q.fig)))];
    if (id === 'ac-use') {
      const L = +/(\d+) m (?:離れた|進んだ)/.exec(q.text)[1], d = +/(\d+)°/.exec(q.text)[1], eye = /目の高さ/.test(q.text) ? 1.5 : 0, f = /見上げた/.test(q.text) ? 'tan' : /高くなった/.test(q.text) ? 'sin' : 'cos';
      return [Math.round((L * Math[f](d * Math.PI / 180) + eye) * 10) / 10];
    }
    return angleSolve(q);
  };
  /* 分数の 分母。sin^2 など 2乗の 値は 4・9・16・25(2〜5 の 2乗)まで。有理化で 出る 分母は きまりの 外だが、今は 5 を こえる ものが ない ので 例外を 書いていない */
  const dens = s => { const o = []; String(s).replace(/(\d*√\d+|\d+)\/(\d+)/g, (m, a, b) => { o.push([a, +b, m]); return m; }); return o; };
  Object.keys(WEIGHT).filter(cid => !WEIGHT[cid].own).forEach(function (cid) {
    const C = M.courses[cid], W = WEIGHT[cid], all = W.one.concat(W.many), ids = [...new Set(all.map(k => k.replace(/\{.*/, '')))], n0 = fails, refsOf = E => E.types.concat(E.phase2 ? E.phase2.types : []);
    section('問題の 重さ: ' + cid + '(直した型・足した型だけ)');
    const sheet = {}; Object.keys(C.dungeons).filter(d => C.dungeons[d].paper).forEach(d => C.dungeons[d].floors.forEach(f => f.enemies.concat(C.dungeons[d].boss).forEach(e => { sheet[e] = 1; })));      // 計算用紙の ダンジョンの 敵は paperTests で 調べる
    const zako = Object.keys(C.enemies).filter(id => !C.enemies[id].boss && !sheet[id]), uses = {};
    Object.keys(C.enemies).filter(e => !sheet[e]).forEach(e => refsOf(C.enemies[e]).forEach(r => { if (ids.indexOf(idOf(r)) >= 0) { (uses[keyOf(r)] = uses[keyOf(r)] || []).push(e); ok(all.indexOf(keyOf(r)) >= 0, e + ': ' + keyOf(r) + ' が WEIGHT の 表に ある'); } }));
    zako.forEach(e => refsOf(C.enemies[e]).forEach(r => { if (ids.indexOf(idOf(r)) >= 0) ok(W.one.indexOf(keyOf(r)) >= 0, e + '(ザコ)に 1手でない 型 ' + keyOf(r)); }));
    M.bossIds(C).filter(e => !sheet[e]).forEach(e => refsOf(C.enemies[e]).forEach(r => { if (ids.indexOf(idOf(r)) >= 0) ok(W.many.indexOf(keyOf(r)) >= 0, e + '(ボス)に 1手の 型 ' + keyOf(r)); }));
    ids.forEach(id => ok(W.one.indexOf(id) >= 0 || W.many.indexOf(id) >= 0, id + ': opt なし(にがて特訓で 出る 形)も 表に ある'));
    const N = 3000, plain = {}, kindsOf = {};
    all.forEach(function (k) {
      const id = k.replace(/\{.*/, ''), ref = k === id ? id : { type: id, opt: JSON.parse(k.slice(id.length)) }, read = W.readOnly.indexOf(id) >= 0, set = {}; let np = 0;
      ok(!!uses[k], k + ': どこかの 敵が 出す');
      for (let i = 0; i < N; i++) {
        const q = M.buildQuestion(C, ref, U.makeRng(i * 6271 + 17)), tag = k + ' #' + i, figT = ((q.fig && q.fig.items) || []).filter(x => x.t === 'text').map(x => x.s).join(' ');
        const src = [q.text, figT, q.explain.join(' '), q.answers.join(' ')].join(' ').replace(/√\{\{/g, '√ (').replace(/[{}]/g, '');
        set[M.qSig(q)] = 1; if ((q.text + figT + q.answers.join(' ')).indexOf('√') < 0) np++;
        // 1手の 型の 答えは 1つ
        if (W.one.indexOf(k) >= 0) ok(q.answers.length === 1, tag + ': 1手の 型は 答えが 1つ');
        // 答えを 別の 計算で
        const w = tryDo(tag + ' の 計算', () => solve(id, q)); ok(w && w.length === q.answers.length && w.every((x, j) => near(val(q.answers[j]), x)), tag + ': 答え ' + J(q.answers) + ' が 別の 計算 ' + J(w) + ' と 合わない「' + q.text + '」');
        if (W.shortRoot.indexOf(id) >= 0) ok(!/\d√/.test(q.answers.join()), tag + ': ザコの 答えに √ の中を 簡単に する形 ' + q.answers.join());
        // 分母
        if (!read) dens(src).forEach(d => { const sqv = d[0].indexOf('√') < 0 && [4, 9, 16, 25].indexOf(d[1]) >= 0; ok(d[1] <= 5 || sqv, tag + ': 分母が 大きい ' + d[2] + '「' + q.text + '」'); });
        if (!read) dens([q.text, q.answers.join(' ')].join(' ').replace(/[{}]/g, '')).forEach(d => ok(d[1] <= 5 || (/\^2/.test(q.text) && [9, 16, 25].indexOf(d[1]) >= 0), tag + ': 問題文か 答えの 分母が 大きい ' + d[2]));
        // 2けたの 2乗・大きい 数を 出さない(読むだけの 型と 小数の 型は のぞく)
        if (!read && id !== 'ac-use') { ok(!/(^|[^\d√.])\d{2,}\)?\^2/.test(src), tag + ': 2けたの 2乗「' + src + '」'); ok((src.replace(/\d+°/g, '').match(/\d+/g) || []).every(x => +x <= 29), tag + ': 大きい 数「' + src + '」'); }
        // 小数の かけ算は 10倍か 100倍だけ
        (src.match(/(\d+(?:\.\d+)?) × (\d+(?:\.\d+)?)/g) || []).forEach(m => { const p = m.split(' × '); if (m.indexOf('.') >= 0) ok(p.some(x => x === '10' || x === '100'), tag + ': 小数の かけ算 ' + m); });
        if (id === 'ac-use') ok(['10', '100'].indexOf(/(\d+) m (?:離れた|進んだ)/.exec(q.text)[1]) >= 0, tag + ': 長さは 10 m か 100 m');
      }
      kindsOf[k] = Object.keys(set).length; plain[id] = k === id ? np / N : plain[id]; ok(kindsOf[k] >= 10, k + ': 種類が 少なすぎる(' + kindsOf[k] + ')');
    });
    W.shortRoot.forEach(id => ok(kindsOf[id] >= 15, id + ': 種類が 15 以上(' + kindsOf[id] + ')'));
    W.plainHalf.forEach(g => { const l = g.split('|'), p = l.reduce((a, id) => a + plain[id], 0) / l.length; ok(p >= 0.5, g + ': √ の ない 問題が 半分 以上(' + p.toFixed(2) + ')'); });
    W.plainFoes.forEach(e => { const l = refsOf(C.enemies[e]).filter(r => ids.indexOf(idOf(r)) >= 0), p = l.reduce((a, r) => a + plain[idOf(r)], 0) / l.length; ok(p >= 0.5, e + ': √ の ない 問題が 半分 以上(' + p.toFixed(2) + ')'); });
    ok(C.zones[W.field].enemies.some(e => refsOf(C.enemies[e]).indexOf('g-ratio') >= 0), '草原に g-ratio');
    // 同じ 問題を 2回 続けて 出さない(戦闘の 次の 1問。敵ごとに 2000 問 続けて 作る)
    ok(C.noRepeat === true, 'noRepeat が ある'); let again = 0;
    Object.keys(C.enemies).forEach(function (e) { const refs = refsOf(C.enemies[e]).filter(r => sheet[e] || ids.indexOf(idOf(r)) >= 0); if (!refs.length) return; const R1 = U.makeRng(e.length * 977 + 5); let last = '';
      for (let i = 0; i < 2000; i++) { const q = M.freshQuestion(C, refs, () => R1.pick(refs), () => Math.floor(R1.next() * 4294967296), last), s = M.revenge.sig(q); if (s === last) again++; last = s; } });
    ok(again === 0, '同じ 問題が 2回 続いた(' + again + ' 回)');
    if (fails === n0) console.log('  種類の 数: ' + all.map(k => k + ' ' + kindsOf[k]).join('、') + '\n  √ の ない 割合: ' + ids.map(id => id + ' ' + (plain[id] || 0).toFixed(2)).join('、'));
  });
  ok(Object.keys(M.courses).every(id => !!M.courses[id].noRepeat === !!WEIGHT[id]), 'noRepeat は 重さを 直した コースだけ');
  /* 数学I 学年末の 草原の g-ratio・g-area(2026-12-25 先生の承認ずみ):公式を 1回 使えば できる、やさしい 数か。画面に 出る 文字と 図だけから 調べる */
  (function grassTests() {
    const C = M.courses['suu1-3gakki-gakunenmatsu'], N = 3000, n0 = fails, INT = ['3,4,5', '5,12,13', '8,15,17'], kr = {}, ka = {}, angs = { 30: 0, 90: 0, 150: 0 }; let whole = 0;
    section('草原の 基本問題: suu1-3gakki-gakunenmatsu(g-ratio・g-area)');
    for (let i = 0; i < N; i++) {
      const q = M.buildQuestion(C, 'g-ratio', U.makeRng(i * 6271 + 17)), tag = 'g-ratio #' + i, s = sidesOf(q.fig), f = (/、(sin|cos|tan) A/.exec(q.text) || [])[1], figT = q.fig.items.filter(x => x.t === 'text').map(x => x.s).join(' ');
      ok(['BC', 'CA', 'AB'].every(k => s[k] > 0) && near(s.BC * s.BC + s.CA * s.CA, s.AB * s.AB), tag + ': 直角三角形の 3辺 ' + figT);
      const all = [q.text, figT, q.hint, q.explain.join(' '), q.answers.join(' '), J(q.mistakes)].join(' '), key = [s.BC, s.CA].sort((a, b) => a - b).concat(s.AB).join();
      ok((all.match(/√\{?\d+/g) || []).every(r => r.replace('{', '') === '√3'), tag + ': √ は √3 だけ「' + all + '」');
      if (INT.indexOf(key) >= 0) { whole++; ok(all.indexOf('√') < 0, tag + ': 整数の 三角形に √'); } else ok(near(s.AB, 2) && near(Math.min(s.BC, s.CA), 1), tag + ': √ の ある 三角形は 辺が 1、√3、2 だけ ' + figT);
      ok(f !== 'tan' || s.CA % 1 === 0, tag + ': tan は 隣辺が 整数の ときだけ'); kr[f + s.BC.toFixed(3) + ',' + s.CA.toFixed(3)] = 1;
      const p = M.buildQuestion(C, 'g-area', U.makeRng(i * 6271 + 17)), t = /a = (\d+)、b = (\d+)、C = (\d+)° /.exec(p.text), tagA = 'g-area #' + i + '「' + p.text + '」'; ok(!!t, tagA + ': 問題文が 読める'); if (!t) continue;
      const a = +t[1], b = +t[2], c = +t[3]; angs[c]++; ka[[Math.min(a, b), Math.max(a, b), c]] = 1;      // a と b の 入れかえは 同じ 種類と 数える
      ok(p.answers.length === 1 && /^[1-9]\d*$/.test(p.answers[0]) && near(+p.answers[0], a * b * Math.sin(c * Math.PI / 180) / 2), tagA + ': 答えは いつも 整数 ' + p.answers);
      ok(a >= 2 && a <= 9 && b >= 2 && b <= 9 && c in angs && !(c === 30 && a * b === 12), tagA + ': a・b・C の 範囲');
    }
    const nr = Object.keys(kr).length, na = Object.keys(ka).length;
    ok(whole / N >= 0.7, 'g-ratio: 整数の 三角形が 7割 以上(' + (whole / N).toFixed(2) + ')'); ok(nr >= 15, 'g-ratio: 種類が 15 以上(' + nr + ')'); ok(na >= 15, 'g-area: 種類が 15 以上(' + na + ')');
    ok(Object.keys(angs).every(c => angs[c] / N >= 0.25), 'g-area: 3つの 角を 同じ くらい 出す ' + J(angs));
    if (fails === n0) console.log('  種類の 数: g-ratio ' + nr + '、g-area ' + na + '(a と b の 入れかえは 同じと 数える)\n  整数の 三角形の 割合: ' + (whole / N).toFixed(2) + '、角: ' + J(angs));
  })();
})();

/* 数学A 学年末の 約数の森・互除法の洞窟・互いに素の塔(2026-12-25 先生の承認ずみ)。
 * 出る 場所・数の 範囲・昨年度の 考査の数・答えを、画面に 出る 文字だけから 調べる(答えは 約数を 1から 順に ためす・引き算を くり返す などで 出し直す) */
(function weightTestsA() {
  const cid = 'suuA-3gakki-gakunenmatsu', C = M.courses[cid], W = WEIGHT[cid], n0 = fails, J = JSON.stringify;
  const keyOf = r => typeof r === 'string' ? r : r.type + J(r.opt), idOf = r => typeof r === 'string' ? r : r.type, refsOf = E => E.types.concat(E.phase2 ? E.phase2.types : []);
  section('問題の 重さ: ' + cid + '(約数の森・互除法の洞窟・互いに素の塔の 9つの型)');
  // 出る 場所
  const used = {}, see = (e, list, where) => refsOf(C.enemies[e]).filter(r => W.one.indexOf(idOf(r)) >= 0).forEach(r => { used[keyOf(r)] = r; ok(list.indexOf(keyOf(r)) >= 0, e + '(' + where + ')に 出さない 重さの 型 ' + keyOf(r)); });
  W.light.forEach(d => { C.dungeons[d].floors.forEach(f => f.enemies.forEach(e => see(e, W.one, 'ザコ'))); see(C.dungeons[d].boss, W.many.concat(W.bossOne), 'ボス'); });
  C.dungeons[W.last].floors.forEach(f => f.enemies.forEach(e => see(e, W.paper, '城の ザコ'))); see(C.dungeons[W.last].boss, W.paper.concat(W.maouOne), '魔王');
  const seen = {}; W.light.concat(W.last).forEach(d => C.dungeons[d].floors.forEach(f => f.enemies.concat(C.dungeons[d].boss).forEach(e => { seen[e] = 1; })));
  Object.keys(C.enemies).filter(e => !seen[e]).forEach(e => ok(!refsOf(C.enemies[e]).some(r => W.one.indexOf(idOf(r)) >= 0), e + ': 9つの型は 森・洞窟・塔・城だけに 出す'));
  W.one.concat(W.many, W.paper).forEach(k => ok(!!used[k], k + ': どこかの 敵が 出す'));
  // 昨年度の 考査の数は ここには 書かない(コースの 表を 読む)。STEP は それを 引き算の くり返しで 互除法に した ときの 途中の 式
  const srcA = require('fs').readFileSync(require('path').join(__dirname, '..', 'courses', cid + '.js'), 'utf8'), LAST = ((/const NG_PAIRS = \[([^\]]*)\]/.exec(srcA) || [])[1] || '').split("', '").map(x => (x.match(/\d+/g) || []).map(Number).sort((a, b) => a - b)), LAST1 = (/n !== (\d+) && n !== (\d+)/.exec(srcA) || []).slice(1).map(Number);
  const LAST2 = +(/n <= 9999 && n !== (\d+)/.exec(srcA) || [])[1];
  ok(LAST.length >= 14 && LAST.every(p => p.length === 2) && LAST1.length === 2 && LAST2 > 0, '昨年度の 数の 表が 読める');
  const isLast = (a, b) => LAST.some(p => p[0] === Math.min(a, b) && p[1] === Math.max(a, b));
  const divide = (a, b) => { let q = 0; while (a >= b) { a -= b; q++; } return [q, a]; }, chain = (a, b) => { const o = []; while (b > 0) { const d = divide(a, b); o.push([a, b, d[0], d[1]]); a = b; b = d[1]; } return o; };
  const STEP = {}; LAST.forEach(p => chain(p[1], p[0]).forEach(x => { STEP[x[0] + ',' + x[1]] = 1; }));
  const commons = (a, b) => { const o = []; for (let k = 1; k <= Math.min(a, b); k++) if (a % k === 0 && b % k === 0) o.push(k); return o; }, nums = t => (String(t).match(/\d+/g) || []).map(Number);
  const prod = t => t.split(' × ').reduce((v, x) => { const p = x.replace(/[{}]/g, '').split('^').map(Number); for (let i = 0; i < (p.length > 1 ? p[1] : 1); i++) v *= p[0]; return v; }, 1), prime = p => { if (p < 2) return false; for (let d = 2; d < p; d++) if (p % d === 0) return false; return true; };
  const fill = (f, a) => { let i = 0; return f.replace(/□/g, () => a[i++]); };
  /* もどり値: true か まちがいの 説明。m = 'one' | 'boss' | 'paper' */
  const check = function (id, m, q) {
    const top = m === 'paper' ? 999 : 100, a = q.answers, bad = [], need = (c, t) => { if (!c) bad.push(t); };
    if (id === 'soinsuu-big') {
      const n = nums(q.text)[0], body = fill(q.form, a).split(' = ')[1]; need(prod(body) === n, '積が もとの 数に ならない'); need(body.split(' × ').every(x => prime(nums(x)[0])), '素数で ない'); need(n <= top && (m !== 'paper' || n >= 100), '範囲 ' + n); need(LAST1.indexOf(n) < 0, '昨年度の 数');
      if (m === 'one') need(a.length === 1 && /\^\{□\}/.test(q.form), '指数 1つだけ');
    } else if (id === 'coprime-list') {
      const t = nums(q.text), n = m === 'one' ? t[0] : t[2], ks = q.choice.map(c => +c.text), good = ks.filter(k => commons(k, n).length === 1), hit = q.choice.filter(c => c.ok).map(c => +c.text); need(hit.join() === good.join(), '互いに素な数'); need(n <= 30, '範囲 ' + n); need(!ks.some(k => isLast(k, n)), '昨年度の 組'); need(q.multi, 'すべて 選ぶ 形');
      if (m === 'one') { need(t.length === 1 && ks.length === 6 && ks.every(k => k >= 2 && k <= 20 && k !== n), '2〜20 の 6個'); need(good.length >= 2 && good.length <= 4, '正解の 個数 ' + good.length); } else need(t[0] === 1 && t[1] === Math.min(n, 12) && ks.slice().sort((x, y) => x - y).join() === Array.from({ length: t[1] }, (_, i) => i + 1).join(), '1 から ' + t[1] + ' まで');
    } else if (id === 'coprime-select') {
      const ps = q.choice.map(c => nums(c.text)), good = ps.filter(p => commons(p[0], p[1]).length === 1); need(q.choice.every((c, i) => c.ok === (commons(ps[i][0], ps[i][1]).length === 1)), '互いに素な 組'); need(ps.every(p => !isLast(p[0], p[1])), '昨年度の 組');
      need(ps.every(p => Math.max(p[0], p[1]) <= (m === 'one' ? 50 : m === 'boss' ? 100 : 999) && Math.min(p[0], p[1]) >= 2), '範囲'); need(ps.length === (m === 'one' ? 3 : 5), '組の 数'); need(good.length >= 1 && good.length <= (m === 'one' ? 2 : 4), '正解の 個数 ' + good.length); need(m === 'paper' || q.multi, 'すべて 選ぶ 形');
    } else if (id === 'coprime-count') {
      const t = nums(q.text), n = t[2], fs = []; for (let p = 2; p <= n; p++) if (n % p === 0 && prime(p)) fs.push(p); let c = 0; for (let k = t[0]; k <= t[1]; k++) if (commons(k, n).length === 1) c++;
      need(a.length === 1 && +a[0] === c, '個数'); need(n !== LAST2, '昨年度の 数');
      if (m === 'one') { const e = q.expr.split(' = '); need(+e[0] === n && prod(e[1]) === n && e[1].split(' × ').every(x => prime(nums(x)[0])), '素因数分解'); need(n <= 50 && t[0] === 1 && (t[1] === 10 || t[1] === 12), '範囲'); need(q.mistakes.some(x => +x.answers[0] === c - 1), '1 を 数え忘れる 誤答'); }
      else { need(!q.expr, '素因数分解は 見せない'); need(t[0] === 2 && t[1] === 20, '範囲'); if (m === 'boss') need(n <= 100 && fs.length >= 2 && fs.length <= 3, 'N の 範囲'); else need(n <= 9999 && fs.length === 4 && fs.reduce((x, y) => x * y, 1) === n, '4つの 素数の 積'); }
    } else if (id === 'kouyaku-big') {
      const t = nums(q.text), com = commons(t[0], t[1]); need(!isLast(t[0], t[1]), '昨年度の 組'); need(Math.max(t[0], t[1]) <= (m === 'paper' ? 300 : m === 'boss' ? 99 : 100) && Math.min(t[0], t[1]) >= (m === 'paper' ? 1 : 8), '範囲');
      if (m === 'one') { need(a.length === 1 && +a[0] === com.length, '個数'); need(t[2] === com[com.length - 1] && t[2] <= 30, '最大公約数'); } else { if (m === 'boss') need(Math.min(t[0], t[1]) >= 10, '2けた'); need(q.choice.filter(c => c.ok).map(c => +c.text).sort((x, y) => x - y).join() === com.join(), '公約数'); }
    } else if (id === 'fac-gcd') {
      const l = q.expr.split('\n').map(x => x.split(' = ')), x = +l[0][0], y = +l[1][0], com = commons(x, y), g = com[com.length - 1]; need(l.every(p => prod(p[1]) === +p[0]), '素因数分解'); need(a.length === 1 && +a[0] === g, '最大公約数'); need(x <= top && y <= top && (m === 'paper' || g <= 20), '範囲'); need(!isLast(x, y), '昨年度の 組');
    } else if (id === 'div-eq') {
      const t = nums(q.text), d = divide(t[0], t[1]); need(+a[0] === d[0] && +a[1] === d[1], '商と 余り'); need(t[0] <= top, '範囲');
      if (m === 'one') { need(t[1] >= 11 && t[1] <= 30 && d[0] >= 2 && d[0] <= 6 && d[1] > 0, '割る数か 商の 範囲'); need(!isLast(t[0], t[1]) && !STEP[t[0] + ',' + t[1]], '昨年度の 数'); }
    } else if (id === 'gj-fill') {
      const t = nums(q.text), c = chain(t[0], t[1]); need(q.expr === c[0][0] + ' = ' + c[0][1] + ' × ' + c[0][2] + ' + ' + c[0][3], '1段目の 式'); need(t[0] <= top, '範囲'); need(!isLast(t[0], t[1]), '昨年度の 組');
      if (m === 'one') { need(a.length === 2 && +a[0] === c[1][0] && +a[1] === c[1][1], 'つぎの 割り算'); need(!STEP[t[0] + ',' + t[1]], '昨年度の 途中の 式'); } else { need(c.length === 3 && a.map(Number).join() === [c[1][2], c[1][3], c[2][2], c[2][1]].join(), '空欄'); }
    } else {
      const t = nums(m === 'one' ? q.expr : q.text), com = commons(t[0], t[1]), c = chain(t[0], t[1]); need(a.length === 1 && +a[0] === com[com.length - 1], '最大公約数'); need(t[0] <= top, '範囲'); need(!isLast(t[0], t[1]), '昨年度の 組');
      if (m === 'one') { need(c.length === 1 && t[2] === c[0][2] && t[3] === 0, '余り 0 の 式'); need(t[1] !== t[2], '割る数と 商が 同じ'); need(!STEP[t[0] + ',' + t[1]], '昨年度の 途中の 式'); } if (m === 'boss') need(c.length >= 2 && c.length <= 3, '2〜3段');
    }
    return bad.length ? bad.join('・') : true;
  };
  const kinds = {};
  Object.keys(used).forEach(function (k) {
    const id = idOf(used[k]), m = /paper/.test(k) ? 'paper' : /boss/.test(k) ? 'boss' : 'one', set = {}, stop = fails;
    for (let i = 0; i < 3000 && fails - stop < 5; i++) {
      const q = M.buildQuestion(C, used[k], U.makeRng(i * 6271 + 17)), tag = k + ' #' + i + '「' + q.text + '」', r = tryDo(tag, () => check(id, m, q)); set[M.qSig(q)] = 1;
      ok(r === true, tag + ': ' + r + ' 答え ' + J(q.answers || ''));
      if (m === 'paper') continue;
      const says = q.input === 'choice' ? q.choice.filter(c => !c.ok).map(c => c.msg).concat(q.missingMsg) : q.mistakes.map(x => x.msg);
      if (q.input !== 'choice') { ok(q.mistakes.length >= 1 && q.mistakes.length <= 3, tag + ': 誤答は 1〜3つ'); q.mistakes.forEach(x => ok(!x.msg.includes('。') && !(q.answers.length === 1 && nums(x.msg).indexOf(+q.answers[0]) >= 0), tag + ': ひとことは 1文で、答えを 書かない「' + x.msg + '」')); }
      ok(says.every(t => /直そう$/.test(t)), tag + ': ひとことは「どこを 見直すか」' + J(says));
    }
    kinds[k] = Object.keys(set).length; ok(kinds[k] >= 15, k + ': 種類が 15 以上(' + kinds[k] + ')');
  });
  // 塔の 型の 計算用紙の 問題は、直す 前の 問題と 1字も ちがわない(文・選択肢の 並び・答え・ひとこと・解説まで)
  Object.keys(W.same).forEach(function (id) { let h = 2166136261; for (let i = 0; i < 500; i++) { const t = J(M.buildQuestion(C, { type: id, opt: { paper: 1 } }, U.makeRng(i * 6271 + 17))); for (let j = 0; j < t.length; j++) h = Math.imul(h ^ t.charCodeAt(j), 16777619); } ok((h >>> 0).toString(36) === W.same[id], id + ': paper が 前の 版の 問題と ちがう'); });
  // 選ぶ 問題の 並び順は 毎回 かわる(同じ 選択肢でも 1番目が いつも 同じに ならない)
  ['coprime-list', 'coprime-select'].forEach(id => ['', 'boss'].forEach(b => { const at = {}; for (let i = 0; i < 300; i++) { const q = M.buildQuestion(C, b ? { type: id, opt: { boss: 1 } } : id, U.makeRng(i * 91 + 3)); at[q.choice.findIndex(c => c.ok)] = 1; } ok(Object.keys(at).length >= 2, id + b + ': 選択肢の 並び順が 固定'); }));
  // 同じ 問題を 2回 続けて 出さない
  let again = 0; Object.keys(C.enemies).forEach(function (e) { const refs = refsOf(C.enemies[e]), R1 = U.makeRng(e.length * 977 + 5); let last = ''; for (let i = 0; i < 500; i++) { const q = M.freshQuestion(C, refs, () => R1.pick(refs), () => Math.floor(R1.next() * 4294967296), last), s = M.revenge.sig(q); if (s === last) again++; last = s; } });
  ok(again === 0, '同じ 問題が 2回 続いた(' + again + ' 回)');
  if (fails === n0) console.log('  種類の 数: ' + Object.keys(kinds).map(k => k + ' ' + kinds[k]).join('、'));
})();

/* 数学A 学年末の 草原(2026-12-25 先生の承認ずみ): 30 までの 数が 中心の、いちばん 基本の 問題。
 * 数の 範囲・負の 数と 分数・種類の 数・昨年度の 数・答えを、画面に 出る 文字だけから 調べる(答えは 1から 順に ためす・引き算と 足し算を くり返す などで 出し直す) */
(function grassTestsA() {
  const cid = 'suuA-3gakki-gakunenmatsu', C = M.courses[cid], IDS = ['yaku-list', 'kouyaku', 'gcd-small', 'div-small', 'soinsuu', 'lcm-small', 'fx-sub'], n0 = fails, J = JSON.stringify, kinds = {}, idOf = r => typeof r === 'string' ? r : r.type;
  section('問題の 重さ: ' + cid + '(草原の 7つの 型)');
  const used = {}; Object.keys(C.zones).forEach(z => C.zones[z].enemies.forEach(e => C.enemies[e].types.forEach(r => { used[idOf(r)] = 1; }))); ok(J(Object.keys(used).sort()) === J(IDS.slice().sort()), '草原に 出る 型は この 7つ ' + J(Object.keys(used)));
  // 昨年度の 数は ここには 書かない(コースの 表を 読む)
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'courses', cid + '.js'), 'utf8'), LAST = {}, STEP = {}; ((/const NG_PAIRS = \[([^\]]*)\]/.exec(src) || [])[1] || '').split("', '").forEach(x => { let [a, b] = x.match(/\d+/g).map(Number).sort((p, q) => q - p); LAST[a + ',' + b] = LAST[b + ',' + a] = 1; while (b > 0) { STEP[a + ',' + b] = 1; let r = a; while (r >= b) r -= b; a = b; b = r; } });
  const LAST1 = (/n !== (\d+) && n !== (\d+)/.exec(src) || []).slice(1).map(Number); ok(Object.keys(LAST).length >= 28 && LAST1.length === 2, '昨年度の 数の 表が 読める');
  const divs = n => { const o = []; for (let k = 1; k <= n; k++) { let r = n; while (r >= k) r -= k; if (!r) o.push(k); } return o; }, commons = (a, b) => divs(a).filter(k => divs(b).indexOf(k) >= 0), prime = p => divs(p).length === 2, same = (a, b) => J(a) === J(b);
  const LO = { 'yaku-list': 10, soinsuu: 10 }, nums = t => (String(t).match(/\d+/g) || []).map(Number);
  IDS.forEach(function (id) {
    const set = {}, stop = fails;
    for (let i = 0; i < 3000 && fails - stop < 5; i++) {
      const q = M.buildQuestion(C, id, U.makeRng(i * 6271 + 17)), tag = id + ' #' + i + '「' + q.text + '」', t = nums(q.text), a = (q.answers || []).map(Number), pick = q.input === 'choice', bad = [], need = (c, w) => { if (!c) bad.push(w); };
      const hit = pick ? q.choice.filter(c => c.ok).map(c => +c.text).sort((x, y) => x - y) : [], miss = pick ? q.choice.filter(c => !c.ok).map(c => +c.text) : [];
      set[(id === 'kouyaku' || id === 'gcd-small' ? t.slice().sort((x, y) => x - y) : t).join()] = 1;      // 種類は 問題文の 数で 数える(選択肢だけの ちがいと、2つの 数の 入れかえは 数えない)
      need(!/[-−/√]/.test([q.text, q.expr || '', q.form || '', (q.answers || []).join(' '), (q.choice || []).map(c => c.text).join(' ')].join(' ')), '負の 数・分数'); need(pick || a.every(x => Number.isInteger(x) && x >= 1), '答えは 正の 整数');
      need(!/[-−]|\{/.test(q.explain.join(' ').replace(/\d+ - \d+ = \d+/g, '')), '解説に 負の 数・分数'); need(q.explain.length >= 2 && q.explain.length <= 3, '解説は 2〜3行');
      if (pick) need(q.multi && miss.length >= 2 && q.choice.length <= 12 && new Set(q.choice.map(c => c.text)).size === q.choice.length, 'すべて 選ぶ 形で、まちがいが 2つ 以上'); else need(q.mistakes.length >= 1 && q.mistakes.length <= 3 && q.mistakes.every(x => x.answers.every(v => /^\d+$/.test(v) && +v >= 1)), '誤答は 1〜3つで、正の 整数');
      if (id === 'yaku-list') { const d = divs(t[0]); need(t[0] >= 6 && t[0] <= 30 && d.length >= 3 && d.length <= 8, '範囲'); need(same(hit, d) && miss.every(k => d.indexOf(k) < 0), '約数'); }
      else if (id === 'kouyaku') { const d = commons(t[0], t[1]); need(t[0] !== t[1] && Math.max(t[0], t[1]) <= 30 && d.length >= 2 && d.length <= 4, '範囲'); need(same(hit, d) && miss.every(k => d.indexOf(k) < 0), '公約数'); need(!LAST[t[0] + ',' + t[1]], '昨年度の 組'); }
      else if (id === 'gcd-small') { const g = commons(t[0], t[1]).pop(); need(t[0] !== t[1] && Math.max(t[0], t[1]) <= 30 && g >= 2 && g <= 10, '範囲'); need(same(a, [g]), '最大公約数 ' + g); need(!LAST[t[0] + ',' + t[1]], '昨年度の 組'); }
      else if (id === 'div-small') { let k = 0, r = t[0]; while (r >= t[1]) { r -= t[1]; k++; } need(t[1] >= 2 && t[1] <= 9 && k >= 2 && k <= 9 && r >= 1, '範囲'); need(same(a, [k, r]), '商と 余り ' + k + ',' + r); need(!LAST[t[0] + ',' + t[1]] && !STEP[t[0] + ',' + t[1]], '昨年度の 数'); }
      else if (id === 'soinsuu') {
        const n = t[0], ps = divs(n).filter(prime); let j = 0, v = 1; const body = q.form.replace(/□/g, () => q.answers[j++]).split(' = ')[1].split(' × ').map(nums); body.forEach(x => { for (let e = 0; e < (x.length > 1 ? x[1] : 1); e++) v *= x[0]; });
        need(n >= 12 && n <= 60 && (ps.length === 2 || ps.length === 3) && ps.every(p => p <= 7), '範囲'); need(v === n && same(body.map(x => x[0]).sort((x, y) => x - y), ps), '素因数分解'); need(LAST1.indexOf(n) < 0, '昨年度の 数');
        if (/÷/.test(q.explain[0])) q.explain[0].split('、').forEach(x => { const l = nums(x); need(l[1] * l[2] === l[0], '解説の 割り算'); }); else need(/同じ素数/.test(q.explain[1]) === /\^/.test(q.form), '「同じ素数を」は 指数の ある ときだけ');
      } else if (id === 'lcm-small') { let m = t[1]; while (divs(m).indexOf(t[0]) < 0) m += t[1]; need(t[0] !== t[1] && Math.min(t[0], t[1]) >= 2 && Math.max(t[0], t[1]) <= 15 && m <= 30, '範囲'); need(same(a, [m]), '最小公倍数 ' + m); need(!LAST[t[0] + ',' + t[1]], '昨年度の 組'); }
      else {
        const m = /^x = (\d) のとき、方程式 (\d)x \+ (\d)y = (\d+) を満たす y を 求めよ。$/.exec(q.text); need(!!m, 'ax + by = c の 形');
        if (m) {
          const [x, p, r, c] = m.slice(1).map(Number), ys = []; for (let y = -60; y <= 60; y++) { let s = 0; for (let k = 0; k < x; k++) s += p; if (s + r * y === c) ys.push(y); }
          need([p, r].every(k => k >= 2 && k <= 5) && p !== r && x >= 1 && x <= 5 && ys[0] >= 1 && ys[0] <= 5, '範囲'); need(ys.length === 1 && same(a, ys), 'y = ' + ys); need(!LAST[p + ',' + r], '昨年度の 組');
        }
      }
      ok(!bad.length, tag + ': ' + bad.join('・') + ' 答え ' + J(pick ? hit : q.answers));
    }
    kinds[id] = Object.keys(set).length; ok(kinds[id] >= (LO[id] || 15), id + ': 種類が ' + (LO[id] || 15) + ' 以上(' + kinds[id] + ')');
  });
  if (fails === n0) console.log('  種類の 数: ' + IDS.map(k => k + ' ' + kinds[k]).join('、'));
})();

/* 画面の 式(3x^2 - {5/2}x、2(x - 1)^2、√3 など)→ 数。V = 文字の 値。読めない 式は エラー */
function mkVal(src, V) {
  const t = String(src).replace(/−/g, '-').replace(/ /g, ''); let i = 0; const bad = () => { throw new Error('読めない 式「' + src + '」'); };
  const expr = () => { let v = term(); while (t[i] === '+' || t[i] === '-') { const c = t[i++], w = term(); v = c === '+' ? v + w : v - w; } return v; };
  const term = () => { if (t[i] === '-') { i++; return -term(); } let v = pow(); while (i < t.length) { if (t[i] === '×') { i++; v *= pow(); } else if (/[\da-zA-Z({√]/.test(t[i])) v *= pow(); else break; } return v; };
  const pow = () => { let v = atom(); if (t[i] === '^') { i++; if (t[i] === '{') v = Math.pow(v, atom()); else if (/\d/.test(t[i])) v = Math.pow(v, +t[i++]); else bad(); } return v; };
  const atom = () => {
    const m = /^\d+(\.\d+)?/.exec(t.slice(i)); if (m) { i += m[0].length; return +m[0]; }
    const c = t[i++]; if (c === '√') return Math.sqrt(atom()); if (V && c in V) return V[c];
    if (c === '(') { const v = expr(); return t[i++] === ')' ? v : bad(); } if (c === '{') { let v = expr(); if (t[i] === '/') { i++; v /= expr(); } return t[i++] === '}' ? v : bad(); } return bad();
  };
  const v = expr(); return i === t.length && t ? v : bad();
}
/* 日本語・読点の 手前までの 式 */
const MK = "([^、。;ぁ-んァ-ヶー一-龥]+)", mkCut = s => s.replace(/\s*\([^()]*≦.*$/, '').trim(), slopeAt = (f, x) => { const h = 1e-3; return (-f(x + 2 * h) + 8 * f(x + h) - 8 * f(x - h) + f(x - 2 * h)) / (12 * h); };
const nearB = (a, b) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
/* 1つの 文字の 式 → 係数 [x^3, x^2, x, 定数](3次まで。それより 高い 次数や、読めない 式は null) */
function mkPoly(src) {
  try { const f = x => mkVal(src, { x: x, t: x, h: x, a: x }), c0 = f(0), c2 = (f(1) + f(-1)) / 2 - c0, s = (f(1) - f(-1)) / 2, c3 = (f(2) - c0 - 4 * c2 - 2 * s) / 6, c = [c3, c2, s - c3, c0]; return [3, -4, 5].every(x => nearB(((c[0] * x + c[1]) * x + c[2]) * x + c[3], f(x))) ? c.map(x => Math.round(x * 1e6) / 1e6 + 0) : null; } catch (e) { return null; }
}

/* 数学II 学年末: 解説の「f'(x) = …」「y' = …」「f'(2) = …」が、もとの 関数を 微分した 値と 本当に 等しいか(2026-12-25 先生の指示。全部の型)。
 * もとの 関数は 問題文か 解説の「f(x) = …」「y = …」「V = …」から 読む。読めない ときは 失敗に する(だまって とばさない) */
(function explainDeriv() {
  const cid = 'suu2-3gakki-gakunenmatsu', C = M.courses[cid], W = WEIGHT[cid], n0 = fails, XS = [-2.3, -0.7, 0.4, 1.9, 3.1], count = {};
  section('解説の 微分の 式: ' + cid);
  const check = function (q) {
    const src = (q.text + ' ; ' + (q.expr || '')).replace(/\n/g, ' ; '), ex = q.explain, all = src + ' ; ' + ex.join(' ; '), bad = []; let n = 0;
    const solved = (/より a = (-?\d+)/.exec(all) || [])[1], unknown = /定数 a/.test(q.text) && q.answers ? +q.answers[0] : +solved;
    const same = (e, f, what) => { n++; if (!(nearB(e, f))) bad.push(what + '(' + e + ' と ' + f + ')'); };
    const defOf = function (N, own) {      // もとの 関数。own: 解説の 中の 式も 見る
      const m = new RegExp('(?:^|[^A-Za-z\'])' + N + (/[fF]/.test(N) ? '\\(x\\)' : '') + ' = ' + MK).exec(own ? all : src) || (N === 'y' ? new RegExp('方程式 (.+?) = 0').exec(src) : null);
      return m ? mkCut(m[1]).split(' = ')[0] : null;
    };
    ex.forEach(function (line) {
      line.replace(new RegExp("([fyVSsF])'(?:\\(([^()]*)\\))? = " + MK, 'g'), function (whole, N, arg, rhs) {
        const parts = mkCut(rhs).split(' = '), given = new RegExp(N + "'" + (N === 'y' ? '' : '\\(x\\)') + ' = (?!0 )' + MK).exec(src), lim = /'\((-?\d+)\) = lim_\{h→0\} \((.+)\)/.exec(q.expr || ''), def = given || (lim && !defOf(N)) ? null : defOf(N) || defOf(N, true);
        const at = (x, a) => given ? mkVal(mkCut(given[1]), { x: x, a: a }) : lim && !def ? mkVal(lim[2], { h: 0 }) : slopeAt(u => mkVal(def, { x: u, t: u, a: a }), x);
        if (!def && !given && !lim) { bad.push('もとの 関数が 読めない「' + whole + '」'); return whole; }
        const zero = parts.join() === '0' && !arg && /' = 0 より (?:x|t) = ([^、]+)/.exec(line); if (zero) { same(0, at(mkVal(zero[1])), '「' + zero[0] + '」'); return whole; }      // 「S' = 0 より t = √3」は、その 値で 0 に なるか
        parts.forEach(function (p) {
          const l = /^lim_\{h→0\}\s*\((.+)\)$/.exec(p.trim()), e = l ? l[1] : p, sym = /a/.test(e), x0 = arg === undefined || arg === 'x' ? null : arg === 'a' ? 'a' : +arg;
          if (x0 === null) XS.forEach(x => (sym ? [1.37, -2.6] : [unknown]).forEach(a => same(mkVal(e, { x: x, t: x, a: a }), at(x, a), '「' + whole + '」')));
          else if (x0 === 'a' && sym) XS.forEach(x => same(mkVal(e, { a: x }), at(x), '「' + whole + '」')); else same(mkVal(e, { h: 0 }), at(x0 === 'a' ? +solved : x0, unknown), '「' + whole + '」');
        }); return whole;
      });
      /* 「両辺を x で 微分して f(x) = …」(定積分で 表された 関数) */
      const d = new RegExp('両辺を x で 微分して f\\(x\\) = ' + MK).exec(line), r = d && new RegExp('dt = ' + MK).exec(src); if (d) XS.forEach(x => same(mkVal(d[1].trim(), { x: x }), slopeAt(u => mkVal(r[1].trim(), { x: u }), x), '「' + d[0] + '」'));
    });
    count.n = n; return bad;
  };
  const refs = Object.keys(C.types).concat([].concat(W.many, W.paper, W.spare).map(k => ({ type: k.replace(/\{.*/, ''), opt: JSON.parse(k.replace(/^[^{]*/, '')) }))), seen = {};
  refs.forEach(function (r) {
    const k = typeof r === 'string' ? r : r.type + JSON.stringify(r.opt), stop = fails; let got = 0;
    for (let i = 0; i < 300 && fails - stop < 3; i++) {
      const q = M.buildQuestion(C, r, U.makeRng(i * 6271 + 17)), tag = k + ' #' + i, bad = tryDo(tag, () => check(q)); if (!bad) continue; got += count.n;
      ok(!bad.length, tag + ': 解説の 微分の 式が ちがう ' + bad.slice(0, 2).join('・') + '「' + q.text + (q.expr || '') + '」');
      ok(/'/.test(q.explain.join().replace(/\(x\^n\)'/g, '')) ? count.n > 0 || !/[fyVSsF]'(\([^()]*\))? = /.test(q.explain.join()) : true, tag + ': 調べて いない 式が ある');
      if (/^(d-|t-|z-coef|hx-slope)/.test(k)) ok(!(/paper/.test(k) ? /(^|[^\d.])1[a-z]/ : /(^|[^\d.])1[a-z]|[+-] 0(?![\d.])|[+-] -/).test([q.text, q.expr || '', q.hint].concat(q.explain).join(' ; ')), tag + ': 1x・+ 0・+ -3 の ような 書き方「' + q.explain.join(' / ') + '」');
      if (k === 'z-coef') ok(+q.answers[0] !== 0 && !/x = 0 で/.test(q.text), tag + ': a = 0 に なる 問題を 出さない');
    }
    if (got) seen[k] = 1;
  });
  if (fails === n0) console.log('  微分の 式を 調べた 型: ' + Object.keys(seen).join('、'));
})();

/* 数学II 学年末の 草原(2026-12-25 先生の承認ずみ): 公式を 1回 使えば できる 基本の 問題。
 * 負の 数と 分数・数の 範囲・種類の 数・昨年度の 数・答えを、画面に 出る 文字だけから 調べる(答えは 数値での 傾きと、細かく 分けた 面積で 出し直す) */
(function grassTestsB() {
  const cid = 'suu2-3gakki-gakunenmatsu', C = M.courses[cid], IDS = ['g-pow', 'g-fa', 'g-int', 'g-def'], n0 = fails, J = JSON.stringify, kinds = {}, idOf = r => typeof r === 'string' ? r : r.type, refsOf = E => E.types.concat(E.phase2 ? E.phase2.types : []);
  section('問題の 重さ: ' + cid + '(草原の 4つの 型)');
  const grass = [].concat(...Object.keys(C.zones).map(z => C.zones[z].enemies)), used = {};
  Object.keys(C.enemies).forEach(e => refsOf(C.enemies[e]).forEach(r => { const g = grass.indexOf(e) >= 0; if (g) used[idOf(r)] = 1; ok(g === (IDS.indexOf(idOf(r)) >= 0), e + ': 草原の 型 ' + idOf(r) + ' は 草原だけ、草原には 草原の 型だけ'); }));
  IDS.forEach(id => ok(!!used[id], id + ': 草原の 敵が 出す'));
  // 昨年度の 数は ここには 書かない(コースの NG_ の 表を 読む)
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'courses', cid + '.js'), 'utf8'), NG = {}; src.replace(/\bNG_(\w+) = (\[[^\]]*\])/g, (m, n, a) => { NG[n] = JSON.parse(a.replace(/'/g, '"')); return m; });
  ok(['TAN', 'FROM', 'CUBIC', 'LINE', 'FA', 'DIFF', 'T', 'INDEF', 'DEF'].every(n => NG[n] && NG[n].length), '昨年度の 数の 表が 読める');
  const fnOf = s => s.split('|')[0], pastFn = [].concat(NG.TAN, NG.FROM, NG.CUBIC, NG.LINE, NG.FA, NG.DIFF, NG.T).map(fnOf), keyP = c => { const d = c.slice(); while (d.length > 1 && d[0] === 0) d.shift(); return d.join(); };
  const area = (f, b) => { let s = 0; for (let i = 0; i < 4000; i++) s += f((i + 0.5) * b / 4000) * b / 4000; return s; }, fill = q => { let i = 0; return q.form.replace(/□/g, () => q.answers[i++]); };
  IDS.forEach(function (id) {
    const set = {}, part = [0, 0, 0]; let one = 0;
    for (let i = 0; i < 3000; i++) {
      const q = M.buildQuestion(C, id, U.makeRng(i * 6271 + 17)), X = q.expr || '', tag = id + ' #' + i + '「' + q.text + X + '」', bare = X.replace(/^∫(_\{0\}\^\{\d\})?/, ''); let m;
      set[M.qSig(q)] = 1;
      ok(!/[-−/√]/.test([q.text, X, q.answers.join(' '), q.form].join(' ')), tag + ': 負の 数・分数を 出さない ' + q.answers); ok(q.answers.every(a => /^\d+$/.test(a) && +a >= 1), tag + ': 答えは 正の 整数 ' + q.answers);
      ok(!/(^|[^\d.])1x|\+ 0(?!\d)|x\^\{?1\}?(?!\d| -)/.test([q.text, X, fill(q)].concat(q.explain).join(' ; ')), tag + ': 1x・+ 0・x^1 の ような 書き方「' + fill(q) + ' / ' + q.explain.join(' / ') + '」');
      ok(q.mistakes.length >= 1 && q.mistakes.length <= 3 && q.mistakes.every(x => /見直そう$/.test(x.msg) && x.msg.indexOf('。') < 0), tag + ': 誤答は 1〜3つ、ひとことは「…見直そう」の 1文'); ok(q.explain.length <= 2, tag + ': 解説は 2行まで');
      if (id === 'g-pow') {
        ok(!!(m = /^y = (\d?)x\^(\d)(?: \+ (\d))?$/.exec(X)), tag + ': 式の 形'); if (!m) continue; const k = +(m[1] || 1), n = +m[2];
        ok(m[3] || k > 1 ? k <= 5 && n >= 2 && n <= 3 : n >= 2 && n <= 5, tag + ': 数の 範囲'); part[m[3] ? 2 : k > 1 ? 1 : 0]++;
        ok(q.answers.length === (n === 2 ? 1 : 2), tag + ': 答えが □x の ときは 指数の 空欄を 出さない'); const f = x => mkVal(X.slice(4), { x: x }), g = fill(q).split(' = ')[1];
        ok([0.5, 1.7, 2.4].every(x => nearB(mkVal(g, { x: x }), slopeAt(f, x))), tag + ': 答え ' + g + ' が 傾きと 合わない'); const p = [0, 0, 0, 0]; if (n <= 3) { p[3 - n] = k; p[3] = +(m[3] || 0); ok(pastFn.indexOf(keyP(p)) < 0, tag + ': 昨年度の 問題'); }
      } else if (id === 'g-fa') {
        ok(!!(m = /^f'\(x\) = (\d)x \+ (\d) のとき、f'\((\d)\) を 求めよ。$/.exec(q.text)), tag + ': 微分した 式を 見せて 代入する'); if (!m) continue;
        ok(+m[3] >= 1 && +m[3] <= 5 && +q.answers[0] <= 30, tag + ': 数の 範囲'); let s = +m[2]; for (let j = 0; j < +m[3]; j++) s += +m[1]; ok(+q.answers[0] === s, tag + ': 答え ' + q.answers + ' が ' + s + ' と 合わない');
      } else {
        const f = x => mkVal(bare.replace(/ dx$/, ''), { x: x }), p = mkPoly(bare.replace(/ dx$/, '')), k = p && keyP(p);
        if (id === 'g-int') {
          const F = fill(q).replace(/ \+ C$/, ''), c = /^(\d*)x/.exec(F); ok(c && c[1] !== '1' && +(c[1] || 1) <= 5, tag + ': 係数は 5 まで。1 は 書かせない ' + F); if (F[0] === 'x') one++;
          ok([0.5, 1.7, 2.4].every(x => nearB(slopeAt(u => mkVal(F, { x: u }), x), f(x))), tag + ': 答え ' + F + ' を 微分しても もどらない'); ok(!k || NG.INDEF.indexOf(k) < 0, tag + ': 昨年度の 問題');
        } else {
          ok(!!(m = /^∫_\{0\}\^\{([123])\} /.exec(X)), tag + ': 下端は 0、上端は 1〜3'); if (!m) continue; ok(+q.answers[0] <= 30, tag + ': 答えは 30 まで');
          ok(Math.abs(area(f, +m[1]) - +q.answers[0]) < 1e-3, tag + ': 答え ' + q.answers + ' が 面積と 合わない'); ok(!!k && NG.DEF.indexOf(k + '|0,' + m[1]) < 0 && (/x/.test(bare.replace(/dx$/, '')) || NG.INDEF.indexOf(k) < 0), tag + ': 昨年度の 問題');
        }
      }
    }
    kinds[id] = Object.keys(set).length; ok(kinds[id] >= 15, id + ': 種類が 15 以上(' + kinds[id] + ')');
    if (id === 'g-pow') ok(part.every(x => x > 850 && x < 1150), 'g-pow: 3つの 形を 同じくらい 出す(' + part + ')'); if (id === 'g-int') ok(one > 0, 'g-int: x^□ + C の 形も 出る');
  });
  if (fails === n0) console.log('  種類の 数: ' + IDS.map(k => k + ' ' + kinds[k]).join('、'));
})();

/* 数学II 学年末の 微分の森・接線の洞窟・極値の塔(2026-12-25 先生の承認ずみ)。
 * 出る 場所・数の 範囲・昨年度の 数・答えを、画面に 出る 文字だけから 調べる(答えは 値の 差・数値での 傾き・重解・総当たりで 出し直す) */
(function weightTestsB() {
  const cid = 'suu2-3gakki-gakunenmatsu', C = M.courses[cid], W = WEIGHT[cid], n0 = fails, J = JSON.stringify;
  const keyOf = r => typeof r === 'string' ? r : r.type + J(r.opt), idOf = r => typeof r === 'string' ? r : r.type, refsOf = E => E.types.concat(E.phase2 ? E.phase2.types : []), refOf = k => k.indexOf('{') < 0 ? k : { type: k.replace(/\{.*/, ''), opt: JSON.parse(k.replace(/^[^{]*/, '')) };
  section('問題の 重さ: ' + cid + '(微分の森・接線の洞窟・極値の塔の 15 の型)');
  // 出る 場所
  const used = {}, see = (e, list, where) => refsOf(C.enemies[e]).filter(r => W.one.indexOf(idOf(r)) >= 0).forEach(r => { used[keyOf(r)] = 1; ok(list.indexOf(keyOf(r)) >= 0, e + '(' + where + ')に 出さない 重さの 型 ' + keyOf(r)); }), seen = {};
  W.light.forEach(d => { C.dungeons[d].floors.forEach(f => f.enemies.forEach(e => see(e, W.one, 'ザコ'))); see(C.dungeons[d].boss, W.many.concat(W.bossOne), 'ボス'); });
  C.dungeons[W.last].floors.forEach(f => f.enemies.forEach(e => see(e, W.paper, '城の ザコ'))); see(C.dungeons[W.last].boss, W.paper.concat(W.maouOne), '魔王');
  W.light.concat(W.last).forEach(d => C.dungeons[d].floors.forEach(f => f.enemies.concat(C.dungeons[d].boss).forEach(e => { seen[e] = 1; })));
  Object.keys(C.enemies).filter(e => !seen[e]).forEach(e => ok(!refsOf(C.enemies[e]).some(r => W.one.indexOf(idOf(r)) >= 0), e + ': 15 の型は 森・洞窟・塔・城だけに 出す'));
  W.one.concat(W.many, W.paper).filter(k => W.train.indexOf(k) < 0).forEach(k => ok(!!used[k], k + ': どこかの 敵が 出す'));
  // 昨年度の 数は ここには 書かない(コースの NG_ の 表を 読む)
  const srcB = require('fs').readFileSync(require('path').join(__dirname, '..', 'courses', cid + '.js'), 'utf8'), NG = {}; srcB.replace(/\bNG_(\w+) = (\[[^\]]*\])/g, (m, n, a) => { NG[n] = JSON.parse(a.replace(/'/g, '"')).map(x => x.split('|')); return m; });
  ok(['POLY', 'LIM', 'TAN', 'FROM', 'CUBIC', 'COEF', 'LINE', 'FA', 'PROD', 'SQ', 'T', 'DIFF'].every(n => NG[n] && NG[n].length), '昨年度の 数の 表が 読める');
  const co = s => { const c = s.split(',').map(Number); while (c.length < 4) c.unshift(0); return c; }, eq = (p, s) => !!p && co(s).every((x, i) => nearB(x, p[i])), at = (p, x) => ((p[0] * x + p[1]) * x + p[2]) * x + p[3], dat = (p, x) => (3 * p[0] * x + 2 * p[1]) * x + p[2];
  const pastFns = [].concat(NG.TAN, NG.FROM, NG.CUBIC, NG.LINE, NG.FA, NG.DIFF, NG.T).map(x => x[0]), mul = (a, b) => [0, a[0] * b[0], a[0] * b[1] + a[1] * b[0], a[1] * b[1]];
  /* 問題文の 関数(係数に 直した もの) */
  const fns = q => { const o = [], s = q.text + ' ; ' + (q.expr || ''); s.replace(new RegExp("(?:^|[^A-Za-z'])(?:y|f\\(x\\)) = " + MK, 'g'), (m, e) => { const p = mkPoly(mkCut(e)); if (p) o.push(p); return m; }); const e = /方程式 (.+?) = 0/.exec(q.text), p = e && mkPoly(e[1]); if (p) o.push(p); return o; };
  const pt = t => { const m = /点 \((-?\d+), (-?\d+)\)/.exec(t); return m && [+m[1], +m[2]]; };
  /* 昨年度の 数と 同じ 問題か。もどり値: 表の 名前か '' */
  const past = function (q) {
    const F = fns(q), T = q.text, X = q.expr || '', P = pt(T); let m = /(-?\d+) から (-?\d+) まで/.exec(T), v = /f\((-?\d+)\) = (-?\d+)、f\((-?\d+)\) = (-?\d+) で/.exec(T);
    if (m && NG.POLY.some(z => +z[1] === +m[1] && +z[2] === +m[2] && (F.some(p => eq(p, '1,0,0')) || (v && +v[2] === v[1] * v[1] && +v[4] === v[3] * v[3])))) return 'POLY';
    if ((m = /lim_\{h→0\} \((.+)\)$/.exec(X)) && NG.LIM.some(z => eq(mkPoly(m[1]), z.slice().reverse().join()))) return 'LIM';
    if (P && /における 接線/.test(T) && NG.TAN.some(z => +z[1] === P[0] && F.some(p => eq(p, z[0])))) return 'TAN';
    if (P && (m = /傾きは (-?\d+) で/.exec(T)) && NG.TAN.some(z => { const p = co(z[0]); return +z[1] === P[0] && at(p, P[0]) === P[1] && dat(p, P[0]) === +m[1]; })) return 'TAN';
    if (P && /から 放物線/.test(T) && NG.FROM.some(z => z[1] === P.join() && F.some(p => eq(p, z[0])))) return 'FROM';
    if (F.some(p => NG.CUBIC.some(z => eq(p, z[0])))) return 'CUBIC'; if (F.some(p => NG.FA.some(z => eq(p, z[0])))) return 'FA'; if (F.some(p => NG.DIFF.some(z => eq(p, z[0])))) return 'DIFF';
    if ((m = new RegExp('f\\(x\\) = ' + MK + 'が x = (-?\\d+) で').exec(T))) { const p = mkPoly(m[1].replace(/ax/, '0x')); if (!p || NG.COEF.some(z => { const c = z[0].split(',').map(Number); return +z[1] === +m[2] && c[0] === p[0] && c[1] === p[1] && (c.length < 3 || c[2] === p[3]); })) return 'COEF'; }
    if (F.length >= 2 && NG.LINE.some(z => (eq(F[0], z[0]) && eq(F[1], z[1])) || (eq(F[1], z[0]) && eq(F[0], z[1])))) return 'LINE';
    if (/^y = \(/.test(X)) { const p = mkPoly(X.slice(4)); if (NG.PROD.map(z => z[0].split(',').map(Number)).concat(NG.SQ.map(z => { const c = z[0].split(',').map(Number); return c.concat(c); })).some(c => mul(c, c.slice(2)).every((x, i) => nearB(x, p[i])))) return 'PROD'; }
    if ((m = /^s = (.+)$/.exec(X)) && NG.T.some(z => eq(mkPoly(m[1]), z[0]))) return 'T';
    return '';
  };
  // 探し方の たしかめ: 表の 数で 作った 問題文を 見つけられるか(どの 表も 1つずつ)
  const show = s => { let o = ''; s.split(',').map(Number).forEach((c, i, l) => { const k = l.length - 1 - i; if (c) o += (o ? (c < 0 ? ' - ' : ' + ') : c < 0 ? '-' : '') + (Math.abs(c) === 1 && k ? '' : Math.abs(c)) + (k ? 'x' + (k > 1 ? '^' + k : '') : ''); }); return o; };
  const bin = c => '(' + show(c.join()) + ')', hit = (n, q) => ok(past(q) === n, '昨年度の 表 ' + n + ' の 問題を 見つけられる(' + past(q) + ')');
  NG.POLY.forEach(z => { hit('POLY', { text: '関数 f(x) = x^2 で、x が ' + z[1] + ' から ' + z[2] + ' まで 変化' }); hit('POLY', { text: '関数 f(x) は f(' + z[1] + ') = ' + z[1] * z[1] + '、f(' + z[2] + ') = ' + z[2] * z[2] + ' である。x が ' + z[1] + ' から ' + z[2] + ' まで 変化' }); });
  NG.LIM.forEach(z => hit('LIM', { text: '', expr: 'lim_{h→0} (' + z[0] + (z[1] < 0 ? ' - ' : ' + ') + Math.abs(z[1]) + 'h' + (z[2] < 0 ? ' - ' : ' + ') + Math.abs(z[2]) + 'h^2)' }));
  NG.TAN.forEach(z => { const p = co(z[0]), x = +z[1]; hit('TAN', { text: '曲線 y = ' + show(z[0]) + ' 上の 点 (' + x + ', ' + at(p, x) + ') における 接線の 方程式を' }); hit('TAN', { text: '点 (' + x + ', ' + at(p, x) + ') を 接点と する 接線の 傾きは ' + dat(p, x) + ' である。' }); });
  NG.FROM.forEach(z => hit('FROM', { text: '点 (' + z[1].replace(',', ', ') + ') から 放物線 y = ' + show(z[0]) + ' に 引いた' })); NG.CUBIC.forEach(z => { hit('CUBIC', { text: '関数 y = ' + show(z[0]) + ' の 極値を' }); hit('CUBIC', { text: '3次方程式 ' + show(z[0]) + ' = 0 の' }); });
  NG.FA.forEach(z => hit('FA', { text: 'f(x) = ' + show(z[0]) + " のとき、f'(1) を" })); NG.DIFF.forEach(z => hit('DIFF', { text: '', expr: 'y = ' + show(z[0]) })); NG.T.forEach(z => hit('T', { text: '', expr: 's = ' + show(z[0]).replace(/x/g, 't') }));
  NG.COEF.forEach(z => { const c = z[0].split(','); hit('COEF', { text: '関数 f(x) = ' + show(c[0] + ',' + c[1] + ',0,0') + ' + ax' + (c[2] ? ' + ' + c[2] : '') + ' が x = ' + z[1] + ' で 極大値を' }); });
  NG.LINE.forEach(z => { hit('LINE', { text: '放物線 y = ' + show(z[0]) + ' と 直線 y = ' + show(z[1]) + ' で 囲まれた' }); hit('LINE', { text: '直線 y = ' + show(z[1]) + ' と 放物線 y = ' + show(z[0]) + ' で 囲まれた' }); });
  NG.PROD.forEach(z => { const c = z[0].split(','); hit('PROD', { text: '', expr: 'y = ' + bin(c.slice(0, 2)) + bin(c.slice(2)) }); hit('PROD', { text: '', expr: 'y = ' + bin(c.slice(2)) + bin(c.slice(0, 2)) }); }); NG.SQ.forEach(z => hit('PROD', { text: '', expr: 'y = ' + bin(z[0].split(',')) + '^2' }));
  // 全部の 型で 出ないか(草原 g- も)
  Object.keys(C.types).filter(id => W.one.indexOf(id) < 0).forEach(id => { const N = id === 'c-curves' ? 12000 : 1500, bad = {}; for (let i = 0; i < N; i++) { const q = M.buildQuestion(C, id, U.makeRng(i * 6271 + 17)), p = q.text ? past(q) : ''; if (p) bad[p] = q.text; } ok(!Object.keys(bad).length, id + ': 昨年度の 数 ' + J(bad)); });
  /* ---- 極値の塔(z-)---- 昨年度の 3次関数は 表から 計算する(大問7 は a の 値を 出して もとの 関数に もどす)。
     oldF: もとの 関数、oldD: その 導関数。見せた 点が 全部 のる 昨年度の 関数が あれば「もとの 関数が 同じ」とみなす */
  const oldF = NG.CUBIC.map(z => co(z[0])), oldD = oldF.map(p => [0, 3 * p[0], 2 * p[1], p[2]]);
  NG.COEF.forEach(z => { const c = z[0].split(',').map(Number), x = +z[1], a = -(3 * c[0] * x * x + 2 * c[1] * x); oldD.push([0, 3 * c[0], 2 * c[1], a]); if (c.length > 2) oldF.push([c[0], c[1], a, c[2]]); });
  const alike = (p, q) => p.every((x, i) => nearB(x, q[i])), zeros = p => { const o = []; for (let x = -30; x <= 30; x++) if (nearB(dat(p, x), 0)) o.push(x); return o; }, extOf = p => { const z = zeros(p).map(x => [x, at(p, x)]).sort((a, b) => b[1] - a[1]); return { max: z[0], min: z[1] }; };
  ok(oldF.length >= 3 && oldF.every(p => zeros(p).length === 2), '昨年度の 3次関数を 表から 計算できる');
  /* 1次微分の 式 g(係数)から、x の 前後の 符号: 1 = + から -、-1 = - から + */
  const turnOf = (g, x) => at(g, x - 0.01) > 0 && at(g, x + 0.01) < 0 ? 1 : at(g, x - 0.01) < 0 && at(g, x + 0.01) > 0 ? -1 : 0;
  /* グラフの 図 → 極大の 点・極小の 点の [x, y の 符号, 書いて ある 座標](山か 谷かは 曲線の となりの 高さで 見る) */
  const readFig = f => { const o = {}, cv = [].concat.apply([], f.items.filter(i => i.t === 'curve').map(i => i.pts)); f.items.filter(i => i.t === 'point').forEach(i => { const nb = cv.filter(c => Math.abs(c[0] - i.p[0]) > 0.15 && Math.abs(c[0] - i.p[0]) < 0.6), k = nb.length && nb.every(c => c[1] < i.p[1]) ? 'max' : nb.length && nb.every(c => c[1] > i.p[1]) ? 'min' : 'bad'; o[k] = [i.p[0], Math.sign(Math.round(i.p[1] * 1e6)), (i.label || '').replace(/−/g, '-')]; }); return o; };
  const towerKind = [{}, {}];      // z-max と z-root の 1手: 答えの 種類の 数
  const checkZ = function (id, m, q) {
    const T = q.text + ' ; ' + (q.expr || ''), a = (q.answers || []).map(Number), bad = [], need = (c, t) => { if (!c) bad.push(t); }, F = fns(q).find(p => p[0]), one = m === 'one', small = l => l.every(x => Math.abs(x) <= 20), lead = p => Math.abs(p[0]) === 1, oldPts = l => oldF.some(p => l.every(P => nearB(at(p, P[0]), P[1])));
    const gm = /^[yf]'(?:\(x\))? = (.+)$/m.exec(q.expr || ''), G = gm && !/a/.test(gm[1]) ? mkPoly(gm[1]) : null; let r;
    need(!!gm === (one && ['z-table', 'z-ext', 'z-coef'].indexOf(id) >= 0), "y' を 見せるのは 1手だけ"); need(!/x - \(-|x - 0\)/.test([T, q.hint].concat(q.explain).join()), '(x - (-3)) の 書き方');
    if (F && id !== 'z-coef') { need(!oldF.some(p => alike(p, F)), '昨年度の 関数'); need(zeros(F).length === 2, '極値を とる x が 整数'); if (m === 'boss') { const e = extOf(F); need(lead(F) && Math.abs(e.max[0]) <= 3 && Math.abs(e.min[0]) <= 3 && small([e.max[1], e.min[1]]), '簡単な 3次関数'); } } else if (id !== 'z-coef') need(one, 'もとの 関数が 読めない');
    if (one && id !== 'z-coef') need(!F, 'もとの 関数は 見せない');
    if (id === 'z-table') {
      if (one) { r = []; for (let x = -30; x <= 30; x++) if (nearB(at(G, x), 0)) r.push(x); need(a.join() === r.join() && r.length === 2, "y' = 0 と なる x"); need(/^-?\d+(x|\(x [+-] \d\))\(x [+-] \d\)$/.test(gm[1]), '因数分解した 形'); need(r.every(x => Math.abs(x) <= 5), '範囲'); need(!oldD.some(p => alike(p, G)), '昨年度の 導関数'); }
      else { r = zeros(F); need(a.join() === [r[0], r[1], at(F, r[0]), at(F, r[1])].join(), '増減表'); }
    } else if (id === 'z-ext') {
      if (one) { r = []; for (let x = -30; x <= 30; x++) if (nearB(at(G, x), 0)) r.push(x); const H = r.find(x => turnOf(G, x) > 0), L = r.find(x => turnOf(G, x) < 0); need(r.length === 2 && a.length === 2 && a[0] === H && a[1] === L, '極大・極小の x'); need(!/y = -?\d|極大値|極小値/.test(T + q.form), 'y の 値は 見せない'); need(/^-?\d+(x|\(x [+-] \d\))\(x [+-] \d\)$/.test(gm[1]), '因数分解した 形'); need(r.every(x => Math.abs(x) <= 5) && !oldD.some(p => alike(p, G)), '範囲か 昨年度の 導関数'); set2[G[1] > 0 ? 'up' : 'down'] = (set2[G[1] > 0 ? 'up' : 'down'] || 0) + 1; }
      else { const e = extOf(F); need(a.join() === e.max.concat(e.min).join(), '極値'); }
    } else if (id === 'z-graph') {
      const L = q.choice.map(c => Object.assign({ ok: !!c.ok }, readFig(c.fig))); need(L.length === 4 && L.every(c => c.max && c.min && !c.bad), '図が 読める'); if (bad.length) return bad.join('・');
      let e; if (one) { const P = /点 \((-?\d+), (-?\d+)\) で 極大、点 \((-?\d+), (-?\d+)\) で 極小/.exec(T).slice(1).map(Number); e = { max: P.slice(0, 2), min: P.slice(2) }; need(P.every(x => Math.abs(x) <= 8) && !oldPts([e.max, e.min]), '範囲か 昨年度の 点'); } else e = extOf(F);
      const s0 = c => ['max', 'min'].map(k => Math.sign(Math.round(c[k][0] * 1e6)) + ':' + c[k][1]).join() + (c.max[0] < c.min[0]), fit = c => ['max', 'min'].every(k => nearB(c[k][0], e[k][0]) && c[k][1] === Math.sign(e[k][1]) && (one ? c[k][2] === '' : c[k][2] === '(' + e[k].join(', ') + ')'));
      need(L.filter(fit).length === 1 && L.find(fit).ok && L.filter(c => c.ok).length === 1, '正しい グラフは 1つ'); if (one) need(new Set(L.map(s0)).size === 4, '4つの 図が、点の 位置だけで 見分けられる'); else need(new Set(L.map(c => c.max[2] + c.min[2] + (c.max[0] < c.min[0]))).size === 4, '4つの 図が ちがう');
      if (m === 'boss') { const same = L.filter(c => !c.ok && (c.max[0] < c.min[0]) === (F[0] > 0)).length; need(same >= 1 && same <= 2, '右はしの 向きが 正解と 同じ まちがいが 1つか 2つ(' + same + ')'); }
    } else if (id === 'z-max') {
      const z = /\((-?\d+) ≦ x ≦ (-?\d+)\)/.exec(T).slice(1).map(Number); let xs, ys;
      if (one) { xs = q.fig.head.slice(1).map(Number); ys = q.fig.rows[1].slice(1).map(Number); need(xs[0] === z[0] && xs[xs.length - 1] === z[1] && xs.every((x, i) => !i || x > xs[i - 1]) && q.fig.rows[0].slice(1).every((s, i) => s === (i && i < xs.length - 1 ? '0' : '')), '表'); need(a[0] === Math.max(...ys) && a[1] === Math.min(...ys) && small(ys), '最大・最小'); need(!oldPts(xs.map((x, i) => [x, ys[i]])), '昨年度の 関数の 値'); const end = [ys[0], ys[ys.length - 1]]; r = a.filter(y => end.indexOf(y) >= 0).length; towerKind[0][r] = (towerKind[0][r] || 0) + 1; }
      else { let hi = -1e9, lo = 1e9; for (let i = 0; i <= (z[1] - z[0]) * 60; i++) { const y = at(F, z[0] + i / 60); hi = Math.max(hi, y); lo = Math.min(lo, y); } need(nearB(hi, a[0]) && nearB(lo, a[1]), '最大・最小'); if (m === 'boss') need(small([at(F, z[0]), at(F, z[1])]) && z.every(x => Math.abs(x) <= 4), '区間の はしの 範囲'); }
    } else if (id === 'z-root') {
      if (one) { const v = /極大値は (-?\d+)、極小値は (-?\d+) /.exec(T).slice(1).map(Number); need(v[0] > v[1] && small(v), '極大値 > 極小値'); need(a[0] === (v[0] * v[1] < 0 ? 3 : v[0] * v[1] === 0 ? 2 : 1), '個数'); need(!oldF.some(p => { const e = extOf(p); return e.max[1] === v[0] && e.min[1] === v[1]; }), '昨年度の 極値'); }
      else { const e = extOf(F), y = [-50, e.max[0] < e.min[0] ? e.max[0] : e.min[0], e.max[0] < e.min[0] ? e.min[0] : e.max[0], 50].map(x => at(F, x)); let n = 0; for (let i = 0; i < 3; i++) if (y[i] * y[i + 1] < 0) n++; n += y.slice(1, 3).filter(v => v === 0).length; need(n === a[0], '個数'); }      // 符号が かわる 所 + x 軸に 接する 所
      if (m !== 'paper') { const K = towerKind[1][m] = towerKind[1][m] || {}; K[a[0]] = (K[a[0]] || 0) + 1; }
    } else {
      const x0 = +/ x = (-?\d+) で/.exec(T)[1]; let g, f = null;
      if (one) { const e = gm[1].trim(); g = mkPoly(e.replace(/a$/, '(' + a[0] + ')')); need(!!g, 'f\'(x) が 読める'); }
      else { f = mkPoly(new RegExp('f\\(x\\) = ' + MK).exec(T)[1].replace(/ax/, '(' + a[0] + ')x').trim()); need(!!f, 'f(x) が 読める'); if (f) g = [0, 3 * f[0], 2 * f[1], f[2]]; }
      if (bad.length) return bad.join('・');
      need(nearB(at(g, x0), 0) && turnOf(g, x0) !== 0 && a[0] !== 0, "f'(x) = 0 で、極値に なる");
      if (one) need(Math.abs(g[1]) === 3 && Math.abs(x0) <= 3 && Math.abs(g[2]) <= 18 && Math.abs(a[0]) <= 24, '範囲');
      if (one || m === 'boss') { need(a.length === 1, 'a だけを 答える'); need(!oldD.some(p => alike(p, g)), '昨年度の 導関数'); }
      if (f) { need(!oldF.some(p => alike(p, f)), '昨年度の 関数'); const e = extOf(f); if (m === 'boss') need(lead(f) && Math.abs(e.max[0]) <= 3 && Math.abs(e.min[0]) <= 3 && small([e.max[1], e.min[1]]), '簡単な 3次関数'); else need(a[1] === e.max[1] && a[2] === e.min[1] && Math.abs(a[1]) <= 60 && Math.abs(a[2]) <= 60, '極値(-60〜60)'); }
    }
    const p = past(q); need(!p, '昨年度の 数 ' + p); return bad.length ? bad.join('・') : true;
  }, set2 = {};
  // 15 の 型
  const fill = (f, a) => { let i = 0; return f.replace(/□/g, () => a[i++]).split('\n'); }, line = s => mkPoly(s.replace(/^y = /, '')), ints = s => (String(s).match(/\d+/g) || []).map(Number), F1 = q => fns(q)[0];
  const check = function (id, m, q) {
    if (id.indexOf('z-') === 0) return checkZ(id, m, q);
    const a = q.answers, T = q.text, bad = [], need = (c, t) => { if (!c) bad.push(t); }, P = pt(T), light = m !== 'paper'; let z;
    if (id === 'd-rate') {
      z = /(-?\d+) から (-?\d+) まで/.exec(T); const x0 = +z[1], x1 = +z[2], v = /f\((-?\d+)\) = (-?\d+)、f\((-?\d+)\) = (-?\d+) で/.exec(T), f0 = v ? +v[2] : at(F1(q), x0), f1 = v ? +v[4] : at(F1(q), x1);
      need(f0 + +a[0] * (x1 - x0) === f1 && Number.isInteger(+a[0]), '平均変化率'); need(!!v === (m === 'one'), 'f(a) と f(b) を 見せるのは 1手だけ'); if (v) need(+v[1] === x0 && +v[3] === x1 && x1 - x0 >= 2 && Math.abs(f0) <= 20 && Math.abs(f1) <= 20, '範囲');
      if (m === 'boss') { const p = F1(q); need(x0 >= -3 && x1 <= 4 && p[0] === 0 && [1, 2].indexOf(p[1]) >= 0 && Math.abs(p[2]) + Math.abs(p[3]) <= 2 && p[2] * p[3] === 0, '簡単な 関数'); }
    } else if (id === 'd-lim') { const e = /lim_\{h→0\} (.+)$/.exec(q.expr)[1]; need(Math.abs(mkVal(e, { h: 1e-9 }) - a[0]) < 1e-6, '極限値');
    } else if (id === 'd-diff' || id === 'd-t') {
      const e = q.expr.slice(4), p = mkPoly(e), d = mkPoly(fill(q.form, a)[0].slice(5)); need(d && [-2, -1, 0, 1, 2, 3].every(x => nearB(at(d, x), slopeAt(u => mkVal(e, { x: u, t: u }), x))), '微分した 式');
      if (m === 'one' && id === 'd-diff') need(e.indexOf('(') < 0 && p.every(c => Math.abs(c) <= 6) && Math.abs(p[0]) <= 2 && p.slice(0, 3).filter(c => c).length === 2, '展開なし・小さい 係数'); if (m === 'boss') need(/^(\(x [+-] \d\)\(x [+-] \d\)|\(x [+-] \d\)\^2)$/.test(e), '(x + a)(x + b) か (x + a)^2');
    } else if (id === 'd-fa') {
      z = +/f'\((-?\d+)\) を/.exec(T)[1]; const g = /f'\(x\) = (.+?) のとき/.exec(T); need(!!g === (m === 'one'), "f'(x) を 見せるのは 1手だけ"); need(nearB(+a[0], g ? mkVal(g[1], { x: z }) : slopeAt(x => at(F1(q), x), z)), "f'(a)");
      if (g) { const p = mkPoly(g[1]); need(p[0] === 0 && p[1] === 0 && p[2] !== 0 && Math.abs(p[2]) <= 6 && Math.abs(p[3]) <= 6 && z !== 0 && Math.abs(z) <= 4, '1次式'); } if (m === 'boss') { const p = F1(q); need(Math.abs(z) <= 2 && z !== 0 && (p[0] === 0 ? Math.abs(p[1]) <= 2 : p[0] === 1 && p[1] * p[2] === 0) && p.every(c => Math.abs(c) <= 5), '範囲'); }
    } else if (id === 'd-def') {
      if (m === 'one') { const p = mkPoly(/\((.+)\)$/.exec(q.expr.split('lim_{h→0} ')[1])[1]); need(p[0] === 0 && p[1] === 0 && p[2] !== 0 && Math.abs(p[2]) <= 3 && Math.abs(p[3]) <= 9 && p[3] !== 0 && a.length === 1 && +a[0] === p[3], '最後の 形'); }
      else { z = +/x = (-?\d+) に/.exec(T)[1]; const p = F1(q), D = h => at(p, z + h) - at(p, z); need(nearB(+a[0], (D(1) - D(-1)) / 2) && nearB(+a[1], (D(1) + D(-1)) / 2) && +a[2] === +a[0], '空欄'); if (m === 'boss') need([1, 2].indexOf(p[1]) >= 0 && Math.abs(p[2]) <= 3 && p[3] === 0 && Math.abs(z) <= 3 && +a[0] !== 0, '小さい 数'); }
    } else if (id === 't-on') {
      if (m === 'one' && /傾きは/.test(T)) { const l = line(fill(q.form, a)[0]), k = +/傾きは (-?\d+) で/.exec(T)[1]; need(a.length === 2 && l[2] === k && at(l, P[0]) === P[1] && l[3] !== 0, '残りの 2つの 空欄'); }
      else { const p = F1(q), k = slopeAt(x => at(p, x), P[0]); need(at(p, P[0]) === P[1], '曲線上の 点'); if (m === 'one') need(a.length === 1 && nearB(+a[0], k), '傾き'); else { const l = line(fill(q.form, a)[0]); need(nearB(l[2], k) && nearB(at(l, P[0]), P[1]), '接線'); } if (light) need(p[0] === 0 && p[1] === 1 && Math.abs(p[2]) <= 4 && Math.abs(p[3]) <= 4, '簡単な 放物線'); }
    } else {
      const p = F1(q), al = []; for (let x = -20; x <= 20; x++) if (P && nearB(dat(p, x) * (P[0] - x) + at(p, x), P[1])) al.push(x);      // 総当たりで 接点
      const from = id === 't-from-a' || m !== 'one'; if (from) need(al.length === 2, '接線は 2本'); if (light) need(eq(p, '1,0,0'), 'y = x^2');
      if (id === 't-from-a') { need(a.map(Number).sort((x, y) => x - y).join() === al.join(), '接点'); if (m === 'one') { const g = x => mkVal(q.expr.split(' = ')[0], { a: x }), r = []; for (let x = -20; x <= 20; x++) if (g(x) === 0) r.push(x); need(r.join() === al.join(), '方程式'); } else need(!q.expr, '方程式は 見せない'); }
      else { const L = fill(q.form, a).map(line), tan = l => { const D = (p[2] - l[2]) * (p[2] - l[2]) - 4 * p[1] * (p[3] - l[3]); return nearB(D, 0) ? Math.round((l[2] - p[2]) / (2 * p[1])) : NaN; }; if (m === 'one') { z = +/a = (-?\d+) のとき/.exec(T)[1]; need(L.length === 1 && tan(L[0]) === z && Math.abs(z) <= 9, '接線'); } else need(L.map(tan).join() === al.join(), '2本の 接線'); if (m === 'boss') need(T.indexOf('接点の x 座標は ' + al.join(' と ') + ' である') >= 0, '接点の x 座標を 見せる'); }
      if (light && from) need(!NG.FROM.some(w => { const c = co(w[0]), s = w[1].split(',').map(Number); return al.every(x => nearB(dat(c, x) * (s[0] - x) + at(c, x), s[1])); }), '昨年度と 同じ 接点');
    }
    const p = past(q); need(!p, '昨年度の 数 ' + p); if (light && W.bossOne.indexOf(id) < 0) need(!fns(q).some(f => pastFns.some(s => eq(f, s))), '昨年度の 関数'); return bad.length ? bad.join('・') : true;
  };
  const kinds = {}; let half = 0;
  W.one.concat(W.many, W.paper, W.spare).forEach(function (k) {
    const id = k.replace(/\{.*/, ''), m = /paper/.test(k) ? 'paper' : /boss/.test(k) ? 'boss' : 'one', set = {}, stop = fails, keep = W.bossOne.indexOf(id) >= 0;
    for (let i = 0; i < 3000 && fails - stop < 5; i++) {
      const q = M.buildQuestion(C, refOf(k), U.makeRng(i * 6271 + 17)), tag = k + ' #' + i + '「' + q.text + (q.expr || '') + '」', r = tryDo(tag, () => check(id, m, q)); set[M.qSig(q)] = 1; if (k === 't-on' && /傾きは/.test(q.text)) half++;
      ok(r === true, tag + ': ' + r + ' 答え ' + J(q.answers)); if (m === 'paper' || keep) continue;
      const scr = [q.text, q.expr || ''].concat(q.explain).join(' ; '), ask = [q.text, q.expr || '', (q.answers || []).join(' ')].join(' '), miss = q.choice ? q.choice.filter(c => !c.ok) : q.mistakes;
      ok(!/\d{2,}\)?\^/.test(scr) && !/- \(-/.test(scr), tag + ': 2けたの 2乗か - (-3) の 書き方'); ok(ints(ask).every(x => x <= (id === 't-from' ? 64 : 25)), tag + ': 大きい 数 ' + ask);
      ok(q.explain.length <= 3, tag + ': 解説は 3行まで'); ok(miss.length >= 1 && miss.length <= 3, tag + ': 誤答は 1〜3つ(' + miss.length + ')');
      miss.forEach(x => ok(/直そう$/.test(x.msg) && x.msg.indexOf('。') < 0 && !(q.answers && q.answers.length === 1 && (x.msg.match(/-?\d+/g) || []).indexOf(q.answers[0]) >= 0), tag + ': ひとことは 1文で、答えを 書かない「' + x.msg + '」'));
      /* 問題が y = … で、ヒント・解説に f'(a) などを 使うときは、はじめに「f(x) = … と すると」(授業の 決まり) */
      if (!/f\(x\) = /.test(q.text) && /y = /.test(q.text + (q.expr || '')) && /f'\(|f\((?!x\))/.test(q.hint + q.explain.join(' '))) ok(/^f\(x\) = .+ と すると/.test(q.hint) && /^f\(x\) = .+ と すると$/.test(q.explain[0]), tag + ': はじめに f(x) = … と すると');
    }
    kinds[k] = Object.keys(set).length; ok(kinds[k] >= 15, k + ': 種類が 15 以上(' + kinds[k] + ')');
  });
  ok(half > 1300 && half < 1700, 't-on の 1手は 2つの 形が 半分ずつ(' + half + ' / 3000)');
  // 塔: 答えの 種類が かたよらない(z-ext は x^3 の 係数の 正と 負、z-max は 極値と 区間の はし、z-root は 1個・2個・3個)
  const even = (o, keys, name) => ok(keys.every(k => (o[k] || 0) >= 3000 / keys.length * 0.85 && (o[k] || 0) <= 3000 / keys.length * 1.15), name + ' ' + J(o));
  even(set2, ['up', 'down'], 'z-ext の 1手: 正と 負が 半分ずつ'); even(towerKind[0], [0, 1, 2], 'z-max の 1手: 最大・最小が 区間の はしに ある 数'); ['one', 'boss'].forEach(m => even(towerKind[1][m] || {}, [1, 2, 3], 'z-root(' + m + ')の 個数'));
  Object.keys(W.sameZ).forEach(function (id) { let h = 2166136261; const from = W.sameZ[id][1]; for (let i = from; i < from + 500; i++) { const q = M.buildQuestion(C, { type: id, opt: { paper: 1 } }, U.makeRng(i * 6271 + 17)), t = J([q.text, q.expr, q.form, q.answers, q.keys, q.hint, q.mistakes, q.choice, q.choices, q.table, q.fig, q.exTable]); for (let j = 0; j < t.length; j++) h = Math.imul(h ^ t.charCodeAt(j), 16777619); } ok((h >>> 0).toString(36) === W.sameZ[id][0], id + ': paper が 前の 版の 問題と ちがう(解説の ほか)'); });
  // 計算用紙の 問題は、直す 前の 問題と 1字も ちがわない(文・答え・ひとこと・解説まで)
  Object.keys(W.same).forEach(function (id) { let h = 2166136261; for (let i = W.sameFrom; i < W.sameFrom + 500; i++) { const t = J(M.buildQuestion(C, { type: id, opt: { paper: 1 } }, U.makeRng(i * 6271 + 17))); for (let j = 0; j < t.length; j++) h = Math.imul(h ^ t.charCodeAt(j), 16777619); } ok((h >>> 0).toString(36) === W.same[id], id + ': paper が 前の 版の 問題と ちがう'); });
  ok(Object.keys(W.same).length + Object.keys(W.sameZ).length + 1 === W.many.length, '指紋が 13 の 型に ある(z-coef は PAPER の same)');
  // 同じ 問題を 2回 続けて 出さない
  let again = 0; Object.keys(C.enemies).forEach(function (e) { const refs = refsOf(C.enemies[e]), R1 = U.makeRng(e.length * 977 + 5); let last = ''; for (let i = 0; i < 300; i++) { const q = M.freshQuestion(C, refs, () => R1.pick(refs), () => Math.floor(R1.next() * 4294967296), last), s = M.revenge.sig(q); if (s === last) again++; last = s; } });
  ok(again === 0, '同じ 問題が 2回 続いた(' + again + ' 回)');
  if (fails === n0) console.log('  種類の 数: ' + Object.keys(kinds).map(k => k + ' ' + kinds[k]).join('、'));
})();

/* ============================================================
 * 計算用紙の ダンジョン(2026-12-24 先生の指示。塔まで = 暗算、神殿から 先 = 計算用紙)
 * steps: 型(opt も)→ 手の 数。1 は 1手(暗算か ひと筆)、2 は 紙で 2手、3〜4 は 考査と 同じ 流れ(重い問題 = コースの heavy)
 * 答えは、問題文の 数だけから 点の 座標を おいて、長さ・角・面積・体積を 測り直す(正弦定理・余弦定理・面積の 公式を 使わない)
 * ============================================================ */
const PAPER = {
  'suu1-3gakki-gakunenmatsu': {
    steps: { 'tr-R': 1, 'tr-area': 1, 'tr-sine': 1, 'tr-s1': 1, 'tr-cside': 1, 'tr-cang': 1, 'ac-table': 1, 'ob-eq': 1,
      'tr-R{"paper":1}': 2, 'tr-sine{"paper":1}': 2, 'tr-cside{"paper":1}': 2, 'tr-cang{"paper":1}': 2, 'tr-s1{"paper":1}': 2, 'ac-ratio': 2, survey: 2,
      'tr-area3': 3, quad: 3, bisect: 3, 'survey{"exam":1}': 3, 'rel-sc{"big":1}': 3, 'ob-rel{"big":1}': 3, 'quad{"exam":1}': 4 },
    half: 'shinden', last: 'castle', flow: ['tt-order', 'tt-bh', 'tt-ah', 'tt-vol'], bigDen: ['rel-sc{"big":1}', 'ob-rel{"big":1}']
  },
  /* 数学A(整数)は 図も √ も ないので、下の paperTestsA で 調べる(own) */
  'suuA-3gakki-gakunenmatsu': {
    own: true, half: 'shinden', last: 'castle', phase2: ['gyaku-order', 'gyaku-fill', 'gyaku-c'],
    steps: { 'fx-one': 1, 'fx-three': 1, 'fx-general': 1, 'fx-euclid': 1, 'fac-gcd': 1, 'gj-fill': 1, 'gj-gcd': 1, 'coprime-count': 1,
      'fx-three{"paper":1}': 2, 'fac-gcd{"paper":1}': 2, 'kouyaku-big{"paper":1}': 2, 'soinsuu-big{"paper":1}': 2, 'div-eq{"paper":1}': 2, 'coprime-select{"paper":1}': 2, 'gyaku-c': 2,
      'gj-gcd{"paper":1}': 3, 'gj-fill{"paper":1}': 3, 'coprime-count{"paper":1}': 3, 'fx-general{"paper":1}': 3, 'fx-euclid{"paper":1}': 3, 'fx-general-big': 3, 'gyaku-order': 3, 'gyaku-fill': 3 }
  },
  /* 数学II(微分法と積分法)は 下の paperTestsB で 調べる(own)。foes: 先生の 承認ずみの 割り当て(p = 計算用紙)。few: 図形や 証明の 型で、数字の ちがう 問題が もともと 少ない(今の 数) */
  'suu2-3gakki-gakunenmatsu': {
    own: true, half: 'shinden', last: 'castle', phase2: ['w9-order', 'w9-set', 'w9-calc'],
    foes: { s_rei: 's-indef s-ddx s-def', s_madou: 's-F s-prop s-def:p s-F:p', s_knight: 's-area s-area2 s-prop:p s-area:p', s_boss: 's-F:p s-def:p s-prop:p s-area:p s-area2:p', g_bat: 'c-curves d-rate:p d-diff:p d-fa:p t-from:p', g_golem: 'c-box z-max:p s-area2:p s-def:p', g_ring: 'c-ineq z-coef:p z-root:p s-F:p', g_madou: 'c-dint c-cubic c-rect c-curves', maou: 'd-fa t-on z-ext z-root s-def s-prop t-on:p t-from:p z-ext:p z-max:p z-coef:p s-area:p' },
    steps: { 's-indef': 1, 's-ddx': 1, 's-def': 1, 's-F': 1, 's-prop': 1, 's-area': 1, 's-area2': 1, 'd-fa': 1, 't-on': 1, 'z-ext': 1, 'z-root': 1,
      's-def{"paper":1}': 2, 's-F{"paper":1}': 2, 's-prop{"paper":1}': 2, 'd-rate{"paper":1}': 2, 'd-diff{"paper":1}': 2, 'd-fa{"paper":1}': 2, 't-on{"paper":1}': 2, 'z-root{"paper":1}': 2, 'c-ineq': 2, 'c-dint': 2, 'w9-order': 2, 'w9-set': 2,
      's-area{"paper":1}': 3, 's-area2{"paper":1}': 3, 't-from{"paper":1}': 3, 'z-ext{"paper":1}': 3, 'z-max{"paper":1}': 3, 'z-coef{"paper":1}': 3, 'c-curves': 3, 'c-box': 3, 'c-cubic': 3, 'c-rect': 3, 'w9-calc': 3 },
    few: { 'c-box': 5, 'c-rect': 5, 'c-ineq': 4 },
    /* 前の 版(2026-12-25 の 直す 前)と 同じ 問題か。[指紋, 何問, とばす 番号(昨年度の 数を 引き直すように した もの)]。z-coef は 極値が -60〜60 だった 番号だけ(only)。s-area2 は 解説の ほか */
    same: { 's-def': ['98orpo', 500, []], 's-F': ['tchayw', 500, []], 's-prop': ['1o256mq', 500, [15]], 's-area': ['1o7nsq7', 300, [0, 12, 34, 47, 75, 77, 158, 183, 259]], 's-area2': ['1az1oro', 200, [6, 13, 34, 49, 51, 61, 78, 83, 85, 90, 105, 116, 117, 129, 130, 140, 143, 144, 152, 161, 171, 180, 184, 190]] },
    only: { 'z-coef': ['13jxcl3', [0, 2, 5, 10, 11, 14, 16, 18, 23, 24, 25, 30, 35, 36, 39, 48, 53, 55, 56, 57, 58, 64, 65, 67, 70, 71, 73, 74, 80, 83, 84, 85, 87, 90, 94, 100, 101, 102, 103, 109, 111, 113, 114, 117, 126, 130, 131, 133, 140, 143, 145, 147, 150, 151, 153, 158, 159, 160, 161, 162, 170, 173, 179, 183, 184, 185, 187, 191, 192, 193, 194, 195, 197, 198, 203, 206, 209, 210, 212, 219, 222, 223, 225, 227, 229, 230, 235, 236, 238, 239, 240, 242, 246, 248, 250, 253, 255, 257, 259, 264]] }
  }
};
/* 戦闘の まね(出る 型だけ)。p: 正解の 割合。もどり値: 出た 型の 列。seen には 重い問題が 何問 続いたかを わたす */
const paperFight = (C, R) => function (e, p, seen) {
  const E = C.enemies[e], out = [], rev = []; let hp = M.rules.enemyMaxHp(E), last1 = null, run = 0, combo = 0, retry = null, ph = 1;
  for (let i = 0; i < 60 && hp > 0; i++) {
    const l = ph === 2 ? E.phase2.types : E.types, hold = retry && M.heavy.is(C, retry) && M.heavy.list(C, l, run) !== l ? retry : null; if (hold) retry = null;
    const r = retry && l.indexOf(retry) >= 0 ? retry : M.pickRef(C, l, rev, last1, run, R.next()); retry = null; out.push(r); run = M.heavy.is(C, r) ? run + 1 : 0; last1 = r.type || r; if (seen) seen(run);
    if (R.next() < p) { combo++; hp -= M.rules.playerDamage(E.level, combo, 'hero'); if (hold) retry = hold; const k = rev.indexOf(last1); if (k >= 0) rev.splice(k, 1); if (E.phase2 && ph === 1 && hp <= M.rules.enemyMaxHp(E) / 2) { ph = 2; retry = null; } } else { combo = 0; retry = r; rev.push(last1); }
  }
  return out;
};
(function paperTests() {
  const J = JSON.stringify, RD = Math.PI / 180, near = (a, b) => Math.abs(a - b) < 1e-7 * Math.max(1, Math.abs(b));
  const val = s => { const v = U.parseValue(String(s).replace(/[{} ]/g, '')); return v ? v.num : NaN; };
  /* 画面の 式 → 数 */
  const calc = function (t) {
    let p; t = String(t);
    do { p = t; t = t.replace(/√\{([^{}]*)\}/g, 'Math.sqrt($1)').replace(/\{([^{}/]*(?:\([^{}]*\)[^{}/]*)*)\/([^{}]*)\}/g, '(($1)/($2))'); } while (t !== p);
    t = t.replace(/√(\d+)/g, 'Math.sqrt($1)').replace(/(sin|cos) (\d+)°/g, 'Math.$1($2*Math.PI/180)').replace(/(\d)\s*(Math|\()/g, '$1*$2').replace(/×/g, '*').replace(/\^/g, '**');
    return Function('return ' + t)();
  };
  const dist = (p, q) => Math.sqrt(p.reduce((a, x, i) => a + (x - q[i]) * (x - q[i]), 0));
  const shoe = ps => Math.abs(ps.reduce((a, p, i) => { const q = ps[(i + 1) % ps.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
  const angAt = (o, p, q) => { const d = Math.abs(Math.atan2(p[1] - o[1], p[0] - o[0]) - Math.atan2(q[1] - o[1], q[0] - o[0])) / RD; return d > 180 ? 360 - d : d; };
  /* 2つの 円の 交点(上 = 1、下 = -1)。p から r1、q から r2 */
  const meet = (p, q, r1, r2, up) => { const d = dist(p, q), x = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, r1 * r1 - x * x)), u = [(q[0] - p[0]) / d, (q[1] - p[1]) / d]; return [p[0] + u[0] * x - u[1] * h * up, p[1] + u[1] * x + u[0] * h * up]; };
  /* 半直線 B から 角 B(下の 辺から 測る)と、C から 角 C の 交点 */
  const rays = (B, C) => { const w = 1, tb = Math.sin(B * RD), cb = Math.cos(B * RD), sc = Math.sin(C * RD), cc = Math.cos(C * RD), t = w * sc / (cb * sc + tb * cc); return { B: [0, 0], C: [w, 0], A: [t * cb, t * tb] }; };
  /* 「a = 3√2」「A = 45°」「cos B = -{1/3}」を 読む */
  const read = function (t) { const o = { s: {}, a: {}, f: null }; t.replace(/(sin |cos )?([abcABC]) = (-?(?:\{[^}]*\}|[\d√]+))(°?)/g, (m, f, n, v, d) => { if (f) o.f = [f.trim(), n, val(v)]; else if (d) o.a[n] = +v; else o.s[n] = val(v); return m; }); return o; };
  /* 三角形 ABC の 頂点。分かっている ものから 組み立てる */
  const build = function (g) {
    const S3 = Object.keys(g.s), A3 = Object.assign({}, g.a);
    if (g.f) { let lo = 1e-9, hi = Math.PI - 1e-9; if (g.f[0] === 'sin') hi = Math.PI / 2; const F = Math[g.f[0]], up = F(hi) > F(lo); for (let i = 0; i < 90; i++) { const m = (lo + hi) / 2; if ((F(m) < g.f[2]) === up) lo = m; else hi = m; } A3[g.f[1]] = lo / RD; }
    if (S3.length === 3) { const B = [0, 0], C = [g.s.a, 0]; return { A: meet(B, C, g.s.c, g.s.b, 1), B: B, C: C }; }
    if (S3.length === 2) { const K = 'ABC'.split('').find(k => S3.indexOf(k.toLowerCase()) < 0), o = 'ABC'.split('').filter(k => k !== K), t = A3[K] * RD, T = {}; if (!(K in A3)) return null; T[K] = [0, 0]; T[o[0]] = [g.s[o[1].toLowerCase()], 0]; T[o[1]] = [g.s[o[0].toLowerCase()] * Math.cos(t), g.s[o[0].toLowerCase()] * Math.sin(t)]; return T; }
    const k = Object.keys(A3); if (S3.length !== 1) return null;
    if (k.length === 1) { const K = S3[0].toUpperCase(); if (k[0] !== K) return null; const o = 'ABC'.split('').filter(x => x !== K); A3[o[0]] = (180 - A3[K]) / 2; A3[o[1]] = A3[o[0]]; }
    else { const m = 'ABC'.split('').find(x => !(x in A3)); if (m) A3[m] = 180 - k.reduce((p, x) => p + A3[x], 0); }
    const T = rays(A3.B, A3.C), e = { a: ['B', 'C'], b: ['C', 'A'], c: ['A', 'B'] }[S3[0]], z = g.s[S3[0]] / dist(T[e[0]], T[e[1]]); Object.keys(T).forEach(n => { T[n] = T[n].map(x => x * z); }); return T;
  };
  const side = (T, n) => dist(T[{ a: 'B', b: 'C', c: 'A' }[n]], T[{ a: 'C', b: 'A', c: 'B' }[n]]);
  const circum = function (T) { const A = T.A, B = T.B, C = T.C, d = 2 * (A[0] * (B[1] - C[1]) + B[0] * (C[1] - A[1]) + C[0] * (A[1] - B[1])), q = p => p[0] * p[0] + p[1] * p[1]; return dist(A, [(q(A) * (B[1] - C[1]) + q(B) * (C[1] - A[1]) + q(C) * (A[1] - B[1])) / d, (q(A) * (C[0] - B[0]) + q(B) * (A[0] - C[0]) + q(C) * (B[0] - A[0])) / d]); };
  const other3 = (T, K) => 'ABC'.split('').filter(k => k !== K);
  /* 答えを 出し直して、画面の 答えと くらべる。もどり値 true か まちがいの 説明 */
  const check = function (key, q) {
    const id = key.replace(/\{.*/, ''), t = q.text, a = q.answers ? q.answers.map(val) : null, same = w => (w.length === a.length && w.every((x, i) => near(a[i], x))) || '別の 計算では ' + J(w);
    if (id === 'ac-table') { const m = /(sin|cos|tan) (?:(\d+)°|A = ([\d.]+))/.exec(q.expr || t), r = d => Math.round(Math[m[1]](d * RD) * 1e4) / 1e4; if (m[2]) return same([r(+m[2])]); const h = []; for (let d = 1; d < 90; d++) if (near(r(d), +m[3])) h.push(d); return h.length === 1 ? same(h) : '角が 1つに 決まらない'; }
    if (id === 'ob-eq') { const m = /(sin|cos|tan) θ = (.*?)(?:\(=.*)?$/.exec(q.expr), v = calc(m[2]), h = []; for (let d = 0; d <= 180; d++) if (!(m[1] === 'tan' && d === 90) && near(Math[m[1]](d * RD) + 5, v + 5)) h.push(d); return J(h) === J(a.slice().sort((x, y) => x - y)) || J(h); }
    if (id === 'rel-sc' || id === 'ob-rel') {
      const m = /(sin|cos|tan) [Aθ] = (.*?)(?:\(=.*?)? のとき/.exec(t), v = calc(m[2]), ob = id === 'ob-rel', p = m[1] === 'tan' ? [ob ? -1 : 1, Math.abs(v)] : m[1] === 'cos' ? [v, Math.sqrt((1 - v) * (1 + v))] : [(ob ? -1 : 1) * Math.sqrt((1 - v) * (1 + v)), v], r = Math.hypot(p[0], p[1]);      // 半円の 点の 座標から
      return same(q.form.split(',').map(f => ({ sin: p[1] / r, cos: p[0] / r, tan: p[1] / p[0] }[/sin|cos|tan/.exec(f)[0]])));
    }
    if (id === 'quad') {
      const g = {}; t.replace(/(AB|BC|CD|DA) = ([\d√]+)/g, (m, n, v) => { g[n] = val(v); return m; }); const D = +/∠D = (\d+)°/.exec(t)[1], T = { D: [0, 0], C: [g.CD, 0], A: [g.DA * Math.cos(D * RD), g.DA * Math.sin(D * RD)] };
      const c1 = meet(T.A, T.C, g.AB, g.BC, 1), c2 = meet(T.A, T.C, g.AB, g.BC, -1); T.B = dist(c1, T.D) > dist(c2, T.D) ? c1 : c2; const cr = [T.A, T.B, T.C, T.D].map((p, i, l) => { const n = l[(i + 1) % 4], m = l[(i + 2) % 4]; return Math.sign((n[0] - p[0]) * (m[1] - n[1]) - (n[1] - p[1]) * (m[0] - n[0])); });
      if (new Set(cr).size !== 1) return '四角形が へこんでいる'; return same([dist(T.A, T.C), /S = □/.test(q.form) ? shoe([T.A, T.B, T.C, T.D]) : angAt(T.B, T.A, T.C)]);
    }
    if (id === 'survey') { const m = /^(\d+) m .*∠ABC = (\d+)°、∠ACB = (\d+)°/.exec(t), T = rays(+m[2], +m[3]), h = /(B|C) から A を 見上げた角は (\d+)°/.exec(t), to = h ? h[1] : /AB/.test(q.form) ? 'B' : 'C', d = +m[1] * dist(T.A, T[to]); return same([h ? d * Math.sin(+h[2] * RD) : d]); }
    if (id === 'bisect') { const m = /AB = (\d+)、AC = (\d+)、∠A = (\d+)°/.exec(t), d = +m[3] * RD, B = [+m[1], 0], C = [m[2] * Math.cos(d), m[2] * Math.sin(d)]; let lo = 0, hi = 1; for (let i = 0; i < 90; i++) { const k = (lo + hi) / 2, p = [B[0] + (C[0] - B[0]) * k, C[1] * k]; if (Math.atan2(p[1], p[0]) < d / 2) lo = k; else hi = k; } return same([Math.hypot(B[0] + (C[0] - B[0]) * lo, C[1] * lo)]); }
    if (/^tt-/.test(id)) {
      const m = /1辺の 長さが ([\d√]+)/.exec(t), n = /AB = AC = AD = ([\d√]+)、BC = CD = DB = ([\d√]+)/.exec(t), x = val(m ? m[1] : n[2]), e = m ? x : val(n[1]), T = { B: [0, 0, 0], C: [x, 0, 0], D: [x / 2, x * Math.sin(60 * RD), 0] }, H = [x / 2, (T.D[1]) / 3, 0]; let lo = 0, hi = e; for (let i = 0; i < 90; i++) { const k = (lo + hi) / 2; if (dist([H[0], H[1], k], T.B) < e) lo = k; else hi = k; }
      const mid = /(BH|AH) = ([\d√]+) を 使って/.exec(t); if (mid && !near(val(mid[2]), mid[1] === 'BH' ? dist(H, T.B) : lo)) return '問題文の ' + mid[0] + ' が ちがう';
      if (q.input === 'order') return ['B', 'C', 'D'].every(k => near(dist([H[0], H[1], lo], T[k]), e)); return same([id === 'tt-bh' ? dist(H, T.B) : id === 'tt-ah' ? lo : shoe([T.B, T.C, T.D]) * lo / 3]);
    }
    if (id === 'ac-ratio') return true;                               // weightTests が 調べている
    /* 1手の 問題(式の 空欄・途中の 式) */
    if (q.expr) { const v = calc(q.expr.split(' = ')[1]); return /\^2/.test(q.expr) ? (a[0] > 0 && near(a[0] * a[0], v)) || J(v) : same([v]); }
    const T = build(read(t.split(' である')[0])); if (!T) return '三角形を 組み立てられない'; const f = q.form;
    if (/空欄に 入る/.test(t)) { const p = f.split(' = '), r = calc(p[1].replace('□', /√/.test(q.answers[0]) ? '(' + q.answers[0] + ')' : q.answers[0])); return near(r, /^cos/.test(p[0]) ? Math.cos(angAt(T[p[0][4]], T[other3(T, p[0][4])[0]], T[other3(T, p[0][4])[1]]) * RD) : Math.pow(side(T, p[0][0]), 2)) || '式が 成り立たない ' + r; }
    if (/^cos ([ABC]) = □, S/.test(f)) { const K = f[4], o = other3(T, K); return same([Math.cos(angAt(T[K], T[o[0]], T[o[1]]) * RD), shoe([T.A, T.B, T.C])]); }
    if (/^cos/.test(f)) { const K = f[4], o = other3(T, K), d = angAt(T[K], T[o[0]], T[o[1]]); return same([Math.cos(d * RD), d]); }
    if (/^S = /.test(f)) return same([shoe([T.A, T.B, T.C])]); if (/^R = /.test(f)) return same([circum(T)]); return same([side(T, f[0])]);
  };
  Object.keys(PAPER).filter(cid => !PAPER[cid].own).forEach(function (cid) {
    const C = M.courses[cid], W = PAPER[cid], n0 = fails, key = M.heavy.key, refsOf = E => E.types.concat(E.phase2 ? E.phase2.types : []), half = C.dungeons[W.half], last = C.dungeons[W.last];
    section('計算用紙の ダンジョン: ' + cid);
    ok(Object.keys(C.dungeons).filter(d => C.dungeons[d].paper).join() === [W.half, W.last].join(), '計算用紙の 知らせ(paper)は 神殿と 城だけ');
    const foes = d => [...new Set([].concat(...d.floors.map(f => f.enemies)))], z1 = foes(half), z2 = foes(last), step = r => W.steps[key(r)], used = {};
    z1.concat(half.boss, z2, last.boss).forEach(e => refsOf(C.enemies[e]).forEach(r => { used[key(r)] = r; ok(!!step(r) || W.flow.indexOf(key(r)) >= 0, e + ': ' + key(r) + ' の 手の 数が 表に ある'); }));
    Object.keys(W.steps).forEach(k => ok(!!used[k], k + ': 表に ある 型は どこかの 敵が 出す'));
    // 場所ごとの 手の 数
    z1.forEach(e => C.enemies[e].types.forEach(r => ok(step(r) <= 2, e + '(神殿の ザコ): 1手か 2手 ' + key(r))));
    [half.boss].concat(z2).forEach(e => C.enemies[e].types.forEach(r => ok(step(r) >= 2 && step(r) <= 3, e + '(神殿の ボス・城の ザコ): 2〜3手 ' + key(r))));
    const mt = C.enemies[last.boss].types; ok(mt.every(r => step(r) === 1 || step(r) >= 3), '魔王: 1手か 3〜4手'); ok(mt.filter(r => step(r) >= 3).length * 2 === mt.length, '魔王: 重い 型と 軽い 型が 半分ずつ');
    ok(J(C.enemies[last.boss].phase2.types) === J(W.flow), '魔王の 第2形態は 前の 答えを 使って 進む 4つの 型');
    // 重い問題(heavy)は 3手 以上の 型と 同じ。どの敵にも 重くない 型が ある
    ok(J(C.heavy.slice().sort()) === J(Object.keys(W.steps).filter(k => W.steps[k] >= 3).sort()), 'heavy は 3手 以上の 型と 同じ ' + J(C.heavy));
    Object.keys(C.enemies).forEach(e => { const E = C.enemies[e]; [E.types, E.phase2 ? E.phase2.types : null].forEach(l => { if (l) ok(l.some(r => !M.heavy.is(C, r)), e + ': 重くない 型が ある'); }); });
    // 戦闘の まね: 神殿は 1手と 2手が 半分ずつ・重い問題は 3問 続かない・魔王は 重い問題が 半分くらい
    const R = U.makeRng(20261224), battle = paperFight(C, R);
    [1, 0.7].forEach(function (p) {
      let one = 0, all = 0; for (let k = 0; k < 1500; k++) half.floors.forEach(f => { for (let i = 0; i < 3; i++) battle(R.pick(f.enemies), p).forEach(r => { all++; if (step(r) === 1) one++; }); });
      ok(one / all >= 0.4 && one / all <= 0.6, '神殿の ザコ(正解 ' + p * 100 + '%): 1手の 問題が 半分くらい ' + (one / all).toFixed(2));
      let run = 0, hv = 0, n = 0; for (let k = 0; k < 1500; k++) z1.concat(half.boss, z2, last.boss).forEach(e => { const o = battle(e, p, x => { run = Math.max(run, x); }); if (e === last.boss) o.forEach(r => { if (step(r)) { n++; if (step(r) >= 3) hv++; } }); });
      ok(run === 2, '重い問題は 2問までしか 続かない(正解 ' + p * 100 + '%。いちばん 長くて ' + run + ' 問)'); ok(hv / n >= 0.38 && hv / n <= 0.6, '魔王: 重い問題が 半分くらい ' + (hv / n).toFixed(2));
      if (fails === n0) console.log('  正解 ' + p * 100 + '% の とき: 神殿の ザコの 1手 ' + (one / all).toFixed(2) + '、魔王(第1形態)の 重い問題 ' + (hv / n).toFixed(2));
    });
    // 1問ずつ: 答え・数の 大きさ・手の 数
    const kinds = {};
    Object.keys(used).forEach(function (k) {
      const set = {}, big = W.bigDen.indexOf(k) >= 0, n = step(used[k]) || 2, stop = fails;
      for (let i = 0; i < 3000 && fails - stop < 5; i++) {
        const q = M.buildQuestion(C, used[k], U.makeRng(i * 7351 + 29)), tag = k + ' #' + i, src = [q.text, q.expr || '', q.form || ''].concat(q.explain, q.answers || []).join(' ').replace(/[{}]/g, ''); set[M.qSig(q)] = 1;
        const c = tryDo(tag + ' の 計算', () => check(k, q)); ok(c === true, tag + ': 答え ' + J(q.answers) + '「' + q.text + '」 ' + c);
        if (n === 1 && k !== 'ob-eq') ok(q.answers.length === 1 && q.explain.length === 2, tag + ': 1手の 問題は 答えが 1つで 解説が 2行');
        (src.match(/(\d*√)?\d+(?=\)?\^2)/g) || []).forEach(x => ok(/√/.test(x) || +x <= 15 || (big && +x === 17), tag + ': 2乗する 数が 大きい ' + x));
        (q.answers || []).forEach(x => { const m = /\/(\d+)$/.exec(x); ok(!m || +m[1] <= 5 || (big && [8, 12, 13, 15, 17].indexOf(+m[1]) >= 0), tag + ': 答えの 分母が 大きい ' + x); const r = /√(\d+)/.exec(x); ok(!r || +r[1] <= 97, tag + ': 答えの √ の 中が 大きい ' + x); });
        if (n >= 2 && W.flow.indexOf(k) < 0) ok(!/を 使って|空欄に 入る|式に なった/.test(q.text), tag + ': 紙の 問題は、途中の 値や 式を 問題文に 書かない');
        if (/^tr-(area3|s1)/.test(k) || /^(quad\{|survey|tt-vol)/.test(k)) (q.answers || []).forEach((x, j) => { if (!/^cos/.test(q.form.split(', ')[j])) ok(x.indexOf('/') < 0, tag + ': 面積・長さ・体積に 分母が ある ' + x); });
      }
      kinds[k] = Object.keys(set).length; ok(kinds[k] >= 10, k + ': 種類が 少なすぎる(' + kinds[k] + ')');
    });
    if (fails === n0) console.log('  種類の 数: ' + Object.keys(kinds).map(k => k + ' ' + kinds[k]).join('、'));
  });
  Object.keys(M.courses).filter(id => !PAPER[id]).forEach(id => { const C = M.courses[id]; ok(!C.heavy && Object.keys(C.dungeons).every(d => !C.dungeons[d].paper), id + ': 計算用紙の しくみを 使っていない'); });
})();

/* 数学A 学年末の 不定方程式の神殿と 魔王の城(2026-12-25 先生の承認ずみ)。
 * 出る 場所・軽い 問題と 重い 問題の 割合・答え・昨年度の 組を、画面に 出る 文字だけから 調べる(答えは x を 1つずつ ためして 出し直す) */
(function paperTestsA() {
  const cid = 'suuA-3gakki-gakunenmatsu', C = M.courses[cid], W = PAPER[cid], n0 = fails, J = JSON.stringify, key = M.heavy.key, half = C.dungeons[W.half], last = C.dungeons[W.last], step = r => W.steps[key(r)];
  section('計算用紙の ダンジョン: ' + cid);
  const foes = d => [...new Set([].concat(...d.floors.map(f => f.enemies)))], z1 = foes(half), z2 = foes(last), all = z1.concat(half.boss, z2, last.boss), refsOf = E => E.types.concat(E.phase2 ? E.phase2.types : []), used = {};
  ok(Object.keys(C.dungeons).filter(d => C.dungeons[d].paper).join() === [W.half, W.last].join(), '計算用紙の 知らせ(paper)は 神殿と 城だけ');
  all.forEach(e => refsOf(C.enemies[e]).forEach(r => { used[key(r)] = r; ok(!!step(r), e + ': ' + key(r) + ' の 手の 数が 表に ある'); }));
  Object.keys(W.steps).forEach(k => ok(!!used[k], k + ': 表に ある 型は どこかの 敵が 出す'));
  ok(J(C.heavy.slice().sort()) === J(Object.keys(W.steps).filter(k => W.steps[k] >= 3).sort()), 'heavy は 3手 以上の 型と 同じ ' + J(C.heavy));
  Object.keys(C.enemies).forEach(e => { const E = C.enemies[e]; [E.types, E.phase2 ? E.phase2.types : null].forEach(l => { if (l) ok(l.some(r => !M.heavy.is(C, r)), e + ': 重くない 型が ある'); }); });
  [half.boss].concat(z2).forEach(e => C.enemies[e].types.forEach(r => ok(step(r) >= 2, e + '(神殿の ボス・城の ザコ): 1手の 型は 出さない ' + key(r))));
  const B = C.enemies[last.boss]; ok(B.types.filter(r => step(r) === 1).length * 2 === B.types.length, '魔王: 1手の 型と 考査の 流れの 型が 半分ずつ'); ok(J(B.phase2.types) === J(W.phase2), '魔王の 第2形態は 互除法の 逆算');
  // 戦闘の まね
  const R = U.makeRng(20261225), battle = paperFight(C, R);
  [1, 0.7].forEach(function (p) {
    let one = 0, sum = 0, run = 0, m1 = 0, mn = 0; for (let k = 0; k < 1500; k++) half.floors.forEach(f => { for (let i = 0; i < 3; i++) battle(R.pick(f.enemies), p).forEach(r => { sum++; if (step(r) === 1) one++; }); });
    ok(one / sum >= 0.4 && one / sum <= 0.7, '神殿の ザコ(正解 ' + p * 100 + '%): 1手の 問題が だいたい 半分 ' + (one / sum).toFixed(2));
    for (let k = 0; k < 1500; k++) all.forEach(e => { const o = battle(e, p, x => { run = Math.max(run, x); }); if (e === last.boss) o.filter(r => W.phase2.indexOf(key(r)) < 0).forEach(r => { mn++; if (step(r) === 1) m1++; }); });
    ok(run === 2, '重い問題は 2問までしか 続かない(正解 ' + p * 100 + '%。いちばん 長くて ' + run + ' 問)'); ok(m1 / mn >= 0.4 && m1 / mn <= 0.62, '魔王(第1形態): 1手の 問題が 半分くらい ' + (m1 / mn).toFixed(2));
    if (fails === n0) console.log('  正解 ' + p * 100 + '% の とき: 神殿の ザコの 1手 ' + (one / sum).toFixed(2) + '、魔王(第1形態)の 1手 ' + (m1 / mn).toFixed(2));
  });
  // 1問ずつ
  const eqOf = t => { const m = /(\d+)x ([+-]) (\d+)y = (\d+)/.exec(t); return { a: +m[1], b: (m[2] === '-' ? -1 : 1) * m[3], c: +m[4] }; }, on = (E, x, y) => Number.isInteger(x) && Number.isInteger(y) && E.a * x + E.b * y === E.c, right = (q, l) => M.judgeAny(q, l.map(String)).result === 'correct';
  const yOf = (E, x) => { for (let y = -400; y <= 400; y++) if (E.a * x + E.b * y === E.c) return y; return null; };
  const check = function (k, q) {
    const bad = [], need = (c, t) => { if (!c) bad.push(t); }, E = eqOf(q.text), v = (q.answers || []).map(Number), B1 = Math.abs(E.b), da = E.b > 0 ? -E.a : E.a, small = E.a <= 9 && B1 <= 9;      // 解は (x + B1·t, y + da·t)
    const gen = (px, x, py, y) => right(q, [px, x < 0 ? '-' : '+', Math.abs(x), py, y < 0 ? '-' : '+', Math.abs(y)]);
    if (k === 'fx-one') { need(small, '係数 1けた'); need([1, 2, 3].some(x => yOf(E, x) !== null), 'x = 1、2、3 で 見つかる'); need(on(E, v[0], v[1]) && v[0] >= 1 && v[0] <= 3, '解'); need(right(q, [v[0] + B1, v[1] + da]) && right(q, [v[0] - 2 * B1, v[1] - 2 * da]) && !right(q, [v[0], v[1] + 1]), 'どの 整数解でも 正解'); }
    else if (k === 'fx-three') { const m = /\(x, y\) = \((\d+), (\d+)\)/.exec(q.text); let x = +m[1] + 1; while (yOf(E, x) === null) x++; need(small && on(E, +m[1], +m[2]), '見せる 解'); need(q.form === '(' + x + ', □)' && v.length === 1 && on(E, x, v[0]), 'つぎの 解'); need(!right(q, [v[0] + 1]), '答えは 1つ'); }
    else if (k === 'fx-general') { const m = /^x = (\d+)k \+ (\d+), y = □k ([+-]) (\d+)$/.exec(q.form), w = +(m[3] + m[4]); const fit = c => [-2, -1, 0, 1, 2].every(t => on(E, m[1] * t + +m[2], c * t + w)); need(small && v.length === 1 && fit(v[0]), '一般解'); for (let c = -20; c <= 20; c++) if (c !== v[0]) need(!fit(c), '答えは 1つ'); for (let x = +m[2] + 1; x < +m[2] + +m[1]; x++) need(yOf(E, x) === null, '間に ほかの 解が ない'); need(new RegExp('x = ' + m[2] + '、y = ' + w + ' ').test(q.text), '見せる 解'); }
    else if (k === 'fx-euclid') { const m = /^(\d+) × \(?(-?\d+)\)? \+ (\d+) × \(?(-?\d+)\)? = 1 /.exec(q.text); need(m && +m[1] === E.a && +m[3] === E.b && on(E, +m[2], +m[4]), '見せる 式'); need(v[0] === +m[2] && v[1] === +m[4], '読み取る 解'); need(right(q, [v[0] + B1, v[1] + da]) && !right(q, [v[1], v[0]]), 'どの 整数解でも 正解'); }
    else if (k === 'fx-three{"paper":1}') { need(small && on(E, v[0], v[1]) && on(E, v[2], v[3]) && on(E, v[4], v[5]) && new Set([v[0], v[2], v[4]]).size === 3, '3つの 解'); need(right(q, [v[4], v[5], v[0] - B1, v[1] - da, v[0], v[1]]) && !right(q, [v[0], v[1], v[0], v[1], v[2], v[3]]), 'どの 3つでも 正解'); }
    else if (/^fx-general/.test(k)) { const x = +(q.answers[1] + v[2]), y = +(q.answers[4] + v[5]); need(small === (k !== 'fx-general-big') && on(E, x, y) && on(E, x + v[0], y + v[3]) && Math.abs(v[0]) === B1, '一般解'); need(gen(v[0], x, v[3], y) && gen(v[0], x + v[0], v[3], y + v[3]) && gen(-v[0], x, -v[3], y) && !gen(v[0], x, -v[3], y), 'どの k の 取り方でも 正解'); }
    else { need(on(E, v[0], v[1]) && E.c === (k === 'gyaku-c' ? E.c : 1), '解'); need(right(q, [v[0] - B1, v[1] - da]) && !right(q, [v[0] + 1, v[1]]), 'どの 整数解でも 正解'); }
    return bad.length ? [...new Set(bad)].join('・') : true;
  };
  const kinds = {};
  Object.keys(used).forEach(function (k) {
    const set = {}, fx = /^fx-|^gyaku-c/.test(k), stop = fails;
    for (let i = 0; i < 2000 && fails - stop < 5; i++) {
      const q = M.buildQuestion(C, used[k], U.makeRng(i * 7351 + 29)), tag = k + ' #' + i + '「' + q.text + '」'; set[M.qSig(q)] = 1; if (!fx) continue;
      const c = tryDo(tag, () => check(k, q)); ok(c === true, tag + ': ' + c + ' 答え ' + J(q.answers));
      if (step(used[k]) === 1) { ok(q.explain.length === 2, tag + ': 1手の 解説は 2行'); ok(q.mistakes.length >= 1 && q.mistakes.length <= 3, tag + ': 誤答は 1〜3つ'); q.mistakes.forEach(x => ok(/直そう$/.test(x.msg) && !x.msg.includes('。') && !/\d/.test(x.msg), tag + ': ひとことは 1文で、数を 書かない「' + x.msg + '」')); }
    }
    kinds[k] = Object.keys(set).length; ok(kinds[k] >= 15, k + ': 種類が 15 以上(' + kinds[k] + ')');
  });
  // 昨年度の 組は、草原・隠しダンジョンも ふくめて どの 型にも 出ない(組は コースの 表から 読む。書く 順番に 関係なく)。「組」= 問題の 2つの 数(A と B・A を B で 割る・Ax + By・A = B × q + r の 1行目 など)
  const srcA = require('fs').readFileSync(require('path').join(__dirname, '..', 'courses', cid + '.js'), 'utf8'), LAST = {}; ((/const NG_PAIRS = \[([^\]]*)\]/.exec(srcA) || [])[1] || '').split("', '").forEach(x => { const p = x.match(/\d+/g); LAST[p[0] + ',' + p[1]] = LAST[p[1] + ',' + p[0]] = 1; });
  ok(Object.keys(LAST).length >= 28, '昨年度の 組の 表が 読める');
  const pairs = function (q) {
    const o = [], X = (q.expr || '').split('\n'), F = (q.form || '').split('\n'), T = [q.text, X[0], F[0]].concat((q.choice || []).map(c => c.text)), add = (t, re) => { let m; while ((m = re.exec(t))) { o.push(m[1] + ',' + m[2]); re.lastIndex = m.index + 1; } };
    T.forEach(t => { add(t, /(?<!\d)(\d+) ?(?:と|、|を) ?(\d+)(?!\d)/g); add(t, /(?<!\d)(\d+)x [+-] (\d+)y/g); add(t, /(?<!\d)(\d+) × \(?-?[\d□]+\)? [+-] (\d+) ×/g); add(t, /^(\d+) = (\d+) × [\d□]+ \+/g); });
    if (q.type === 'fac-gcd') o.push(X.map(x => x.split(' = ')[0]).join()); if (q.type === 'hx-gcd3') { const n = q.text.match(/\d+/g); o.push(n[1] + ',' + n[3]); } if (q.type === 'gj-fill') (q.input === 'form' ? U.fillForm(q.form, q.answers) : '').replace(/^.*つぎは /, '').split('\n').forEach(l => add(l, /(?<!\d)(\d+) (?:÷|=) (\d+)(?!\d)/g));
    if (q.type === 'coprime-list') { const n = /(\d+) と/.exec(q.text)[1]; q.choice.forEach(c => o.push(c.text + ',' + n)); }
    return o;
  };
  const read = {}; M.allRefs(C).forEach(function (r) { let hit = 0; for (let i = 0; i < 6000; i++) { const l = pairs(M.buildQuestion(C, r, U.makeRng(i * 4177 + 3))); if (l.length) read[M.heavy.key(r)] = 1; if (l.some(p => LAST[p])) hit++; } ok(hit === 0, key(r) + ': 昨年度の 組が 出た(6000 問の うち ' + hit + ' 問)'); });
  Object.keys(C.types).filter(t => !/^(yaku-list|soinsuu|soinsuu-big|coprime-count|hx-word)$/.test(t)).forEach(t => ok(read[t], t + ': 問題の 2つの 数を 読めて いない'));
  if (fails === n0) console.log('  種類の 数: ' + Object.keys(kinds).map(k => k + ' ' + kinds[k]).join('、'));
})();

/* 数学II 学年末の 積分の神殿と 魔王の城(2026-12-25 先生の承認ずみ)。
 * 出る 場所・軽い 問題と 重い 問題の 割合・答え・昨年度の 数・前の 版との ちがいを 調べる。答えは、画面に 出る 式だけから 出し直す(3次までの 式は シンプソンの 公式で 正確に 積分できる) */
(function paperTestsB() {
  const cid = 'suu2-3gakki-gakunenmatsu', C = M.courses[cid], W = PAPER[cid], n0 = fails, J = JSON.stringify, key = M.heavy.key, half = C.dungeons[W.half], last = C.dungeons[W.last], step = r => W.steps[key(r)], P1 = id => ({ type: id, opt: { paper: 1 } });
  section('計算用紙の ダンジョン: ' + cid);
  const foes = d => [...new Set([].concat(...d.floors.map(f => f.enemies)))], z1 = foes(half), z2 = foes(last), all = z1.concat(half.boss, z2, last.boss), refsOf = E => E.types.concat(E.phase2 ? E.phase2.types : []), used = {};
  ok(Object.keys(C.dungeons).filter(d => C.dungeons[d].paper).join() === [W.half, W.last].join(), '計算用紙の 知らせ(paper)は 神殿と 城だけ');
  ok(all.slice().sort().join() === Object.keys(W.foes).sort().join(), '神殿と 城の 敵が 表に ある');
  all.forEach(e => { ok(C.enemies[e].types.map(key).join(' ') === W.foes[e].replace(/:p/g, '{"paper":1}'), e + ': 承認ずみの 型 ' + J(C.enemies[e].types)); refsOf(C.enemies[e]).forEach(r => { used[key(r)] = r; ok(!!step(r), e + ': ' + key(r) + ' の 手の 数が 表に ある'); }); });
  Object.keys(W.steps).forEach(k => ok(!!used[k], k + ': 表に ある 型は どこかの 敵が 出す'));
  ok(J(C.heavy.slice().sort()) === J(Object.keys(W.steps).filter(k => W.steps[k] >= 3).sort()), 'heavy は 3手 以上の 型と 同じ ' + J(C.heavy));
  Object.keys(C.enemies).forEach(e => { const E = C.enemies[e]; [E.types, E.phase2 ? E.phase2.types : null].forEach(l => { if (l) ok(l.some(r => !M.heavy.is(C, r)), e + ': 重くない 型が ある'); }); });
  [half.boss].concat(z2).forEach(e => C.enemies[e].types.forEach(r => ok(step(r) >= 2, e + '(神殿の ボス・城の ザコ): 1手の 型は 出さない ' + key(r))));
  const B = C.enemies[last.boss]; ok(B.types.filter(r => step(r) === 1).length * 2 === B.types.length, '魔王: 1手の 型と 考査の 流れの 型が 半分ずつ'); ok(J(B.phase2.types) === J(W.phase2), '魔王の 第2形態は 昨年度の 大問9型');
  // 戦闘の まね
  const R = U.makeRng(20261226), battle = paperFight(C, R);
  [1, 0.7].forEach(function (p) {
    let one = 0, sum = 0, run = 0, m1 = 0, mn = 0; for (let k = 0; k < 1500; k++) half.floors.forEach(f => { for (let i = 0; i < 3; i++) battle(R.pick(f.enemies), p).forEach(r => { sum++; if (step(r) === 1) one++; }); });
    ok(one / sum >= 0.4 && one / sum <= 0.7, '神殿の ザコ(正解 ' + p * 100 + '%): 1手の 問題が だいたい 半分から 6割 ' + (one / sum).toFixed(2));
    for (let k = 0; k < 1500; k++) all.forEach(e => { const o = battle(e, p, x => { run = Math.max(run, x); }); if (e === last.boss) o.filter(r => W.phase2.indexOf(key(r)) < 0).forEach(r => { mn++; if (step(r) === 1) m1++; }); });
    ok(run === 2, '重い問題は 2問までしか 続かない(正解 ' + p * 100 + '%。いちばん 長くて ' + run + ' 問)'); ok(m1 / mn >= 0.4 && m1 / mn <= 0.62, '魔王(第1形態): 1手の 問題が 半分くらい ' + (m1 / mn).toFixed(2));
    if (fails === n0) console.log('  正解 ' + p * 100 + '% の とき: 神殿の ザコの 1手 ' + (one / sum).toFixed(2) + '、魔王(第1形態)の 1手 ' + (m1 / mn).toFixed(2));
  });
  // 昨年度の 数(コースの NG_ の 表から 読む。ここには 書かない)
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'courses', cid + '.js'), 'utf8'), NG = {}; src.replace(/\bNG_(\w+) = (\[[^\]]*\])/g, (m, n, a) => { NG[n] = JSON.parse(a.replace(/'/g, '"')).map(x => x.split('|')); return m; });
  ok(['INDEF', 'DEF', 'PRIM', 'AREA', 'LINE'].every(n => NG[n] && NG[n].length), '昨年度の 積分の 数の 表が 読める');
  const co = s => { const c = s.split(',').map(Number); while (c.length < 4) c.unshift(0); return c; }, eq = (p, s) => !!p && co(s).every((x, i) => nearB(x, p[i])), fnOf = e => x => mkVal(e, { x: x, t: x }), at = (p, x) => ((p[0] * x + p[1]) * x + p[2]) * x + p[3];
  const simp = (f, a, b) => (b - a) / 6 * (f(a) + 4 * f((a + b) / 2) + f(b)), ends = z => z[1].split(',').map(Number), INT = /∫_\{(-?\d+)\}\^\{(-?\d+)\} (\([^∫]*\)|[^∫()]+?) dx/g;
  const ints = s => { const o = []; s.replace(INT, (m, a, b, e) => { o.push({ a: +a, b: +b, e: e, p: mkPoly(e) }); return m; }); return o; }, shown = s => { const o = []; s.replace(/∫_\{(-?\d+)\}\^\{(-?\d+)\} f\(x\) dx = (-?\d+)/g, (m, a, b, v) => { o.push({ a: +a, b: +b, v: +v }); return m; }); return o; };
  const curve = T => { const m = /放物線 y = ([^、。;ぁ-んァ-ヶー一-龥]+) と/.exec(T); return m ? mkPoly(m[1]) : null; }, inDef = (p, a, b) => NG.DEF.some(z => eq(p, z[0]) && ends(z)[0] === Math.min(a, b) && ends(z)[1] === Math.max(a, b));
  /* 昨年度と 同じ 問題か。もどり値: 表の 名前か ''。one: 1手の 問題は、関数が 同じだけでも 出さない */
  const fnsPast = [].concat(NG.INDEF, NG.DEF, NG.PRIM, NG.AREA).map(z => z[0]);
  const past = function (q, one) {
    const T = q.text, X = q.expr || ''; let m;
    if ((m = /^∫([^_].*?) dx$/.exec(X)) && NG.INDEF.some(z => eq(mkPoly(m[1]), z[0]))) return 'INDEF';
    const l = ints(X); if (l.some(i => inDef(i.p, i.a, i.b))) return 'DEF';
    if (l.length === 2) { if (l[0].b === l[1].a && l[0].e === l[1].e && inDef(l[0].p, l[0].a, l[1].b)) return 'DEF'; if (l[0].a === l[1].a && l[0].b === l[1].b && inDef(l[0].p.map((c, i) => c + l[1].p[i]), l[0].a, l[0].b)) return 'DEF'; }
    if (shown(T).some(i => NG.DEF.some(z => ends(z)[0] === i.a && ends(z)[1] === i.b && nearB(simp(x => at(co(z[0]), x), i.a, i.b), i.v)))) return 'DEF';
    if ((m = /F'\(x\) = (.+?)  /.exec(T)) && NG.PRIM.some(z => eq(mkPoly(m[1]), z[0]))) return 'PRIM';
    if (/x 軸/.test(T) && curve(T) && NG.AREA.some(z => eq(curve(T), z[0]))) return 'AREA';
    if ((m = /(?:放物線|直線) y = (.+?) と (?:放物線|直線) y = (.+?) で 囲まれた/.exec(T))) { const p = mkPoly(m[1]), r = mkPoly(m[2]), zero = c => c.every(x => x === 0); if (NG.LINE.some(z => (eq(p, z[0]) && eq(r, z[1])) || (eq(r, z[0]) && eq(p, z[1])))) return 'LINE'; if ((zero(r) && NG.AREA.some(z => eq(p, z[0]))) || (zero(p) && NG.AREA.some(z => eq(r, z[0])))) return 'AREA'; }
    if (one) {
      let p = null; if ((m = /^∫_\{-?\d+\}\^\{x\} \((.+)\) dt$/.exec(X))) p = mkPoly(m[1]); else if ((m = /^\[(.+)\]_/.exec(X)) || (m = /^F\(x\) = (.+) \+ C で/.exec(T))) { const F = mkPoly(m[1]); p = [0, 3 * F[0], 2 * F[1], F[2]]; } else if ((m = /^y = (.+)$/.exec(X))) p = mkPoly(m[1]);
      if (p && fnsPast.some(z => eq(p, z))) return 'FN';
    }
    return '';
  };
  // 探し方の たしかめ: 表の 数で 作った 問題を 見つけられるか
  const show = s => { let o = ''; s.split(',').map(Number).forEach((c, i, l) => { const k = l.length - 1 - i; if (c) o += (o ? (c < 0 ? ' - ' : ' + ') : c < 0 ? '-' : '') + (Math.abs(c) === 1 && k ? '' : Math.abs(c)) + (k ? 'x' + (k > 1 ? '^' + k : '') : ''); }); return o; }, hit = (n, q, one) => ok(past(q, one) === n, '昨年度の 表 ' + n + ' の 問題を 見つけられる(' + past(q, one) + ')「' + q.text + (q.expr || '') + '」');
  const I2 = (a, b, s) => '∫_{' + a + '}^{' + b + '} (' + show(s) + ') dx';
  NG.INDEF.forEach(z => hit('INDEF', { text: '', expr: '∫(' + show(z[0]) + ') dx' }));
  NG.DEF.forEach(z => { const r = ends(z), v = simp(x => at(co(z[0]), x), r[0], r[1]); hit('DEF', { text: '', expr: I2(r[0], r[1], z[0]) }); hit('DEF', { text: '', expr: I2(r[1], r[0], z[0]) }); if (r[1] - r[0] >= 2) hit('DEF', { text: '', expr: I2(r[0], r[0] + 1, z[0]) + ' + ' + I2(r[0] + 1, r[1], z[0]) }); if (Number.isInteger(v)) hit('DEF', { text: '∫_{' + r[0] + '}^{' + r[1] + '} f(x) dx = ' + v + ' のとき' }); });
  NG.PRIM.forEach(z => { hit('PRIM', { text: "[1] F'(x) = " + show(z[0]) + '  [2] F(1) = 1' }); const c = co(z[0]); hit('FN', { text: 'F(x) = ' + show([c[1] / 3, c[2] / 2, c[3], 0].join()) + ' + C で、F(1) = 1' }, true); });
  NG.AREA.forEach(z => { hit('AREA', { text: '放物線 y = ' + show(z[0]) + ' と x 軸で 囲まれた 部分の 面積' }); hit('AREA', { text: '放物線 y = ' + show(z[0]) + ' と 直線 y = 0 で 囲まれた 部分の 面積' }); hit('FN', { text: '', expr: 'y = ' + show(z[0]) }, true); hit('FN', { text: '', expr: '∫_{1}^{x} (' + show(z[0]).replace(/x/g, 't') + ') dt' }, true); });
  // 全部の 出し方(草原・隠しも)で 出ないか
  M.allRefs(C).forEach(function (r) { const k = key(r), N = /^(c-curves|w9-|s-)/.test(k) ? 4000 : 800, bad = {}; for (let i = 0; i < N; i++) { const q = M.buildQuestion(C, r, U.makeRng(i * 4177 + 3)), p = q.text ? past(q, W.steps[k] === 1) : ''; if (p) bad[p] = q.text + (q.expr || ''); } ok(!Object.keys(bad).length, k + ': 昨年度の 数 ' + J(bad)); });
  // 1問ずつ: 答えを 画面の 式だけから 出し直す
  const br = s => String(s).replace(/(\d+)\/(\d+)/g, '{$1/$2}'), fill = (f, a) => { let i = 0; return f.replace(/□/g, () => br(a[i++])); }, XS = [-2, -0.5, 0.7, 1, 2.3], zeros = p => { const o = []; for (let x = -20; x <= 20; x++) if (nearB(at(p, x), 0)) o.push(x); return o; };
  const area = (p, l) => { let s = 0; for (let i = 0; i + 1 < l.length; i++) s += Math.abs(simp(x => at(p, x), l[i], l[i + 1])); return s; };
  const check = function (k, q) {
    const id = k.replace(/\{.*/, ''), pp = /paper/.test(k), T = q.text, X = q.expr || '', bad = [], need = (c, t) => { if (!c) bad.push(t); }, v = (q.answers || []).map(a => { const u = U.parseValue(a); return u ? u.num : NaN; }), is = x => need(v.length === 1 && nearB(v[0], x), '答えは ' + x); let m, p;
    if (id === 's-indef') { const e = fnOf(/^∫(.+) dx$/.exec(X)[1]), F = fnOf(fill(q.form, q.answers).replace(' + C', '')); need(XS.every(x => nearB(slopeAt(F, x), e(x))), '微分すると もとの 式'); }
    else if (id === 's-ddx') { m = /^∫_\{(-?\d+)\}\^\{x\} \((.+)\) dt$/.exec(X); const F = fnOf(fill(q.form, q.answers)); need(XS.every(x => nearB(slopeAt(u => simp(fnOf(m[2]), +m[1], u), x), F(x))), '微分した 式'); }
    else if (id === 's-def' && !pp) { m = /^\[(.+)\]_\{(-?\d+)\}\^\{(-?\d+)\}$/.exec(X); const F = fnOf(m[1]); is(F(+m[3]) - F(+m[2])); need([-1, 0, 1].indexOf(+m[2]) >= 0 && +m[3] >= 1 && +m[3] <= 3 && +m[2] < +m[3], '下端と 上端'); need(mkPoly(m[1]).slice(0, 3).filter(c => c).length === 2, '2つの 項'); }
    else if (id === 's-F') {
      const F = pp ? fnOf(fill(q.form, q.answers).replace('F(x) = ', '')) : fnOf(/^F\(x\) = (.+) \+ C で/.exec(T)[1] + ' + (' + q.answers[0] + ')'); m = /F\((-?\d+)\) = (-?\d+)/.exec(T); need(nearB(F(+m[1]), +m[2]), 'F(a) の 値');
      if (pp) { const e = fnOf(/F'\(x\) = (.+?)  /.exec(T)[1]); need(XS.every(x => nearB(slopeAt(F, x), e(x))), "F'(x)"); } else need(v[0] !== 0 && Math.abs(v[0]) <= 9 && Math.abs(+m[1]) <= 3 && +m[1] !== 0 && Math.abs(+m[2]) <= 15, '範囲'); }
    else if (pp && (id === 's-def' || id === 's-prop')) { const l = ints(X); need(l.length >= 1 && l.length === X.split('∫').length - 1, '式が 読める'); is(l.reduce((s, i) => s + simp(fnOf(i.e), i.a, i.b), 0)); }
    else if (id === 's-prop') {
      const l = shown(T); m = /^∫_\{(-?\d+)\}\^\{(-?\d+)\} f\(x\) dx$/.exec(X); const a = +m[1], b = +m[2]; kindP[l.length === 2 ? 'join' : a === b ? 'zero' : 'swap']++;
      if (l.length === 2) { need(l[0].b === l[1].a && a === l[0].a && b === l[1].b, 'つながった 区間'); is(l[0].v + l[1].v); } else if (a === b) is(0); else { need(a === l[0].b && b === l[0].a, '入れかえた 区間'); is(-l[0].v); }
      need(l.every(i => i.a < i.b && i.v !== 0 && Math.abs(i.v) <= 12), '範囲'); }
    else if (id === 's-area' && !pp) { p = mkPoly(X.slice(4)); need(/^y = -?2?(x|\(x [+-] \d\))\(x [+-] \d\)$/.test(X), '因数分解した 形'); need(zeros(p).join() === v.join() && v[0] < v[1] && v.every(x => Math.abs(x) <= 5) && p[1] !== 0, '交点'); }
    else if (id === 's-area') { p = curve(T); m = /x = (-?\d+)、x = (-?\d+)/.exec(T); const l = m ? [+m[1], +m[2]] : zeros(p); need(l.length === 2, '区間'); is(area(p, l)); need(!m || [0, 0.25, 0.5, 0.75, 1].every(s => at(p, l[0] + (l[1] - l[0]) * s) > 0), 'x 軸より 上'); }
    else if (id === 's-area2' && !pp) { const l = shown(T); need(l.length === 2 && l[0].b === l[1].a && l[0].v * l[1].v < 0 && l.every(i => i.a < i.b && Math.abs(i.v) <= 15), '片方だけ 負'); is(Math.abs(l[0].v) + Math.abs(l[1].v)); }
    else if (id === 's-area2') { p = curve(T); const z = zeros(p).concat(+/直線 x = (-?\d+)/.exec(T)[1]).sort((x, y) => x - y); need(z.length === 3, '区間'); is(area(p, z)); need(/^S = -?∫\S+ \([^()]+\) dx [+-] ∫\S+ \([^()]+\) dx$/.test(q.explain[0]), '解説に いらない かっこが ない'); const l = ints(q.explain[0]), sg = [/^S = -/.test(q.explain[0]) ? -1 : 1, / dx - ∫/.test(q.explain[0]) ? -1 : 1]; need(l.length === 2 && nearB(l.reduce((s, i, j) => s + sg[j] * simp(fnOf(i.e), i.a, i.b), 0), v[0]), '解説の 式'); }
    else if (id === 'c-cubic') { p = mkPoly(/曲線 y = (.+?) と/.exec(T)[1]); need(zeros(p).length === 3, '交点'); is(area(p, zeros(p))); }
    else if (id === 'c-curves' || id === 'w9-calc' || id === 'w9-set') { m = /(?:放物線|直線) y = (.+?) と (?:放物線|直線) y = (.+?) で 囲まれた/.exec(T); const f = mkPoly(m[1]), g = mkPoly(m[2]), d = f.map((x, i) => x - g[i]), z = zeros(d); need(z.length === 2, '交点'); if (id !== 'w9-set') is(area(d, z)); else { const e = fnOf(/∫\((.+)\) dx/.exec(fill(q.form, q.answers))[1]); need(v.slice(0, 2).sort((x, y) => x - y).join() === z.join() && XS.every(x => nearB(e(x), at(d, x))), '積分する 式'); } }
    return bad.length ? [...new Set(bad)].join('・') : true;
  };
  const kinds = {}, kindP = { join: 0, swap: 0, zero: 0 };
  Object.keys(used).forEach(function (k) {
    const set = {}, stop = fails, one = W.steps[k] === 1 && /^s-/.test(k) && ['s-indef', 's-ddx'].indexOf(k) < 0;
    for (let i = 0; i < 2000 && fails - stop < 5; i++) {
      const q = M.buildQuestion(C, used[k], U.makeRng(i * 7351 + 29)), tag = k + ' #' + i + '「' + q.text + (q.expr || '') + '」', scr = [q.text, q.expr || '', q.form || '', q.hint].concat(q.explain); set[M.qSig(q)] = 1;
      const c = tryDo(tag, () => check(k, q)); ok(c === true, tag + ': ' + c + ' 答え ' + J(q.answers));
      ok(!/[a-z] - \(-|[a-z] - 0(?![\d.])|[+-] -|\+ \(-?∫/.test(scr.join(' ; ')), tag + ': (x - (-3)) や いらない かっこの 書き方「' + q.explain.join(' / ') + '」');
      (scr.join(' ').match(/\d+(?=\)?\^2)/g) || []).forEach(x => ok(+x <= 15, tag + ': 2乗する 数が 大きい ' + x)); (q.answers || []).forEach(x => { const d = /\/(\d+)$/.exec(x); ok(!d || +d[1] <= 12, tag + ': 答えの 分母が 大きい ' + x); });
      if (one) {
        ok(q.explain.length === 2, tag + ': 1手の 解説は 2行'); ok(q.mistakes.length >= 1 && q.mistakes.length <= 3, tag + ': 誤答は 1〜3つ(' + q.mistakes.length + ')'); ok(q.answers.every(a => /^-?\d+$/.test(a)), tag + ': 答えは 整数'); ok(([q.text, q.expr || ''].concat(q.answers).join(' ').match(/\d+/g) || []).every(x => +x <= 30), tag + ': 大きい 数');
        q.mistakes.forEach(x => ok(/直そう$/.test(x.msg) && !x.msg.includes('。') && !(q.answers.length === 1 && (x.msg.match(/-?\d+/g) || []).indexOf(q.answers[0]) >= 0), tag + ': ひとことは 1文で、答えを 書かない「' + x.msg + '」'));
      }
    }
    kinds[k] = Object.keys(set).length; ok(W.few[k] ? kinds[k] === W.few[k] : kinds[k] >= 15, k + ': 種類が 15 以上(' + kinds[k] + ')');
  });
  ok(kindP.join > 700 && kindP.swap > 700 && kindP.zero > 300, 's-prop の 1手: 3つの 形が まざる ' + J(kindP));
  // 計算用紙の 問題は、前の 版と 同じ(昨年度の 数を 止めた ところと、z-coef の 極値の 範囲だけが ちがう)
  const print = l => { let h = 2166136261; l.forEach(t => { for (let j = 0; j < t.length; j++) h = Math.imul(h ^ t.charCodeAt(j), 16777619); }); return (h >>> 0).toString(36); }, build = (id, i) => { const q = M.buildQuestion(C, P1(id), U.makeRng(i * 6271 + 17)); return id === 's-area2' ? J([q.text, q.form, q.answers, q.keys, q.hint, q.mistakes, q.fig]) : J(q); };
  Object.keys(W.same).forEach(id => { const s = W.same[id], l = []; for (let i = 0; i < s[1]; i++) if (s[2].indexOf(i) < 0) l.push(build(id, i)); ok(print(l) === s[0], id + ': paper が 前の 版の 問題と ちがう'); });
  Object.keys(W.only).forEach(id => ok(print(W.only[id][1].map(i => build(id, i))) === W.only[id][0], id + ': paper が 前の 版の 問題と ちがう'));
  if (fails === n0) console.log('  種類の 数: ' + Object.keys(kinds).map(k => k + ' ' + kinds[k]).join('、'));
})();

/* ============================================================
 * リベンジ(まちがえた 次の 同じ型の問題)の きまりごと。画面の 動きは tests/revenge.js
 * ============================================================ */
/* リベンジを 足す前の エンジン(2026-12-23)で 作った 記録のことばと、その 読み取りの 結果。書きかえない */
const PW_BEFORE = {
  'suu1-2gakki-kimatsu': [
    { pw: 'さみひゆああああああのあないぬつちあえああおけああぬろ', out: '{"name":"ソラ","gender":0,"job":"hero","lv":6,"xp":20,"gold":345,"herb":5,"bell":0,"bosses":["formula","hist"],"titles":["cave"],"title":"cave","streak":0,"maxCombo":0,"scrolls":[],"color":0,"book":0,"charm":0}' },
    { pw: 'てみひゆああああああのあないぬつちあえああおけあいへあせづ', out: '{"name":"ソラ","gender":0,"job":"hero","lv":6,"xp":20,"gold":345,"herb":5,"bell":0,"bosses":["formula","hist"],"titles":["cave"],"title":"cave","streak":0,"maxCombo":0,"scrolls":["cave"],"color":3,"book":2,"charm":0}' }],
  'suu1-3gakki-gakunenmatsu': [
    { pw: 'しこおあそああああゆへあにいぬめちあえああおけああむむ', out: '{"name":"つむぎ","gender":1,"job":"warrior","lv":7,"xp":21,"gold":346,"herb":5,"bell":0,"bosses":["m_boss","c_boss"],"titles":["mori"],"title":"mori","streak":0,"maxCombo":0,"scrolls":[],"color":0,"book":0,"charm":0}' },
    { pw: 'とこおあそああああゆへあにいぬめちあえああおけあいへあいぐ', out: '{"name":"つむぎ","gender":1,"job":"warrior","lv":7,"xp":21,"gold":346,"herb":5,"bell":0,"bosses":["m_boss","c_boss"],"titles":["mori"],"title":"mori","streak":0,"maxCombo":0,"scrolls":["mori"],"color":3,"book":2,"charm":0}' }],
  'suu2-2gakki-kimatsu': [
    { pw: 'さやどがあああああけむあぬいぬざちあえああおけああげふ', out: '{"name":"ハル","gender":0,"job":"priest","lv":8,"xp":22,"gold":347,"herb":5,"bell":0,"bosses":["kahou","harmo"],"titles":["cave"],"title":"cave","streak":0,"maxCombo":0,"scrolls":[],"color":0,"book":0,"charm":0}' },
    { pw: 'てやどがあああああけむあぬいぬざちあえああおけあいへあかれ', out: '{"name":"ハル","gender":0,"job":"priest","lv":8,"xp":22,"gold":347,"herb":5,"bell":0,"bosses":["kahou","harmo"],"titles":["cave"],"title":"cave","streak":0,"maxCombo":0,"scrolls":["cave"],"color":3,"book":2,"charm":0}' }],
  'suu2-3gakki-gakunenmatsu': [
    { pw: 'さみひゆあああああがゆあねいねいちあえああおけああにほ', out: '{"name":"ソラ","gender":1,"job":"mage","lv":9,"xp":23,"gold":348,"herb":5,"bell":0,"bosses":["m_boss","c_boss"],"titles":["mori"],"title":"mori","streak":0,"maxCombo":0,"scrolls":[],"color":0,"book":0,"charm":0}' },
    { pw: 'てみひゆあああああがゆあねいねいちあえああおけあいへあこわ', out: '{"name":"ソラ","gender":1,"job":"mage","lv":9,"xp":23,"gold":348,"herb":5,"bell":0,"bosses":["m_boss","c_boss"],"titles":["mori"],"title":"mori","streak":0,"maxCombo":0,"scrolls":["mori"],"color":3,"book":2,"charm":0}' }],
  'suuA-2gakki-kimatsu': [
    { pw: 'しこおあそああああちるあのいねつちあえああおけああゆて', out: '{"name":"つむぎ","gender":0,"job":"monk","lv":10,"xp":24,"gold":349,"herb":5,"bell":0,"bosses":["ryu","oyakata"],"titles":["cave"],"title":"cave","streak":0,"maxCombo":0,"scrolls":[],"color":0,"book":0,"charm":0}' },
    { pw: 'とこおあそああああちるあのいねつちあえああおけあいへあずむ', out: '{"name":"つむぎ","gender":0,"job":"monk","lv":10,"xp":24,"gold":349,"herb":5,"bell":0,"bosses":["ryu","oyakata"],"titles":["cave"],"title":"cave","streak":0,"maxCombo":0,"scrolls":["cave"],"color":3,"book":2,"charm":0}' }],
  'suuA-3gakki-gakunenmatsu': [
    { pw: 'さやどがあああああぜがあはいねめちあえああおけああづち', out: '{"name":"ハル","gender":1,"job":"jester","lv":11,"xp":25,"gold":350,"herb":5,"bell":0,"bosses":["m_boss","c_boss"],"titles":["mori"],"title":"mori","streak":0,"maxCombo":0,"scrolls":[],"color":0,"book":0,"charm":0}' },
    { pw: 'てやどがあああああぜがあはいねめちあえああおけあいへあれま', out: '{"name":"ハル","gender":1,"job":"jester","lv":11,"xp":25,"gold":350,"herb":5,"bell":0,"bosses":["m_boss","c_boss"],"titles":["mori"],"title":"mori","streak":0,"maxCombo":0,"scrolls":["mori"],"color":3,"book":2,"charm":0}' }],
  'tameshi-suu1a': [
    { pw: 'さみひゆああああああごあひいねざちあいああおけああろせ', out: '{"name":"ソラ","gender":0,"job":"hero","lv":12,"xp":26,"gold":351,"herb":5,"bell":0,"bosses":["proto"],"titles":["lab"],"title":"lab","streak":0,"maxCombo":0,"scrolls":[],"color":0,"book":0,"charm":0}' },
    { pw: 'てみひゆああああああごあひいねざちあいああおけああへあみひ', out: '{"name":"ソラ","gender":0,"job":"hero","lv":12,"xp":26,"gold":351,"herb":5,"bell":0,"bosses":["proto"],"titles":["lab"],"title":"lab","streak":0,"maxCombo":0,"scrolls":[],"color":3,"book":2,"charm":0}' }]
};
(function revengeTests() {
  const V = M.revenge, J = JSON.stringify, mk = () => M.newState({ name: 'ソラ', gender: 0, job: 'hero' });
  section('リベンジ: 持ちこし・上乗せ・セーブ');
  Object.keys(M.courses).forEach(function (cid) {
    const C = M.courses[cid], refs = [], n0 = fails;
    Object.keys(C.enemies).forEach(id => { const E = C.enemies[id]; E.types.concat(E.phase2 ? E.phase2.types : []).forEach(r => refs.push(r)); });
    refs.forEach(function (ref) {
      const tid = typeof ref === 'string' ? ref : ref.type, q = M.buildQuestion(C, ref, U.makeRng(77)), sig = V.sig(q);
      // 戦闘中: まちがえる → 同じ型を もう一度 → 正解で 1回だけ 成功
      let S = mk(); const rv = V.wrong(S, null, ref, sig, false);
      ok(rv && rv.ref === ref && rv.sig === sig && !rv.carried && S.revenge.t === tid, cid + ' ' + tid + ': まちがえたら 次は 同じ型');
      const rv2 = V.wrong(S, rv, ref, sig, false); ok(rv2 && !rv2.carried && S.revenge.t === tid, cid + ' ' + tid + ': リベンジ問題を まちがえたら もう一度');
      ok(V.right(S, rv2, false) === true && S.revenge === null && V.right(S, null, false) === false && V.begin(C, S, false) === null, cid + ' ' + tid + ': 成功は 1回だけ。そのあとは 持ちこさない');
      // 答えずに 終わる(負け・にげ・閉じる)→ セーブを 読み直しても 次の 戦闘の 1問目に 同じ型(opt も 同じ)
      S = mk(); V.wrong(S, null, ref, sig, false); S = M.restoreState(JSON.parse(J(S)));
      const c = V.begin(C, S, false);
      ok(c && c.carried && c.sig === sig && J(c.ref) === J(ref), cid + ' ' + tid + ': 閉じて 開いても 同じ型を 持ちこす(' + J(c && c.ref) + ')');
      // 特訓: 出ない・消えない・上書きしない・成功しても 消えない
      const keep = J(S.revenge); ok(V.begin(C, S, true) === null && !!V.wrong(S, null, refs[0], 'zz', true) && V.right(S, { ref: ref }, true) && J(S.revenge) === keep, cid + ' ' + tid + ': にがて特訓では 持ちこしが 変わらない');
      // 持ちこした 問題を まちがえる → もう 出ない(エンジンは 問題を 出したときに S.revenge を 消す)
      S.revenge = null; ok(V.wrong(S, c, ref, sig, false) === null && S.revenge === null && V.begin(C, S, false) === null, cid + ' ' + tid + ': 持ちこした 問題を まちがえたら 次へ 持ちこさない');
      ok(V.sig(q) === V.sig(M.buildQuestion(C, ref, U.makeRng(77))) && V.sig(q).length <= 8, cid + ' ' + tid + ': 問題の しるしは 短く、同じ問題なら 同じ');
    });
    ['x', 5, [], {}, { t: '' }, { t: 5 }, { t: 'nai', s: 'a' }, { t: 'toString' }, { t: '__proto__' }, true].forEach(function (bad) {
      const S = M.restoreState({ v: 1, name: 'ソラ', job: 'hero', lv: 5, hp: 10, revenge: bad }); let r = 'x', t = false; try { r = V.begin(C, S, false); } catch (e) { t = true; }
      ok(!!S && !t && r === null && S.revenge === null, cid + ': おかしな 持ちこし ' + J(bad) + ' は 捨てて 止まらない');
    });
    if (fails === n0) console.log('  ' + cid + ': 敵の 型 ' + refs.length + ' 個');
  });
  // 古い セーブ・HP 0 の セーブ
  const old = mk(); delete old.revenge; old.hp = 12; const L = M.restoreState(JSON.parse(J(old)));
  ok(L && L.revenge === null && Object.keys(old).every(k => J(L[k]) === J(old[k])), '古い セーブ(リベンジの 項目なし)は ほかの 項目を 変えずに 読める');
  [0, -5, null, 'x'].forEach(h => { const S = M.restoreState(JSON.parse(J(Object.assign(mk(), { lv: 7, hp: h })))); ok(S && S.hp === R.maxHp(7, 'hero'), 'HP が ' + h + ' の セーブは 最大HP で 始まる'); });
  // 記録のことば: 前の 版の エンジンで 作った ことば(27文字・29文字)が 同じように 読める
  Object.keys(PW_BEFORE).forEach(function (cid) { PW_BEFORE[cid].forEach(function (w, i) {
    const o = M.password.decode(M.courses[cid], w.pw); ok(w.pw.length === [27, 29][i] && J(o) === w.out, cid + ': リベンジの 前に 書きうつした ' + [27, 29][i] + '文字の ことばが 同じように 読める');
  }); });
  ok(Object.keys(PW_BEFORE).length >= 6, 'ことばの 見本が 今の 全コースに ある');
  const S1 = mk(); S1.revenge = { t: 'a', s: 'b' }; ok(M.password.encode(M.courses[ids[0]], mk()) === M.password.encode(M.courses[ids[0]], S1), '持ちこしは 記録のことばを 変えない');

  section('リベンジ: わざと まちがえても 1問あたりの 経験値が 得にならない(全コース・草原も)');
  /* まちがえた 次は かならず リベンジに 成功する、いちばん 得な 進め方で くらべる。wrong: まちがえる 問題の 番号。実際に 起きた まちがいだけを 数える */
  const sim = function (E, lv, job, combo, wrong) {
    let hp = R.maxHp(lv, job), e = R.enemyMaxHp(E), t = 0, c = combo, rev = false, n = 0, made = 0, rights = 0;
    while (e > 0 && hp > 0 && t < 99) {
      t++;
      if (wrong.indexOf(t) >= 0) { made++; rev = true; c = 0; hp -= R.enemyDamage(E, lv); if (hp <= 0) break; }
      else { rights++; if (rev) { n++; rev = false; } c++; e -= R.playerDamage(lv, c, job); if (e <= 0) break; }
      if (E.boss && t % 3 === 0) hp -= Math.max(1, Math.round(R.enemyDamage(E, lv) * 0.5));
    }
    return { q: t, made: made, n: n, rights: rights, win: e <= 0 && hp > 0 };
  };
  const sets = []; for (let a = 1; a <= 10; a++) { sets.push([a]); for (let b = a + 1; b <= 10; b++) { sets.push([a, b]); for (let d = b + 1; d <= 10; d++) sets.push([a, b, d]); } }
  const done = {}; let cases = 0, foes = 0;
  Object.keys(M.courses).forEach(function (cid) { const C = M.courses[cid]; Object.keys(C.enemies).forEach(function (eid) {
    const E = C.enemies[eid], key = J([E.level, E.hp, E.atk, E.xp, !!E.boss]), x0 = R.xpOf(E), one = V.xp(x0, E, 1, 1); foes++;
    ok(V.xp(x0, E, 0, 3) === 0 && one > 0 && one === Math.round(x0 / Math.max(1, E.hp || 1) / 2), cid + ' ' + eid + ': 上乗せは 1問ぶんの 半分(' + one + ' / ' + x0 + ')');
    if (done[key]) return; done[key] = 1;            // 強さが 同じ 敵は 1回だけ 計算する
    M.JOBS.forEach(function (j) { const X = Math.round(x0 * (j.xp || 1)); for (let lv = Math.max(1, E.level - 8); lv <= Math.min(40, E.level + 8); lv++) for (let c = 0; c <= 11; c++) {
      const z = sim(E, lv, j.id, c, []); if (!z.win) continue;
      let worst = null;
      sets.forEach(function (w) { const r = sim(E, lv, j.id, c, w); if (!r.win || r.made !== w.length) return; cases++; if ((X + V.xp(X, E, r.n, r.rights)) * z.q > X * r.q) worst = w; });
      // 前の 戦闘で わざと まちがえて にげ(1問・経験値 0)、持ちこしに 成功する
      const r = sim(E, lv, j.id, 0, []); if (r.win) { cases++; if ((X + V.xp(X, E, 1, r.rights)) * z.q > X * (r.q + 1)) worst = ['持ちこし']; }
      ok(!worst, cid + ' ' + eid + '(' + j.id + ' Lv' + lv + ' ' + c + 'コンボから): わざと まちがえると 得になる ' + J(worst));
    } });
  }); });
  console.log('  敵 ' + foes + ' 体(強さの ちがう ' + Object.keys(done).length + ' 通り)、' + cases + ' 通りの 進め方');
})();

/* ============================================================
 * おとも(仲間モンスター)の きまりごと。画面の 動きは tests/otomo.js
 * ============================================================ */
/* おともの 並び順(記録のことばの 番号)。公開したあとは 変えない・消さない。敵を 足したら ここも 末尾に 足す */
const OTOMO_ORDER = {
  'suu1-2gakki-kimatsu': 'bunkai jukai usagi dosu heikin suzume rootbat tasuki sasori kaikyu ruiseki karasu futogo jissu miira dwarf blob soukan g_bat g_garg g_kinoko g_ghost houbutsu haichi banken shiori',
  'suu1-3gakki-gakunenmatsu': 'henkoro yumogu sankani donhari menfuku handice m_pira m_kumo c_kani c_golem c_robo t_ring t_knight t_gar s_rei s_madou s_knight g_bat g_golem g_ring g_madou h_rei h_ring h_madou',
  'suu2-2gakki-kimatsu': 'puchisin nezumi radbat kaeru mogura mushi kinoko hato kani kahoubat hebi ghost knight bolt risu ki fukurou heishi pierrot robo g_hebi g_knight g_fukurou g_robo lich kage banpei',
  'suu2-3gakki-gakunenmatsu': 'dokoro kemogu shikani sehari tefuku jodice m_pira m_kumo c_kani c_golem c_robo t_ring t_knight t_gar s_rei s_madou s_knight g_bat g_golem g_ring g_madou h_rei h_ring h_madou',
  'suuA-2gakki-kimatsu': 'koro mogura hari saikoro pira kessho fukurou komori kani kyodai robo jougi karakuri golem ring kumo ghost gargoyle kishi g_komori g_ring g_robo g_gargoyle kage bourei kataribe',
  'suuA-3gakki-gakunenmatsu': 'yakusura koubat saimogu warigani bunhari baifuku daidice m_pira m_kumo c_kani c_golem c_robo t_ring t_knight t_gar s_rei s_madou s_knight g_bat g_golem g_ring g_madou h_rei h_ring h_madou',
  'tameshi-suu1a': 'kame neko hotaru ari ari2 kame2'
};
(function otomoTests() {
  const O = M.otomo, J = JSON.stringify, mk = () => M.newState({ name: 'ソラ', gender: 0, job: 'hero' }), KIND = ['hiso', 'tate', 'teate'], cids = Object.keys(M.courses);
  section('おとも: 敵と 助けの 割りふり・並び順');
  cids.forEach(function (cid) {
    const C = M.courses[cid], L = O.list(C), zako = Object.keys(C.enemies).filter(id => !C.enemies[id].boss), cnt = KIND.map(k => L.filter(id => C.otomo[id] === k).length);
    ok(J(L.slice().sort()) === J(zako.slice().sort()) && Object.keys(C.otomo).length === L.length, cid + ': 全部の ザコに 助けが あり、ボスは おともに ならない');
    ok(L.length <= O.MAX, cid + ': おともは ' + O.MAX + ' 体まで(' + L.length + ')');
    ok(Math.max(...cnt) - Math.min(...cnt) <= 1, cid + ': 3種類の 数が そろっている(' + cnt.join('・') + ')');
    Object.keys(C.zones).forEach(z => ok(new Set(C.zones[z].enemies.map(id => C.otomo[id])).size >= 2, cid + ' ' + z + ': 草原に ちがう 助けの 敵が 2種類 以上'));
    ok(!!OTOMO_ORDER[cid] && L.join(' ') === OTOMO_ORDER[cid], cid + ': おともの 並び順が 変わっていない');
    console.log('  ' + cid + ': ' + L.length + ' 体(ひそひそ ' + cnt[0] + '・たて ' + cnt[1] + '・てあて ' + cnt[2] + ')');
  });

  section('おとも: 助けは 1回の 戦闘で 1度だけ・特訓では 働かない');
  cids.forEach(function (cid) { const C = M.courses[cid]; O.list(C).forEach(function (id) {
    const S = mk(); ok(O.begin(C, S, false) === null, cid + ': おともが いなければ 助けは ない'); O.add(C, S, id);
    const h = O.begin(C, S, false), k = C.otomo[id];
    ok(KIND.filter(x => x !== k).every(x => !O.use(h, x)) && O.use(h, k) === true && KIND.every(x => !O.use(h, x)) && !O.use(h, k), cid + ' ' + id + ': 自分の 助けだけを 1度だけ');
    ok(O.use(O.begin(C, S, false), k) === true, cid + ' ' + id + ': 次の 戦闘では また 使える'); ok(O.begin(C, S, true) === null && KIND.every(x => !O.use(null, x)), cid + ' ' + id + ': にがて特訓では 働かない');
  }); });
  for (let max = 1; max <= 400; max++) for (const hp of [1, Math.ceil(max / 2), max - 1, max]) { const h = O.heal(hp, max); ok(h >= 0 && hp + h <= Math.max(hp, max) && h <= Math.max(1, Math.round(max * 0.1)) && (hp < max ? h >= 1 : h === 0), 'てあては 最大HPの 1割まで(' + hp + '/' + max + ')'); }

  section('おとも: ひそひそから 答えが 分からない(全部の型)');
  /* エンジンの 見分け(OTOMO.tells)を 使わずに、文字の ならびで 調べる。答えと 同じ 書き方(符号は 見ない)が 文の 中に あれば 失敗 */
  const flat = s => String(s).replace(/−/g, '-').replace(/\s+/g, '').replace(/√\{(\d+)\}/g, '√$1'), esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const inside = function (line, ans) {
    const a = flat(ans).replace(/^[-±]/, ''), l = flat(line), forms = [a];
    if (a.indexOf('/') > 0) { const p = a.split('/'); forms.push('{' + p[0] + '/' + p[1] + '}'); const r = /^(\d*)√(\d+)$/.exec(p[0]); if (r) forms.push('{' + (r[1] || 1) + '/' + p[1] + '}√' + r[2]); if (/^\d+$/.test(p[0]) && /^\d+$/.test(p[1])) forms.push(String(+p[0] / +p[1])); }
    return forms.some(f => new RegExp('(^|[^\\d.√])' + esc(f) + '(?![\\d.])').test(l));
  };
  cids.forEach(function (cid) {
    const C = M.courses[cid], n = { line: 0, hint: 0, none: 0 }, types = Object.keys(C.types), n0 = fails;
    types.forEach(function (t) { for (let sd = 1; sd <= 400; sd++) {
      const q = M.buildQuestion(C, t, U.makeRng(sd * 6151 + 29)), w = O.whisper(q), tag = cid + ' ' + t + '#' + sd; n[w.kind]++;
      if (w.kind === 'hint') { ok(w.text === q.hint && typeof w.text === 'string' && w.text.length > 0, tag + ': ヒントは いつもの 💡ヒントと 同じ文');
        /* ヒントに 答えが 出ていないか。問題文に ある 数・公式に 出る 1 と 2 と 1/2・「…」の ある 例の ならびは のぞく */
        const pb = q.text + ' ' + (q.expr || ''), hit = /…/.test(q.hint) ? [] : (q.answers || []).filter(a => typeof a === 'string' && !/^-?(0|1|2|1\/2)$/.test(a) && !/^[-+<>αβ]$/.test(a) && inside(q.hint, a) && !inside(pb, a) && !(a === 'π' && pb.indexOf('π') >= 0)); ok(!hit.length, tag + ': ヒントに 答え ' + hit.join(' と ') + ' が 出ている「' + q.hint + '」'); continue; }
      if (w.kind === 'none') { ok(w.text === '', tag + ': ヒントからも 答えが 分かる ときは 何も 言わない'); continue; }
      ok(w.text === q.explain[0], tag + ': 1行目は 解説の 1行目そのまま');
      ok(['form', 'table', undefined].indexOf(q.input) >= 0, tag + ': 選ぶ・並べ替え・図を かく・不等式の 形の 問題は ヒント(' + q.input + ')');
      ok(!q.answers.some(a => /^[-+<>αβ]$/.test(a)), tag + ': 符号を 答える 問題は ヒント');
      const hit = q.answers.filter(a => inside(w.text, a)); ok(!hit.length, tag + ': 1行目に 答え ' + hit.join(' と ') + ' が 出ている「' + w.text + '」');
      if (q.accept) { const ns = (flat(w.text).match(/\d+/g) || []).map(Number), two = q.answers.length === 2; ok(!two || !ns.some(x => ns.some(y => [[x, y], [-x, y], [x, -y], [-x, -y]].some(p => { try { return q.accept(p, p.map(String)) === true; } catch (e) { return false; } }))), tag + ': 1行目の 数の 組が 正解に なる「' + w.text + '」'); }
    } });
    if (fails === n0) console.log('  ' + cid + ': 型 ' + types.length + ' × 400 問(1行目 ' + n.line + '・ヒント ' + n.hint + '・言わない ' + n.none + ')');
  });

  section('おとも: レベル不足で 全問正解でも 勝てない ボスには、おともが いても 勝てない');
  /* kind: 助けの 種類、wrong: まちがえる 問題の 番号。体力は 満タンから */
  const fight = function (E, lv, job, kind, wrong) {
    const mh = R.maxHp(lv, job), D = R.enemyDamage(E, lv), half = Math.max(1, Math.round(D * 0.5)); let hp = mh, e = R.enemyMaxHp(E), c = 0, rev = false; const h = kind ? { kind: kind, used: false } : null;
    for (let t = 1; t < 200; t++) {
      if (wrong.indexOf(t) >= 0) { c = 0; rev = true; hp -= O.use(h, 'tate') ? half : Math.max(1, D); if (hp <= 0) return false; }
      else { c++; e -= R.playerDamage(lv, c, job); if (rev) { rev = false; const g = O.heal(hp, mh); if (g > 0 && O.use(h, 'teate')) hp += g; } if (e <= 0) return true; }
      if (t % 3 === 0) { hp -= half; if (hp <= 0) return false; }
    }
    return false;
  };
  const W = [[]]; for (let a = 1; a <= 12; a++) { W.push([a]); for (let b = a + 1; b <= 12; b++) { W.push([a, b]); for (let d = b + 1; d <= 12; d++) W.push([a, b, d]); } }
  let lost = 0, cases = 0; const seen = {};
  cids.forEach(cid => M.bossIds(M.courses[cid]).forEach(function (bid) {
    const E = M.courses[cid].enemies[bid], key = J([E.level, E.hp, E.atk]); if (seen[key]) return; seen[key] = 1;
    M.JOBS.forEach(j => { for (let lv = 1; lv <= 40; lv++) { if (fight(E, lv, j.id, null, [])) continue; lost++;
      const w = KIND.map(k => W.filter(x => { cases++; return fight(E, lv, j.id, k, x); }).map(x => k + ':' + x)).reduce((a, b) => a.concat(b), []);
      ok(!w.length, cid + ' ' + bid + '(' + j.id + ' Lv' + lv + '): おともが いると 勝ててしまう ' + w.slice(0, 3).join(' ')); } });
  }));
  ok(lost > 0, '全問正解でも 勝てない 組み合わせが ある'); console.log('  勝てない 組み合わせ ' + lost + ' 通り × まちがえ方・助け = ' + cases + ' 通り');

  section('おとも: なりやすさ・1体目は 3勝目までに かならず');
  cids.forEach(function (cid) {
    const C = M.courses[cid], L = O.list(C), RT = { field: [0.4, 3], dungeon: [0.25, 5], castle: [0.2, 5] };
    L.forEach(function (id) {
      const p = O.place(C, id), z = Object.keys(C.zones).some(k => C.zones[k].enemies.indexOf(id) >= 0); ok((p === 'field') === z && J(O.RATE[p]) === J(RT[p]), cid + ' ' + id + ': 場所ごとの なりやすさ(' + p + ')');
      const S = mk(); O.add(C, S, L[(L.indexOf(id) + 1) % L.length]);                 // 2体目から: くじに はずれ続けても、同じ敵 N回目で かならず
      let k = 1; while (!O.win(C, S, id, 0.9999)) k++; ok(k === RT[p][1] && S.otomo.cur !== id, cid + ' ' + id + ': はずれ続けても ' + RT[p][1] + '回目で かならず(' + k + ')');
      const before = J(S.otomo); ok(!O.win(C, S, id, 0) && J(S.otomo) === before, cid + ' ' + id + ': 図鑑に いる 敵は あらためて 仲間に ならない');
      const S2 = mk(); O.add(C, S2, L[(L.indexOf(id) + 1) % L.length]); ok(!O.win(C, S2, id, RT[p][0]), cid + ' ' + id + ': くじの はずれ'); ok(O.win(C, S2, id, RT[p][0] - 0.0001), cid + ' ' + id + ': くじの あたり');
    });
    for (let i = 0; i < 500; i++) { const r = U.makeRng(i + 1); let S = mk(), k = 0, got = false; while (!got && k < 9) { k++; got = O.win(C, S, r.pick(L), i % 2 ? 0.9999 : r.int(0, 9999) / 10000); if (i % 3 === 0) S = M.restoreState(JSON.parse(J(S))); } ok(got && k <= 3 && O.cur(C, S) && O.met(C, S).length === 1, cid + ': 1体目は 3勝目までに かならず(' + k + ')'); }
    M.bossIds(C).concat(['#train', 'nai', 'constructor', '__proto__', null]).forEach(id => { const S = mk(), b = J(S); ok(!O.win(C, S, id, 0) && J(S) === b, cid + ': ' + id + ' は 仲間に ならない'); });
  });

  section('おとも: 古い セーブ・こわれた 値');
  const old = mk(); delete old.otomo; old.gold = 77; const Lo = M.restoreState(JSON.parse(J(old))); ok(Lo && J(Lo.otomo) === J({ cur: null, dex: {}, wins: {}, first: 0 }) && Object.keys(old).every(k => J(Lo[k]) === J(old[k])), '古い セーブ(おともの 項目なし)は ほかの 項目を 変えずに 読める');
  cids.forEach(function (cid) { const C = M.courses[cid], A = O.list(C)[0], B = M.bossIds(C)[0];
    [null, 0, 'x', true, [], [1], {}, { cur: A }, { cur: 5, dex: 5, wins: 5, first: 'x' }, { cur: 'nai', dex: { nai: 1 } }, { cur: B, dex: { [B]: 1 } }, { cur: 'constructor', dex: { constructor: 1 } }, JSON.parse('{"cur":"__proto__","dex":{"__proto__":1}}'), { cur: {}, dex: [A], wins: { [A]: -3 }, first: -2 }, { dex: { [A]: 0 }, wins: { [A]: 1e99 }, first: NaN }].forEach(function (bad) {
      let t = null, S = null; try { S = M.restoreState(JSON.parse(J(Object.assign(mk(), { otomo: bad })))); ok(O.cur(C, S) === null && O.met(C, S).length === 0 && O.begin(C, S, false) === null, cid + ': こわれた 値 ' + J(bad) + ' は おともなし'); const w = M.password.encode(C, S); ok(w.length === 27 && !('otomo' in M.password.decode(C, w)), cid + ': こわれた 値でも ことばは 27文字'); O.win(C, S, A, 0); ok(O.cur(C, S) === A, cid + ': そのあと 仲間に できる ' + J(bad)); } catch (e) { t = e; }
      ok(!t, cid + ': こわれた 値 ' + J(bad) + ' で 止まる ' + t);
    });
    const S = mk(); O.add(C, S, A); O.win(C, S, O.list(C)[1], 0.9999); const keep = J(S.otomo); ok(J(M.restoreState(JSON.parse(J(S))).otomo) === keep, cid + ': 正しい 値は そのまま 読める');
  });

  section('おとも: 記録のことば');
  Object.keys(PW_BEFORE).forEach(cid => PW_BEFORE[cid].forEach(w => { const o = M.password.decode(M.courses[cid], w.pw); ok(o && !('otomo' in o), cid + ': 前に 書きうつした ' + w.pw.length + '文字の ことばは「おともなし」'); }));
  cids.forEach(function (cid) { const C = M.courses[cid]; O.list(C).forEach(function (id, i) { [0, 1].forEach(function (v2) {
    const S = M.newState({ name: 'あいうえおか', gender: 1, job: 'mage' }); S.lv = 21; S.xp = 33; S.gold = 456; if (v2) { S.color = 3; S.items.charm = 2; }
    const p0 = M.password.encode(C, S), o0 = M.password.decode(C, p0); O.add(C, S, id); O.list(C).slice(0, 5).forEach(x => { S.otomo.dex[x] = 1; });
    const p = M.password.encode(C, S), o = M.password.decode(C, p), rest = Object.assign({}, o); delete rest.otomo;
    ok(p.length === (v2 ? 29 : 27) && p0.length === p.length && !('otomo' in o0) && o.otomo === id && J(rest) === J(o0), cid + ' ' + id + ': ' + p.length + '文字の ことばから 同じ おともに もどり、ほかは 変わらない');
    if (i === O.list(C).length - 1) { const C2 = Object.assign({}, C, { otomo: Object.fromEntries(Object.entries(C.otomo).slice(0, -1)) }), o2 = M.password.decode(C2, p); ok(o2 && !('otomo' in o2), cid + ': 知らない 番号の ことばは「おともなし」で 読める'); }
  }); }); });

  section('おとも: すうがくペットは 変わらない');
  ok(!/otomo|おとも/.test(fs.readFileSync(path.join(__dirname, '..', 'pet.js'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'pet.html'), 'utf8')), 'ペットの ファイルに おともは 入っていない');
  cids.forEach(function (cid) { const C = M.courses[cid], C2 = Object.assign({}, C); delete C2.otomo; ok(J(P.units(C)) === J(P.units(C2)) && !('otomo' in P.newState(cid)), cid + ': ペットの 単元と 記録に おともは 関係しない'); });
})();

/* ------------------------------------------------------------
 * リベンジ・おとも・ムービーを 足す前の 版(b3c2e8f)の 本物の 画面で 作った セーブと 記録のことば(tests/old-saves.json。書きかえない)
 * ------------------------------------------------------------ */
(function oldSaveTests() {
  const OLD = JSON.parse(fs.readFileSync(path.join(__dirname, 'old-saves.json'), 'utf8')), J = JSON.stringify, V = M.revenge, O = M.otomo;
  section('古い版(b3c2e8f)の セーブと 記録のことば');
  ok(Object.keys(OLD).length === 6 && Object.keys(OLD).every(id => M.courses[id]), '見本が 6コースぶん ある');
  Object.keys(OLD).forEach(function (cid) {
    const C = M.courses[cid], o = OLD[cid].save, S = M.restoreState(JSON.parse(J(o))), bosses = Object.keys(o.flags).filter(f => /^boss:/.test(f)).length;
    ok(o.lv >= 12 && bosses >= 2 && o.titles.length >= 3 && Object.keys(o.scrolls).length === 2 && o.color > 0 && !('revenge' in o) && !('otomo' in o) && !('seen' in o) && (M.kyuka.subject(C) === null || (o.costume === 'fuyu' && o.kyuka['2026fuyu:all'] === 1)), cid + ': 見本に ボス・称号・巻物・服の色・休み課題の ごほうびが 入っている');
    ok(Object.keys(o).every(k => J(S[k]) === J(o[k])), cid + ': 古い セーブの 全部の 項目が 同じ値で 読める ' + Object.keys(o).filter(k => J(S[k]) !== J(o[k])));
    ok(S.revenge === null && O.cur(C, S) === null && J(S.seen) === '{}', cid + ': 新しい 項目は 何もない 状態から 始まる');
    const w = M.password.decode(C, OLD[cid].pw);            // ひらめきの書・まもりの札は、ことばには 3つまでしか 入らない(古い版から 同じ)
    ok(w && w.name === o.name && w.gender === o.gender && w.job === o.job && w.lv === o.lv && w.xp === o.xp && w.gold === o.gold && w.herb === o.items.herb && w.bell === o.items.bell && w.book === Math.min(3, o.items.book) && w.charm === Math.min(3, o.items.charm) && w.bosses.length === bosses && w.bosses.every(b => o.flags['boss:' + b]) && J(w.titles) === J(o.titles) && w.title === o.title && w.scrolls.length === 2 && w.scrolls.every(s => o.scrolls[s]) && w.color === o.color && !('otomo' in w), cid + ': 古い ことばから レベル・ゴールド・ボス・称号・巻物・服の色が もどる');
    ok(M.password.encode(C, S) === OLD[cid].pw, cid + ': おともが いなければ、今の版の ことばも 古い版と 同じ');
    /* そのまま リベンジと おともが 働く */
    const ref = C.enemies[O.list(C)[0]].types[0], rv = V.wrong(S, null, ref, 'x', false); ok(rv && V.right(S, rv, false) === true && V.right(S, null, false) === false && S.revenge === null, cid + ': 古い セーブで リベンジが 1回だけ 成功する');
    ok([0, 1, 2].some(() => O.win(C, S, O.list(C)[0], 0.9999)) && O.cur(C, S) === O.list(C)[0], cid + ': 古い セーブで 3勝目までに おともが できる');
  });
})();

/* ------------------------------------------------------------
 * オープニングムービー(M.movie)の きまりごと。画面の 動きは tests/movie.js
 * ------------------------------------------------------------ */
(function movieTests() {
  const V = M.movie, J = JSON.stringify, mk = () => M.newState({ name: 'ソラ', gender: 0, job: 'hero' }), cids = Object.keys(M.courses), real = cids.filter(id => /^(suu1|suu2|suuA)-/.test(id));
  /* 全部の 場面を 50ミリ秒ごとに 動かして、絵の 置き場所を 調べる */
  const walk = function (cast, label) {
    const plan = V.plan(cast); ok(plan.length >= 3 && plan[plan.length - 1].id === 'title' && plan.every((s, i) => s.at === (i ? plan[i - 1].at + plan[i - 1].ms : 0)), label + ': 場面が つながっている ' + J(plan));
    plan.forEach(function (s) {
      const seen = {}, key = o => o.k + (o.i === undefined ? '' : o.i), cut = o => !(o.x >= 0 && o.y >= 0 && o.x + o.w <= V.W && o.y + o.h <= V.H), hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      let last = null;
      for (let t = 0; t <= s.ms; t += 50) {
        const it = V.items(s.id, t, cast, false); last = it;
        ok(it.every(o => [o.x, o.y, o.w, o.h].every(Number.isInteger) && o.w > 0 && o.h > 0) && Object.keys(seen).every(k => it.some(o => key(o) === k)), label + ' ' + s.id + ' ' + t + 'ms: 出た 絵は 消えない(点滅しない)'); it.forEach(o => { seen[key(o)] = 1; });
        const hero = it.find(o => o.k === 'hero'), foe = it.find(o => o.k === 'foe'); if (hero && foe) ok(foe.x + foe.w <= hero.x && !cut(hero), label + ' ' + s.id + ' ' + t + 'ms: ザコは 主人公の 後ろ');
      }
      [last, V.items(s.id, 0, cast, true)].forEach((it, n) => { ok(!it.some(cut), label + ' ' + s.id + (n ? '(静止画)' : '') + ': 絵が 切れない ' + J(it.filter(cut))); const ch = it.filter(o => o.k !== 'seal'), se = it.filter(o => o.k === 'seal'); ok([ch, se].every(l => !l.some((a, i) => l.some((b, j) => i < j && hit(a, b)))), label + ' ' + s.id + ': 絵が 重ならない'); });
      if (s.id === 'seal') ok(last.filter(o => o.k === 'boss').length === cast.bosses.length && last.filter(o => o.k === 'seal').length === cast.bosses.length, label + ': ボスと 封印の 数が 同じ');
      const tx = V.text(s.id, cast, 'あいうえおか'); ok(typeof tx === 'string' && !/undefined|null|NaN/.test(tx) && (tx || s.id === 'title'), label + ' ' + s.id + ': 文 ' + tx);
    });
    return plan;
  };

  section('オープニング: 顔ぶれは コースの データから');
  real.forEach(function (cid) {
    const C = M.courses[cid], c = V.cast(C), plan = walk(c, cid), total = V.total(plan);
    ok(plan.length === 5 && total >= 12000 && total <= 14000, cid + ': 5場面・12〜14秒(' + total + 'ms)');
    ok(c.maou && c.maou.id === C.dungeons.castle.boss && c.bosses.length === 4 && J(c.bosses.map(b => 'boss:' + b.id)) === J(C.dungeons.castle.need) && c.foe && !C.enemies[c.foe.id].boss && c.title === C.title, cid + ': 魔王・4体の ボス・ザコ・題名');
    ok(V.text('night', c, 'ソラ') === 'ある夜、北の城に あかりが ともった。' && V.text('maou', c, 'ソラ') === C.enemies[c.maou.id].name && V.text('seal', c, 'ソラ').replace('\n', '') === '城の門には 4つの封印。かぎを にぎるのは、4体の ボス。' && V.text('dawn', c, 'ソラ').replace('\n', '') === 'ソラは 町を 出た。まちがえても、もう一度 いどめばいい。', cid + ': 先生の 決めた 文');
    const last = V.intro(C, true); ok(last.length === 1 && /^町の南から 外に出よう/.test(last[0]) && /歩く/.test(last[0]) && J(V.intro(C, false)) === J(C.intro), cid + ': 流したあとは 行き先と 操作だけ、流さなかったら 今のまま');
  });

  section('オープニング: 魔王や ボスが 足りない コースでも 止まらない');
  cids.forEach(function (cid) {
    const C = M.courses[cid], E = C.enemies, only = f => Object.fromEntries(Object.entries(E).filter(f)), castle = C.dungeons.castle || { boss: 'nai', need: ['boss:nai'] }, D = o => Object.assign({}, C.dungeons, { castle: Object.assign({}, castle, o) });
    const cases = { 'そのまま': {}, '魔王が いない': { enemies: only(e => e[0] !== castle.boss) }, 'ボスが 1体も いない': { enemies: only(e => !e[1].boss) }, 'ザコが いない': { enemies: only(e => e[1].boss), otomo: {} }, '敵が いない': { enemies: {}, otomo: {} }, 'ダンジョンが ない': { dungeons: {} }, '絵が ない': { sprites: {} }, 'もとの データが ない': { enemies: undefined, dungeons: undefined, sprites: undefined, otomo: undefined, title: undefined, intro: undefined }, '条件が ない': { dungeons: D({ need: undefined }) }, '知らない ボス': { dungeons: D({ need: ['boss:nai', 'x'] }) } };
    const bs = M.bossIds(C); for (let n = 1; n <= 10; n++) cases['ボス ' + n + '体'] = { dungeons: D({ boss: bs[bs.length - 1], need: Array.from({ length: n }, (_, i) => 'boss:' + bs[i % bs.length]) }) };
    Object.keys(cases).forEach(function (k) { let e = null; try { const C2 = Object.assign({}, C, cases[k]), c = V.cast(C2); walk(c, cid + '(' + k + ')'); V.intro(C2, true); V.intro(C2, false); } catch (x) { e = x; } ok(!e, cid + '(' + k + '): 止まる ' + (e && e.stack)); });
  });

  section('オープニング: 見た 印と お知らせ');
  ok(J(mk().seen) === '{}', '新しい 記録は まだ 見ていない');
  [undefined, null, 0, 'x', [], [1], {}, { movie: 0, news: '' }, { nai: 1 }, JSON.parse('{"__proto__":{"movie":1}}')].forEach(function (bad) { const S = Object.assign(mk(), { gold: 77 }); if (bad === undefined) delete S.seen; else S.seen = bad; const r = M.restoreState(JSON.parse(J(S))); ok(r && r.gold === 77 && J(r.seen) === '{}', '印が ない・こわれた セーブ ' + J(bad) + ' も 読める'); });
  [['movie'], ['news'], ['movie', 'news']].forEach(function (ks) { const o = {}; ks.forEach(k => { o[k] = 1; }); ok(J(M.restoreState(JSON.parse(J(Object.assign(mk(), { seen: o })))).seen) === J(o) && J(V.keep(mk(), { seen: o }).seen) === J(o), '印 ' + ks + ' は 残り、やり直しても 引きつぐ'); });
  [null, undefined, {}, { seen: 'x' }].forEach(old => ok(J(V.keep(mk(), old).seen) === '{}', '前の セーブに 印が なければ 付けない ' + J(old)));
  ok(V.NEWS_TITLE === 'あたらしく なったよ' && J(V.NEWS) === J(['まちがえても、次の 問題に 正解すると リベンジ成功! 経験値が ふえる', '勝った敵が、旅の おともに なることが ある', 'メニューの「オープニング」で、物語が 見られる']), 'お知らせの 文(先生の 決めた 文)');
  cids.forEach(function (cid) { const C = M.courses[cid], a = mk(), b = mk(); b.seen = { movie: 1, news: 1 }; ok(M.password.encode(C, a) === M.password.encode(C, b), cid + ': 印は 記録のことばに 入らない(ことばは 変わらない)'); });
  Object.keys(PW_BEFORE).forEach(cid => PW_BEFORE[cid].forEach(w => ok(!!M.password.decode(M.courses[cid], w.pw), cid + ': 前に 書きうつした ことばが 読める')));

  section('オープニング: すうがくペットは 変わらない');
  ok(!/オープニング|#mv|M\.movie|リベンジ/.test(fs.readFileSync(path.join(__dirname, '..', 'pet.js'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'pet.html'), 'utf8')), 'ペットの ファイルに ムービーは 入っていない');
})();

/* 入力画面の 置き場所(画面の大きさごと)。Chrome / Edge を 画面なしで 動かす 別の検査(tests/layout.js)。
   Chrome が ない パソコンでは とばす。MATHRPG_LAYOUT=0 で とばせる(急ぐとき)。 */
if (process.env.MATHRPG_LAYOUT !== '0') {
  const lr = spawnSync(process.execPath, [path.join(__dirname, 'layout.js')], { stdio: 'inherit', timeout: 900000 });
  checks++;
  if (lr.status !== 0) { fails++; console.log('  ✗ 入力画面の 置き場所の検査に 失敗(上の ✗ を 見る。node tests/layout.js で くりかえせる)'); }
} else console.log('\n■ 入力画面の 置き場所: MATHRPG_LAYOUT=0 なので とばした');

/* 休み課題の ごほうび: コースを えらぶ画面から 入って 受け取れるか(ブラウザ。tests/kyuka.js)。
   Chrome が ない パソコンでは とばす。MATHRPG_KYUKA=0 で とばせる */
if (process.env.MATHRPG_KYUKA !== '0') {
  const kr = spawnSync(process.execPath, [path.join(__dirname, 'kyuka.js')], { stdio: 'inherit', timeout: 300000 });
  checks++;
  if (kr.status !== 0) { fails++; console.log('  ✗ 休み課題の ごほうび(ブラウザ)の 検査に 失敗(node tests/kyuka.js で くりかえせる)'); }
} else console.log('\n■ 休み課題の ごほうび(ブラウザ): MATHRPG_KYUKA=0 なので とばした');

/* 修行: ダンジョンの 入口の「修行する」(ブラウザ。tests/shugyo.js)。問題・ポイント欄・同じ型を もう一度・経験値・ゴールドを 調べる。
   Chrome が ない パソコンでは とばす。MATHRPG_SHUGYO=0 で とばせる */
if (process.env.MATHRPG_SHUGYO !== '0') {
  const sr = spawnSync(process.execPath, [path.join(__dirname, 'shugyo.js')], { stdio: 'inherit', timeout: 900000 });
  checks++;
  if (sr.status !== 0) { fails++; console.log('  ✗ 修行(ブラウザ)の 検査に 失敗(node tests/shugyo.js で くりかえせる)'); }
} else console.log('\n■ 修行(ブラウザ): MATHRPG_SHUGYO=0 なので とばした');

/* リベンジ: 本物の 戦闘・閉じて 開き直し・「リベンジ成功!」の 画面(ブラウザ。tests/revenge.js)。
   Chrome が ない パソコンでは とばす。MATHRPG_REVENGE=0 で とばせる */
if (process.env.MATHRPG_REVENGE !== '0') {
  const rr = spawnSync(process.execPath, [path.join(__dirname, 'revenge.js')], { stdio: 'inherit', timeout: 900000 });
  checks++;
  if (rr.status !== 0) { fails++; console.log('  ✗ リベンジ(ブラウザ)の 検査に 失敗(node tests/revenge.js で くりかえせる)'); }
} else console.log('\n■ リベンジ(ブラウザ): MATHRPG_REVENGE=0 なので とばした');

/* 全コースの ボスの 全部の 型: 有理化していない 正しい 値が「まちがい」に ならない(1/√2・1/√3 は 正解、ほかは 入れ直し)。
   書き方は tests/unrat.js の variants(エンジンの 判定を 使わずに 作る)。ザコ戦では 約分ずみなら 正解 */
section('全コースの ボスの 型: 有理化していない 正しい 値');
(function () {
  const variants = require('./unrat.js').variants; let n = 0; const kinds = {};
  Object.keys(M.courses).forEach(id => {
    const C = M.courses[id], seen = {};
    Object.keys(C.enemies).forEach(e => {
      const E = C.enemies[e]; if (!E.boss) return;
      E.types.concat(E.phase2 ? E.phase2.types : []).forEach(ref => {
        const key = JSON.stringify(ref); if (seen[key]) return; seen[key] = 1;
        for (let s = 1; s <= 300; s++) {
          const q = M.buildQuestion(C, ref, U.makeRng(s * 13 + 5)), ineq = q.input === 'ineq'; if (['form', 'table', 'ineq'].indexOf(q.input) < 0) break;
          const A = ineq ? [q.sol.a, q.sol.b].filter(x => x !== undefined) : q.answers, tag = id + ' ' + e + ' ' + key + ' #' + s;
          const put = raws => ineq ? { kind: q.sol.kind, eq: !!q.sol.eq, raws: raws } : raws;
          A.forEach((a, i) => {
            variants(a).forEach(v => {
              const raws = A.slice(); raws[i] = v.raw; n++; kinds[id + ' ' + q.type] = 1;
              const r = M.judgeAny(q, put(raws), true), z = M.judgeAny(q, put(raws));
              const want = v.want === 'any' ? r.result === 'correct' : r.result === 'unsimplified' && !!r.rat === (v.want === 'rat') && r.index === i;
              ok(want, tag + ': ' + a + ' を ' + v.raw + ' と 入れると ' + v.want + '(' + JSON.stringify(r) + ')');
              ok(z.result === (v.want === 'red' ? 'unsimplified' : 'correct'), tag + ': ザコ戦の ' + v.raw + '(' + z.result + ')');
            });
            /* 5+3√3・(-5±√34)/3 の 形の 答えに 分母の √ を 付けた 書き方((5√3+9)/√3 など)は「書き方を たしかめよう」。まちがいには しない */
            const m = /^\(?(-?\d+)([+±-])(\d*)√(\d+)\)?(?:\/(\d+))?$/.exec(String(a));
            if (m) { const raws = A.slice(); raws[i] = '(' + m[1] + '√' + m[4] + m[2] + (m[3] || 1) * m[4] + ')/' + (m[5] || '') + '√' + m[4]; n++; ok(M.judgeAny(q, put(raws), true).result !== 'wrong', tag + ': ' + raws[i] + ' は まちがいに しない'); }
          });
        }
      });
    });
  });
  ok(n > 5000, '調べた 書き方の 数(' + n + ')');
  console.log('  ' + n + ' とおりの 書き方。√ の 答えが ある 型: ' + Object.keys(kinds).length);
})();

/* 有理化していない 答え: RPG の 戦闘と ペットで 本物の キーから 入れる(ブラウザ。tests/unrat.js)。
   Chrome が ない パソコンでは とばす。MATHRPG_UNRAT=0 で とばせる */
if (process.env.MATHRPG_UNRAT !== '0') {
  const ur = spawnSync(process.execPath, [path.join(__dirname, 'unrat.js')], { stdio: 'inherit', timeout: 600000 });
  checks++;
  if (ur.status !== 0) { fails++; console.log('  ✗ 有理化していない 答え(ブラウザ)の 検査に 失敗(node tests/unrat.js で くりかえせる)'); }
} else console.log('\n■ 有理化していない 答え(ブラウザ): MATHRPG_UNRAT=0 なので とばした');

/* おとも: 助け・仲間に なるところ・マップ・図鑑・上の らん(ブラウザ。tests/otomo.js)。
   Chrome が ない パソコンでは とばす。MATHRPG_OTOMO=0 で とばせる */
if (process.env.MATHRPG_OTOMO !== '0') {
  const or = spawnSync(process.execPath, [path.join(__dirname, 'otomo.js')], { stdio: 'inherit', timeout: 900000 });
  checks++;
  if (or.status !== 0) { fails++; console.log('  ✗ おとも(ブラウザ)の 検査に 失敗(node tests/otomo.js で くりかえせる)'); }
} else console.log('\n■ おとも(ブラウザ): MATHRPG_OTOMO=0 なので とばした');

/* オープニング・メニューの 10項目・お知らせ(ブラウザ。tests/movie.js)。
   Chrome が ない パソコンでは とばす。MATHRPG_MOVIE=0 で とばせる */
if (process.env.MATHRPG_MOVIE !== '0') {
  const mr = spawnSync(process.execPath, [path.join(__dirname, 'movie.js')], { stdio: 'inherit', timeout: 900000 });
  checks++;
  if (mr.status !== 0) { fails++; console.log('  ✗ オープニング(ブラウザ)の 検査に 失敗(node tests/movie.js で くりかえせる)'); }
} else console.log('\n■ オープニング(ブラウザ): MATHRPG_MOVIE=0 なので とばした');

console.log('\n' + (fails ? '✗ ' + fails + ' 件の 失敗(検査 ' + checks + ' 件)' : '✓ すべて合格(検査 ' + checks + ' 件)'));
process.exit(fails ? 1 : 0);
