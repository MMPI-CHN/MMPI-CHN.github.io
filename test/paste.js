/**
 * 粘贴原始选项重新出分 —— 回归测试
 * ============================================================================
 * 运行：node test/paste.js
 *
 * 本文件由项目作者与 Anthropic Claude Opus 5.5 于 2026 年 11 月讨论后共同完成。
 *
 * 核心断言（对拍）：
 *   1. 在一个页面里"点选"作答并点"提交测试"，得到结果 R1；
 *   2. 从 R1 的结果页底部复制原始选项字符串（分别试"只复制那串字符"和"整行复制"；
 *      复制用独立的正则，不复用被测代码的截取逻辑）；
 *   3. 换一个页面，先用另一份答卷（另一性别、另一卷长）出一次分，制造旧状态；
 *   4. 把字符串粘进去点按钮，得到 R2。
 *   R2 的结果区、全局状态、性别/卷长单选、长卷区显示状态、将要提交的表单字段，
 *   都必须与 R1 完全一致。
 * 另测：格式错误时只提示、不计分；缺性别位报错；旧版简略版串和覆盖已有作答要先确认。
 */
'use strict';

const fs = require('fs');
const vm = require('vm');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const JS = f => fs.readFileSync(path.join(ROOT, 'origin_js', f), 'utf8');
const N = 567, SHORT = 370;

function mkEl(tag, bodyRef) {
  return {
    tagName: tag, style: {}, children: [], attrs: {}, _text: '',
    get textContent() { return this._text; },
    set textContent(v) { this._text = String(v); },
    appendChild(c) { this.children.push(c); return c; },
    insertBefore(c) { this.children.push(c); return c; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k]; },
    getContext() { return {}; },
    addEventListener() {}, click() {}, scrollIntoView() { this.__scrolled = true; },
    removeChild(c) { this.children = this.children.filter(x => x !== c); },
    get parentNode() { return bodyRef.body; },
    get nextSibling() { return null; }
  };
}

function loadApp(policy = {}) {
  const ref = {};
  const body = mkEl('body', ref); ref.body = body;
  const radios = (values, checked) => values.map(v => ({ type: 'radio', value: v, checked: v === checked }));
  const qElements = { invisible_question: { value: '0' } };
  for (let i = 1; i <= N; i++) qElements['Q' + i] = radios(['T', 'F'], null);
  const byId = {
    select_all: { elements: qElements },
    'config-form': { elements: { gender: radios(['M', 'F'], 'M'), testform: radios(['L', 'S'], 'L') } },
    'saved-answers-input': { value: '' },
    'saved-answers-status': mkEl('p', ref),
    longformdiv: mkEl('div', ref)
  };
  const doc = {
    body, baseURI: 'http://localhost/',
    createElement: t => mkEl(t, ref),
    createTextNode: t => ({ nodeType: 3, textContent: String(t) }),
    getElementsByTagName: t => (t === 'body' ? [body] : []),
    getElementById: id => {
      if (id === 'score-results') return body.children.find(c => c.attrs && c.attrs.id === 'score-results') || null;
      return byId[id] || (byId[id] = mkEl('div', ref));
    },
    write() {}
  };
  const pol = Object.assign({ overwrite: true, legacy: false }, policy);
  const sb = {
    console: { log() {}, warn() {}, error: console.error, info() {} },
    document: doc, alert: m => sb.__alerts.push(String(m)), prompt: () => '',
    confirm: m => { sb.__confirms.push(String(m)); return /2026 年 9 月以前/.test(m) ? pol.legacy : pol.overwrite; },
    performance: { now: () => 0 }, __alerts: [], __confirms: [],
    Chart: function () { return { destroy() {} }; }
  };
  sb.window = sb; sb.globalThis = sb;
  vm.createContext(sb);
  for (const f of ['my_data.js', 'mmpi_cn_norms.js', 'my_script.js', 'paste_answers.js']) vm.runInContext(JS(f), sb, { filename: f });
  sb.__body = body; sb.__byId = byId;
  return sb;
}

// 模拟用户在页面上点选：性别、卷长、逐题选项，然后点"提交测试"。
// 简略版时第 371 题以后是隐藏的，真实用户点不到，所以只点前 370 题。
function clickThrough(app, gender, longform, answers) {
  const cfg = app.__byId['config-form'].elements;
  cfg.gender.forEach(r => { r.checked = r.value === (gender ? 'F' : 'M'); }); app.set_gender(gender);
  cfg.testform.forEach(r => { r.checked = r.value === (longform ? 'L' : 'S'); }); app.use_long_form(longform);
  const q = app.__byId.select_all.elements;
  const visible = longform ? N : SHORT;
  for (let i = 1; i <= N; i++) q['Q' + i].forEach(r => { r.checked = i <= visible && r.value === answers[i - 1]; });
  app.score_rb(app.__byId.select_all);
}

function textNodes(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (node.nodeType === 3) out.push(node.textContent);
  else { if (node._text) out.push(node._text); (node.children || []).forEach(c => textNodes(c, out)); }
  return out;
}
function snapshot(app) {
  const results = app.__body.children.filter(c => c.attrs && c.attrs.id === 'score-results');
  const ser = n => (n.nodeType === 3 ? { t: n.textContent } :
    { tag: n.tagName, attrs: n.attrs, text: n._text, style: n.style, children: (n.children || []).map(ser) });
  const q = app.__byId.select_all.elements, cfg = app.__byId['config-form'].elements;
  const checkedOf = g => (g.find(r => r.checked) || { value: '' }).value;
  const payload = [];   // 等价于 FormData(select_all)：勾选的单选 + 隐藏性别字段
  for (let i = 1; i <= N; i++) { const v = checkedOf(q['Q' + i]); if (v) payload.push('Q' + i + '=' + v); }
  payload.push('invisible_question=' + q.invisible_question.value);
  return JSON.stringify({
    reports: results.length, body: ser(app.__body),
    state: { ans: app.ans.slice(1).join(''), gender: app.gender, longform: app.longform },
    config: { gender: checkedOf(cfg.gender), testform: checkedOf(cfg.testform) },
    longformdiv: app.__byId.longformdiv.style.display || '',
    payload
  });
}
function savedLine(app) {
  return textNodes(app.__body).find(t => t.indexOf('您做出的选择是') >= 0);
}
// 独立的复制方式：行末那段 "0,T,F,…"，不复用被测代码的冒号截取
function copyByRegex(line) {
  const m = /([01](?:,[TF?])+)\s*$/.exec(line);
  return m ? m[1] : null;
}

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); console.log('  ✓ ' + name); pass++; }
  catch (e) { console.log('  ✗ ' + name + '\n      ' + e.message); fail++; }
}
function ok(c, m) { if (!c) throw new Error(m || '断言失败'); }

function lcg(seed) { return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0); }
function sheet(kind, seed) {
  if (kind === 'T' || kind === 'F' || kind === '?') return Array(N).fill(kind);
  const r = lcg(seed);
  return Array.from({ length: N }, () => {
    const v = r();
    if (kind === 'blank' && v < 644245094) return '?';
    return v < 2147483648 ? 'T' : 'F';
  });
}
const kinds = [['全是', 'T'], ['全否', 'F'], ['全空', '?'], ['随机1', 'rand', 1], ['随机2', 'rand', 2],
  ['随机3', 'rand', 3], ['随机4', 'rand', 4], ['随机带空5', 'blank', 5], ['随机带空6', 'blank', 6]];

console.log('\n【1】点选出分 → 复制原始选项 → 在有旧状态的页面里粘贴出分，结果必须完全一致');
let cases = 0;
for (const [name, kind, seed] of kinds) for (const gender of [0, 1]) for (const longform of [true, false]) {
  const answers = sheet(kind, seed);
  const label = `${name}/${gender ? '女' : '男'}/${longform ? '完整版' : '简略版'}`;
  test(label, () => {
    const a1 = loadApp();
    clickThrough(a1, gender, longform, answers);
    const ref = snapshot(a1);
    const line = savedLine(a1);
    ok(line, '结果页上找不到原始选项那一行');
    const copied = copyByRegex(line);
    ok(copied, '用正则在那一行末尾找不到选项串');
    ok(copied.split(',').length - 1 === (longform ? N : SHORT), '结果页给出的选项项数不对');
    for (const [how, text] of [['只复制字符串', copied], ['整行复制', line]]) {
      const a2 = loadApp({ overwrite: true, legacy: false });   // 全空完整版会触发"旧版简略版"提示，这里选"仍按完整版"
      clickThrough(a2, 1 - gender, !longform, sheet('rand', 99 + gender));   // 制造旧状态
      a2.__byId['saved-answers-input'].value = text;
      ok(a2.apply_saved_answers() === true, `${how}：解析失败：${a2.__byId['saved-answers-status'].textContent}`);
      ok(snapshot(a2) === ref, `${how}：粘贴出分与点选出分不一致`);
      ok(!/error/.test(a2.__byId['saved-answers-status'].className), `${how}：状态栏显示为错误`);
      ok(a2.__confirms.some(m => /已经有/.test(m)), `${how}：页面已有作答却没有先确认覆盖`);
    }
    cases++;
  });
}

console.log('\n【2】格式检查：不对就只提示、不计分');
function expectError(label, text, needle) {
  test(label, () => {
    const a = loadApp();
    a.__byId['saved-answers-input'].value = text;
    const before = snapshot(a);
    ok(a.apply_saved_answers() === false, '应当拒绝');
    ok(snapshot(a) === before, '格式错误时页面状态被改动了');
    const st = a.__byId['saved-answers-status'];
    ok(/error/.test(st.className), '状态栏没有标成错误');
    ok(st.textContent.indexOf(needle) >= 0, `提示里应包含"${needle}"，实际："${st.textContent}"`);
    ok(st.textContent.length < 200, '错误提示过长（不应整段回显粘贴内容）');
  });
}
const good = '0,' + sheet('rand', 7).join(',');
expectError('空输入', '   ', '没有读到选项');
expectError('少一项（566）', '0,' + sheet('rand', 7).slice(1).join(','), '566');
expectError('多一项（568）', good + ',T', '568');
expectError('非法字符', good.replace(',T,', ',X,'), '只能是 T、F 或 ?');
expectError('中间有空项', good.replace(',T,', ',,'), '只能是 T、F 或 ?');
expectError('缺性别位（不替用户选性别）', sheet('rand', 7).join(','), '缺少性别位');
expectError('冒号截断后丢了性别位', '性别:1 答案:' + sheet('rand', 7).join(','), '缺少性别位');
expectError('一次粘了两份', '2024 结果：' + good + '\n2025 结果：' + good, '不止一份');
expectError('连写的长串不整段回显', '1' + 'X'.repeat(600), '只能是 T、F 或 ?');

console.log('\n【3】宽松但不含糊的写法（结果必须与点选一致）');
function expectSame(label, gender, longform, answers, text) {
  test(label, () => {
    const a1 = loadApp(); clickThrough(a1, gender, longform, answers);
    const a2 = loadApp(); a2.__byId['saved-answers-input'].value = text;
    ok(a2.apply_saved_answers(), '解析失败：' + a2.__byId['saved-answers-status'].textContent);
    ok(snapshot(a2) === snapshot(a1), '与点选出分不一致');
  });
}
const r8 = sheet('rand', 8);
expectSame('无逗号连写 + 性别位', 1, true, r8, '1' + r8.join(''));
expectSame('性别位后带逗号 + 连写', 1, true, r8, '1,' + r8.join(''));
expectSame('小写 t/f', 0, true, r8, '0,' + r8.join(',').toLowerCase());
expectSame('末尾多一个逗号', 0, true, r8, '0,' + r8.join(',') + ',');
expectSame('外面包了引号', 0, true, r8, '"0,' + r8.join(',') + '"');
expectSame('全角 ？，Ｔ Ｆ 与零宽字符', 0, true, r8,
  '０，' + r8.map(a => ({ T: 'Ｔ', F: 'Ｆ', '?': '？' })[a]).join('，').replace(/，/, '，' + String.fromCharCode(0x200B)));

console.log('\n【4】先征得同意的两种情况');
const legacyStr = '1,' + sheet('rand', 12).slice(0, SHORT).concat(Array(N - SHORT).fill('?')).join(',');
test('旧版简略版串（567 项、后 197 项全空）→ 确认后按简略版出分', () => {
  const ans = sheet('rand', 12);
  const a1 = loadApp(); clickThrough(a1, 1, false, ans);
  const a2 = loadApp({ legacy: true }); a2.__byId['saved-answers-input'].value = legacyStr;
  ok(a2.apply_saved_answers());
  ok(a2.__confirms.some(m => /2026 年 9 月以前/.test(m)), '没有询问');
  ok(snapshot(a2) === snapshot(a1), '与按简略版点选出分不一致');
});
test('旧版简略版串 → 取消则仍按完整版出分', () => {
  const ans = sheet('rand', 12).slice(0, SHORT).concat(Array(N - SHORT).fill('?'));
  const a1 = loadApp(); clickThrough(a1, 1, true, ans);
  const a2 = loadApp({ legacy: false }); a2.__byId['saved-answers-input'].value = legacyStr;
  ok(a2.apply_saved_answers());
  ok(snapshot(a2) === snapshot(a1), '与按完整版点选出分不一致');
});
test('页面已有作答时取消 → 什么都不改', () => {
  const a = loadApp({ overwrite: false });
  clickThrough(a, 0, true, sheet('rand', 13));
  const before = snapshot(a);
  a.__byId['saved-answers-input'].value = good;
  ok(a.apply_saved_answers() === false, '取消后不应出分');
  ok(snapshot(a) === before, '取消后页面状态被改动了');
  ok(/已取消/.test(a.__byId['saved-answers-status'].textContent), '没有提示已取消');
});
test('空白页面直接粘贴不弹确认；成功提示里提醒不必重复发送', () => {
  const a = loadApp(); a.__byId['saved-answers-input'].value = good;
  ok(a.apply_saved_answers());
  ok(a.__confirms.length === 0, '空白页面不应弹确认');
  ok(/发送结果/.test(a.__byId['saved-answers-status'].textContent), '成功提示没有提醒不必重复发送');
  const r = a.__body.children.find(c => c.attrs && c.attrs.id === 'score-results');
  ok(r && r.__scrolled, '没有滚动到结果区');
});

console.log(`\n对拍 ${cases} 组（每组含"只复制字符串"与"整行复制"两种粘贴）`);
console.log('\n══════════════════════════════════════');
console.log(`通过 ${pass} 项，失败 ${fail} 项`);
console.log(fail ? '有失败 ✗' : '全部通过 ✓');
console.log('══════════════════════════════════════');
process.exit(fail ? 1 : 0);
