/* Rekap bulanan admin: total, per host, target, leaderboard backup, CSV (PRD 7.10, 8). */
(function () {
  'use strict';
  var esc = HL.ui.esc;
  var monthEl = document.getElementById('r-month');
  var targetHostId = null;

  function isValidMonth(m) {
    if (!/^\d{4}-\d{2}$/.test(m)) return false;
    var y = Number(m.slice(0, 4)), mm = Number(m.slice(5, 7));
    return y >= 2000 && mm >= 1 && mm <= 12;
  }
  function parseCount(v, max) {
    var s = String(v == null ? '' : v).replace(/[._\s]/g, '');
    if (!/^\d+$/.test(s)) return null;
    var n = Number(s);
    if (!isFinite(n) || n > max) return null;
    return n;
  }
  function curMonth() { return isValidMonth(monthEl.value) ? monthEl.value : HL.month; }
  function monthSessions(m) { return HL.sessions.filter(function (s) { return s.date.slice(0, 7) === m; }); }

  function card(label, value) {
    return '<div class="col-6 col-xl-3"><div class="card"><div class="card-body"><h6 class="text-muted mb-1">' + label + '</h6><h4 class="mb-0">' + value + '</h4></div></div></div>';
  }

  function leaderboard(m) {
    var covering = {}, covered = {};
    monthSessions(m).forEach(function (s) {
      if (!s.coverOf || s.status !== 'selesai' || !s.endedAt) return;
      var mins = Math.round((s.endedAt - s.startedAt) / 60000);
      var a = covering[s.hostName] = covering[s.hostName] || { name: s.hostName, count: 0, minutes: 0 };
      a.count++; a.minutes += mins;
      var parent = HL.sessions.filter(function (p) { return p.id === s.coverOf; })[0];
      var cname = parent ? parent.hostName : s.coversHostName;
      if (cname) {
        var b = covered[cname] = covered[cname] || { name: cname, count: 0, minutes: 0 };
        b.count++; b.minutes += mins;
      }
    });
    function top(o) {
      return Object.keys(o).map(function (k) { return o[k]; })
        .sort(function (x, y) { return y.count - x.count || x.name.localeCompare(y.name); }).slice(0, 5);
    }
    return { covering: top(covering), covered: top(covered) };
  }
  function lbHtml(list) {
    if (!list.length) return '<p class="text-muted mb-0">Belum ada data backup bulan ini.</p>';
    return '<ol class="pl-3 mb-0">' + list.map(function (r) {
      return '<li class="py-1"><strong>' + esc(r.name) + '</strong> <span class="text-muted">&middot; ' + r.count + 'x &middot; ' + HL.fmtDuration(r.minutes * 60000) + '</span></li>';
    }).join('') + '</ol>';
  }

  function render() {
    var m = curMonth();
    var all = HL.aggregate(monthSessions(m));
    document.getElementById('totals').innerHTML =
      card('Sesi utama', HL.fmtNum(all.sessions)) + card('Sesi backup', HL.fmtNum(all.backupSessions)) +
      card('Total jam kerja', HL.fmtDuration((all.minutes + all.backupMinutes) * 60000)) + card('Terverifikasi', all.verified + ' / ' + all.sessions) +
      card('Viewers', HL.fmtNum(all.viewers)) + card('GMV', HL.fmtRp(all.gmv)) +
      card('Komisi', HL.fmtRp(all.commission)) + card('Closing', HL.fmtNum(all.closings));

    document.getElementById('rows').innerHTML = HL.perHost(m).map(function (r) {
      var a = r.agg, h = r.host, t = HL.targets[h.id + '|' + m];
      var pct = t && t.targetGmv > 0 ? Math.min(100, Math.round(a.gmv / t.targetGmv * 100)) : null;
      var tcell = t
        ? '<div class="progress mb-1" style="height:6px"><div class="progress-bar" style="width:' + (pct || 0) + '%"></div></div><small class="text-muted">' + HL.fmtRp(a.gmv) + ' / ' + HL.fmtRp(t.targetGmv) + (pct !== null ? ' (' + pct + '%)' : '') + '<br>Sesi ' + a.sessions + ' / ' + t.targetSessions + '</small>'
        : '<small class="text-muted">Belum diatur</small>';
      return '<tr' + (h.active ? '' : ' class="text-muted"') + '><td><strong>' + esc(h.name) + '</strong>' + (h.active ? '' : ' <span class="badge badge-secondary">Nonaktif</span>') + '</td>' +
        '<td class="text-right">' + a.sessions + '</td><td class="text-right">' + a.backupSessions + '</td>' +
        '<td class="text-right">' + HL.fmtDuration(a.minutes * 60000) + '</td><td class="text-right">' + HL.fmtDuration(a.backupMinutes * 60000) + '</td>' +
        '<td class="text-right">' + HL.fmtNum(a.viewers) + '</td><td class="text-right">' + HL.fmtRp(a.gmv) + '</td><td class="text-right">' + HL.fmtRp(a.commission) + '</td>' +
        '<td class="text-right">' + HL.fmtNum(a.closings) + '</td><td class="text-right">' + a.verified + '/' + a.sessions + '</td>' +
        '<td>' + tcell + '</td><td class="text-right"><button class="btn btn-sm btn-outline-primary btn-target" data-id="' + h.id + '">Target</button></td></tr>';
    }).join('') || '<tr><td colspan="12" class="text-center text-muted py-4">Belum ada host.</td></tr>';

    var lb = leaderboard(m);
    document.getElementById('lb-covering').innerHTML = lbHtml(lb.covering);
    document.getElementById('lb-covered').innerHTML = lbHtml(lb.covered);
  }

  monthEl.value = HL.month;
  monthEl.addEventListener('change', function () {
    if (!isValidMonth(monthEl.value)) { monthEl.value = HL.month; HL.ui.toast('Bulan tidak valid.', 'warning'); }
    render();
  });

  // Ekspor CSV (BOM + CRLF sudah ditangani monthlyCsv)
  document.getElementById('btn-csv').addEventListener('click', function () {
    var m = curMonth();
    var blob = new Blob([HL.monthlyCsv(m)], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = 'rekap-hostlive-' + m + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  });

  // Atur target (PRD 7.10)
  $(document).on('click', '.btn-target', function () {
    var h = HL.hostBy($(this).data('id'));
    if (!h || h.role !== 'host') return;
    targetHostId = h.id;
    var m = curMonth(), t = HL.targets[h.id + '|' + m];
    document.getElementById('t-info').textContent = h.name + ' Â· ' + m;
    document.getElementById('t-gmv').value = t ? t.targetGmv : '';
    document.getElementById('t-sessions').value = t ? t.targetSessions : '';
    document.getElementById('t-err').style.display = 'none';
    $('#targetModal').modal('show');
  });

  document.getElementById('t-save').addEventListener('click', function () {
    var err = document.getElementById('t-err');
    var h = HL.hostBy(targetHostId), m = curMonth();
    if (!h || h.role !== 'host') { err.textContent = 'Host tidak ditemukan.'; err.style.display = 'block'; return; }
    var gmv = parseCount(document.getElementById('t-gmv').value, 1e11);
    var ses = parseCount(document.getElementById('t-sessions').value, 1000);
    if (gmv === null || ses === null) {
      err.textContent = 'Target GMV harus bilangan bulat 0-100.000.000.000 dan target sesi 0-1000.'; err.style.display = 'block'; return;
    }
    var key = h.id + '|' + m, before = HL.targets[key] ? { targetGmv: HL.targets[key].targetGmv, targetSessions: HL.targets[key].targetSessions } : null;
    HL.targets[key] = { targetGmv: gmv, targetSessions: ses };
    HL.audit.unshift({ id: Date.now(), at: Date.now(), actorName: HL.ui.user.name, action: 'target.set', entityType: 'target', entityId: h.id,
      summary: 'Target ' + h.name + ' ' + m, before: before, after: { targetGmv: gmv, targetSessions: ses } });
    $('#targetModal').modal('hide');
    HL.ui.toast('Target disimpan.');
    render();
  });

  render();
})();
