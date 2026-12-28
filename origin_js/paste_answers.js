/**
 * 粘贴原始选项，直接重新出分（对应 issue #14 与 README 待办 3）
 * ============================================================================
 * 2026-11 新增。由项目作者与 Anthropic Claude Opus 5.5 讨论后共同完成。
 *
 * 结果页底部会给出一串原始选项，格式是"性别位 + 逗号分隔的作答"，例如
 *   0,T,F,?,T,...      （0 = 男，1 = 女；? = 未答；完整版 567 项，简略版 370 项）
 * 这里把它解析回来，填回页面上的选项按钮，再走与"提交测试"完全相同的计分路径，
 * 保证粘贴出来的结果和当初点选出来的一模一样。
 *
 * 只认严格格式：必须以性别位 0/1 开头；作答项数必须是完整版或简略版的题数；
 * 字符只能是 T / F / ?（大小写、全角半角均可）。格式不对就在页面上提示原因、不计分，
 * 不会悄悄补"?"或者替用户选性别。
 * 会先征得用户同意的两种情况：页面上已经有作答（粘贴会覆盖）；
 * 567 项但第 371 题以后全部未答（多半是 2026-09 以前的简略版留下的）。
 */

function saved_answers_counts() {
  var full = (typeof questions !== 'undefined') ? questions.length - 1 : 567;
  var short = (typeof short_form_question_count === 'function') ? short_form_question_count() : 370;
  return { full: full, short: short };
}

// 零宽空格/连接符/BOM：用字符码构造，避免源码里出现看不见的字符
var SAVED_ANSWERS_ZERO_WIDTH = new RegExp('[' + String.fromCharCode(0x200B, 0x200C, 0x200D, 0x2060, 0xFEFF) + ']', 'g');


var SAVED_ANSWER_COPY = {
  zh: {
    noContent: '没有读到内容。',
    multiple: '看起来一次粘贴了不止一份选项，请只粘贴其中一份。',
    empty: '没有读到选项。请粘贴结果页底部那一串以 0 或 1 开头的字符。',
    missingSex: '开头缺少性别位。结果页给出的字符串以 0（男）或 1（女）开头，请把开头这一位也复制上。',
    emptyItem: '空',
    badItem: function (position, value) {
      return '第 ' + position + ' 项是"' + value + '"，只能是 T、F 或 ?。';
    },
    badLength: function (length, counts) {
      return '识别到 ' + length + ' 项选项，应为 ' + counts.full + ' 项（完整版）或 ' +
        counts.short + ' 项（简略版）。请确认复制完整。';
    },
    noForm: '页面没有找到题目表单，无法填回选项。',
    overwrite: function (answered) {
      return '页面上已经有 ' + answered + ' 题的作答，粘贴出分会把它们全部换成粘贴的选项。确定继续吗？';
    },
    cancelled: '已取消，页面上的作答没有改动。',
    legacyShort: function (counts) {
      return '这串选项第 ' + (counts.short + 1) + '–' + counts.full + ' 题全部未答，多半是 2026 年 9 月以前用简略版作答时保存的。\n\n' +
        '点"确定"按简略版（' + counts.short + ' 题）出分；点"取消"仍按完整版出分（内容量表会因大量未答而失去意义）。';
    },
    scored: function (gender, longform, counts, blanks) {
      return '已按' + (gender ? '女性' : '男性') + '、' + (longform ? '完整版 ' + counts.full + ' 题' : '简略版 ' + counts.short + ' 题') +
        '出分' + (blanks ? '（其中 ' + blanks + ' 题未答）' : '') + '，结果在页面最下方。如果当初已经点过"发送结果"，这次就不用再发了。';
    }
  },
  en: {
    noContent: 'Paste your saved answers to continue.',
    multiple: 'Paste one saved answer string at a time.',
    empty: 'Paste the saved answer string from the bottom of the results page. It starts with 0 or 1.',
    missingSex: 'Include the first digit from the original string, 0 for male or 1 for female.',
    emptyItem: 'empty',
    badItem: function (position, value) {
      return 'Item ' + position + ' contains “' + value + '”. Use T, F, or ?.';
    },
    badLength: function (length, counts) {
      return 'Found ' + length + ' answers. Copy the full string with ' + counts.full +
        ' answers for the full form or ' + counts.short + ' for the short form.';
    },
    noForm: 'Reload the page to load the questionnaire, then try again.',
    overwrite: function (answered) {
      return 'Replace the ' + answered + ' ' + (answered === 1 ? 'answer' : 'answers') +
        ' already on this page with the saved answers?';
    },
    cancelled: 'Import cancelled. Your current answers are still on the page.',
    legacyShort: function (counts) {
      return 'Items ' + (counts.short + 1) + '–' + counts.full + ' are all unanswered. Score the ' +
        counts.short + '-item short form?\n\nChoose OK for the short form or Cancel to score the full form.';
    },
    scored: function (gender, longform, counts, blanks) {
      var form = longform ? counts.full + '-item full form' : counts.short + '-item short form';
      return 'Scored using ' + (gender ? 'female' : 'male') + ' U.S. norms and the ' + form + '.' +
        (blanks ? ' ' + blanks + ' unanswered ' + (blanks === 1 ? 'item.' : 'items.') : '');
    }
  }
};

// 解析粘贴的文本。返回 { ok, gender, answers, longform, legacyShort } 或 { ok:false, error }。
function parse_saved_answers(text, copy = SAVED_ANSWER_COPY.zh) {
  if (typeof text !== 'string') return { ok: false, error: copy.noContent };
  var counts = saved_answers_counts();
  var s = text
    .replace(SAVED_ANSWERS_ZERO_WIDTH, '')          // 零宽字符与 BOM
    .replace(/[？]/g, '?').replace(/[，、]/g, ',').replace(/[：]/g, ':')
    .replace(/[Ｔｔ]/g, 'T').replace(/[Ｆｆ]/g, 'F').replace(/[０]/g, '0').replace(/[１]/g, '1');

  // 允许把整行"……您做出的选择是（0代表male 1代表female）：0,T,F,…"原样粘进来：只取最后一个冒号之后。
  // 但如果冒号前面也有一长串选项，说明一次粘了不止一份，不猜，直接请用户分开。
  var cut = s.lastIndexOf(':');
  if (cut >= 0) {
    if (/[TF?](\s*,?\s*[TF?]){19,}/i.test(s.slice(0, cut))) {
      return { ok: false, error: copy.multiple };
    }
    s = s.slice(cut + 1);
  }
  s = s.replace(/\s+/g, '').replace(/^["'“”‘’]+|["'“”‘’]+$/g, '');
  if (!s) return { ok: false, error: copy.empty };

  if (s.charAt(0) !== '0' && s.charAt(0) !== '1') {
    return { ok: false, error: copy.missingSex };
  }
  var gender = s.charAt(0) === '1' ? 1 : 0;
  s = s.slice(1).replace(/^,/, '').replace(/,$/, '');

  var parts = s.indexOf(',') >= 0 ? s.split(',') : s.split('');
  var answers = [];
  for (var i = 0; i < parts.length; i++) {
    var p = parts[i].toUpperCase();
    if (p === 'T' || p === 'F' || p === '?') { answers.push(p); continue; }
    var shown = parts[i] ? (parts[i].length > 12 ? parts[i].slice(0, 12) + '…' : parts[i]) : copy.emptyItem;
    return { ok: false, error: copy.badItem(i + 1, shown) };
  }

  var longform;
  if (answers.length === counts.full) longform = true;
  else if (answers.length === counts.short) longform = false;
  else return {
    ok: false,
    error: copy.badLength(answers.length, counts)
  };

  // 2026-09 以前的简略版并没有真正切换卷长，存下来的是 567 项、后 197 项全是 ?
  var legacyShort = longform && answers.slice(counts.short).every(function (a) { return a === '?'; });
  return { ok: true, gender: gender, answers: answers, longform: longform, legacyShort: legacyShort };
}

function saved_answers_status(message, isError) {
  var el = document.getElementById('saved-answers-status');
  if (!el) return;
  el.textContent = message;
  el.className = 'saved-answers-status' + (isError ? ' saved-answers-status--error' : '');
}

function check_radio_group(group, value) {
  if (!group) return;
  if (group.length === undefined) { group.checked = (group.value === value); return; }
  for (var i = 0; i < group.length; i++) group[i].checked = (group[i].value === value);
}

function count_answered(form) {
  var n = 0;
  for (var q = 1; q < questions.length; q++) {
    var g = form.elements['Q' + q];
    if (!g) continue;
    for (var i = 0; i < (g.length || 0); i++) if (g[i].checked) { n++; break; }
  }
  return n;
}

// 按钮的点击入口：读输入框 → 解析 → （必要时确认）→ 填回选项 → 走"提交测试"同一路径出分
function apply_saved_answers(language) {
  var copy = language === 'en' ? SAVED_ANSWER_COPY.en : SAVED_ANSWER_COPY.zh;
  var box = document.getElementById('saved-answers-input');
  var parsed = parse_saved_answers(box ? box.value : '', copy);
  if (!parsed.ok) { saved_answers_status(parsed.error, true); return false; }

  var configForm = document.getElementById('config-form');
  var questionForm = document.getElementById('select_all');
  if (!questionForm) { saved_answers_status(copy.noForm, true); return false; }

  var answered = count_answered(questionForm);
  if (answered > 0 && !confirm(copy.overwrite(answered))) {
    saved_answers_status(copy.cancelled, false);
    return false;
  }
  var longform = parsed.longform, answers = parsed.answers;
  var counts = saved_answers_counts();
  if (parsed.legacyShort) {
    if (confirm(copy.legacyShort(counts))) {
      longform = false;
      answers = answers.slice(0, counts.short);
    }
  }

  var g = parsed.gender;
  if (configForm) {
    check_radio_group(configForm.elements['gender'], g ? 'F' : 'M');
    check_radio_group(configForm.elements['testform'], longform ? 'L' : 'S');
  }
  set_gender(g);
  use_long_form(longform);

  for (var q = 1; q < questions.length; q++) {
    var value = q <= answers.length ? answers[q - 1] : '?';
    check_radio_group(questionForm.elements['Q' + q], value);
  }

  if (typeof window !== 'undefined' && typeof window.save_test_progress === 'function') {
    window.save_test_progress();
  }

  score_rb(questionForm);

  var blanks = answers.filter(function (a) { return a === '?'; }).length;
  saved_answers_status(copy.scored(g, longform, counts, blanks), false);
  var results = document.getElementById('score-results');
  if (results && results.scrollIntoView) results.scrollIntoView();
  return true;
}
