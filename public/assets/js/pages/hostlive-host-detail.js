/* Detail host admin: statistik bulanan, target, riwayat sesi (PRD 7.8, 7.10, 8). */
(function () {
  'use strict';
  var esc = HL.ui.esc;
  var id = new URLSearchParams(location.search).get('id');
  var monthEl = document.getElementById('dh-month');

  function isValidMonth(m) {
    if (!/^\d{4}-\d{2}$/.test(m)) return false;
    var y = Number(m.slice(0, 4)), mm = Number(m.slice(5, 7));
    return y >= 2000 && mm >= 1 && mm <= 12;
  }
  function curMonth() { return isValidMonth(monthEl.value) ? monthEl.value : HL.month; }

  var host = id ? HL.hostBy(id) : null;
  if (!host || host.role !== 'host') { document.getElementById('dh-missing').style.display = 'block'; return; }
  document.getElementById('dh-body').style.display = 'block';

  function progress(label, value, target, fmt) {
    if (target == null) {
      return '<h6 class="text-muted mb-1">' + label + '</h6><h4 class="mb-1">' + fmt(value) + '</h4><small class="text-muted">Target belum diatur. Atur di halaman Rekap Bulanan.</small>';
    }
    var pct = target > 0 ? Math.min(100, Math.round(value / target * 100)) : 0;
    return '<h6 class="text-muted mb-1">' + label + '</h6><h4 class="mb-2">' + fmt(value) + ' <small class="text-muted">/ ' + fmt(target) + '</small></h4>' +
      '<div class="progress mb-1" style="height:8px"><div class="progress-bar" style="width:' + pct + '%"></div></div><small class="text-muted">' + pct + '% tercapai</small>';
  }
  function card(label, value) {
    return '<div class="col-6 col-xl-3"><div class="card"><div class="card-body"><h6 class="text-muted mb-1">' + label + '</h6><h5 class="mb-0">' + value + '</h5></div></div></div>';
  }

  function render() {
    var m = curMonth();
    var status = host.archived ? 'Diarsipkan' : host.active ? 'Aktif' : 'Nonaktif';
    document.getElementById('dh-name').textContent = host.name;
    document.getElementById('dh-meta').textContent = '@' + (host.username || '-') + ' Â· ' + (host.email || 'tanpa email') + ' Â· ' + status;

    var list = HL.sessions.filter(function (s) { return s.hostId === host.id && s.date.slice(0, 7) === m; })
      .sort(function (a, b) { return b.startedAt - a.startedAt; });
    var tot = HL.aggregate(list), t = HL.targets[host.id + '|' + m];

    document.getElementById('dh-t-gmv').innerHTML = progress('Target GMV', tot.gmv, t ? t.targetGmv : null, HL.fmtRp);
    document.getElementById('dh-t-sessions').innerHTML = progress('Target sesi', tot.sessions, t ? t.targetSessions : null, HL.fmtNum);
    document.getElementById('dh-totals').innerHTML =
      card('Sesi utama', HL.fmtNum(tot.sessions)) + card('Sesi backup', HL.fmtNum(tot.backupSessions)) +
      card('Jam kerja', HL.fmtDuration((tot.minutes + tot.backupMinutes) * 60000)) + card('Terverifikasi', tot.verified + ' / ' + tot.sessions) +
      card('Viewers', HL.fmtNum(tot.viewers)) + card('GMV', HL.fmtRp(tot.gmv)) +
      card('Komisi', HL.fmtRp(tot.commission)) + card('Closing', HL.fmtNum(tot.closings));

    document.getElementById('dh-count').textContent = 'Riwayat Sesi (' + list.length + ')';
    document.getElementById('dh-rows').innerHTML = list.map(function (s) {
      var hasResult = s.status === 'selesai' && !s.coverOf;
      var dur = s.endedAt ? HL.fmtDuration(HL.effectiveMs(s)) : (s.status === 'berjalan' ? HL.fmtDuration(Date.now() - s.startedAt) : '-');
      var ver = s.coverOf ? '<span class="text-muted">-</span>' : (s.verified ? '<i class="feather icon-check-circle text-success"></i>' : '<i class="feather icon-circle text-muted"></i>');
      return '<tr><td>' + HL.fmtDate(s.date) + '</td><td>' + esc(s.studioName) + '</td><td>' + HL.hhmm(s.slotStart) + '-' + HL.hhmm(s.slotEnd) + '</td>' +
        '<td>' + (s.coverOf ? '<span class="badge badge-info">Backup</span> <small class="text-muted">' + esc(s.coversHostName) + '</small>' : 'Utama') + '</td>' +
        '<td>' + dur + '</td><td>' + HL.ui.badge(s.status) + '</td>' +
        '<td class="text-right">' + (hasResult ? HL.fmtNum(s.viewers) : '-') + '</td><td class="text-right">' + (hasResult ? HL.fmtRp(s.gmv) : '-') + '</td>' +
        '<td class="text-right">' + (hasResult ? HL.fmtNum(s.closings) : '-') + '</td><td>' + ver + '</td>' +
        '<td class="text-right"><a class="btn btn-sm btn-outline-secondary" href="dashboard-session.html?id=' + encodeURIComponent(s.id) + '">Detail</a></td></tr>';
    }).join('') || '<tr><td colspan="11" class="text-center text-muted py-4">Belum ada sesi pada bulan ini.</td></tr>';
  }

  monthEl.value = HL.month;
  monthEl.addEventListener('change', function () {
    if (!isValidMonth(monthEl.value)) { monthEl.value = HL.month; HL.ui.toast('Bulan tidak valid.', 'warning'); }
    render();
  });
  render();
})();
