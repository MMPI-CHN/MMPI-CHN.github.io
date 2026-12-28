// This page uses the shared score() and U.S. lookup tables, with English output.
window.addEventListener('pageshow', function () {
  const config = document.getElementById('config-form');
  set_gender(radio_value(config.elements.gender) === 'F' ? 1 : 0);
  use_long_form(radio_value(config.elements.testform) !== 'S');
});

function start_to_creat_profile(tscores) {
  if (gender === 0) {
    creat_trait_profile_1_male(tscores);
  } else {
    creat_trait_profile_1_female(tscores);
  }
  document.getElementById('myChart2').hidden = !longform;
  if (longform) creat_trait_profile_2(tscores);

  const titles = ['Validity and Clinical Scales', 'Content Scales'];
  profileCharts.forEach(function (chart, index) {
    chart.options.title.text = titles[index];
    chart.options.title.fontSize = chart.width <= 320 ? 16 : 20;
    chart.options.onResize = function (resizedChart, size) {
      resizedChart.options.title.fontSize = size.width <= 320 ? 16 : 20;
    };
    chart.options.legend.labels.fontColor = '#F0F8FF';
    chart.data.datasets[0].label = 'U.S. T score';
    chart.update();
  });
}

const US_CLINICAL_REFERENCE_KEYS = new Set(['Hs', 'D', 'Hy', 'Pd', 'Pa', 'Pt', 'Sc', 'Ma']);
const US_TRAINING_URL = 'https://www.pearsonassessments.com/content/dam/school/global/clinical/us/assets/mmpi-2/';
const US_VALIDITY_SOURCE = US_TRAINING_URL + 'interpretation-of-mmpi-2-validity-scales.pdf';
const US_CLINICAL_SOURCE = US_TRAINING_URL + 'interpretation-of-mmpi-2-clinical-scales.pdf';

// University of Minnesota Press training slides, pp. 3–7. All eight slides use
// <45, 45–54, 55–64, 65–74, and >75. They leave the integer 75 unspecified.
const US_INTERPRETATIONS = {
  Hs: { page: 3, moderate: 'physical complaints and low energy', elevated: 'pain and stress-related physical symptoms', high: 'pronounced concerns about bodily symptoms' },
  D: { page: 4, moderate: 'dissatisfaction and reduced confidence', elevated: 'low mood, worries and physical complaints', high: 'more severe mood concerns' },
  Hy: { page: 4, moderate: 'physical complaints', elevated: 'persistent pain and other physical symptoms', high: 'pronounced stress-related bodily symptoms' },
  Pd: { page: 5, moderate: 'unconventional attitudes and interpersonal style', elevated: 'conflict with rules or family', high: 'more serious conflicts with rules' },
  Pa: { page: 6, moderate: 'sensitivity and wariness', elevated: 'feeling mistreated or distrusting others', high: 'strong concerns about being targeted' },
  Pt: { page: 6, moderate: 'worry and indecision', elevated: 'anxiety, guilt and sleep difficulties', high: 'intense distress and intrusive thoughts' },
  Sc: { page: 7, moderate: 'insecurity and limited social interest', elevated: 'unusual experiences and social detachment', high: 'difficulty organizing thoughts or perceptions' },
  Ma: { page: 7, moderate: 'energy and activity', elevated: 'overactivity and impulsive decisions', high: 'pronounced overactivity and rapid thoughts' },
};

function usClinicalBand(key, score) {
  const guide = US_INTERPRETATIONS[key];
  if (!guide || !Number.isFinite(score)) return null;
  if (score > 75) return { label: '>75', topics: guide.high, page: guide.page };
  if (score === 75) return { label: '75 (unassigned in the source)', page: guide.page };
  if (score >= 65) return { label: '65–74', topics: guide.elevated, page: guide.page };
  if (score >= 55) return { label: '55–64', topics: guide.moderate, page: guide.page };
  return { label: score >= 45 ? '45–54' : '<45', page: guide.page };
}

function usValidityNotices(scores, omitted, fullForm) {
  const notices = [];
  if (!Number.isFinite(omitted)) {
    notices.push(['The omission count is unavailable.', 4]);
  } else if (omitted > 0) {
    notices.push([`${omitted} unanswered item${omitted === 1 ? '' : 's'}. Omissions can affect scale scores.`, 4]);
  }
  if (!fullForm) {
    notices.push(['The short form cannot provide the full consistency and validity checks.', null]);
  } else {
    const unavailable = ['VRIN', 'TRIN', 'F', 'Fb', 'Fp'].filter(key => !Number.isFinite(scores[key]));
    if (unavailable.length) notices.push([`Scores unavailable for review: ${unavailable.join(', ')}.`, null]);
  }
  if (scores.VRIN > 80) notices.push(['VRIN is above 80. Review response inconsistency before drawing conclusions.', 4]);
  if (scores.TRIN > 80) notices.push(['TRIN is above 80 in the displayed direction. Review the tendency to give the same response repeatedly.', 5]);
  if (scores.Fb - scores.F > 20) notices.push(['Fb is more than 20 points above F. Review changes in responding across the questionnaire.', 6]);
  if (scores.Fp > 100 && scores.VRIN < 70 && scores.TRIN < 70) {
    notices.push(['The combination of high Fp and lower consistency scores calls for further review.', 7]);
  }
  return notices;
}

function usSourceLink(url, page) {
  const link = document.createElement('a');
  link.href = url + '#page=' + page;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = 'Training slides, p. ' + page;
  return link;
}

function renderUsValidity(result, technicalTables) {
  const rows = new Map(Array.from(technicalTables?.querySelector('tbody')?.rows || [], row => [row.cells[0].textContent, row.cells]));
  const scores = {};
  for (const key of ['VRIN', 'TRIN', 'F', 'Fb', 'Fp']) {
    const printed = rows.get(key)?.[4]?.textContent.trim() || '';
    if (/^\d+[TF]?$/.test(printed)) scores[key] = Number.parseInt(printed, 10);
  }
  const omitted = Number(rows.get('?')?.[2]?.textContent);
  const notices = usValidityNotices(scores, omitted, longform);
  const section = document.createElement('section');
  section.id = 'us-validity-review';
  section.className = 'us-reading-notes';
  const heading = document.createElement('h3');
  heading.textContent = 'Review response quality first';
  section.appendChild(heading);
  const summary = document.createElement('p');
  summary.textContent = notices.length
    ? 'The notes below flag results that need review. The score tables and profiles remain available.'
    : 'These selected checks raised no warning. Review F, L and K in context before drawing conclusions from the profile.';
  section.appendChild(summary);
  section.appendChild(usSourceLink(US_TRAINING_URL + 'mmpi-2-interpretive-strategy.pdf', 1));
  if (notices.length) {
    const list = document.createElement('ul');
    for (const [text, page] of notices) {
      const item = document.createElement('li');
      item.textContent = text;
      if (page) item.append(' ', usSourceLink(US_VALIDITY_SOURCE, page));
      list.appendChild(item);
    }
    section.appendChild(list);
  }
  const scope = document.createElement('p');
  scope.textContent = 'The checks use this site’s scoring keys. Further review of validity includes infrequent answers, possible underreporting and the circumstances of testing. ';
  scope.append(usSourceLink(US_VALIDITY_SOURCE, 5), ' · ', usSourceLink(US_VALIDITY_SOURCE, 8));
  section.appendChild(scope);
  result.appendChild(section);
  return notices.length === 0;
}

function renderUsClinicalGuide(result, tscores, indices, ready) {
  const section = document.createElement('section');
  section.id = 'us-clinical-guide';
  section.className = 'us-reading-notes';
  const heading = document.createElement('h3');
  heading.textContent = 'Clinical scale reading guide';
  section.appendChild(heading);
  const intro = document.createElement('p');
  intro.textContent = ready
    ? 'The notes summarize topics discussed for each score band. Use them with the response quality and the full profile.'
    : 'Review the response-quality notes before reading clinical scale descriptions.';
  section.appendChild(intro);
  if (ready) {
    const list = document.createElement('ul');
    CN_KEYS.forEach(function (key, index) {
      if (!US_CLINICAL_REFERENCE_KEYS.has(key)) return;
      const score = tscores[indices[index]];
      const band = usClinicalBand(key, score);
      const item = document.createElement('li');
      if (!band) {
        item.textContent = `${key}. Score outside the lookup table.`;
      } else if (score === 75) {
        item.textContent = `${key} (T 75). The cited slide leaves this score unassigned.`;
      } else {
        item.textContent = `${key} (T ${score}). Band ${band.label}${band.topics ? ' discusses ' + band.topics : ''}.`;
      }
      if (band) item.append(' ', usSourceLink(US_CLINICAL_SOURCE, band.page));
      list.appendChild(item);
    });
    section.appendChild(list);
  }
  result.appendChild(section);
}

const US_TECHNICAL_TEXT = new Map([
  ['T Score (美国常模)', 'U.S. T Score'],
  ['K Score', 'K-Corrected Raw Score'],
  ['过高或过低', 'outside the table range'],
  ['不可计算', 'unavailable'],
  ['未完整作答', 'incomplete responses'],
  ['短卷不适用', 'full form only'],
  ['Psychathenia', 'Psychasthenia']
]);

function start_to_print_result(_resultArray, tscores, technicalTables) {
  const result = resultTarget();
  const heading = document.createElement('h2');
  heading.textContent = 'U.S. norms results';
  result.appendChild(heading);

  const method = document.createElement('p');
  method.textContent = 'This site uses lookup tables based on the 1989 U.S. MMPI-2 norms, with separate norms by sex and K correction for Hs, Pd, Pt, Sc, and Ma. Use the scores and reading guide for informational purposes only.';
  result.appendChild(method);

  if (!longform) {
    const shortNote = document.createElement('p');
    shortNote.textContent = 'You chose the 370-item short form. Content scales require items from the full 567-item form.';
    result.appendChild(shortNote);
  }

  const readyForGuide = renderUsValidity(result, technicalTables);
  const reference = document.createElement('p');
  reference.textContent = 'Red highlights scores of 65 or higher on eight clinical scales as a reference for review.';
  result.appendChild(reference);

  const table = document.createElement('table');
  table.id = 'us-basic-scores';
  const header = table.createTHead().insertRow();
  for (const label of ['Scale', 'U.S. T score']) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = label;
    header.appendChild(cell);
  }
  const rows = table.createTBody();
  const reportRows = [];
  const basicScales = [];
  const indices = damn_for_gender(gender);
  CN_KEYS.forEach(function (key, index) {
    const scaleIndex = indices[index];
    const t = tscores[scaleIndex];
    const name = scales[scaleIndex][0][2];
    const row = rows.insertRow();
    const scaleName = document.createElement('th');
    scaleName.scope = 'row';
    scaleName.textContent = key + ' — ' + (US_TECHNICAL_TEXT.get(name) || name);
    reportRows.push([scaleName.textContent, t]);
    basicScales.push({
      scale: key,
      label: scaleName.textContent,
      tScore: t === undefined ? null : t,
      usTScore: t === undefined ? null : t,
      interpretation: null
    });
    row.appendChild(scaleName);
    const cell = row.insertCell();
    cell.textContent = t === undefined ? 'outside the table range' : t;
    if (US_CLINICAL_REFERENCE_KEYS.has(key) && t >= 65) cell.classList.add('elevated');
  });
  if (typeof append_result_download === 'function') {
    append_result_download(result, {
      profiles: profileCharts,
      rows: reportRows,
      english: true,
      longForm: longform,
      female: gender === 1,
      omitted: ans.filter(answer => answer === '?').length,
      answers: ans.slice(1),
      basicScales: basicScales,
      technicalScales: lastScoreDetails ? lastScoreDetails.scales : [],
      criticalItems: lastScoreDetails ? lastScoreDetails.criticalItems : []
    });
  }
  result.appendChild(table);
  renderUsClinicalGuide(result, tscores, indices, readyForGuide);

  if (technicalTables) {
    technicalTables.querySelectorAll('td').forEach(function (cell) {
      if (US_TECHNICAL_TEXT.has(cell.textContent)) cell.textContent = US_TECHNICAL_TEXT.get(cell.textContent);
    });
    result.appendChild(technicalTables);
  }

  const saved = document.createElement('p');
  saved.textContent = 'Copy the line below to score these answers again using “Paste saved answers” at the top of either version.';
  const raw = document.createElement('code');
  raw.id = 'us-raw-answers';
  raw.textContent = gender.toString() + ans;
  saved.appendChild(raw);
  result.appendChild(saved);
}

function score_rb(form) {
  ans = [undefined];
  const limit = longform ? questions.length - 1 : short_form_question_count();
  for (let i = 1; i <= limit; i++) {
    ans.push(radio_value(form.elements['Q' + i]) || '?');
  }
  score();
}
