/* Performa host: target bulanan, grafik GMV harian, agregat harian (PRD 7.10, 8). */
(function () {
  'use strict';
  var me = HL.ui.user;
  var monthEl = document.getElementById('p-month');
  var chart = null;

  function isValidMonth(m) {
    if (!/^\d{4}-\d{2}$/.test(m)) return false;
    var y = Number(m.slice(0, 4)), mm = Number(m.slice(5, 7));
    return y >= 2000 && mm >= 1 && mm <= 12;
  }
  function curMonth() { return isValidMonth(monthEl.value) ? monthEl.value : HL.month; }
  function mine(m) { return HL.sessions.filter(function (s) { return s.hostId === me.id && s.date.slice(0, 7) === m; }); }

  function progress(label, value, target, fmt) {
    if (target == null) {
      return '<h6 class="text-muted mb-1">' + label + '</h6><h4 class="mb-1">' + fmt(value) + '</h4><small class="text-muted">Target belum diatur oleh pengelola.</small>';
    }
    var pct = target > 0 ? Math.min(100, Math.round(value / target * 100)) : 0;
    return '<h6 class="text-muted mb-1">' + label + '</h6><h4 class="mb-2">' + fmt(value) + ' <small class="text-muted">/ ' + fmt(target) + '</small></h4>' +
      '<div class="progress mb-1" style="height:8px"><div class="progress-bar" style="width:' + pct + '%"></div></div><small class="text-muted">' + pct + '% tercapai</small>';
  }
  function card(label, value) {
    return '<div class="col-6 col-xl-3"><div class="card"><div class="card-body"><h6 class="text-muted mb-1">' + label + '</h6><h5 class="mb-0">' + value + '</h5></div></div></div>';
  }

  // Agregat harian: hanya tanggal yang punya sesi selesai milik host, urut tanggal turun
  function daily(list) {
    var byDate = {};
    list.forEach(function (s) { if (s.status === 'selesai') (byDate[s.date] = byDate[s.date] || []).push(s); });
    return Object.keys(byDate).sort().reverse().map(function (d) { return { date: d, agg: HL.aggregate(byDate[d]) }; });
  }

  function render() {
    var m = curMonth(), list = mine(m), tot = HL.aggregate(list), t = HL.targets[me.id + '|' + m];

    document.getElementById('t-gmv').innerHTML = progress('Target GMV', tot.gmv, t ? t.targetGmv : null, HL.fmtRp);
    document.getElementById('t-sessions').innerHTML = progress('Target sesi', tot.sessions, t ? t.targetSessions : null, HL.fmtNum);
    document.getElementById('p-totals').innerHTML =
      card('Sesi utama', HL.fmtNum(tot.sessions)) + card('Sesi backup', HL.fmtNum(tot.backupSessions)) +
      card('Jam kerja', HL.fmtDuration((tot.minutes + tot.backupMinutes) * 60000)) + card('Terverifikasi', tot.verified + ' / ' + tot.sessions) +
      card('Viewers', HL.fmtNum(tot.viewers)) + card('GMV', HL.fmtRp(tot.gmv)) +
      card('Komisi', HL.fmtRp(tot.commission)) + card('Closing', HL.fmtNum(tot.closings));

    var rows = daily(list);
    document.getElementById('p-rows').innerHTML = rows.map(function (r) {
      var a = r.agg;
      return '<tr><td>' + HL.fmtDate(r.date) + '</td><td class="text-right">' + a.sessions + '</td><td class="text-right">' + a.backupSessions + '</td>' +
        '<td class="text-right">' + HL.fmtDuration((a.minutes + a.backupMinutes) * 60000) + '</td><td class="text-right">' + HL.fmtNum(a.viewers) + '</td>' +
        '<td class="text-right">' + HL.fmtRp(a.gmv) + '</td><td class="text-right">' + HL.fmtRp(a.commission) + '</td><td class="text-right">' + HL.fmtNum(a.closings) + '</td></tr>';
    }).join('') || '<tr><td colspan="8" class="text-center text-muted py-4">Belum ada sesi selesai pada bulan ini.</td></tr>';

    // Grafik GMV harian (urut tanggal naik)
    var asc = rows.slice().reverse();
    var empty = document.getElementById('chart-empty');
    if (chart) { chart.destroy(); chart = null; }
    document.getElementById('gmv-chart').innerHTML = '';
    if (!asc.length) { empty.style.display = 'block'; return; }
    empty.style.display = 'none';
    chart = new ApexCharts(document.getElementById('gmv-chart'), {
      chart: { type: 'bar', height: 300, toolbar: { show: false } },
      series: [{ name: 'GMV', data: asc.map(function (r) { return r.agg.gmv; }) }],
      xaxis: { categories: asc.map(function (r) { return r.date.slice(8) + '/' + r.date.slice(5, 7); }) },
      yaxis: { labels: { formatter: function (v) { return HL.fmtRp(Math.round(v)); } } },
      dataLabels: { enabled: false },
      tooltip: { y: { formatter: function (v) { return HL.fmtRp(v); } } }
    });
    chart.render();
  }

  monthEl.value = HL.month;
  monthEl.addEventListener('change', function () {
    if (!isValidMonth(monthEl.value)) { monthEl.value = HL.month; HL.ui.toast('Bulan tidak valid.', 'warning'); }
    render();
  });
  render();
})();
