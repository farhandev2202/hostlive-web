/* Dashboard admin: pantau sesi live, status studio, sesi menggantung, tutup paksa, verifikasi. */
(function () {
  'use strict';
  var esc = HL.ui.esc;
  var resolveId = null;

  function runningCoverOf(id) {
    return HL.sessions.filter(function (s) { return s.coverOf === id && s.status === 'berjalan'; })[0];
  }
  // Sesi utama yang sedang dibackup disembunyikan (PRD 7.3)
  function liveSessions() {
    return HL.sessions.filter(function (s) {
      return s.status === 'berjalan' && !(s.coverOf === null && runningCoverOf(s.id));
    });
  }
  function hangingSessions() { return HL.sessions.filter(HL.isHanging); }
  function toVerify() {
    return HL.sessions.filter(function (s) { return s.status === 'selesai' && !s.coverOf && !s.verified; });
  }

  function card(label, value, icon, cls) {
    return '<div class="col-md-6 col-xl-3"><div class="card"><div class="card-body"><div class="row align-items-center">' +
      '<div class="col"><h6 class="text-muted mb-1">' + label + '</h6><h3 class="mb-0">' + value + '</h3></div>' +
      '<div class="col-auto"><i class="feather icon-' + icon + ' f-30 ' + cls + '"></i></div></div></div></div></div>';
  }

  function render() {
    var live = liveSessions();
    var waiting = HL.sessions.filter(function (s) { return s.status === 'menunggu_hasil'; });
    var hang = hangingSessions();
    var unverified = toVerify();

    // Ringkasan
    document.getElementById('summary').innerHTML =
      card('Sesi live', live.length, 'radio', 'text-success') +
      card('Menunggu hasil', waiting.length, 'clock', 'text-warning') +
      card('Menggantung', hang.length, 'alert-triangle', 'text-danger') +
      '<div class="col-md-6 col-xl-3"><div class="card"><div class="card-body"><h6 class="text-muted mb-1">Belum diverifikasi</h6>' +
      '<div class="d-flex align-items-center justify-content-between"><h3 class="mb-0">' + unverified.length + '</h3>' +
      '<button class="btn btn-sm btn-primary" id="verify-all"' + (unverified.length ? '' : ' disabled') + '>Verifikasi semua</button></div></div></div></div>';

    // Alert sesi menggantung
    var alertHtml = '';
    if (hang.length) {
      alertHtml = '<div class="alert alert-danger"><strong>' + hang.length + ' sesi menggantung.</strong>' +
        '<ul class="list-unstyled mb-0 mt-2">' + hang.map(function (s) {
          var since = s.status === 'berjalan' ? s.startedAt : s.endedAt;
          return '<li class="d-flex align-items-center justify-content-between py-1"><span>' + esc(s.hostName) + ' &middot; ' + esc(s.studioName) +
            ' &middot; ' + (s.status === 'berjalan' ? 'berjalan' : 'menunggu hasil') + ' selama ' + HL.fmtDuration(Date.now() - since) + '</span>' +
            '<button class="btn btn-sm btn-danger btn-resolve" data-id="' + s.id + '">Tutup paksa</button></li>';
        }).join('') + '</ul></div>';
    }
    document.getElementById('hanging-alert').innerHTML = alertHtml;

    // Sesi live aktif
    var rows = live.map(function (s) {
      var isCover = !!s.coverOf;
      var hanging = HL.isHanging(s);
      return '<tr' + (hanging ? ' class="table-danger"' : '') + '><td>' + esc(s.hostName) +
        (isCover ? ' <span class="badge badge-info">Backup</span><br><small class="text-muted">menggantikan ' + esc(s.coversHostName) + '</small>' : '') + '</td>' +
        '<td>' + esc(s.studioName) + '</td><td>' + HL.hhmm(s.slotStart) + '-' + HL.hhmm(s.slotEnd) + '</td>' +
        '<td>' + HL.fmtTime(s.startedAt) + '</td><td>' + HL.fmtDuration(Date.now() - s.startedAt) + '</td>' +
        '<td>' + HL.ui.badge(s.status) + (hanging ? ' <span class="badge badge-danger">Menggantung</span>' : '') + '</td>' +
        '<td class="text-right"><button class="btn btn-sm btn-outline-danger btn-resolve" data-id="' + s.id + '">Tutup paksa</button></td></tr>';
    }).join('');
    document.getElementById('live-rows').innerHTML = rows ||
      '<tr><td colspan="7" class="text-center text-muted py-4">Tidak ada sesi yang sedang live.</td></tr>';

    // Status studio: sibuk bila ada sesi berjalan hari ini (sesi induk yang dibackup dihitung lewat sesi backup)
    document.getElementById('studio-status').innerHTML = HL.studios.slice().sort(function (a, b) { return a.order - b.order; }).map(function (st) {
      var busy = HL.sessions.filter(function (s) {
        return s.studioId === st.id && s.status === 'berjalan' && s.date === HL.today && !(s.coverOf === null && runningCoverOf(s.id));
      })[0];
      var badge = !st.active ? '<span class="badge badge-secondary">Nonaktif</span>'
        : busy ? '<span class="badge badge-danger">Sibuk</span>' : '<span class="badge badge-success">Kosong</span>';
      return '<div class="d-flex align-items-center justify-content-between mb-3"><div><h6 class="mb-0">' + esc(st.name) + '</h6>' +
        '<small class="text-muted">' + (busy ? esc(busy.hostName) + ' &middot; ' + HL.hhmm(busy.slotStart) : 'Jam ' + st.openHour + ':00-' + st.closeHour + ':00') + '</small></div>' + badge + '</div>';
    }).join('');
  }

  // Aksi tutup paksa (PRD 7.6)
  $(document).on('click', '.btn-resolve', function () {
    resolveId = $(this).data('id');
    var s = HL.sessions.filter(function (x) { return x.id === resolveId; })[0];
    if (!s) return;
    document.getElementById('resolve-info').innerHTML = 'Tutup paksa sesi <strong>' + esc(s.hostName) + '</strong> di <strong>' + esc(s.studioName) + '</strong> (' + HL.hhmm(s.slotStart) + ').';
    document.getElementById('resolve-note').value = '';
    $('#resolveModal').modal('show');
  });

  $('#resolve-confirm').on('click', function () {
    var s = HL.sessions.filter(function (x) { return x.id === resolveId; })[0];
    if (!s || s.status === 'selesai') { $('#resolveModal').modal('hide'); HL.ui.toast('Sesi sudah selesai.', 'warning'); render(); return; }
    var before = { status: s.status, viewers: s.viewers, gmv: s.gmv, commission: s.commission, closings: s.closings, verified: s.verified };
    s.endedAt = s.endedAt || Math.max(s.startedAt, Date.now());
    if (!s.coverOf) { // sesi utama: angka kosong menjadi 0; backup tetap NULL
      ['viewers', 'gmv', 'commission', 'closings'].forEach(function (k) { if (s[k] == null) s[k] = 0; });
    }
    var note = document.getElementById('resolve-note').value.trim().slice(0, 500);
    s.note = note || 'Ditutup paksa oleh pengelola karena sesi menggantung.';
    s.verified = false;
    s.status = 'selesai';
    HL.audit.unshift({ id: Date.now(), at: Date.now(), actorName: HL.ui.user.name, action: 'session.resolve', entityType: 'session', entityId: s.id,
      summary: 'Tutup paksa sesi ' + s.hostName + ' di ' + s.studioName, before: before, after: { status: 'selesai', verified: false } });
    $('#resolveModal').modal('hide');
    HL.ui.toast('Sesi ditutup paksa.');
    render();
  });

  // Verifikasi massal: hanya sesi utama berstatus selesai
  $(document).on('click', '#verify-all', function () {
    var list = toVerify();
    if (!list.length) return;
    list.forEach(function (s) { s.verified = true; });
    HL.audit.unshift({ id: Date.now(), at: Date.now(), actorName: HL.ui.user.name, action: 'session.verify', entityType: 'session',
      entityId: list.length === 1 ? list[0].id : 'bulk', summary: 'Verifikasi ' + list.length + ' sesi' });
    HL.ui.toast(list.length + ' sesi diverifikasi.');
    render();
  });

  render();
  setInterval(function () { if (document.visibilityState === 'visible') render(); }, 10000);
})();
