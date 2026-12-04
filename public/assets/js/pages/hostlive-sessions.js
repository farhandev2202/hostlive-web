/* Daftar sesi admin: filter, verifikasi massal, koreksi hasil (PRD 7.5b, 7.7, 8). */
(function () {
  'use strict';
  var esc = HL.ui.esc;
  var MAX_ROWS = 300;
  var editId = null;
  var selected = {};

  /* Parser angka sesuai PRD 7.5: buang '.', '_' dan spasi; hanya digit; 0..1e12 */
  function parseCount(v) {
    var s = String(v == null ? '' : v).replace(/[._\s]/g, '');
    if (!/^\d+$/.test(s)) return null;
    var n = Number(s);
    if (!isFinite(n) || n > 1e12) return null;
    return n;
  }

  function canVerify(s) { return s.status === 'selesai' && !s.coverOf; }
  function canEdit(s) { return s.status === 'selesai' && !s.coverOf; }

  function fill() {
    var hs = document.getElementById('f-host'), ss = document.getElementById('f-studio');
    HL.hosts.filter(function (h) { return h.role === 'host'; }).forEach(function (h) {
      hs.insertAdjacentHTML('beforeend', '<option value="' + h.id + '">' + esc(h.name) + '</option>');
    });
    HL.studios.forEach(function (st) {
      ss.insertAdjacentHTML('beforeend', '<option value="' + st.id + '">' + esc(st.name) + '</option>');
    });
  }

  function filtered() {
    var d = document.getElementById('f-date').value;
    var h = document.getElementById('f-host').value;
    var st = document.getElementById('f-studio').value;
    var status = document.getElementById('f-status').value;
    var ver = document.getElementById('f-verified').value;
    var list = HL.sessions.filter(function (s) {
      if (d && s.date !== d) return false;
      if (h && s.hostId !== h) return false;
      if (st && s.studioId !== st) return false;
      if (status && s.status !== status) return false;
      if (ver) { // sesi backup dikecualikan dari kedua nilai
        if (s.coverOf) return false;
        if (ver === 'sudah' && !s.verified) return false;
        if (ver === 'belum' && s.verified) return false;
      }
      return true;
    }).sort(function (a, b) { return b.startedAt - a.startedAt; });
    return list;
  }

  function render() {
    var all = filtered();
    var list = all.slice(0, MAX_ROWS);
    document.getElementById('cap-note').style.display = all.length > MAX_ROWS ? 'block' : 'none';
    document.getElementById('result-count').textContent = 'Daftar Sesi (' + all.length + ')';

    document.getElementById('rows').innerHTML = list.map(function (s) {
      var dur = s.endedAt ? HL.fmtDuration(HL.effectiveMs(s)) : (s.status === 'berjalan' ? HL.fmtDuration(Date.now() - s.startedAt) : '-');
      var hasResult = s.status === 'selesai' && !s.coverOf;
      var verCell = s.coverOf ? '<span class="text-muted">-</span>' : (s.verified ? '<i class="feather icon-check-circle text-success"></i>' : '<i class="feather icon-circle text-muted"></i>');
      return '<tr' + (HL.isHanging(s) ? ' class="table-danger"' : '') + '>' +
        '<td>' + (canVerify(s) && !s.verified ? '<input type="checkbox" class="row-check" data-id="' + s.id + '"' + (selected[s.id] ? ' checked' : '') + '>' : '') + '</td>' +
        '<td><a href="dashboard-session.html?id=' + encodeURIComponent(s.id) + '">' + HL.fmtDate(s.date) + '</a></td>' +
        '<td>' + esc(s.hostName) + (s.coverOf ? ' <span class="badge badge-info">Backup</span><br><small class="text-muted">menggantikan ' + esc(s.coversHostName) + '</small>' : '') + '</td>' +
        '<td>' + esc(s.studioName) + '</td>' +
        '<td>' + HL.hhmm(s.slotStart) + '-' + HL.hhmm(s.slotEnd) + '</td>' +
        '<td>' + dur + '</td>' +
        '<td>' + HL.ui.badge(s.status) + (HL.isHanging(s) ? ' <span class="badge badge-danger">Menggantung</span>' : '') + '</td>' +
        '<td class="text-right">' + (hasResult ? HL.fmtNum(s.viewers) : '-') + '</td>' +
        '<td class="text-right">' + (hasResult ? HL.fmtRp(s.gmv) : '-') + '</td>' +
        '<td class="text-right">' + (hasResult ? HL.fmtNum(s.closings) : '-') + '</td>' +
        '<td>' + verCell + '</td>' +
        '<td class="text-right">' + (canEdit(s) ? '<button class="btn btn-sm btn-outline-primary btn-edit" data-id="' + s.id + '">Koreksi</button>' : '') + '</td>' +
        '</tr>';
    }).join('') || '<tr><td colspan="12" class="text-center text-muted py-4">Tidak ada sesi yang cocok dengan filter.</td></tr>';

    updateSelectedBtn();
  }

  function updateSelectedBtn() {
    var n = Object.keys(selected).length;
    var btn = document.getElementById('verify-selected');
    btn.disabled = n === 0;
    btn.textContent = n ? 'Verifikasi terpilih (' + n + ')' : 'Verifikasi terpilih';
  }

  // Filter
  ['f-date', 'f-host', 'f-studio', 'f-status', 'f-verified'].forEach(function (id) {
    document.getElementById(id).addEventListener('change', function () { selected = {}; document.getElementById('check-all').checked = false; render(); });
  });
  document.getElementById('f-reset').addEventListener('click', function () {
    ['f-date', 'f-host', 'f-studio', 'f-status', 'f-verified'].forEach(function (id) { document.getElementById(id).value = ''; });
    selected = {}; document.getElementById('check-all').checked = false; render();
  });

  // Pilih baris
  $(document).on('change', '.row-check', function () {
    var id = $(this).data('id');
    if (this.checked) selected[id] = true; else delete selected[id];
    updateSelectedBtn();
  });
  document.getElementById('check-all').addEventListener('change', function () {
    var on = this.checked;
    $('.row-check').each(function () {
      this.checked = on;
      var id = $(this).data('id');
      if (on) selected[id] = true; else delete selected[id];
    });
    updateSelectedBtn();
  });

  // Verifikasi massal (PRD 7.7), dibatasi ke sesi utama selesai
  document.getElementById('verify-selected').addEventListener('click', function () {
    var ids = Object.keys(selected);
    var targets = HL.sessions.filter(function (s) { return ids.indexOf(s.id) >= 0 && canVerify(s) && !s.verified; });
    if (!targets.length) { selected = {}; render(); return; }
    targets.forEach(function (s) { s.verified = true; });
    HL.audit.unshift({ id: Date.now(), at: Date.now(), actorName: HL.ui.user.name, action: 'session.verify', entityType: 'session',
      entityId: targets.length === 1 ? targets[0].id : 'bulk', summary: 'Verifikasi ' + targets.length + ' sesi' });
    selected = {};
    document.getElementById('check-all').checked = false;
    HL.ui.toast(targets.length + ' sesi diverifikasi.');
    render();
  });

  // Koreksi (PRD 7.5b)
  $(document).on('click', '.btn-edit', function () {
    editId = $(this).data('id');
    var s = HL.sessions.filter(function (x) { return x.id === editId; })[0];
    if (!s || !canEdit(s)) { HL.ui.toast('Hasil hanya bisa dikoreksi setelah sesi selesai.', 'warning'); return; }
    document.getElementById('edit-info').textContent = s.hostName + ' Â· ' + s.studioName + ' Â· ' + HL.fmtDate(s.date) + ' ' + HL.hhmm(s.slotStart);
    document.getElementById('e-viewers').value = s.viewers == null ? '' : s.viewers;
    document.getElementById('e-gmv').value = s.gmv == null ? '' : s.gmv;
    document.getElementById('e-commission').value = s.commission == null ? '' : s.commission;
    document.getElementById('e-closings').value = s.closings == null ? '' : s.closings;
    document.getElementById('e-note').value = s.note || '';
    document.getElementById('e-verified').checked = !!s.verified;
    document.getElementById('edit-err').style.display = 'none';
    $('#editModal').modal('show');
  });

  document.getElementById('edit-save').addEventListener('click', function () {
    var s = HL.sessions.filter(function (x) { return x.id === editId; })[0];
    var err = document.getElementById('edit-err');
    if (!s || !canEdit(s)) { err.textContent = 'Hasil hanya bisa dikoreksi setelah sesi selesai.'; err.style.display = 'block'; return; }
    var v = parseCount(document.getElementById('e-viewers').value);
    var g = parseCount(document.getElementById('e-gmv').value);
    var c = parseCount(document.getElementById('e-commission').value);
    var cl = parseCount(document.getElementById('e-closings').value);
    if (v === null || g === null || c === null || cl === null) {
      err.textContent = 'Isi semua angka dengan benar - bilangan bulat non-negatif.'; err.style.display = 'block'; return;
    }
    var note = document.getElementById('e-note').value.trim().slice(0, 500);
    var verified = document.getElementById('e-verified').checked;
    var before = { viewers: s.viewers, gmv: s.gmv, commission: s.commission, closings: s.closings, verified: s.verified, note: s.note };
    s.viewers = v; s.gmv = g; s.commission = c; s.closings = cl; s.note = note; s.verified = verified;
    HL.audit.unshift({ id: Date.now(), at: Date.now(), actorName: HL.ui.user.name, action: 'session.adminUpdate', entityType: 'session', entityId: s.id,
      summary: 'Koreksi hasil sesi ' + s.hostName + ' (' + HL.fmtDate(s.date) + ')', before: before,
      after: { viewers: v, gmv: g, commission: c, closings: cl, verified: verified, note: note } });
    $('#editModal').modal('hide');
    HL.ui.toast('Hasil sesi dikoreksi.');
    render();
  });

  fill();
  render();
})();
