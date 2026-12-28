function draw_result_profile(context, profile, x, y, width, height, min, max) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const chart = new Chart(canvas.getContext('2d'), {
    type: 'line',
    data: {
      labels: profile.labels,
      datasets: [{
        data: profile.scores,
        fill: false,
        spanGaps: false,
        borderColor: '#176e78',
        borderWidth: 2.5,
        pointBackgroundColor: '#176e78',
        pointRadius: 4,
        lineTension: 0
      }]
    },
    options: {
      responsive: false,
      devicePixelRatio: 2,
      events: [],
      animation: { duration: 0 },
      legend: { display: false },
      layout: { padding: { top: 10, right: 22, left: 4 } },
      scales: {
        xAxes: [{
          gridLines: { color: '#e8edf0' },
          ticks: { autoSkip: false, maxRotation: 0, fontColor: '#334f5b', fontSize: 17 }
        }],
        yAxes: [{
          gridLines: { color: '#d9e3e6' },
          ticks: { min, max, stepSize: 10, fontColor: '#334f5b', fontSize: 16 }
        }]
      }
    }
  });
  try {
    context.drawImage(canvas, x, y, width, height);
  } finally {
    chart.destroy();
  }
}

function draw_result_image(report, date) {
  const { profiles, rows, english, longForm, female, omitted } = report;
  const width = 1120;
  const margin = 52;
  const innerWidth = width - margin * 2;
  const profileHeight = 300;
  const rowHeight = 39;
  const rowCount = Math.ceil(rows.length / 2);
  const tableTop = 150 + profileHeight * profiles.length;
  const footerTop = tableTop + 68 + rowHeight * rowCount;
  const height = footerTop + 76;
  const canvas = document.createElement('canvas');
  canvas.width = width * 2;
  canvas.height = height * 2;
  const context = canvas.getContext('2d');
  context.scale(2, 2);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);

  function write(text, x, y, size, color, weight = 400, maxWidth = innerWidth) {
    context.font = `${weight} ${size}px system-ui, "Microsoft YaHei", "PingFang SC", sans-serif`;
    context.fillStyle = color;
    context.fillText(text, x, y, maxWidth);
  }

  function rule(x, y, length) {
    context.fillStyle = '#d9e3e6';
    context.fillRect(x, y, length, 1);
  }

  const heading = '#16313d';
  const secondary = '#425e6a';
  const form = english ? (longForm ? 'Full form · 567 items' : 'Short form · 370 items')
    : (longForm ? '长卷 · 567 题' : '短卷 · 370 题');
  const scoringSex = english ? (female ? 'Female scoring' : 'Male scoring')
    : (female ? '女性计分' : '男性计分');
  const norms = english ? 'U.S. norms' : '近似中国常模';
  const omissions = english ? `Unanswered: ${omitted}` : `未答 ${omitted} 题`;
  write(english ? 'MMPI-2 Questionnaire Results' : 'MMPI-2 测验结果', margin, 70, 40, heading, 650);
  write(`${norms}  /  ${form}  /  ${scoringSex}  /  ${omissions}`, margin, 106, 22, secondary);
  rule(margin, 128, innerWidth);

  const titles = english ? ['Validity and clinical profile', 'Content scale profile']
    : ['效度与临床量表剖析图', '内容量表剖析图'];
  const finiteScores = profiles.flatMap(profile => profile.scores.filter(Number.isFinite));
  const min = Math.floor(Math.min(30, ...finiteScores) / 10) * 10;
  const max = Math.ceil(Math.max(100, ...finiteScores) / 10) * 10;
  profiles.forEach(function (profile, index) {
    const top = 150 + profileHeight * index;
    write(`${titles[index]} · ${english ? 'T scores' : 'T 分'}`, margin, top + 23, 25, heading, 650);
    draw_result_profile(context, profile, margin, top + 40, innerWidth, 238, min, max);
  });

  write(english ? 'Basic scale T scores' : '基础量表 T 分', margin, tableTop + 20, 25, heading, 650);
  const columnWidth = (innerWidth - 40) / 2;
  rows.forEach(function ([label, score], index) {
    const x = margin + Math.floor(index / rowCount) * (columnWidth + 40);
    const y = tableTop + 43 + (index % rowCount) * rowHeight;
    rule(x, y, columnWidth);
    write(label, x + 3, y + 26, 21, heading, 400, columnWidth - 150);
    context.textAlign = 'right';
    write(Number.isFinite(score) ? String(score) : (english ? 'Unavailable' : '无可用分数'),
      x + columnWidth - 3, y + 26, 20, secondary, 650);
    context.textAlign = 'left';
  });

  rule(margin, footerTop, innerWidth);
  write(english ? 'For reference. Interpret in the context of response validity and personal circumstances.'
    : '结果仅供参考，请结合作答效度和个人情况解读。', margin, footerTop + 33, 19, secondary, 400, innerWidth - 125);
  context.textAlign = 'right';
  write(date, width - margin, footerTop + 33, 19, secondary);
  return canvas;
}

function finite_or_null(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function score_value_or_null(value) {
  const numeric = finite_or_null(value);
  if (numeric !== null) return numeric;
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function build_result_json(source, exportedAt) {
  const allowed = ['T', 'F', '?'];
  const answers = (source.answers || []).map(value => allowed.indexOf(value) >= 0 ? value : '?');
  const countOf = value => answers.filter(item => item === value).length;
  const tCount = countOf('T');
  const fCount = countOf('F');
  const omitted = countOf('?');
  return {
    schemaVersion: 1,
    instrument: 'MMPI-2',
    exportedAt: exportedAt || new Date().toISOString(),
    norms: source.english ? 'us' : 'cn-approx',
    language: source.english ? 'en' : 'zh',
    longForm: !!source.longForm,
    formItemCount: answers.length,
    scoringSex: source.female ? 'F' : 'M',
    answered: tCount + fCount,
    omitted: omitted,
    responseSummary: { T: tCount, F: fCount, unanswered: omitted },
    answerString: (source.female ? '1' : '0') + answers.map(value => ',' + value).join(''),
    answers: answers,
    basicScales: (source.basicScales || []).map(item => ({
      scale: item.scale,
      label: item.label,
      tScore: finite_or_null(item.tScore),
      usTScore: finite_or_null(item.usTScore),
      interpretation: typeof item.interpretation === 'string' ? item.interpretation : null
    })),
    profiles: (source.profiles || []).map(profile => ({
      labels: profile.labels.slice(),
      scores: profile.scores.map(finite_or_null)
    })),
    technicalScales: (source.technicalScales || []).map(item => ({
      scale: item.scale,
      name: item.name,
      rawScore: finite_or_null(item.rawScore),
      kScore: finite_or_null(item.kScore),
      usTScore: score_value_or_null(item.usTScore),
      percentAnswered: finite_or_null(item.percentAnswered),
      note: item.note || null
    })),
    criticalItems: (source.criticalItems || []).map(item => ({
      scale: item.scale,
      name: item.name,
      question: finite_or_null(item.question),
      answer: item.answer,
      questionText: typeof item.questionText === 'string' ? item.questionText : null
    }))
  };
}

function download_blob_file(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

function append_result_download(target, options) {
  // Keep the displayed scores and scoring settings together if the form changes later.
  const report = {
    english: !!options.english,
    longForm: !!options.longForm,
    female: !!options.female,
    omitted: options.omitted,
    rows: options.rows.map(row => row.slice()),
    profiles: options.profiles.map(function (chart) {
      return {
        labels: chart.data.labels.slice(),
        scores: chart.data.datasets[0].data.map(score => Number.isFinite(score) ? score : null)
      };
    })
  };
  const jsonSource = {
    english: report.english,
    longForm: report.longForm,
    female: report.female,
    answers: (options.answers || []).slice(),
    basicScales: (options.basicScales || options.rows.map(row => ({
      scale: row[0], label: row[0], tScore: row[1], usTScore: null, interpretation: null
    }))).map(item => ({
      scale: item.scale,
      label: item.label,
      tScore: item.tScore,
      usTScore: item.usTScore,
      interpretation: item.interpretation
    })),
    technicalScales: (options.technicalScales || []).map(item => Object.assign({}, item)),
    criticalItems: (options.criticalItems || []).map(item => Object.assign({}, item)),
    profiles: report.profiles.map(profile => ({
      labels: profile.labels.slice(),
      scores: profile.scores.slice()
    }))
  };
  const wrapper = document.createElement('div');
  wrapper.style.textAlign = 'center';
  wrapper.style.margin = '1.25rem auto';
  const button = document.createElement('button');
  button.id = 'download-result-image';
  button.className = 'my_button';
  button.type = 'button';
  button.textContent = report.english ? 'Download results (PNG)' : '下载结果图（PNG）';
  const jsonButton = document.createElement('button');
  jsonButton.id = 'download-result-json';
  jsonButton.className = 'my_button';
  jsonButton.type = 'button';
  jsonButton.textContent = report.english ? 'Export results (JSON)' : '导出结果（JSON）';
  const status = document.createElement('span');
  status.setAttribute('aria-live', 'polite');
  status.style.display = 'block';
  status.style.color = '#B0C4DE';
  wrapper.append(button, jsonButton, status);
  target.appendChild(wrapper);

  jsonButton.addEventListener('click', function () {
    status.textContent = '';
    try {
      const now = new Date();
      const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
        .map(part => String(part).padStart(2, '0')).join('-');
      const payload = build_result_json(jsonSource, now.toISOString());
      const blob = new Blob([JSON.stringify(payload, null, 2) + '\n'], {
        type: 'application/json;charset=utf-8'
      });
      download_blob_file(blob, `MMPI-2-${report.english ? 'en' : 'zh'}-${date}.json`);
      status.textContent = report.english ? 'JSON file exported.' : '已导出 JSON 结果文件。';
    } catch (error) {
      status.textContent = report.english ? 'Could not export JSON. Please try again.' : '未能导出 JSON，请重试。';
    }
  });

  button.addEventListener('click', async function () {
    button.disabled = true;
    status.textContent = '';
    try {
      const now = new Date();
      const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
        .map(part => String(part).padStart(2, '0')).join('-');
      const canvas = draw_result_image(report, date);
      const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!png) throw new Error('PNG export failed');
      const url = URL.createObjectURL(png);
      const link = document.createElement('a');
      link.href = url;
      link.download = `MMPI-2-${report.english ? 'en' : 'zh'}-${date}.png`;
      document.body.appendChild(link);
      try {
        link.click();
      } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    } catch (error) {
      status.textContent = report.english ? 'Could not save the image. Please try again.' : '未能保存图片，请重试。';
    } finally {
      button.disabled = false;
    }
  });
}
