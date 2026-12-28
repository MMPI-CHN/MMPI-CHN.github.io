/**
 * 美国常模英文页的真实浏览器检查。使用合成答卷，拦截所有非本机请求。
 * node test/en-us-check.js --playwright=<现有 Playwright 包路径>
 *   [--browser=<Chrome 路径>] [--report-dir=<仓库外的报告目录>]
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const CHINESE_PATH = '/MMPI-1-test.html';
const ENGLISH_PATH = '/en-us/';
const FULL_LENGTH = 567;
const SHORT_LENGTH = 370;
const BASIC_SCALES = ['L', 'F', 'K', 'Hs', 'D', 'Hy', 'Pd', 'Mf', 'Pa', 'Pt', 'Sc', 'Ma', 'Si'];
const CONTENT_SCALES = ['ANX', 'FRS', 'OBS', 'DEP', 'HEA', 'BIZ', 'ANG', 'CYN', 'ASP', 'TPA', 'LSE', 'SOD', 'FAM', 'WRK', 'TRT'];
const CLINICAL_CUTOFF_SCALES = new Set(['Hs', 'D', 'Hy', 'Pd', 'Pa', 'Pt', 'Sc', 'Ma']);

const args = Object.fromEntries(process.argv.slice(2).map(arg => {
  const match = /^--([^=]+)=(.+)$/.exec(arg);
  if (!match) throw new Error('Use --option=value');
  return [match[1], match[2]];
}));
const playwrightPath = args.playwright || process.env.MMPI_PLAYWRIGHT || 'playwright';
const browserPath = args.browser || process.env.MMPI_BROWSER ||
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const runId = new Date().toISOString().replace(/[:.]/g, '-');
const reportDir = path.resolve(args['report-dir'] || path.join(path.dirname(ROOT), '测试记录', 'en-us-check-' + runId));
const relativeReport = path.relative(ROOT, reportDir);
if (!relativeReport || (!relativeReport.startsWith('..' + path.sep) && relativeReport !== '..' && !path.isAbsolute(relativeReport))) {
  throw new Error('Reports must be outside the checkout');
}
const { chromium } = require(playwrightPath);
fs.mkdirSync(reportDir, { recursive: true });
const report = { started: new Date().toISOString(), checks: [], cases: [], submissions: [], unexpectedRequests: [], pageErrors: [], screenshots: [], downloads: [], jsonDownloads: [] };

function check(condition, message) {
  assert.ok(condition, message);
  report.checks.push(message);
}

function equal(actual, expected, message) {
  assert.deepEqual(actual, expected, message);
  report.checks.push(message);
}

const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = http.createServer((request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const relative = (pathname.endsWith('/') ? pathname + 'index.html' : pathname).slice(1);
    const filename = path.resolve(ROOT, relative);
    if (request.method !== 'GET' || !filename.startsWith(ROOT + path.sep)) {
      response.writeHead(403).end();
      return;
    }
    const body = fs.readFileSync(filename);
    response.writeHead(200, { 'Content-Type': mime[path.extname(filename)] || 'application/octet-stream' }).end(body);
  } catch {
    response.writeHead(404).end();
  }
});
let browser;

async function makeContext(browser, origin, options) {
  const context = await browser.newContext({ ...options, serviceWorkers: 'block' });
  context.setDefaultTimeout(30000);
  await context.route('**/*', async route => {
    const request = route.request();
    const target = new URL(request.url());
    if (target.origin === origin && request.method() === 'GET') return route.continue();
    if (target.origin === 'https://formspree.io' && target.pathname.startsWith('/f/') && request.method() === 'POST') {
      report.submissions.push({ url: target.href, fields: Array.from(new URLSearchParams(request.postData() || '')) });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    }
    report.unexpectedRequests.push({ url: target.href, method: request.method() });
    return route.abort('blockedbyclient');
  });
  return context;
}

async function clearSavedProgress(originPage) {
  await originPage.evaluate(() => {
    try {
      localStorage.removeItem('mmpi2-progress-v1:zh');
      localStorage.removeItem('mmpi2-progress-v1:en-us');
    } catch (e) { /* storage unavailable */ }
  });
}

async function openPage(context, origin, pathname, options = {}) {
  const page = await context.newPage();
  page.on('pageerror', error => report.pageErrors.push({ pathname, message: error.message }));
  await page.addInitScript(() => {
    window.testAlerts = [];
    window.alert = message => window.testAlerts.push(String(message));
  });
  if (!options.preserveStorage) {
    await page.goto(origin + '/google87497ff281bdd4ca.html');
    await clearSavedProgress(page);
  }
  await page.goto(origin + pathname);
  await page.waitForFunction(() => typeof Chart === 'function' &&
    document.querySelectorAll('#select_all input[type=radio]').length === 1134);
  await page.evaluate(() => {
    if (location.pathname === '/MMPI-1-test.html') document.querySelectorAll('.modal').forEach(modal => modal.remove());
    const renderProfile = window.start_to_creat_profile;
    window.start_to_creat_profile = function (scores) {
      window.testSourceScores = Array.from(scores);
      return renderProfile.apply(this, arguments);
    };
    Chart.defaults.global.animation.duration = 0;
  });
  return page;
}

function mixedAnswers(seed, trueShare = 0.5) {
  return Array.from({ length: FULL_LENGTH }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed < trueShare * 0x100000000 ? 'T' : 'F';
  });
}

async function fillForm(page, sex, longform, answers) {
  await page.evaluate(({ sex, longform, answers }) => {
    const config = document.forms.config;
    config.querySelector(`input[name=gender][value=${sex ? 'F' : 'M'}]`).click();
    config.querySelector(`input[name=testform][value=${longform ? 'L' : 'S'}]`).click();
    const form = document.getElementById('select_all');
    for (const radio of form.querySelectorAll('input[type=radio]')) radio.checked = false;
    answers.forEach((answer, index) => { if (answer !== '?') form.elements['Q' + (index + 1)].value = answer; });
  }, { sex, longform, answers });
}

async function showResults(page) {
  await page.getByRole('button', { name: 'Show my results', exact: true }).click();
  await page.locator('#score-results').waitFor();
}

async function verifyResultImage(page, fileName, settings) {
  const expected = await page.evaluate(english => {
    const table = document.querySelector(english ? '#us-basic-scores' : '#score-results table');
    const rows = Array.from(table.rows).slice(1).map(row => {
      const [label, value] = english ? [row.cells[0].textContent, row.cells[1].textContent]
        : row.cells[0].textContent.split(' : ');
      const score = Number(value);
      return [label, Number.isFinite(score) ? score : null];
    });
    const profiles = profileCharts.map(chart => ({
      labels: Array.from(chart.data.labels),
      scores: Array.from(chart.data.datasets[0].data, score => Number.isFinite(score) ? score : null)
    }));
    const draw = window.draw_result_image;
    window.draw_result_image = function (snapshot, date) {
      window.exportedResult = snapshot;
      return draw(snapshot, date);
    };
    // Changing options without scoring again must not change the saved results.
    const config = document.forms.config;
    config.querySelector(gender ? 'input[name=gender][value=M]' : 'input[name=gender][value=F]').click();
    config.querySelector(longform ? 'input[name=testform][value=S]' : 'input[name=testform][value=L]').click();
    return { rows, profiles };
  }, settings.english);
  equal(expected.rows.length, BASIC_SCALES.length, fileName + ': all basic score rows are displayed');
  equal(expected.profiles.length, settings.longForm ? 2 : 1, fileName + ': correct number of profiles');
  const button = page.getByRole('button', { name: settings.english ? 'Download results (PNG)' : '下载结果图（PNG）', exact: true });
  equal(await button.count(), 1, fileName + ': exactly one download button');
  const submitted = report.submissions.length;
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), button.click()]);
  equal(report.submissions.length, submitted, fileName + ': downloading does not send the answers');
  equal(await page.evaluate(() => window.exportedResult), { ...settings, ...expected },
    fileName + ': export receives only the displayed scores, profiles and their scoring settings');
  check(/^MMPI-2-(en|zh)-\d{4}-\d{2}-\d{2}\.png$/.test(download.suggestedFilename()), fileName + ': PNG download name');
  const file = path.join(reportDir, fileName);
  await download.saveAs(file);
  const png = fs.readFileSync(file);
  equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', fileName + ': valid PNG signature');
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  check(width >= 1600 && height >= 1000, fileName + ': report uses a high-resolution layout');
  report.downloads.push({ fileName, width, height, size: png.length });
}

async function verifyResultJson(page, fileName, settings) {
  const expected = await page.evaluate(settings => {
    const english = settings.english;
    const table = document.querySelector(english ? '#us-basic-scores' : '#score-results table');
    const rows = Array.from(table.rows).slice(1).map(row => {
      const [label, value] = english ? [row.cells[0].textContent, row.cells[1].textContent]
        : row.cells[0].textContent.split(' : ');
      const score = Number(value);
      return [label, Number.isFinite(score) ? score : null];
    });
    const profiles = profileCharts.map(chart => ({
      labels: Array.from(chart.data.labels),
      scores: Array.from(chart.data.datasets[0].data, score => Number.isFinite(score) ? score : null)
    }));
    // Mutate live form controls after scoring: the export must use the scored snapshot.
    const config = document.forms.config;
    config.querySelector(settings.english ? 'input[name=gender][value=F]' : 'input[name=gender][value=M]').click();
    config.querySelector(settings.longForm ? 'input[name=testform][value=S]' : 'input[name=testform][value=L]').click();
    return { rows, profiles, answers: Array.from(ans).slice(1) };
  }, settings);

  const button = page.getByRole('button', { name: settings.english ? 'Export results (JSON)' : '导出结果（JSON）', exact: true });
  equal(await button.count(), 1, fileName + ': exactly one JSON export button');
  const submitted = report.submissions.length;
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), button.click()]);
  equal(report.submissions.length, submitted, fileName + ': exporting JSON does not send the answers');
  check(/^MMPI-2-(en|zh)-\d{4}-\d{2}-\d{2}\.json$/.test(download.suggestedFilename()), fileName + ': JSON download name');
  const file = path.join(reportDir, fileName);
  await download.saveAs(file);
  const rawText = fs.readFileSync(file, 'utf8');
  const data = JSON.parse(rawText);

  equal(data.schemaVersion, 1, fileName + ': JSON schema version');
  equal(data.instrument, 'MMPI-2', fileName + ': JSON instrument name');
  check(Number.isFinite(Date.parse(data.exportedAt)), fileName + ': ISO export timestamp');
  equal(data.norms, settings.english ? 'us' : 'cn-approx', fileName + ': norms marker');
  equal(data.language, settings.english ? 'en' : 'zh', fileName + ': language marker');
  equal([data.longForm, data.formItemCount, data.scoringSex],
    [settings.longForm, settings.longForm ? FULL_LENGTH : SHORT_LENGTH, settings.female ? 'F' : 'M'],
    fileName + ': form length and scoring sex come from scoring time');
  equal([data.omitted, data.answered + data.omitted, data.responseSummary.T + data.responseSummary.F + data.responseSummary.unanswered],
    [settings.omitted, data.formItemCount, data.formItemCount], fileName + ': omission and response counts');
  equal(data.answers, expected.answers, fileName + ': full raw answer array');
  equal(data.answerString, [settings.female ? '1' : '0'].concat(expected.answers).join(','), fileName + ': pasteable answer string');

  equal(data.basicScales.length, BASIC_SCALES.length, fileName + ': 13 structured basic scale entries');
  equal(data.basicScales.map(entry => entry.scale), BASIC_SCALES, fileName + ': basic scale keys in display order');
  equal(data.basicScales.map(entry => entry.tScore), expected.rows.map(row => row[1]),
    fileName + ': basic T scores match the displayed table');
  equal(data.profiles, expected.profiles, fileName + ': profile labels and scores match the charts');
  check(Array.isArray(data.technicalScales) && data.technicalScales.length > BASIC_SCALES.length &&
    data.technicalScales.some(entry => entry.scale === 'VRIN') &&
    data.technicalScales.every(entry => Number.isFinite(entry.rawScore) || entry.rawScore === null),
  fileName + ': technical scale table exported with numeric/null scores');
  check(Array.isArray(data.criticalItems), fileName + ': critical items array exported');

  const roundTrip = await page.evaluate(text => parse_saved_answers(text), data.answerString);
  equal([roundTrip.ok, roundTrip.gender, roundTrip.longform, roundTrip.answers],
    [true, settings.female ? 1 : 0, settings.longForm, expected.answers],
    fileName + ': answerString round-trips through the saved-answer parser');
  report.jsonDownloads.push({ fileName, bytes: Buffer.byteLength(rawText), basicScales: data.basicScales.length });
}

async function inspectResults(page, sex) {
  return page.evaluate(({ sex, codes }) => {
    const results = document.getElementById('score-results');
    const summary = document.getElementById('us-basic-scores');
    const validity = document.getElementById('us-validity-review');
    const guide = document.getElementById('us-clinical-guide');
    const source = Object.fromEntries(codes.map(code => {
      const index = scales.findIndex(scale => scale[0][1] === code && scale[3 + sex]?.length);
      return [code, window.testSourceScores[index] ?? null];
    }));
    const rows = Array.from(summary.rows).slice(1).map(row => {
      const cells = Array.from(row.cells);
      const red = cells.some(cell => {
        const color = getComputedStyle(cell).color.match(/\d+/g)?.map(Number);
        return color && color[0] > 120 && color[0] >= color[1] * 1.6 && color[0] >= color[2] * 1.6;
      });
      return { name: cells[0].textContent.trim(), value: cells.at(-1).textContent.trim(), red };
    });
    const charts = Object.values(Chart.instances).sort((a, b) => a.canvas.id.localeCompare(b.canvas.id)).map(chart => ({
      canvas: chart.canvas.id,
      labels: Array.from(chart.data.labels),
      points: Array.from(chart.data.datasets[0].data, score => score ?? null),
      title: chart.options.title.text,
      dataset: chart.data.datasets[0].label,
      titleFits: (() => {
        const { fontSize, fontStyle, text } = chart.options.title;
        chart.ctx.save();
        chart.ctx.font = `${fontStyle || 'normal'} ${fontSize}px Arial`;
        const fits = chart.ctx.measureText(text).width <= chart.width;
        chart.ctx.restore();
        return fits;
      })(),
      pointsOnCanvas: chart.getDatasetMeta(0).data.every((point, index) => {
        const score = chart.data.datasets[0].data[index];
        return score == null ||
          (point._model.y >= chart.chartArea.top - 1 && point._model.y <= chart.chartArea.bottom + 1);
      })
    }));
    return { source, rows, charts, raw: document.getElementById('us-raw-answers').textContent.trim(),
      resultText: results.textContent, resultCount: document.querySelectorAll('#score-results').length,
      technicalTables: results.querySelectorAll('table').length - 1,
      validityBeforeScores: Boolean(validity.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING),
      validityNotices: Array.from(validity.querySelectorAll('li'), item => item.textContent),
      guideRows: guide.querySelectorAll('li').length,
      horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  }, { sex, codes: [...BASIC_SCALES, ...CONTENT_SCALES] });
}

async function verifyResults(page, sex, longform, answers, label) {
  await fillForm(page, sex, longform, answers);
  await showResults(page);
  const result = await inspectResults(page, sex);
  equal(result.resultCount, 1, label + ': replacing results leaves one report');
  equal(result.technicalTables, 2, label + ': both detailed tables are shown');
  check(result.validityBeforeScores, label + ': validity review appears before clinical scores');
  equal(result.guideRows, result.validityNotices.length ? 0 : CLINICAL_CUTOFF_SCALES.size,
    label + ': validity flags defer clinical descriptions while preserving the scores');
  if (!longform || answers.includes('?')) {
    check(result.validityNotices.length > 0, label + ': shortened or incomplete responses are flagged');
  }
  check(!/\p{Script=Han}/u.test(result.resultText), label + ': English-only result and technical table text');
  equal(result.resultText.includes('370-item short form'), !longform, label + ': the English note appears only for the short form');
  equal(result.raw, [sex, ...answers.slice(0, longform ? FULL_LENGTH : SHORT_LENGTH)].join(','), label + ': original answer CSV');
  const chartSpecs = [{ canvas: 'myChart1', scales: BASIC_SCALES, title: 'Validity and Clinical Scales' }];
  if (longform) chartSpecs.push({ canvas: 'myChart2', scales: CONTENT_SCALES, title: 'Content Scales' });
  equal(result.charts.map(chart => chart.canvas), chartSpecs.map(chart => chart.canvas), label + ': chart count by test length');
  for (const spec of chartSpecs) {
    const chart = result.charts.find(chart => chart.canvas === spec.canvas);
    equal(chart.labels, spec.scales, label + ': ' + spec.canvas + ' scale order');
    equal(chart.points, spec.scales.map(code => result.source[code]), label + ': ' + spec.canvas + ' equals unconverted scorer values');
    equal([chart.title, chart.dataset], [spec.title, 'U.S. T score'], label + ': ' + spec.canvas + ' English title and legend');
    check(chart.pointsOnCanvas, label + ': ' + spec.canvas + ' draws available points within the axes');
  }
  equal(result.rows.length, BASIC_SCALES.length, label + ': 13 summary rows');
  for (const [index, code] of BASIC_SCALES.entries()) {
    const row = result.rows[index];
    const score = result.source[code];
    check(row.name.startsWith(code + ' — ') && /[A-Za-z]{3,}/.test(row.name.slice(code.length + 3)), label + ': ' + code + ' has a scale name');
    equal(row.value.toLowerCase(), score == null ? 'outside the table range' : String(score), label + ': ' + code + ' score');
    equal(row.red, score != null && score >= 65 && CLINICAL_CUTOFF_SCALES.has(code), label + ': ' + code + ' cutoff marking');
  }
  report.cases.push({ label, sex, questions: longform ? FULL_LENGTH : SHORT_LENGTH,
    charts: result.charts.length, highlighted: result.rows.filter(row => row.red).length,
    outOfRange: result.rows.filter(row => row.value.toLowerCase() === 'outside the table range').length,
    validityNotices: result.validityNotices, guideRows: result.guideRows });
  return result;
}

async function verifyQuestionnaire(page) {
  const state = await page.evaluate(() => {
    const visible = element => element.getClientRects().length > 0;
    return {
      lang: document.documentElement.lang,
      canonical: document.querySelector('link[rel=canonical]')?.href,
      headings: Array.from(document.querySelectorAll('h1')).map(heading => heading.textContent),
      sourcePreserved: Array.from(document.querySelectorAll('.question-text--en'))
        .every((element, index) => element.textContent === questions[index + 1]),
      englishItems: Array.from(document.querySelectorAll('.question-text--en')).filter(visible).length,
      chineseItems: Array.from(document.querySelectorAll('.question-text--zh')).filter(visible).length,
      choiceLabels: Array.from(document.querySelectorAll('.answer-option__surface')).slice(0, 2).map(element => element.innerText.trim()),
      modal: document.querySelector('.modal') !== null,
      languageSelector: document.getElementById('question-language') !== null,
      chineseLink: document.querySelector('a[href="../MMPI-1-test.html"]') !== null
    };
  });
  equal(state.lang, 'en-US', 'English page declares en-US');
  equal(state.canonical, 'https://mmpi-chn.github.io/en-us/', 'English page points to its public canonical URL');
  check(state.headings.length === 1 && /\bMMPI\b/.test(state.headings[0]), 'Page has an MMPI heading');
  check(state.sourcePreserved, 'All 567 existing English question texts are preserved');
  equal([state.englishItems, state.chineseItems, state.choiceLabels], [567, 0, ['True', 'False']], 'English-only question and choice display');
  check(!state.modal && !state.languageSelector && state.chineseLink, 'Direct questionnaire and a link back to the Chinese page');
}

async function verifyNavigation(context, origin) {
  const chineseURL = origin + CHINESE_PATH;
  const englishURL = origin + ENGLISH_PATH;
  const page = await openPage(context, origin, CHINESE_PATH);
  const selector = page.locator('#question-language');
  equal(await selector.locator('option').evaluateAll(options => options.map(option => option.value)),
    ['both', 'en', 'zh', 'en-us'], 'Chinese selector adds the English U.S. norms entry');
  await selector.selectOption('zh');
  await page.locator('label:has(#Q1) .answer-option__surface').click({ timeout: 5000 });
  const confirmations = [];
  let confirmNavigation = false;
  page.on('dialog', async dialog => {
    confirmations.push({ type: dialog.type(), message: dialog.message() });
    if (confirmNavigation) await dialog.accept();
    else await dialog.dismiss();
  });
  await selector.selectOption('en-us');
  equal(confirmations.map(dialog => dialog.type), ['confirm'], 'Answered questionnaire asks before leaving');
  check(confirmations[0].message.includes('美国常模'), 'Confirmation explains the destination');
  equal(page.url(), chineseURL, 'Cancelling stays on the questionnaire');
  equal(await selector.inputValue(), 'zh', 'Cancelling restores the previous mode');
  check(await page.locator('#Q1').isChecked(), 'Cancelling retains the answer');
  const englishLink = page.locator('#english-norms-link');
  equal(await englishLink.getAttribute('href'), 'en-us/', 'Chinese page links to the public English directory');
  await englishLink.click();
  equal(confirmations.length, 2, 'The English link also asks before leaving a started questionnaire');
  equal(page.url(), chineseURL, 'Cancelling via the link stays on the questionnaire');
  check(await page.locator('#Q1').isChecked(), 'Cancelling via the link retains the answer');
  confirmNavigation = true;
  await Promise.all([page.waitForURL(englishURL), selector.selectOption('en-us')]);
  equal(confirmations.length, 3, 'Accepting asks once and loads the English page');
  await page.goBack();
  equal(page.url(), chineseURL, 'Browser back returns to the Chinese questionnaire');
  equal(await selector.inputValue(), 'zh', 'Browser back restores the previous display mode');
  equal(await page.locator('body').getAttribute('data-question-language'), 'zh', 'Browser back restores the visible question language');
  await page.evaluate(() => {
    document.getElementById('question-language').value = 'en-us';
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  equal(await selector.inputValue(), 'zh', 'A stale browser-restored en-us value is replaced by the previous mode');
  equal(page.url(), chineseURL, 'Restoring browser state does not navigate again');
  const blank = await openPage(context, origin, CHINESE_PATH);
  blank.on('dialog', async dialog => { confirmations.push({ type: dialog.type(), message: dialog.message() }); await dialog.accept(); });
  await Promise.all([blank.waitForURL(englishURL), blank.locator('#english-norms-link').click()]);
  equal(confirmations.length, 3, 'The link switches from a blank questionnaire without a confirmation');
}

async function verifySubmission(context, origin, answers) {
  // Exercise both sides of each boundary without relying on a lucky random sample.
  const targets = [
    [0, 'mgebzeqq'], [1 / 3 - Number.EPSILON, 'mgebzeqq'],
    [1 / 3, 'myyqajok'], [2 / 3 - Number.EPSILON, 'myyqajok'],
    [2 / 3, 'xoqgvzbr'], [1 - Number.EPSILON, 'xoqgvzbr']
  ];
  const common = [['invisible_question', '1'], ...answers.map((answer, i) => ['Q' + (i + 1), answer])];
  for (const pathname of [CHINESE_PATH, ENGLISH_PATH]) {
    const expected = common.slice();
    if (pathname === ENGLISH_PATH) expected.splice(1, 0, ['norm_version', 'en-us']);
    expected.push(['check', 'meow~~']);
    const pageUrl = origin + pathname;
    const isEn = pathname === ENGLISH_PATH;

    const invalid = await openPage(context, origin, pathname);
    const previous = report.submissions.length;
    await invalid.evaluate(() => {
      window.draws = 0;
      Math.random = () => { window.draws++; return 0.5; };
      document.forms.questions.requestSubmit();
    });
    for (const value of ['T', 'F']) {
      await fillForm(invalid, 1, true, Array(FULL_LENGTH).fill(value));
      await invalid.evaluate(() => document.forms.questions.requestSubmit());
    }
    equal(await invalid.evaluate(() => [window.draws, window.testAlerts.length]), [0, 2],
      pathname + ': blank and uniform answers never select a destination');
    equal(report.submissions.length, previous, pathname + ': invalid answers send nothing');
    equal(await invalid.locator('#score-results').count(), 0, pathname + ': rejected sends render no report');

    await fillForm(invalid, 1, true, answers);
    const doubleTapResponse = invalid.waitForResponse(response => response.request().method() === 'POST' &&
      new URL(response.url()).origin === 'https://formspree.io');
    const taps = await invalid.evaluate(() => {
      window.draws = 0;
      Math.random = () => { window.draws++; return 0.4; };
      const form = document.forms.questions;
      const prevented = [];
      form.addEventListener('submit', event => { prevented.push(event.defaultPrevented); });
      form.requestSubmit();
      form.requestSubmit();
      return { prevented, draws: window.draws, reports: document.querySelectorAll('#score-results').length };
    });
    await doubleTapResponse;
    equal(taps, { prevented: [true, true], draws: 1, reports: 1 },
      pathname + ': double tap prevents navigation, scores once and picks one recipient');
    await invalid.waitForTimeout(200);
    equal(report.submissions.length, previous + 1, pathname + ': double tap sends exactly one POST');
    equal(invalid.url(), pageUrl, pathname + ': send keeps the page on the questionnaire');
    equal(report.submissions[previous].url, 'https://formspree.io/f/myyqajok', pathname + ': double-tap destination');
    equal(report.submissions[previous].fields, expected, pathname + ': double-tap payload fields');

    const sentSummary = await invalid.evaluate(() => {
      const table = document.getElementById('us-basic-scores') ||
        Array.from(document.querySelectorAll('#score-results table')).find(t => t.rows[0].textContent.includes('中国常模近似 T 分'));
      return table.textContent;
    });
    await invalid.getByRole('button', { name: isEn ? 'Show my results' : '提交测试', exact: true }).click();
    const localSummary = await invalid.evaluate(() => {
      const table = document.getElementById('us-basic-scores') ||
        Array.from(document.querySelectorAll('#score-results table')).find(t => t.rows[0].textContent.includes('中国常模近似 T 分'));
      return table.textContent;
    });
    equal(localSummary, sentSummary, pathname + ': Send results renders the same scores as local scoring');
    equal(report.submissions.length, previous + 1, pathname + ': local scoring button still sends nothing');
    await invalid.close();

    for (const [draw, id] of targets) {
      const page = await openPage(context, origin, pathname);
      await fillForm(page, 1, true, answers);
      await page.evaluate(value => { Math.random = () => value; }, draw);
      const before = report.submissions.length;
      await Promise.all([
        page.waitForResponse(response => response.request().method() === 'POST' &&
          new URL(response.url()).origin === 'https://formspree.io', { timeout: 60000 }),
        page.locator('#select_all button[type="submit"]').click()
      ]);
      const label = pathname + ' draw ' + draw;
      equal(report.submissions.length, before + 1, label + ': exactly one AJAX POST intercepted');
      equal(report.submissions[before].url, 'https://formspree.io/f/' + id, label + ': expected destination');
      equal(report.submissions[before].fields, expected, label + ': sex, all 567 answers, norm and submitter preserved');
      equal(page.url(), pageUrl, label + ': stays on the questionnaire page');
      await page.waitForFunction(en => {
        const el = document.getElementById('send-results-status');
        return el && (en ? el.textContent.startsWith('Answers sent') : el.textContent.startsWith('已发送'));
      }, isEn);
      equal(await page.locator('#score-results').count(), 1, label + ': test results displayed alongside sending');
      if (isEn) {
        equal(await page.locator('#us-basic-scores tbody tr').count(), BASIC_SCALES.length, label + ': English basic scores rendered');
      } else {
        check(await page.locator('#score-results table').evaluateAll(tables =>
          tables.some(t => t.rows[0] && t.rows[0].textContent.includes('中国常模近似 T 分'))),
        label + ': Chinese basic interpretation rendered');
      }
      check(await page.locator('#download-result-json').count() === 1, label + ': JSON export offered with results');
      check(await page.locator('#select_all button[type="submit"]').isEnabled(), label + ': send button re-enabled after response');
      await page.close();
    }
  }
}

async function verifyTelemetryFailure(context, origin, answers) {
  for (const [pathname, mode] of [[CHINESE_PATH, 429], [ENGLISH_PATH, 'abort']]) {
    const page = await openPage(context, origin, pathname);
    const isEn = pathname === ENGLISH_PATH;
    const pageUrl = origin + pathname;
    let attempts = 0;
    await page.route('https://formspree.io/f/**', async route => {
      attempts++;
      if (mode === 'abort') return route.abort('failed');
      return route.fulfill({ status: mode, contentType: 'application/json', body: JSON.stringify({ errors: [{ message: 'limited' }] }) });
    });
    await fillForm(page, 0, true, answers);
    await page.locator('#select_all button[type="submit"]').click();
    await page.waitForFunction(en => {
      const text = document.getElementById('send-results-status').textContent;
      return en ? /Could not send|Network error/.test(text) : /发送未成功|未能发送/.test(text);
    }, isEn);
    equal(attempts, 1, pathname + ': failed telemetry attempted once');
    equal(page.url(), pageUrl, pathname + ': failed telemetry does not navigate away');
    equal(await page.locator('#score-results').count(), 1, pathname + ': results remain visible when telemetry fails');
    check(await page.locator('#download-result-json').count() === 1, pathname + ': JSON export available after failed send');
    check(await page.locator('#select_all button[type="submit"]').isEnabled(), pathname + ': send button re-enabled after failure');

    await page.unroute('https://formspree.io/f/**');
    await page.waitForTimeout(2100);
    await page.locator('#select_all button[type="submit"]').click();
    await page.waitForFunction(en => {
      const text = document.getElementById('send-results-status').textContent;
      return en ? text.startsWith('Answers sent') : text.startsWith('已发送');
    }, isEn);
    check(true, pathname + ': retry after failed telemetry succeeds');
    await page.close();
  }
}

async function clickAnswer(page, question, value) {
  const selector = value === 'T' ? `label:has(#Q${question}) .answer-option__surface`
    : `label:has(#Not_Q${question}) .answer-option__surface`;
  await page.locator(selector).click();
}

async function verifyAutoSaveProgress(browser, origin) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  context.setDefaultTimeout(30000);
  await context.route('**/*', async route => {
    const target = new URL(route.request().url());
    if (target.origin === origin && route.request().method() === 'GET') return route.continue();
    report.unexpectedRequests.push({ url: target.href, method: route.request().method() });
    return route.abort('blockedbyclient');
  });
  try {
    const zhUrl = origin + CHINESE_PATH;
    const page = await context.newPage();
    page.on('pageerror', error => report.pageErrors.push({ pathname: 'progress-zh', message: error.message }));
    await page.addInitScript(() => { window.alert = () => {}; });
    await page.goto(zhUrl);
    await page.locator('.modal-close').click();
    await clearSavedProgress(page);
    await page.reload();
    await page.locator('.modal-close').click();

    check((await page.locator('#progress-storage-status-text').textContent()).includes('自动保存'),
      'Chinese page explains automatic progress saving');
    await page.locator('#config-form input[name=gender][value="F"]').click();
    await clickAnswer(page, 1, 'T');
    await clickAnswer(page, 2, 'F');
    await clickAnswer(page, 371, 'T');
    await page.locator('#config-form input[name=testform][value="S"]').click();
    await clickAnswer(page, 3, 'T');
    await page.locator('#question-language').selectOption('zh');

    const savedZh = await page.evaluate(() => JSON.parse(localStorage.getItem('mmpi2-progress-v1:zh')));
    equal([savedZh.gender, savedZh.longform, savedZh.language,
      savedZh.answers['1'], savedZh.answers['2'], savedZh.answers['3'], savedZh.answers['371']],
    ['F', false, 'zh', 'T', 'F', 'T', 'T'], 'Each selection is persisted to localStorage before reload');

    await page.reload();
    await page.locator('.modal-close').click();
    const restoredZh = await page.evaluate(() => {
      const form = document.getElementById('select_all');
      const cfg = document.getElementById('config-form');
      return {
        gender: window.gender, longform: window.longform,
        invisible: document.getElementById('invisible_question').value,
        cfgGender: cfg.elements.gender.value, cfgForm: cfg.elements.testform.value,
        q1: form.elements.Q1.value, q2: form.elements.Q2.value, q3: form.elements.Q3.value,
        q4: form.elements.Q4.value, q371: form.elements.Q371.value,
        longformHidden: getComputedStyle(document.getElementById('longformdiv')).display === 'none',
        selector: document.getElementById('question-language').value,
        bodyLang: document.body.getAttribute('data-question-language'),
        note: document.getElementById('progress-storage-status-text').textContent
      };
    });
    equal([restoredZh.gender, restoredZh.longform, restoredZh.invisible, restoredZh.cfgGender, restoredZh.cfgForm],
      [1, false, '1', 'F', 'S'], 'Reload restores gender, form settings and telemetry hidden input');
    equal([restoredZh.q1, restoredZh.q2, restoredZh.q3, restoredZh.q4, restoredZh.q371],
      ['T', 'F', 'T', '', 'T'], 'Reload restores answered items and preserves hidden full-form answers');
    equal([restoredZh.longformHidden, restoredZh.selector, restoredZh.bodyLang], [true, 'zh', 'zh'],
      'Reload restores short-form visibility and display language');
    check(restoredZh.note.includes('已恢复') && restoredZh.note.includes('4 题'), 'Restore banner reports restored item count');

    const pasted = ['1'].concat(Array.from({ length: 370 }, (_, i) => i % 3 === 0 ? 'T' : 'F'));
    await page.locator('details.saved-answers > summary').click();
    await page.locator('#saved-answers-input').fill(pasted.join(','));
    page.once('dialog', dialog => dialog.accept());
    await page.locator('.saved-answers-button').click();
    await page.reload();
    await page.locator('.modal-close').click();
    const afterPasteReload = await page.evaluate(() => {
      const form = document.getElementById('select_all');
      return {
        gender: window.gender,
        cfgGender: document.getElementById('config-form').elements.gender.value,
        cfgForm: document.getElementById('config-form').elements.testform.value,
        a1: form.elements.Q1.value, a2: form.elements.Q2.value,
        count: document.querySelectorAll('input[type=radio][name^=Q]:checked').length
      };
    });
    equal([afterPasteReload.gender, afterPasteReload.cfgGender, afterPasteReload.cfgForm,
      afterPasteReload.a1, afterPasteReload.a2, afterPasteReload.count],
    [1, 'F', 'S', 'T', 'F', 370], 'Pasted answers are auto-saved and restored on refresh');

    page.once('dialog', dialog => dialog.dismiss());
    await page.locator('#clear-saved-progress').click();
    equal(await page.locator('input[type=radio][name^=Q]:checked').count(), 370, 'Cancelling clear keeps answers');
    check(await page.evaluate(() => localStorage.getItem('mmpi2-progress-v1:zh') !== null), 'Cancelling clear keeps storage');

    page.once('dialog', dialog => dialog.accept());
    await page.locator('#clear-saved-progress').click();
    equal(await page.locator('input[type=radio][name^=Q]:checked').count(), 0, 'Clear button unchecks current answers');
    equal(await page.evaluate(() => localStorage.getItem('mmpi2-progress-v1:zh')), null, 'Clear button removes saved progress');
    check(await page.evaluate(() => {
      const el = document.getElementById('score-results');
      return el === null || el.textContent === '';
    }), 'Clear button leaves no displayed results');
    await page.reload();
    await page.locator('.modal-close').click();
    equal(await page.locator('input[type=radio][name^=Q]:checked').count(), 0, 'Cleared progress does not reappear after reload');
    await page.close();

    const enPage = await context.newPage();
    enPage.on('pageerror', error => report.pageErrors.push({ pathname: 'progress-en', message: error.message }));
    await enPage.goto(origin + ENGLISH_PATH);
    equal(await enPage.evaluate(() => localStorage.getItem('mmpi2-progress-v1:en-us')), null,
      'English questionnaire uses its own progress key');
    check((await enPage.locator('#progress-storage-status-text').textContent()).includes('saved automatically'),
      'English page explains automatic progress saving');
    await clickAnswer(enPage, 1, 'F');
    await clickAnswer(enPage, 2, 'T');
    await enPage.locator('#config-form input[name=testform][value="S"]').click();
    const savedEn = await enPage.evaluate(() => JSON.parse(localStorage.getItem('mmpi2-progress-v1:en-us')));
    equal([savedEn.gender, savedEn.longform, savedEn.answers['1'], savedEn.answers['2']], ['M', false, 'F', 'T'],
      'English page saves selections as they are made');
    await enPage.reload();
    const restoredEn = await enPage.evaluate(() => ({
      gender: window.gender, longform: window.longform,
      q1: document.getElementById('select_all').elements.Q1.value,
      q2: document.getElementById('select_all').elements.Q2.value,
      cfgForm: document.getElementById('config-form').elements.testform.value,
      note: document.getElementById('progress-storage-status-text').textContent
    }));
    equal([restoredEn.gender, restoredEn.longform, restoredEn.q1, restoredEn.q2, restoredEn.cfgForm],
      [0, false, 'F', 'T', 'S'], 'English page restores answers after refresh');
    check(restoredEn.note.includes('Restored 2 saved answers'), 'English restore banner confirms count in English');

    const zhAgain = await context.newPage();
    await zhAgain.goto(zhUrl);
    equal(await zhAgain.evaluate(() => localStorage.getItem('mmpi2-progress-v1:zh')), null,
      'English saving does not write into Chinese progress');
    await zhAgain.close();

    await enPage.evaluate(() => {
      Storage.prototype.setItem = function () { throw new DOMException('blocked', 'QuotaExceededError'); };
    });
    await clickAnswer(enPage, 3, 'T');
    await enPage.getByRole('button', { name: 'Show my results', exact: true }).click();
    check(await enPage.locator('#score-results').isVisible(), 'Scoring works even when localStorage writes throw');
  } finally {
    await context.close();
  }
}

async function takeScreenshot(page, name) {
  await page.screenshot({ path: path.join(reportDir, name) });
  report.screenshots.push(name);
}

async function verifyReadingGuideBoundaries(page) {
  const result = await page.evaluate(() => {
    const scores = [44, 45, 54, 55, 64, 65, 74, 75, 76];
    const bands = Object.fromEntries(Object.keys(US_INTERPRETATIONS).map(key => [key, scores.map(score => usClinicalBand(key, score))]));
    const validityCases = [
      [{ VRIN: 80, TRIN: 80, F: 60, Fb: 80, Fp: 100 }, 0, true],
      [{ VRIN: 81, TRIN: 81, F: 60, Fb: 81, Fp: 80 }, 0, true],
      [{ VRIN: 69, TRIN: 69, F: 60, Fb: 70, Fp: 101 }, 0, true],
      [{ VRIN: 70, TRIN: 69, F: 60, Fb: 70, Fp: 101 }, 1, true],
      [{ F: 50 }, 0, false],
      [{ VRIN: 50, TRIN: 50, F: 50, Fb: 50 }, 0, true],
    ];
    const validityPages = validityCases.map(([values, omitted, full]) =>
      usValidityNotices(values, omitted, full).map(([, sourcePage]) => sourcePage));
    const sample = document.createElement('div');
    const indices = damn_for_gender(0);
    const sourceScores = [];
    for (const index of indices) sourceScores[index] = 75;
    renderUsClinicalGuide(sample, sourceScores, indices, true);
    return { bands, validityPages, links: Array.from(sample.querySelectorAll('a'), link => new URL(link.href).hash),
      excluded: ['Mf', 'Si', 'F'].map(key => usClinicalBand(key, 90)) };
  });
  const expectedLabels = ['<45', '45–54', '45–54', '55–64', '55–64', '65–74', '65–74', '75 (unassigned in the source)', '>75'];
  const pages = { Hs: 3, D: 4, Hy: 4, Pd: 5, Pa: 6, Pt: 6, Sc: 7, Ma: 7 };
  equal(Object.keys(result.bands), Object.keys(pages), 'Reading guide covers the eight reference clinical scales');
  for (const [key, sourcePage] of Object.entries(pages)) {
    const bands = result.bands[key];
    equal(bands.map(band => band.label), expectedLabels, `${key} uses the cited score boundaries including the gap at 75`);
    check(bands.every(band => band.page === sourcePage), `${key} gives the same primary-source page at every boundary`);
    equal(bands.map(band => Boolean(band.topics)), [false, false, false, true, true, true, true, false, true],
      `${key} shows topics only in bands with a source description`);
  }
  equal(result.links, Object.values(pages).map(sourcePage => '#page=' + sourcePage), 'Rendered clinical notes link to the cited pages');
  equal(result.excluded, [null, null, null], 'The clinical cutoff is not reused for Mf, Si or F');
  equal(result.validityPages, [[], [4, 5, 6], [7], [4], [null], [null]], 'Validity checks respect source thresholds and incomplete responses');
}

async function verifyProfileResize(page, initial) {
  for (const [width, height, ratio] of [[800, 400, 2], [320, 640, 1.25]]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(expected => profileCharts.every(chart =>
      Math.abs(chart.width / chart.height - expected) < 0.025), ratio);
    const resized = await inspectResults(page, 0);
    equal(resized.charts.map(chart => chart.points), initial.charts.map(chart => chart.points),
      `Short-form profile keeps its scores after resize to ${width}px`);
    check(resized.charts.every(chart => chart.titleFits), `Profile title fits at ${width}px after resizing`);
  }
}

async function verifyMobileNotice(context, origin) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(origin + CHINESE_PATH, { waitUntil: 'domcontentloaded' });
  const content = page.locator('.modal-content');
  check(await page.locator('.modal-notice-short').isVisible(), 'The short notice is visible on a narrow screen');
  check(!(await page.locator('.modal-notice-full').isVisible()), 'The full notice is hidden on a narrow screen');
  check(await content.evaluate(notice => {
    const bounds = notice.getBoundingClientRect();
    const start = notice.querySelector('input[type=button]').getBoundingClientRect();
    return notice.scrollHeight === notice.clientHeight && bounds.top >= 0 &&
      start.bottom <= Math.min(bounds.bottom, innerHeight);
  }), 'The Chinese notice and start button fit without scrolling at 320x640');

  await page.setViewportSize({ width: 320, height: 380 });
  const close = page.getByRole('button', { name: '关闭重要提示' });
  const before = await close.boundingBox();
  const after = await page.locator('.modal-content').evaluate(content => {
    content.scrollTop = content.scrollHeight;
    return content.scrollTop;
  });
  check(after > 0, 'Chinese mobile notice scrolls in its own container');
  equal(await close.boundingBox(), before, 'Chinese mobile notice close stays in place after scrolling');
  await takeScreenshot(page, 'mobile-zh-notice-scrolled.png');
  await close.press('Enter');
  equal(await page.locator('.modal').count(), 0, 'Chinese mobile notice closes from the keyboard');
  check(await page.evaluate(() => !Array.from(document.body.childNodes).some(node =>
    node.nodeType === Node.TEXT_NODE && node.textContent.trim() === '>')), 'Chinese page has no stray > at the end');
}


async function scoreSavedAnswers(page, text) {
  const details = page.locator('details.saved-answers');
  if (!(await details.evaluate(box => box.open))) await details.locator('summary').click();
  await details.getByRole('textbox', { name: 'Saved answers', exact: true }).fill(text);
  await details.getByRole('button', { name: 'Score saved answers', exact: true }).click();
}

async function verifySavedAnswers(context, origin, englishPage, chinesePage, fullResult, answers) {
  const page = await openPage(context, origin, ENGLISH_PATH);
  try {
    const status = page.getByRole('status');
    await scoreSavedAnswers(page, '0,T,F,T');
    check((await status.textContent()).includes('Found 3 answers.'), 'Invalid saved answers show an English format error');
    equal(await page.locator('#score-results').count(), 0, 'Invalid input leaves the questionnaire unscored');

    await scoreSavedAnswers(page, fullResult.raw);
    equal(await inspectResults(page, 1), fullResult, 'Importing the English saved line matches direct U.S. full-form scoring');
    check((await status.textContent()).includes('female U.S. norms and the 567-item full form'), 'Full-form import confirms the English score settings');

    const shortAnswers = ['?', ...answers.slice(1, SHORT_LENGTH)];
    await fillForm(chinesePage, 0, false, shortAnswers);
    await chinesePage.getByRole('button', { name: '提交测试', exact: true }).click();
    const chineseLine = await chinesePage.locator('#score-results span4').textContent();

    await fillForm(englishPage, 0, false, shortAnswers);
    await showResults(englishPage);
    const shortResult = await inspectResults(englishPage, 0);

    let overwritePrompt;
    page.once('dialog', async dialog => {
      overwritePrompt = dialog.message();
      await dialog.dismiss();
    });
    await scoreSavedAnswers(page, chineseLine);
    check(overwritePrompt.startsWith('Replace the 567 answers'), 'Importing over an answered form requests confirmation in English');
    check((await status.textContent()).startsWith('Import cancelled.'), 'Cancelling import displays English feedback');
    const currentAnswers = await page.evaluate(() => {
      const form = document.getElementById('select_all');
      return Array.from({ length: 567 }, (_, i) => form.elements['Q' + (i + 1)].value);
    });
    equal(currentAnswers, answers, 'Cancelling import preserves form answers');
    equal(await inspectResults(page, 1), fullResult, 'Cancelling import preserves the displayed scores');

    page.once('dialog', dialog => dialog.accept());
    await scoreSavedAnswers(page, chineseLine);
    equal(await inspectResults(page, 0), shortResult, 'Importing the full Chinese saved line matches direct U.S. short-form scoring');
    equal(await page.evaluate(() => {
      const form = document.getElementById('config-form');
      return [form.elements.gender.value, form.elements.testform.value];
    }), ['M', 'S'], 'Import selects the sex and questionnaire length from the saved line');
    check((await status.textContent()).includes('370-item short form. 1 unanswered item.'), 'Import reports the short form and missing answer in English');
  } finally {
    await page.close();
  }
}

async function verifyMobileSavedAnswers(context, origin, expected) {
  const page = await openPage(context, origin, ENGLISH_PATH);
  try {
    let prompt;
    page.once('dialog', async dialog => {
      prompt = dialog.message();
      await dialog.accept();
    });
    const padded = expected.raw + ',?'.repeat(FULL_LENGTH - SHORT_LENGTH);
    await scoreSavedAnswers(page, padded);
    check(prompt.startsWith('Items 371–567 are all unanswered.'), 'The legacy short-form prompt is in English on mobile');
    equal(await inspectResults(page, 0), expected, 'A saved legacy short form scores the same on mobile');
    check(await page.locator('details.saved-answers').evaluate(box => {
      const textarea = box.querySelector('textarea').getBoundingClientRect();
      return textarea.left >= 0 && textarea.right <= document.documentElement.clientWidth;
    }), 'The saved-answer input fits the 320-pixel viewport');
  } finally {
    await page.close();
  }
}

async function verifyLocalFileNavigation(browser) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.route(/^https?:/, route => route.abort());
  const page = await context.newPage();
  const localUrl = file => pathToFileURL(path.join(ROOT, file)).href;
  await page.goto(localUrl('MMPI-1-test.html'), { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: '关闭重要提示' }).press('Enter');
  const englishLink = page.locator('#english-norms-link');
  equal(await englishLink.getAttribute('href'), 'en-us/index.html', 'The English link opens the HTML file when browsing locally');
  await Promise.all([
    page.waitForURL(localUrl('en-us/index.html')),
    englishLink.click(),
  ]);
  await verifyQuestionnaire(page);
  check(true, 'Opening the Chinese HTML file directly can navigate to the English HTML file');
  const raw = [1, ...Array(FULL_LENGTH).fill('F')].join(',');
  await scoreSavedAnswers(page, raw);
  equal(await page.locator('#us-raw-answers').textContent(), raw, 'The English HTML file imports saved answers when opened directly');
  await verifyResultImage(page, 'result-download-en-local.png', { english: true, longForm: true, female: true, omitted: 0 });
  await verifyResultJson(page, 'result-download-en-local.json', { english: true, longForm: true, female: true, omitted: 0 });
}

async function main() {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  console.log('Local test server ' + origin);
  browser = await chromium.launch({ executablePath: browserPath, headless: true });
  report.browserVersion = browser.version();
  console.log('Browser ' + report.browserVersion);
  const context = await makeContext(browser, origin, { viewport: { width: 1440, height: 1000 } });
  await verifyNavigation(context, origin);
  console.log('Language navigation and browser back verified');
  const page = await openPage(context, origin, ENGLISH_PATH);
  await verifyQuestionnaire(page);
  await verifyReadingGuideBoundaries(page);
  await takeScreenshot(page, 'desktop-questionnaire.png');
  const mixed = mixedAnswers(20261126);
  const allTrue = Array(FULL_LENGTH).fill('T');
  const allFalse = Array(FULL_LENGTH).fill('F');
  const missing = mixed.map((answer, index) => index % 7 === 0 ? '?' : answer);
  const empty = Array(FULL_LENGTH).fill('?');
  for (const [name, sample] of [['mixed', mixed], ['all true', allTrue], ['all false', allFalse], ['missing', missing], ['empty', empty]]) {
    for (const sex of [0, 1]) for (const longform of [true, false]) {
      const label = `${name}/${sex ? 'female' : 'male'}/${longform ? 'long' : 'short'}`;
      await verifyResults(page, sex, longform, sample, label);
    }
  }
  const guideSample = await verifyResults(page, 0, true, mixedAnswers(14, 0.18), 'reading guide');
  equal(guideSample.guideRows, CLINICAL_CUTOFF_SCALES.size, 'A complete synthetic case exercises the reading guide');
  await page.locator('#us-clinical-guide').evaluate(guide => guide.scrollIntoView({ block: 'start' }));
  await takeScreenshot(page, 'desktop-reading-guide.png');
  check(report.cases.some(test => test.outOfRange > 0), 'Fixtures exercise out-of-range scores');
  check(report.cases.some(test => test.highlighted > 0), 'Fixtures exercise cutoff highlighting');
  const fullResult = await verifyResults(page, 1, true, mixed, 'desktop report');
  await page.locator('#myChart1').evaluate(canvas => canvas.scrollIntoView({ block: 'start' }));
  await takeScreenshot(page, 'desktop-chart.png');
  await page.locator('#us-basic-scores').evaluate(table => table.scrollIntoView({ block: 'start' }));
  await takeScreenshot(page, 'desktop-results.png');
  const chinese = await openPage(context, origin, CHINESE_PATH);
  const parsed = await chinese.evaluate(raw => parse_saved_answers(raw), fullResult.raw);
  equal([parsed.ok, parsed.gender, parsed.longform, parsed.answers], [true, 1, true, mixed], 'Chinese page accepts the English raw answer CSV');
  await verifySavedAnswers(context, origin, page, chinese, fullResult, mixed);
  await fillForm(chinese, 1, true, mixed);
  await chinese.getByRole('button', { name: '提交测试', exact: true }).click();
  await verifyResultImage(chinese, 'result-download-zh-full.png', { english: false, longForm: true, female: true, omitted: 0 });
  await verifyResultJson(chinese, 'result-download-zh-full.json', { english: false, longForm: true, female: true, omitted: 0 });
  console.log('Desktop questionnaire and score matrix verified');
  equal(report.submissions, [], 'Scoring, importing saved answers and switching languages send no data');
  await verifySubmission(context, origin, mixed);
  await verifyTelemetryFailure(context, origin, mixed);
  await verifyAutoSaveProgress(browser, origin);
  console.log('Telemetry AJAX payloads, failure handling and auto-save progress verified');
  const mobile = await makeContext(browser, origin, { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
  const mobilePage = await openPage(mobile, origin, ENGLISH_PATH);
  check(await mobilePage.evaluate(() => document.documentElement.clientWidth === 320), 'Mobile layout uses the 320-pixel viewport');
  await takeScreenshot(mobilePage, 'mobile-questionnaire.png');
  const mobileResult = await verifyResults(mobilePage, 0, false, missing, 'mobile report');
  check(mobileResult.horizontalOverflow <= 1, 'Mobile report fits the page viewport');
  check(mobileResult.charts.every(chart => chart.titleFits), 'The English chart title fits at mobile width');
  await mobilePage.locator('#myChart1').evaluate(canvas => canvas.scrollIntoView({ block: 'start' }));
  await takeScreenshot(mobilePage, 'mobile-chart.png');
  await mobilePage.locator('#us-basic-scores').evaluate(table => table.scrollIntoView({ block: 'start' }));
  await takeScreenshot(mobilePage, 'mobile-results.png');
  await verifyProfileResize(mobilePage, mobileResult);
  await verifyMobileSavedAnswers(mobile, origin, mobileResult);
  await verifyResultImage(mobilePage, 'result-download-en-short.png', { english: true, longForm: false, female: false,
    omitted: missing.slice(0, SHORT_LENGTH).filter(answer => answer === '?').length });
  await verifyResultJson(mobilePage, 'result-download-en-short.json', { english: true, longForm: false, female: false,
    omitted: missing.slice(0, SHORT_LENGTH).filter(answer => answer === '?').length });
  await fillForm(mobilePage, 0, false, mixed.slice(0, SHORT_LENGTH));
  check(await mobilePage.locator('#select_all').evaluate(form => !form.checkValidity()),
    'Native validation still requires the hidden full-form items before sending');
  await verifyMobileNotice(mobile, origin);
  await verifyLocalFileNavigation(browser);
  equal(report.pageErrors, [], 'No browser JavaScript exceptions');
  equal(report.unexpectedRequests, [], 'No unexpected requests');
  report.status = 'PASS';
  console.log(`PASS ${report.checks.length} checks, ${report.cases.length} score cases, ${report.downloads.length} PNG downloads, ${report.jsonDownloads.length} JSON downloads, ${report.submissions.length} intercepted POSTs`);
}

main().catch(error => {
  report.status = 'FAIL';
  report.error = error.stack;
  console.error(error.stack);
  process.exitCode = 1;
}).finally(async () => {
  report.finished = new Date().toISOString();
  fs.writeFileSync(path.join(reportDir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('Report: ' + path.join(reportDir, 'report.json'));
  server.close();
  if (!browser) return;
  const closeDeadline = setTimeout(() => {
    console.warn('Browser cleanup did not finish within 10 seconds.');
    process.exit(process.exitCode || 0);
  }, 10000);
  try {
    await browser.close();
  } finally {
    clearTimeout(closeDeadline);
  }
});
