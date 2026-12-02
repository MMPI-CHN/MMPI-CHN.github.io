/**
 * 对拍测试：同一批答卷，喂给两份实现，逐项比较完整输出
 * ============================================================================
 * 运行：
 *   node test/parity.js                 基准 = git HEAD，对照 = 磁盘上的当前文件
 *   node test/parity.js --base=main     基准 = 指定的 git 版本（分支、标签、提交号）
 *   node test/parity.js --list          另外打印每份答卷的指纹
 *   node test/parity.js --base=main --allow-replace=<文件.json>
 *                                       声明"预期内的文字改动"：文件内容为
 *                                       [{"from": "旧文字", "to": "新文字", "reason": "为什么改"}]，
 *                                       比较前先把基准输出里的 from 换成 to；除此之外仍须逐项一致。
 *                                       每条声明都必须真的命中，否则算失败（防止声明写错而放过差异）。
 *
 * 本文件由项目作者与 Anthropic Claude Opus 5.5 于 2026 年 11 月讨论后共同完成。
 *
 * 检查三件事：
 *   A. 确定性：同一份答卷单独跑、和夹在其他答卷之间跑、连跑两次，输出必须完全一样。
 *      专门抓"上一份答卷的全局状态（ans / gender / longform / 旧图表 / 旧报告）漏进下一份"。
 *   B. 新旧一致：同一份答卷在基准版本和当前版本上的完整输出必须一致。
 *      完整输出 = 结果区的全部节点和文字 + 每张剖析图的标题/标签/数据 + 弹窗 + 计分后的全局状态。
 *   C. 指纹：每份答卷的输出算一个 sha256 前 12 位，一眼看出有没有变。
 *
 * 内联样式（style）单独比较：样式变化不算"结果变了"，但会逐条列出，必须在改动说明里解释。
 * 本文件只读：从 git 取基准版本的源码（git show），不写任何文件。
 */
'use strict';

const fs = require('fs');
const vm = require('vm');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const GIT_DIRECTORY = 'safe.directory=' + ROOT.replace(/\\/g, '/');
const args = Object.fromEntries(process.argv.slice(2).map(a => {
  const m = /^--([^=]+)(?:=(.*))?$/.exec(a);
  if (!m) throw new Error('参数格式：--name 或 --name=value，收到 ' + a);
  return [m[1], m[2] === undefined ? true : m[2]];
}));
const BASE_REF = args.base || 'HEAD';
// 页面按这个顺序加载；某个版本没有的文件（例如旧版没有 paste_answers.js）就跳过
const SOURCES = ['my_data.js', 'mmpi_cn_norms.js', 'my_script.js', 'paste_answers.js'];
if (args['allow-replace'] === true) { console.error('--allow-replace 需要写成 --allow-replace=<文件.json>'); process.exit(2); }

// ─────────────────────────────────────────────────────────────────────────────
// 源码读取：基准从 git 取，当前从磁盘取
// ─────────────────────────────────────────────────────────────────────────────
function readDraft(file) {
  const p = path.join(ROOT, 'origin_js', file);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
}
function readBase(file) {
  try {
    return execFileSync('git', ['-c', GIT_DIRECTORY,
      'show', BASE_REF + ':origin_js/' + file], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20,
      stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (e) { return null; }
}

// ─────────────────────────────────────────────────────────────────────────────
// 极简 DOM 与 Chart.js 桩（与 run-node.js 同构，另记录 innerHTML 等属性）
// ─────────────────────────────────────────────────────────────────────────────
function makeDom() {
  let body;
  const mkEl = (tag) => ({
    tagName: tag, style: {}, children: [], attrs: {}, _text: '',
    get textContent() { return this._text; },
    set textContent(v) { this._text = String(v); },
    appendChild(c) { this.children.push(c); return c; },
    insertBefore(c) { this.children.push(c); return c; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k]; },
    getContext() { return {}; },
    addEventListener() {}, click() {},
    removeChild(c) { this.children = this.children.filter(x => x !== c); },
    get parentNode() { return body; },
    get nextSibling() { return null; }
  });
  body = mkEl('body');
  const byId = {};
  const doc = {
    body, baseURI: 'http://localhost/',
    createElement: mkEl,
    createTextNode: (t) => ({ nodeType: 3, textContent: String(t) }),
    getElementsByTagName: (t) => (t === 'body' ? [body] : []),
    getElementById: (id) => (byId[id] || (byId[id] = mkEl('div'))),
    querySelector: () => null,
    querySelectorAll: () => [],
    write() {}
  };
  return { doc, body };
}

function loadApp(sources) {
  const { doc, body } = makeDom();
  const sandbox = {
    console: { log() {}, warn() {}, error: console.error, info() {} },
    document: doc,
    alert: (m) => sandbox.__alerts.push(String(m)),
    confirm: () => true,
    prompt: () => '',
    performance: { now: () => 0 },
    __alerts: [], __charts: [],
    Chart: function (ctx, cfg) { sandbox.__charts.push(cfg); return { destroy() {} }; }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  for (const file of SOURCES) {
    const code = sources[file];
    if (code !== null) vm.runInContext(code, sandbox, { filename: file });
  }
  sandbox.__body = body;
  return sandbox;
}

// ─────────────────────────────────────────────────────────────────────────────
// 输出快照
// ─────────────────────────────────────────────────────────────────────────────
const CONTENT_PROPS = ['innerHTML', 'className', 'href', 'src', 'value', 'colSpan', 'rowSpan'];
function serializeNode(node, stylePath, styles) {
  if (!node || typeof node !== 'object') return String(node);
  if (node.nodeType === 3) return { t: node.textContent };
  const out = { tag: node.tagName };
  if (node.attrs && Object.keys(node.attrs).length) out.attrs = node.attrs;
  if (node._text) out.text = node._text;
  for (const p of CONTENT_PROPS) {
    if (Object.prototype.hasOwnProperty.call(node, p)) out[p] = node[p];
  }
  const st = node.style && Object.keys(node.style).length ? node.style : null;
  if (st) styles[stylePath] = Object.fromEntries(Object.keys(st).sort().map(k => [k, String(st[k])]));
  if (node.children && node.children.length) {
    out.children = node.children.map((c, i) => serializeNode(c, stylePath + '/' + (c && c.tagName || 'text') + '[' + i + ']', styles));
  }
  return out;
}
function plain(value, seen = new WeakSet()) {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'function') return undefined;
    if (typeof value === 'number' && !Number.isFinite(value)) return String(value);
    return value;
  }
  if (seen.has(value)) return '[循环引用]';
  seen.add(value);
  if (Array.isArray(value)) return value.map(v => plain(v, seen));
  const o = {};
  for (const k of Object.keys(value).sort()) { const v = plain(value[k], seen); if (v !== undefined) o[k] = v; }
  return o;
}
function chartSummary(cfg) {
  const c = cfg || {};
  return plain({
    type: c.type,
    title: c.options && c.options.title && c.options.title.text,
    labels: c.data && c.data.labels,
    datasets: c.data && (c.data.datasets || []).map(d => ({ label: d.label, data: d.data }))
  });
}
function runCase(app, input) {
  const alertStart = app.__alerts.length, chartStart = app.__charts.length;
  app.gender = input.gender;
  app.longform = input.longform;
  app.ans = [undefined, ...input.answers];
  app.score();
  const styles = {};
  const content = {
    report: serializeNode(app.__body, 'body', styles),
    charts: app.__charts.slice(chartStart).map(chartSummary),
    alerts: app.__alerts.slice(alertStart),
    state: { ans: app.ans.slice(1).join(''), gender: app.gender, longform: app.longform }
  };
  return { content: JSON.stringify(plain(content)), styles: JSON.stringify(styles) };
}
const fp = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 12);
// Windows 下 git 检出的文件是 CRLF，git show 给的是 LF；比较源码前统一换行
const eol = s => (s === null ? null : s.replace(/\r\n/g, '\n'));

// ─────────────────────────────────────────────────────────────────────────────
// 输入：男女 × 长短卷 × 20 种作答，另加 2026-09 随机测试报告中的长卷。
// ─────────────────────────────────────────────────────────────────────────────
function lcg(seed) { return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0); }
function patterns(n) {
  const list = [
    ['全是', () => 'T'], ['全否', () => 'F'], ['全空', () => '?'], ['是否交替', i => (i % 2 ? 'F' : 'T')]
  ];
  const seeds = [20261123, 1, 7, 42, 305419896, 2023, 2024, 2025, 2026, 99991, 123456789, 4294967291];
  for (const s of seeds) {
    const r = lcg(s);
    const a = Array.from({ length: n }, () => (r() < 2147483648 ? 'T' : 'F'));
    list.push(['随机' + s, i => a[i]]);
  }
  for (const s of [11, 22, 33, 44]) {           // 带空答的随机卷（约 15% 未答）
    const r = lcg(s);
    const a = Array.from({ length: n }, () => { const v = r(); return v < 644245094 ? '?' : (v < 2469606195 ? 'T' : 'F'); });
    list.push(['随机带空' + s, i => a[i]]);
  }
  return list;
}
function buildCases(questionCount) {
  const cases = [];
  for (const [name, f] of patterns(questionCount)) for (const gender of [0, 1]) for (const longform of [true, false]) {
    cases.push({
      id: `${name}/${gender ? '女' : '男'}/${longform ? '长卷' : '短卷'}`,
      gender, longform,
      answers: Array.from({ length: questionCount }, (_, i) => f(i))
    });
  }
  // 当年的空答 PDF 已由「全空／长卷」覆盖。
  const recovered = fs.readFileSync(path.join(__dirname, 'fixtures', '2026-09-random-answers.txt'), 'utf8').trim();
  if (recovered.length !== questionCount || !/^[TF]+$/.test(recovered)) {
    throw new Error('随机测试报告的作答样本与当前题数不符');
  }
  cases.push({ id: '2026-09 随机测试 PDF／男／长卷', gender: 0, longform: true, answers: Array.from(recovered) });
  return cases;
}

// ─────────────────────────────────────────────────────────────────────────────
// 差异定位：找出两份 JSON 第一批不同的路径
// ─────────────────────────────────────────────────────────────────────────────
function diffPaths(a, b, labels = ['基准', '当前'], p = '', out = [], limit = 6) {
  if (out.length >= limit) return out;
  if (JSON.stringify(a) === JSON.stringify(b)) return out;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) diffPaths(a[k], b[k], labels, p + (Array.isArray(a) ? `[${k}]` : '.' + k), out, limit);
    return out;
  }
  const show = v => { const s = JSON.stringify(v); return s === undefined ? '（无）' : (s.length > 120 ? s.slice(0, 117) + '…' : s); };
  out.push(`${p || '(根)'}\n        ${labels[0]}: ${show(a)}\n        ${labels[1]}: ${show(b)}`);
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// 主流程
// ─────────────────────────────────────────────────────────────────────────────
const draftSrc = Object.fromEntries(SOURCES.map(f => [f, readDraft(f)]));
const baseSrc = Object.fromEntries(SOURCES.map(f => [f, readBase(f)]));
if (baseSrc['my_script.js'] === null) {
  console.error(`取不到基准版本 ${BASE_REF} 的 origin_js/my_script.js，请检查 --base`);
  process.exit(2);
}
const sameSource = SOURCES.every(f => eol(draftSrc[f]) === eol(baseSrc[f]));
const baseHead = (() => {
  try {
    return execFileSync('git', ['-c', GIT_DIRECTORY, 'rev-parse', '--short', BASE_REF],
      { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch (e) { return BASE_REF; }
})();

const qCount = loadApp(draftSrc).questions.length - 1;
const cases = buildCases(qCount);
console.log(`对拍：基准 ${BASE_REF}（${baseHead}） vs 当前磁盘文件；${cases.length} 份答卷；` +
  (sameSource ? '计分源码与基准完全相同' : '计分源码与基准有改动：' + SOURCES.filter(f => eol(draftSrc[f]) !== eol(baseSrc[f])).join('、')));

let failures = 0;
const report = [];

// A. 确定性（分别检查基准和当前两个版本）
for (const [label, src] of [['当前', draftSrc], ['基准', baseSrc]]) {
  const fresh = cases.map(c => runCase(loadApp(src), c));
  const shared = loadApp(src);
  // 固定的打乱顺序，确保每份答卷前面都跑过别的答卷
  const order = cases.map((_, i) => i).sort((x, y) => ((x * 7919) % cases.length) - ((y * 7919) % cases.length));
  let bad = 0;
  for (const i of order) {
    const r = runCase(shared, cases[i]);
    if (r.content !== fresh[i].content) {
      bad++;
      if (bad <= 3) report.push(`  ✗ [${label}] 确定性：${cases[i].id} 夹在其他答卷之间跑，结果与单独跑不同\n      ` +
        diffPaths(JSON.parse(fresh[i].content), JSON.parse(r.content), ['单独跑', '混跑']).join('\n      '));
    }
  }
  const again = runCase(shared, cases[order[0]]);
  const againOk = again.content === runCase(shared, cases[order[0]]).content;
  if (!againOk) { bad++; report.push(`  ✗ [${label}] 确定性：${cases[order[0]].id} 连跑两次结果不同`); }
  console.log(`【A】确定性 [${label}]：${cases.length} 份答卷单独跑 vs 混跑${bad ? '，不一致 ' + bad + ' 处' : '，全部一致'}；连跑两次${againOk ? '一致' : '不一致'}`);
  failures += bad;
  if (label === '当前') cases.forEach((c, i) => { c.draft = fresh[i]; });
  else cases.forEach((c, i) => { c.base = fresh[i]; });
}

// B. 新旧一致
const allowList = args['allow-replace'] ? JSON.parse(fs.readFileSync(path.resolve(args['allow-replace']), 'utf8')) : [];
const allowHits = allowList.map(() => 0);
const jsonInner = s => JSON.stringify(String(s)).slice(1, -1);   // 输出是 JSON 串，替换前先做同样的转义
function applyAllow(baseContent) {
  let out = baseContent;
  allowList.forEach((rule, i) => {
    const from = jsonInner(rule.from), to = jsonInner(rule.to);
    const parts = out.split(from);
    if (parts.length > 1) { allowHits[i] += parts.length - 1; out = parts.join(to); }
  });
  return out;
}
function applyAllowQuiet(baseContent) {   // 同上，但不计入命中次数（给 --list 用）
  let out = baseContent;
  allowList.forEach(rule => { out = out.split(jsonInner(rule.from)).join(jsonInner(rule.to)); });
  return out;
}
let contentDiff = 0, styleDiff = 0;
for (const c of cases) {
  const baseContent = allowList.length ? applyAllow(c.base.content) : c.base.content;
  if (baseContent !== c.draft.content) {
    contentDiff++;
    if (contentDiff <= 5) report.push(`  ✗ 新旧不一致：${c.id}\n      ` +
      diffPaths(JSON.parse(baseContent), JSON.parse(c.draft.content)).join('\n      '));
  }
  if (c.base.styles !== c.draft.styles) {
    styleDiff++;
    if (styleDiff <= 3) report.push(`  △ 样式变化（不算结果变化，但须在说明里解释）：${c.id}\n      ` +
      diffPaths(JSON.parse(c.base.styles), JSON.parse(c.draft.styles)).join('\n      '));
  }
}
failures += contentDiff;
allowList.forEach((rule, i) => {
  console.log(`  已声明的预期改动 #${i + 1}：命中 ${allowHits[i]} 处` +
    (rule.expectHits !== undefined ? `（声明应命中 ${rule.expectHits} 处）` : '') + `（${rule.reason || '未写理由'}）`);
  if (!allowHits[i]) { failures++; report.push(`  ✗ 预期改动 #${i + 1} 一处都没命中，声明可能写错了：${rule.from}`); }
  else if (rule.expectHits !== undefined && allowHits[i] !== rule.expectHits) {
    failures++; report.push(`  ✗ 预期改动 #${i + 1} 命中 ${allowHits[i]} 处，与声明的 ${rule.expectHits} 处不符，可能放过了别的差异`);
  }
});
console.log(`【B】新旧一致：内容 ${cases.length - contentDiff}/${cases.length} 一致` +
  (allowList.length ? `（已扣除 ${allowList.length} 条声明的预期改动）` : '') +
  (styleDiff ? `；样式有变化 ${styleDiff} 份（需解释）` : '；样式也全部一致'));

// C. 指纹
const all = crypto.createHash('sha256').update(cases.map(c => c.draft.content).join('\n')).digest('hex').slice(0, 12);
console.log(`【C】当前版本总指纹 ${all}`);
if (args.list) for (const c of cases) {
  const same = (allowList.length ? applyAllowQuiet(c.base.content) : c.base.content) === c.draft.content;
  console.log(`  ${fp(c.draft.content)}  ${same ? '=' : '≠'}  ${c.id}`);
}

if (report.length) console.log('\n' + report.join('\n'));
if (contentDiff > 5) console.log(`  ……另有 ${contentDiff - 5} 份内容不一致未列出`);
console.log('\n══════════════════════════════════════');
console.log(failures ? `对拍失败：${failures} 处不一致` : '对拍通过 ✓');
console.log('══════════════════════════════════════');
process.exit(failures ? 1 : 0);
