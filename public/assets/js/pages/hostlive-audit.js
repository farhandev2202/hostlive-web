/* Audit log admin (PRD 7.11). */
(function () {
  'use strict';
  var esc = HL.ui.esc;
  var typeEl = document.getElementById('a-type');
  var idEl = document.getElementById('a-id');
  var limitEl = document.getElementById('a-limit');
  var current = [];

  var ACTION_LABEL = {
    'session.adminUpdate': ['badge-primary', 'Koreksi hasil'],
    'session.resolve': ['badge-danger', 'Tutup paksa'],
    'session.verify': ['badge-success', 'Verifikasi'],
    'studio.create': ['badge-info', 'Studio dibuat'],
    'studio.update': ['badge-info', 'Studio diubah'],
    'target.set': ['badge-warning', 'Atur target'],
    'host.create': ['badge-info', 'Host dibuat'],
    'host.update': ['badge-info', 'Host diubah'],
    'host.archive': ['badge-secondary', 'Host diarsipkan'],
    'host.delete': ['badge-danger', 'Host dihapus']
  };

  function fmtAt(ms) {
    return HL.fmtDate(HL.jakartaDate(new Date(ms + 7 * 3600 * 1000))) + ' ' + HL.fmtTime(ms);
  }
  function getLimit() {
    var n = parseInt(limitEl.value, 10);
    if (!isFinite(n)) return 100;
    return Math.min(200, Math.max(1, n));
  }

  function render() {
    var type = typeEl.value, id = idEl.value.trim();
    // Filter ID hanya berlaku bila jenis entitas dipilih
    current = HL.audit.filter(function (a) {
      if (type && a.entityType !== type) return false;
      if (type && id && a.entityId !== id) return false;
      return true;
    }).sort(function (x, y) { return y.at - x.at || y.id - x.id; }).slice(0, getLimit());

    document.getElementById('a-count').textContent = 'Riwayat Perubahan (' + current.length + ')';
    document.getElementById('a-rows').innerHTML = current.map(function (a, i) {
      var l = ACTION_LABEL[a.action] || ['badge-light', a.action];
      var hasDetail = a.before != null || a.after != null;
      return '<tr><td class="text-nowrap">' + fmtAt(a.at) + '</td><td>' + esc(a.actorName) + '</td>' +
        '<td><span class="badge ' + l[0] + '">' + l[1] + '</span></td>' +
        '<td><small class="text-muted">' + esc(a.entityType) + '</small><br><code>' + esc(a.entityId) + '</code></td>' +
        '<td>' + esc((a.summary || '').slice(0, 300)) + '</td>' +
        '<td class="text-right">' + (hasDetail ? '<button class="btn btn-sm btn-outline-secondary btn-detail" data-i="' + i + '">Lihat</button>' : '') + '</td></tr>';
    }).join('') || '<tr><td colspan="6" class="text-center text-muted py-4">Belum ada catatan audit.</td></tr>';
  }

  typeEl.addEventListener('change', function () {
    idEl.disabled = !typeEl.value;
    if (!typeEl.value) idEl.value = '';
    render();
  });
  idEl.addEventListener('input', render);
  limitEl.addEventListener('change', function () { limitEl.value = getLimit(); render(); });
  document.getElementById('a-reset').addEventListener('click', function () {
    typeEl.value = ''; idEl.value = ''; idEl.disabled = true; limitEl.value = 100; render();
  });

  $(document).on('click', '.btn-detail', function () {
    var a = current[$(this).data('i')];
    if (!a) return;
    document.getElementById('d-title').textContent = (ACTION_LABEL[a.action] || [0, a.action])[1];
    document.getElementById('d-summary').textContent = fmtAt(a.at) + ' Â· ' + a.actorName + ' Â· ' + a.summary;
    document.getElementById('d-before').textContent = a.before != null ? JSON.stringify(a.before, null, 2) : '(tidak ada)';
    document.getElementById('d-after').textContent = a.after != null ? JSON.stringify(a.after, null, 2) : '(tidak ada)';
    $('#detailModal').modal('show');
  });

  render();
})();
