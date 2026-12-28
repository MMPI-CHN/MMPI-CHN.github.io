/**
 * 粘贴原始选项重新出分 —— 真实浏览器检查
 *
 * node test/paste-browser.js --playwright=C:\path\to\node_modules\playwright
 *   [--browser=C:\path\to\chrome.exe] [--report-dir=C:\outside-the-checkout]
 *
 * 本文件由项目作者与 Anthropic Claude Opus 5.5 于 2026 年 11 月讨论后共同完成。
 *
 * 在真实页面上模拟用户：点性别和卷长、逐题作答、点真正的"提交测试"按钮；
 * 从结果页复制原始选项；换一个新页面，先用另一份答卷出一次分（制造旧状态），
 * 再展开"已有保存的原始选项？"、把字符串粘进输入框、点按钮。
 * 两次结果的全文、每张表、每个图点、计分后的全局状态必须完全一致。
 * 所有非本机请求都会被拦截，Formspree 收不到任何东西。报告和截图写到仓库外。
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const args = Object.fromEntries(process.argv.slice(2).map(arg => {
  const equal = arg.indexOf('=');
  if (!arg.startsWith('--') || equal < 0) throw new Error('Use --option=value');
  return [arg.slice(2, equal), arg.slice(equal + 1)];
}));
const playwrightPath = args.playwright || process.env.MMPI_PLAYWRIGHT || 'playwright';
const browserPath = args.browser || process.env.MMPI_BROWSER ||
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const runId = new Date().toISOString().replace(/[:.]/g, '-');
const reportDir = path.resolve(args['report-dir'] ||
  path.join(path.dirname(ROOT), '测试记录', 'paste-browser-' + runId));
if (reportDir === ROOT || reportDir.startsWith(ROOT + path.sep)) throw new Error('Reports must be outside the checkout');
let chromium;
try { ({ chromium } = require(playwrightPath)); }
catch (error) { throw new Error('Playwright is unavailable. Pass --playwright=<existing package path>. ' + error.message); }
fs.mkdirSync(reportDir, { recursive: true });

const report = { started: new Date().toISOString(), browser: browserPath, checks: [], pageErrors: [], blocked: [] };
let checks = 0;
function check(cond, msg) { assert.ok(cond, msg); report.checks.push(msg); checks++; }

const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  try {
    const rel = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).replace(/^\/+/, '') || 'MMPI-1-test.html';
    const abs = path.resolve(ROOT, rel);
    if (!abs.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
    res.writeHead(200, { 'Content-Type': mime[path.extname(rel)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(fs.readFileSync(abs));
  } catch (e) { res.writeHead(404).end(); }
});

async function openPage(context, base) {
  const page = await context.newPage();
  page.on('pageerror', e => report.pageErrors.push(e.message));
  // 覆盖已有作答的确认：同意；"旧版简略版"确认：本检查的样本不会触发，若出现则记录并取消
  page.on('dialog', d => {
    report.dialogs = (report.dialogs || 0) + 1;
    if (/2026 年 9 月以前/.test(d.message())) { report.unexpectedLegacyPrompt = true; d.dismiss(); } else d.accept();
  });
  await page.addInitScript(() => { window.__alerts = []; window.alert = m => window.__alerts.push(String(m)); });
  await page.goto(base + '/google87497ff281bdd4ca.html');
  await page.evaluate(() => {
    try {
      localStorage.removeItem('mmpi2-progress-v1:zh');
      localStorage.removeItem('mmpi2-progress-v1:en-us');
    } catch (e) { /* storage unavailable */ }
  });
  await page.goto(base + '/MMPI-1-test.html');
  await page.waitForFunction(() => typeof Chart === 'function' &&
    document.querySelectorAll('#select_all input[type=radio]').length === 1134);
  await page.evaluate(() => {
    document.querySelectorAll('.modal').forEach(el => el.remove());
    Chart.defaults.global.animation.duration = 0;
  });
  return page;
}
function sheet(seed, blankRate) {
  const out = [];
  for (let i = 0; i < 567; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    out.push(seed / 4294967296 < blankRate ? '?' : (((seed >>> 7) & 1) ? 'T' : 'F'));
  }
  return out;
}
// 像用户一样：点性别、点卷长、逐题作答（? 不点；简略版时第 371 题以后隐藏、点不到），再点真正的"提交测试"按钮
async function answerAndSubmit(page, gender, longform, answers) {
  await page.locator(`#config-form input[name=gender][value=${gender ? 'F' : 'M'}]`).click();
  await page.locator(`#config-form input[name=testform][value=${longform ? 'L' : 'S'}]`).click();
  await page.evaluate(({ ans, visible }) => {
    const form = document.getElementById('select_all');
    form.querySelectorAll('input[type=radio]').forEach(el => { el.checked = false; });
    ans.forEach((a, i) => { if (a !== '?' && i < visible) form.elements['Q' + (i + 1)].value = a; });
  }, { ans: answers, visible: longform ? 567 : 370 });
  await page.locator('input[type=button][value="提交测试"]').click();
  await page.waitForSelector('#score-results');
}
async function snapshot(page) {
  return page.evaluate(() => {
    const results = document.getElementById('score-results');
    const charts = Object.values(Chart.instances).sort((a, b) => a.canvas.id.localeCompare(b.canvas.id));
    const cfg = document.getElementById('config-form');
    return {
      gender, longform, answers: Array.from(ans).slice(1).join(''),
      reportCount: document.querySelectorAll('#score-results').length,
      reportText: results.textContent,
      tables: Array.from(results.querySelectorAll('table')).map(t => Array.from(t.rows).map(r => Array.from(r.cells).map(c => c.textContent))),
      charts: charts.map(c => ({ title: c.options.title.text, labels: c.data.labels, datasets: c.data.datasets.map(d => ({ label: d.label, data: d.data })) })),
      config: { gender: (cfg.querySelector('input[name=gender]:checked') || {}).value, testform: (cfg.querySelector('input[name=testform]:checked') || {}).value },
      longformdiv: getComputedStyle(document.getElementById('longformdiv')).display,
      payload: Array.from(new FormData(document.getElementById('select_all')).entries())
    };
  });
}
async function copyRawString(page) {
  return page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('#score-results *')).find(e =>
      e.childElementCount === 0 && e.textContent.indexOf('您做出的选择是') >= 0);
    return el ? el.textContent : null;
  });
}
async function paste(page, text) {
  const details = page.locator('details.saved-answers');
  if (!(await details.evaluate(d => d.open))) await page.locator('details.saved-answers > summary').click();
  await page.locator('#saved-answers-input').fill(text);
  await page.locator('.saved-answers-button').click();
}

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ executablePath: browserPath, headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.route('**/*', route => {
      const url = route.request().url();
      if (url.startsWith(base)) return route.continue();
      report.blocked.push(url); return route.abort();
    });

    const samples = [];
    for (const gender of [0, 1]) for (const longform of [true, false]) {
      samples.push({ gender, longform, seed: 1000 + gender * 10 + (longform ? 1 : 0), blank: 0 });
      samples.push({ gender, longform, seed: 2000 + gender * 10 + (longform ? 1 : 0), blank: 0.15 });
    }
    for (const s of samples) {
      const label = `${s.gender ? '女' : '男'}/${s.longform ? '完整版' : '简略版'}/${s.blank ? '带空答' : '全答'}`;
      const answers = sheet(s.seed, s.blank);
      const a = await openPage(context, base);
      await answerAndSubmit(a, s.gender, s.longform, answers);
      const expected = await snapshot(a);
      const line = await copyRawString(a);
      check(line, label + '：结果页能找到原始选项那一行');
      const m = /([01](?:,[TF?])+)\s*$/.exec(line || '');   // 独立的复制方式，不复用被测代码的冒号截取
      check(m, label + '：能从那一行末尾取出选项串');
      const raw = m[1];
      await a.close();
      for (const [how, text] of [['只复制字符串', raw], ['整行复制', line]]) {
        const b = await openPage(context, base);
        await answerAndSubmit(b, 1 - s.gender, !s.longform, sheet(s.seed + 7, 0.05));   // 旧状态
        await paste(b, text);
        await b.waitForFunction(() => /出分/.test(document.getElementById('saved-answers-status').textContent));
        const actual = await snapshot(b);
        assert.deepEqual(actual, expected, `${label}/${how}：粘贴出分与点选出分不一致`);
        check(true, `${label}/${how}：粘贴出分与点选出分完全一致`);
        const scrolled = await b.evaluate(() => {
          const r = document.getElementById('score-results').getBoundingClientRect();
          return r.top < window.innerHeight && r.bottom > 0;
        });
        check(scrolled, `${label}/${how}：粘贴后结果区出现在视野里`);
        await b.close();
      }
    }

    // 格式错误：只提示、不计分
    const e = await openPage(context, base);
    await paste(e, '0,T,F,T');
    const err = await e.evaluate(() => ({
      text: document.getElementById('saved-answers-status').textContent,
      cls: document.getElementById('saved-answers-status').className,
      reports: document.querySelectorAll('#score-results').length
    }));
    check(err.reports === 0 && /error/.test(err.cls) && err.text.indexOf('3 项') >= 0, '格式错误只提示、不生成结果：' + err.text);
    await e.screenshot({ path: path.join(reportDir, 'desktop-error.png') });
    await paste(e, sheet(5, 0).join(','));
    const noGender = await e.evaluate(() => ({
      text: document.getElementById('saved-answers-status').textContent,
      reports: document.querySelectorAll('#score-results').length
    }));
    check(noGender.reports === 0 && /缺少性别位/.test(noGender.text), '缺性别位时报错、不替用户选性别：' + noGender.text);
    await e.close();
    check(!report.unexpectedLegacyPrompt, '本检查的样本没有误触发"旧版简略版"确认');

    // 截图：桌面与手机宽度下的输入框
    const d = await openPage(context, base);
    await d.locator('details.saved-answers > summary').click();
    await d.locator('details.saved-answers').screenshot({ path: path.join(reportDir, 'desktop-paste-box.png') });
    await d.close();
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await mobileCtx.route('**/*', route => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
    const m = await openPage(mobileCtx, base);
    await m.locator('details.saved-answers > summary').click();
    const overflow = await m.evaluate(() => {
      const box = document.querySelector('details.saved-answers').getBoundingClientRect();
      return { right: box.right, width: window.innerWidth };
    });
    check(overflow.right <= overflow.width + 1, `手机宽度（390px）下输入框不超出屏幕：右边界 ${Math.round(overflow.right)} / ${overflow.width}`);
    await m.locator('details.saved-answers').screenshot({ path: path.join(reportDir, 'mobile-paste-box.png') });
    await m.close(); await mobileCtx.close();

    check(report.pageErrors.length === 0, '页面没有脚本错误' + (report.pageErrors.length ? '：' + report.pageErrors.join(' | ') : ''));
    // 所有非本机请求在上面的 route 里一律 abort，这里只记录数量备查
    report.blockedFormspree = report.blocked.filter(u => /formspree/i.test(u)).length;
    report.finished = new Date().toISOString();
    fs.writeFileSync(path.join(reportDir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(`PASS ${checks} 项检查；${samples.length} 组答卷 × 2 种粘贴方式；拦截外部请求 ${report.blocked.length} 个`);
    console.log('Report: ' + path.join(reportDir, 'report.json'));
  } finally {
    await browser.close();
    server.close();
  }
})().catch(err => { console.error(err.stack || err); process.exit(1); });
