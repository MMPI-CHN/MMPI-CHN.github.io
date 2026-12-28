// Per-browser questionnaire progress persistence (survives page reload).
(function () {
  var VERSION = 1;
  var KEY_PREFIX = 'mmpi2-progress-v1:';
  var suppressEmptySave = false;
  var restored = false;

  function isEnglishPage() {
    return !!(document.documentElement &&
      String(document.documentElement.lang || '').toLowerCase().indexOf('en') === 0);
  }

  function storageKey() {
    return KEY_PREFIX + (document.querySelector('input[name="norm_version"]') ? 'en-us' : 'zh');
  }

  function getStore() {
    try {
      return window.localStorage || null;
    } catch (e) {
      return null;
    }
  }

  function questionLimit() {
    return (typeof questions !== 'undefined' && questions.length > 1) ? questions.length - 1 : 567;
  }

  function readRadio(group) {
    if (!group) return '';
    if (group.length === undefined) return group.checked ? group.value : '';
    for (var i = 0; i < group.length; i++) {
      if (group[i].checked) return group[i].value;
    }
    return '';
  }

  function setRadio(group, value) {
    if (!group) return;
    if (group.length === undefined) {
      group.checked = group.value === value;
      return;
    }
    for (var i = 0; i < group.length; i++) {
      group[i].checked = group[i].value === value;
    }
  }

  function currentLanguage() {
    var mode = document.body ? document.body.getAttribute('data-question-language') : null;
    return (mode === 'both' || mode === 'en' || mode === 'zh') ? mode : null;
  }

  function collectProgress() {
    var form = document.getElementById('select_all');
    if (!form) return null;
    var config = document.getElementById('config-form');
    var answers = {};
    var limit = questionLimit();
    for (var q = 1; q <= limit; q++) {
      var value = readRadio(form.elements['Q' + q]);
      if (value === 'T' || value === 'F') answers[String(q)] = value;
    }
    var genderValue = config ? readRadio(config.elements.gender) : '';
    var formValue = config ? readRadio(config.elements.testform) : '';
    var progress = {
      version: VERSION,
      savedAt: Date.now(),
      gender: genderValue === 'F' ? 'F' : 'M',
      longform: formValue ? formValue !== 'S' : (typeof longform === 'undefined' || !!longform),
      answers: answers
    };
    var language = currentLanguage();
    if (language) progress.language = language;
    return progress;
  }

  function saveProgress() {
    if (suppressEmptySave) return false;
    var store = getStore();
    var progress = collectProgress();
    if (!store || !progress) return false;
    try {
      if (Object.keys(progress.answers).length === 0) {
        store.removeItem(storageKey());
        return true;
      }
      store.setItem(storageKey(), JSON.stringify(progress));
      return true;
    } catch (e) {
      return false;
    }
  }

  function loadProgress() {
    var store = getStore();
    if (!store) return null;
    var raw;
    try {
      raw = store.getItem(storageKey());
    } catch (e) {
      return null;
    }
    if (!raw) return null;
    var data;
    try {
      data = JSON.parse(raw);
    } catch (e) {
      return null;
    }
    if (!data || typeof data !== 'object' || data.version !== VERSION) return null;
    var answers = {};
    var source = data.answers && typeof data.answers === 'object' ? data.answers : {};
    var limit = questionLimit();
    Object.keys(source).forEach(function (key) {
      if (!/^\d+$/.test(key)) return;
      var q = Number(key);
      var value = source[key];
      if (q >= 1 && q <= limit && (value === 'T' || value === 'F')) answers[String(q)] = value;
    });
    return {
      gender: (data.gender === 'F' || data.gender === 1) ? 'F' : 'M',
      longform: data.longform !== false,
      language: (data.language === 'both' || data.language === 'en' || data.language === 'zh') ? data.language : null,
      answers: answers,
      savedAt: typeof data.savedAt === 'number' ? data.savedAt : null
    };
  }

  function ensureStatusElement() {
    var existing = document.getElementById('progress-storage-status');
    if (existing) return existing;
    var config = document.getElementById('config-form');
    if (!config || !config.parentNode) return null;
    var en = isEnglishPage();
    var p = document.createElement('p');
    p.id = 'progress-storage-status';
    p.setAttribute('aria-live', 'polite');
    p.style.cssText = 'box-sizing:border-box;max-width:820px;margin:0 auto 1rem;padding:0 1rem;' +
      'color:#B0C4DE;font-size:0.95rem;line-height:1.5;text-align:center;';
    var text = document.createElement('span');
    text.id = 'progress-storage-status-text';
    text.textContent = en
      ? 'Your progress is saved automatically in this browser and survives page refreshes.'
      : '作答进度会自动保存在本机浏览器中，刷新页面不会丢失。';
    var button = document.createElement('button');
    button.id = 'clear-saved-progress';
    button.type = 'button';
    button.textContent = en ? 'Clear saved progress' : '清除已保存进度';
    button.style.cssText = 'margin-left:0.6rem;padding:0.15rem 0.5rem;border:1px solid #708090;' +
      'border-radius:4px;background:#2b3a42;color:#87CEEB;font:inherit;cursor:pointer;';
    button.addEventListener('click', clearProgress);
    p.appendChild(text);
    p.appendChild(button);
    config.parentNode.insertBefore(p, config.nextSibling);
    return p;
  }

  function setStatusText(message) {
    var text = document.getElementById('progress-storage-status-text');
    if (text) text.textContent = message;
  }

  function applyProgress(data) {
    var form = document.getElementById('select_all');
    var config = document.getElementById('config-form');
    if (!form) return 0;
    var g = data.gender === 'F' ? 1 : 0;
    if (config) {
      setRadio(config.elements.gender, data.gender);
      setRadio(config.elements.testform, data.longform ? 'L' : 'S');
    }
    if (typeof set_gender === 'function') set_gender(g);
    if (typeof use_long_form === 'function') use_long_form(data.longform);

    var limit = questionLimit();
    for (var q = 1; q <= limit; q++) {
      var value = data.answers[String(q)] || '';
      setRadio(form.elements['Q' + q], value);
    }
    if (data.language && document.getElementById('question-language') &&
        typeof set_question_language === 'function') {
      if (set_question_language(data.language)) {
        var selector = document.getElementById('question-language');
        selector.value = data.language;
        selector.dataset.prev = data.language;
      }
    }
    return Object.keys(data.answers).length;
  }

  function clearProgress() {
    var en = isEnglishPage();
    var promptText = en
      ? 'Clear saved progress and uncheck all answers on this page?'
      : '确定清除本机保存的作答进度，并取消当前页面上所有已选题目吗？';
    if (typeof window.confirm === 'function' && !window.confirm(promptText)) return false;

    var store = getStore();
    if (store) {
      try { store.removeItem(storageKey()); } catch (e) {}
    }
    suppressEmptySave = true;
    var form = document.getElementById('select_all');
    if (form) {
      var radios = form.querySelectorAll('input[type="radio"]');
      for (var i = 0; i < radios.length; i++) radios[i].checked = false;
    }
    if (typeof resetResults === 'function' && document.getElementById('score-results')) {
      resetResults();
    }
    setStatusText(en
      ? 'Cleared saved progress and the answers on this page.'
      : '已清除本机保存的作答进度和当前页面上的选项。');
    return true;
  }

  function initProgressStorage() {
    if (restored) return;
    restored = true;
    ensureStatusElement();
    var saved = loadProgress();
    if (saved) {
      var count = applyProgress(saved);
      if (count > 0) {
        setStatusText(isEnglishPage()
          ? 'Restored ' + count + ' saved ' + (count === 1 ? 'answer' : 'answers') +
            ' from this browser. Your progress keeps saving automatically.'
          : '已恢复本机自动保存的 ' + count + ' 题作答。继续作答会自动保存，刷新页面不会丢失。');
      }
    }

    document.addEventListener('change', function (event) {
      var target = event.target;
      if (!target) return;
      var name = target.name || '';
      if (target.id === 'question-language' || /^Q\d+$/.test(name) || name === 'gender' || name === 'testform') {
        suppressEmptySave = false;
        saveProgress();
      }
    });
    window.addEventListener('pagehide', function () {
      saveProgress();
    });
  }

  window.save_test_progress = saveProgress;
  window.clear_test_progress = clearProgress;
  window.mmpi_progress_storage_key = storageKey;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initProgressStorage);
  } else {
    initProgressStorage();
  }
})();
