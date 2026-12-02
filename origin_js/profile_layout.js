// Chart.js 2.9.4 stores the aspect ratio on each chart at creation.
(function () {
  if (typeof Chart === 'undefined' || !window.matchMedia) return;

  const narrow = window.matchMedia('(max-width: 600px)');
  function updateProfileLayout() {
    const ratio = narrow.matches ? 1.25 : 2;
    Chart.defaults.global.aspectRatio = ratio;
    for (const chart of profileCharts) {
      chart.aspectRatio = ratio;
      chart.resize();
    }
  }

  updateProfileLayout();
  if (narrow.addEventListener) {
    narrow.addEventListener('change', updateProfileLayout);
  } else {
    narrow.addListener(updateProfileLayout);
  }
})();
