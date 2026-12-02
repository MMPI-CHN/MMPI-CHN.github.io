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

function append_result_download(target, options) {
  // Keep the displayed scores and scoring settings together if the form changes later.
  const report = {
    ...options,
    profiles: options.profiles.map(function (chart) {
      return {
        labels: chart.data.labels.slice(),
        scores: chart.data.datasets[0].data.map(score => Number.isFinite(score) ? score : null)
      };
    })
  };
  const wrapper = document.createElement('div');
  wrapper.style.textAlign = 'center';
  wrapper.style.margin = '1.25rem auto';
  const button = document.createElement('button');
  button.id = 'download-result-image';
  button.className = 'my_button';
  button.type = 'button';
  button.textContent = report.english ? 'Download results (PNG)' : '下载结果图（PNG）';
  const status = document.createElement('span');
  status.setAttribute('aria-live', 'polite');
  status.style.display = 'block';
  status.style.color = '#B0C4DE';
  wrapper.append(button, status);
  target.appendChild(wrapper);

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
