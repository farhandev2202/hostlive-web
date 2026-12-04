/* Area host: mulai sesi, backup, stop, isi hasil (PRD 7.2 - 7.5). Validasi mengikuti urutan PRD. */
(function () {
  'use strict';
  var esc = HL.ui.esc;
  var me = HL.ui.user;
  var finishId = null;

  function self() { return HL.hostBy(me.id); }
  function isOpen(s) { return s.status === 'berjalan' || s.status === 'menunggu_hasil'; }
  function mySession() { return HL.sessions.filter(function (s) { return s.hostId === me.id && isOpen(s); })[0]; }
  function coverRunning(id) { return HL.sessions.filter(function (s) { return s.coverOf === id && s.status === 'berjalan'; })[0]; }
  function showErr(msg) { var e = document.getElementById('host-err'); e.textContent = msg; e.style.display = 'block'; window.scrollTo(0, 0); }
  function clearErr() { document.getElementById('host-err').style.display = 'none'; }

  function parseCount(v) {
    var s = String(v == null ? '' : v).replace(/[._\s]/g, '');
    if (!/^\d+$/.test(s)) return null;
    var n = Number(s);
    if (!isFinite(n) || n > 1e12) return null;
    return n;
  }

  /* ---- Validasi (urutan PRD 7.2) ---- */
  function validateStart(studioId, slotStart) {
    var h = self(), st = HL.studioBy(studioId), today = HL.jakartaDate();
    if (!h || !h.active || h.archived) return 'Akun host sedang dinonaktifkan. Hubungi pengelola.';
    if (!st || !st.active) return 'Studio tidak valid.';
    if (st.allowedHostIds !== null && st.allowedHostIds.indexOf(me.id) < 0) return 'Anda tidak ditugaskan di studio ini.';
    if (HL.slotsFor(st, today).indexOf(slotStart) < 0 || !HL.slotStartable(slotStart)) return 'Jam tidak tersedia. Slot bisa dimulai 10 menit sebelum jam mulai sampai slot berakhir.';
    if (mySession()) return 'Masih ada sesi yang belum selesai. Selesaikan dan isi hasilnya dulu.';
    var busyMsg = 'Studio ini sudah dipakai host lain pada slot tersebut.';
    var busy = HL.sessions.some(function (s) {
      return s.studioId === studioId && s.date === today && s.status === 'berjalan' && !(s.coverOf === null && coverRunning(s.id));
    });
    if (busy) return busyMsg;
    var slotUsed = HL.sessions.some(function (s) { return !s.coverOf && s.studioId === studioId && s.date === today && s.slotStart === slotStart; });
    if (slotUsed) return busyMsg;
    return null;
  }
  function validateCover(targetId) {
    var h = self();
    if (!h || !h.active || h.archived) return 'Akun host sedang dinonaktifkan. Hubungi pengelola.';
    var t = HL.sessions.filter(function (s) { return s.id === targetId; })[0];
    if (!t || t.status !== 'berjalan' || t.coverOf) return 'Sesi yang mau dibackup sudah tidak live. Muat ulang halaman.';
    if (t.hostId === me.id) return 'Tidak bisa membackup sesi sendiri.';
    if (mySession()) return 'Masih ada sesi yang belum selesai. Selesaikan dan isi hasilnya dulu.';
    if (coverRunning(t.id)) return 'Sesi ini sudah sedang dibackup host lain.';
    return null;
  }
  function validateStop(s) {
    if (!s || s.hostId !== me.id || s.status !== 'berjalan') return 'Sesi tidak ditemukan atau sudah berhenti.';
    if (!s.coverOf && coverRunning(s.id)) return 'Sesi ini sedang dibackup. Minta host backup menyelesaikan sesinya dulu.';
    return null;
  }

  /* ---- Render ---- */
  function renderMine() {
    var s = mySession(), box = document.getElementById('my-session');
    if (!s) { box.innerHTML = ''; return; }
    var cover = s.coverOf ? '<span class="badge badge-info ml-1">Backup</span> <small class="text-muted">menggantikan ' + esc(s.coversHostName) + '</small>' : '';
    var body;
    if (s.status === 'berjalan') {
      var covered = !s.coverOf && coverRunning(s.id);
      body = '<h2 class="mb-1" id="timer">' + HL.fmtDuration(Date.now() - s.startedAt) + '</h2><p class="text-muted">Mulai ' + HL.fmtTime(s.startedAt) + ' WIB</p>' +
        (covered ? '<div class="alert alert-info">Sesi Anda sedang dibackup. Tunggu host backup menyelesaikan sesinya sebelum Anda bisa berhenti.</div>' : '') +
        '<button class="btn btn-danger" id="btn-stop"' + (covered ? ' disabled' : '') + '>Berhenti live</button>';
    } else {
      body = '<p class="mb-3">Sesi berhenti ' + HL.fmtTime(s.endedAt) + ' WIB. Isi hasil live untuk menyelesaikan sesi.</p><button class="btn btn-primary" id="btn-finish" data-id="' + s.id + '">Isi hasil</button>';
    }
    box.innerHTML = '<div class="card border-' + (s.status === 'berjalan' ? 'success' : 'warning') + '"><div class="card-header d-flex justify-content-between align-items-center"><h5>Sesi Saya ' + HL.ui.badge(s.status) + cover + '</h5>' +
      '<small class="text-muted">' + esc(s.studioName) + ' &middot; ' + HL.hhmm(s.slotStart) + '-' + HL.hhmm(s.slotEnd) + '</small></div><div class="card-body">' + body + '</div></div>';
  }

  function renderStart() {
    var open = !!mySession(), today = HL.jakartaDate();
    document.getElementById('start-card').style.display = open ? 'none' : '';
    var sel = document.getElementById('s-studio'), keep = sel.value;
    sel.innerHTML = HL.studios.filter(function (st) { return st.active; }).sort(function (a, b) { return a.order - b.order; }).map(function (st) {
      var denied = st.allowedHostIds !== null && st.allowedHostIds.indexOf(me.id) < 0;
      return '<option value="' + st.id + '"' + (denied ? ' disabled' : '') + '>' + esc(st.name) + (denied ? ' (tidak ditugaskan)' : '') + '</option>';
    }).join('');
    if (keep && sel.querySelector('option[value="' + keep + '"]')) sel.value = keep;
    else { var first = sel.querySelector('option:not([disabled])'); if (first) sel.value = first.value; }

    var st = HL.studioBy(sel.value), grid = document.getElementById('slot-grid');
    if (!st) { grid.innerHTML = '<p class="text-muted">Tidak ada studio yang tersedia.</p>'; return; }
    var slots = HL.slotsFor(st, today);
    grid.innerHTML = slots.map(function (m) {
      var used = HL.sessions.some(function (s) { return !s.coverOf && s.studioId === st.id && s.date === today && s.slotStart === m; });
      var ok = HL.slotStartable(m) && !used;
      return '<button class="btn btn-' + (ok ? 'outline-primary' : 'light') + ' btn-slot m-1" data-slot="' + m + '"' + (ok ? '' : ' disabled') + '>' + HL.hhmm(m) + '-' + HL.hhmm(m + 60) + (used ? '<br><small>terpakai</small>' : '') + '</button>';
    }).join('') || '<p class="text-muted mb-0">Tidak ada slot tersisa hari ini.</p>';
  }

  function renderCover() {
    var open = !!mySession();
    var list = HL.sessions.filter(function (s) { return s.status === 'berjalan' && !s.coverOf && s.hostId !== me.id && !coverRunning(s.id); });
    document.getElementById('cover-rows').innerHTML = list.map(function (s) {
      return '<tr><td>' + esc(s.hostName) + '</td><td>' + esc(s.studioName) + '</td><td>' + HL.hhmm(s.slotStart) + '-' + HL.hhmm(s.slotEnd) + '</td><td>' + HL.fmtDuration(Date.now() - s.startedAt) + '</td>' +
        '<td class="text-right"><button class="btn btn-sm btn-outline-info btn-cover" data-id="' + s.id + '"' + (open ? ' disabled' : '') + '>Backup</button></td></tr>';
    }).join('') || '<tr><td colspan="5" class="text-center text-muted py-4">Tidak ada sesi yang bisa dibackup.</td></tr>';
  }

  function render() { renderMine(); renderStart(); renderCover(); }

  /* ---- Aksi ---- */
  $(document).on('click', '.btn-slot', function () {
    clearErr();
    var studioId = document.getElementById('s-studio').value, slot = Number($(this).data('slot'));
    var err = validateStart(studioId, slot);
    if (err) { showErr(err); render(); return; }
    var h = self(), st = HL.studioBy(studioId), now = Date.now();
    HL.sessions.push({ id: 'sess_' + now + '_' + Math.random().toString(36).slice(2, 8), hostId: h.id, hostName: h.name, hostInitials: h.initials,
      studioId: st.id, studioName: st.name, date: HL.jakartaDate(), slotStart: slot, slotEnd: slot + 60, startedAt: now, endedAt: null, status: 'berjalan',
      viewers: null, gmv: null, commission: null, closings: null, verified: false, coverOf: null, coversHostName: null, note: '' });
    HL.ui.toast('Sesi dimulai.');
    render();
  });

  $(document).on('click', '.btn-cover', function () {
    clearErr();
    var id = $(this).data('id'), err = validateCover(id);
    if (err) { showErr(err); render(); return; }
    var t = HL.sessions.filter(function (s) { return s.id === id; })[0], h = self(), now = Date.now();
    HL.sessions.push({ id: 'cov_' + now + '_' + Math.random().toString(36).slice(2, 8), hostId: h.id, hostName: h.name, hostInitials: h.initials,
      studioId: t.studioId, studioName: t.studioName, date: t.date, slotStart: t.slotStart, slotEnd: t.slotEnd, startedAt: now, endedAt: null, status: 'berjalan',
      viewers: null, gmv: null, commission: null, closings: null, verified: false, coverOf: t.id, coversHostName: t.hostName, note: '' });
    HL.ui.toast('Anda membackup ' + t.hostName + '.');
    render();
  });

  $(document).on('click', '#btn-stop', function () {
    clearErr();
    var s = mySession(), err = validateStop(s);
    if (err) { showErr(err); render(); return; }
    s.endedAt = Math.max(s.startedAt, Date.now());
    s.status = s.coverOf ? 'selesai' : 'menunggu_hasil'; // backup langsung selesai, hasil tetap NULL
    HL.ui.toast(s.coverOf ? 'Backup selesai.' : 'Sesi dihentikan. Silakan isi hasil.');
    render();
    if (!s.coverOf) openFinish(s.id);
  });

  function openFinish(id) {
    finishId = id;
    ['f-viewers', 'f-gmv', 'f-commission', 'f-closings'].forEach(function (x) { document.getElementById(x).value = ''; });
    document.getElementById('f-err').style.display = 'none';
    $('#finishModal').modal('show');
  }
  $(document).on('click', '#btn-finish', function () { openFinish($(this).data('id')); });

  document.getElementById('f-save').addEventListener('click', function () {
    var s = HL.sessions.filter(function (x) { return x.id === finishId; })[0], err = document.getElementById('f-err');
    if (!s || s.hostId !== me.id || s.status !== 'menunggu_hasil') { err.textContent = 'Sesi tidak bisa diisi hasilnya.'; err.style.display = 'block'; return; }
    var v = parseCount(document.getElementById('f-viewers').value), g = parseCount(document.getElementById('f-gmv').value);
    var c = parseCount(document.getElementById('f-commission').value), cl = parseCount(document.getElementById('f-closings').value);
    if (v === null || g === null || c === null || cl === null) { err.textContent = 'Isi semua angka dengan benar - bilangan bulat non-negatif.'; err.style.display = 'block'; return; }
    s.viewers = v; s.gmv = g; s.commission = c; s.closings = cl; s.status = 'selesai'; // verified tetap false
    $('#finishModal').modal('hide');
    HL.ui.toast('Hasil disimpan.');
    render();
  });

  document.getElementById('s-studio').addEventListener('change', renderStart);

  render();
  // Polling 10 detik (PRD 11) + timer berjalan
  setInterval(function () { if (document.visibilityState === 'visible') render(); }, 10000);
  setInterval(function () {
    var s = mySession(), t = document.getElementById('timer');
    if (s && s.status === 'berjalan' && t) t.textContent = HL.fmtDuration(Date.now() - s.startedAt);
  }, 1000);
})();
