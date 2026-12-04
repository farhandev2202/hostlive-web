/* Detail sesi admin: info, hasil, rantai backup, koreksi, riwayat audit (PRD 6, 7.5b). */
(function () {
  'use strict';
  var esc = HL.ui.esc;
  var id = new URLSearchParams(location.search).get('id');

  function parseCount(v) {
    var s = String(v == null ? '' : v).replace(/[._\s]/g, '');
    if (!/^\d+$/.test(s)) return null;
    var n = Number(s);
    if (!isFinite(n) || n > 1e12) return null;
    return n;
  }
  function find(x) { return HL.sessions.filter(function (s) { return s.id === x; })[0]; }
  function fmtAt(ms) { return ms ? HL.fmtDate(HL.jakartaDate(new Date(ms + 7 * 3600 * 1000))) + ' ' + HL.fmtTime(ms) : '-'; }
  function row(k, v) { return '<dt class="col-5 text-muted font-weight-normal">' + k + '</dt><dd class="col-7">' + v + '</dd>'; }
  function canEdit(s) { return s.status === 'selesai' && !s.coverOf; }

  var s = id ? find(id) : null;
  if (!s) { document.getElementById('ds-missing').style.display = 'block'; return; }
  document.getElementById('ds-body').style.display = 'block';

  function render() {
    s = find(id);
    var hanging = HL.isHanging(s);
    document.getElementById('ds-badges').innerHTML = HL.ui.badge(s.status) +
      (s.coverOf ? ' <span class="badge badge-info">Backup</span>' : '') +
      (hanging ? ' <span class="badge badge-danger">Menggantung</span>' : '') +
      (!s.coverOf && s.status === 'selesai' ? (s.verified ? ' <span class="badge badge-success">Terverifikasi</span>' : ' <span class="badge badge-light">Belum diverifikasi</span>') : '');

    var dur = s.endedAt ? HL.fmtDuration(HL.effectiveMs(s)) : (s.status === 'berjalan' ? HL.fmtDuration(Date.now() - s.startedAt) + ' (berjalan)' : '-');
    document.getElementById('ds-info').innerHTML =
      row('Host', esc(s.hostName)) + row('Studio', esc(s.studioName)) + row('Tanggal', HL.fmtDate(s.date)) +
      row('Slot', HL.hhmm(s.slotStart) + '-' + HL.hhmm(s.slotEnd)) + row('Mulai', fmtAt(s.startedAt)) + row('Berhenti', fmtAt(s.endedAt)) +
      row('Durasi efektif', dur) + row('Jenis', s.coverOf ? 'Backup menggantikan ' + esc(s.coversHostName) : 'Sesi utama') + row('Catatan', s.note ? esc(s.note) : '<span class="text-muted">-</span>');

    var hasResult = s.status === 'selesai' && !s.coverOf;
    document.getElementById('ds-result').innerHTML = s.coverOf
      ? '<dd class="col-12 text-muted mb-0">Sesi backup tidak memiliki hasil sendiri.</dd>'
      : hasResult
        ? row('Viewers', HL.fmtNum(s.viewers)) + row('GMV', HL.fmtRp(s.gmv)) + row('Komisi', HL.fmtRp(s.commission)) + row('Closing', HL.fmtNum(s.closings))
        : '<dd class="col-12 text-muted mb-0">Hasil belum diisi.</dd>';
    document.getElementById('ds-edit').style.display = canEdit(s) ? '' : 'none';

    // Rantai backup: sesi induk + semua backup-nya, urut waktu mulai
    var rootId = s.coverOf || s.id, root = find(rootId);
    var chain = [root].concat(HL.sessions.filter(function (x) { return x.coverOf === rootId; })).filter(Boolean)
      .sort(function (a, b) { return a.startedAt - b.startedAt; });
    document.getElementById('ds-chain').innerHTML = chain.map(function (c) {
      var cur = c.id === s.id;
      return '<tr' + (cur ? ' class="table-active"' : '') + '><td>' + (c.coverOf ? 'Backup' : 'Utama') + '</td>' +
        '<td>' + (cur ? esc(c.hostName) : '<a href="dashboard-session.html?id=' + encodeURIComponent(c.id) + '">' + esc(c.hostName) + '</a>') + '</td>' +
        '<td>' + fmtAt(c.startedAt) + '</td><td>' + fmtAt(c.endedAt) + '</td>' +
        '<td>' + (c.endedAt ? HL.fmtDuration(c.endedAt - c.startedAt) : '-') + '</td><td>' + HL.ui.badge(c.status) + '</td></tr>';
    }).join('');

    var logs = HL.audit.filter(function (a) { return a.entityType === 'session' && a.entityId === s.id; }).sort(function (x, y) { return y.at - x.at; });
    document.getElementById('ds-audit').innerHTML = logs.length
      ? '<ul class="list-unstyled mb-0">' + logs.map(function (a) {
          return '<li class="py-1"><small class="text-muted">' + fmtAt(a.at) + ' &middot; ' + esc(a.actorName) + '</small><br>' + esc((a.summary || '').slice(0, 300)) + '</li>';
        }).join('') + '</ul>'
      : '<p class="text-muted mb-0">Belum ada perubahan tercatat untuk sesi ini.</p>';
  }

  // Koreksi (PRD 7.5b)
  document.getElementById('ds-edit').addEventListener('click', function () {
    if (!canEdit(s)) { HL.ui.toast('Hasil hanya bisa dikoreksi setelah sesi selesai.', 'warning'); return; }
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
    var err = document.getElementById('edit-err');
    if (!canEdit(s)) { err.textContent = 'Hasil hanya bisa dikoreksi setelah sesi selesai.'; err.style.display = 'block'; return; }
    var v = parseCount(document.getElementById('e-viewers').value), g = parseCount(document.getElementById('e-gmv').value);
    var c = parseCount(document.getElementById('e-commission').value), cl = parseCount(document.getElementById('e-closings').value);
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

  render();
})();
