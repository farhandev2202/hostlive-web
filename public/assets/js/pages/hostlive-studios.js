/* Manajemen studio admin (PRD 7.9). */
(function () {
  'use strict';
  var esc = HL.ui.esc;
  var editId = null; // null = tambah

  function isValidDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var p = s.split('-').map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    return d.getUTCFullYear() === p[0] && d.getUTCMonth() === p[1] - 1 && d.getUTCDate() === p[2];
  }
  function logAudit(action, st, summary, before, after) {
    HL.audit.unshift({ id: Date.now(), at: Date.now(), actorName: HL.ui.user.name, action: action,
      entityType: 'studio', entityId: st.id, summary: summary, before: before, after: after });
  }
  function snap(st) {
    return { name: st.name, openHour: st.openHour, closeHour: st.closeHour, dates24h: st.dates24h.slice(),
      allowedHostIds: st.allowedHostIds ? st.allowedHostIds.slice() : null, active: st.active };
  }
  function openSessions(id) {
    return HL.sessions.some(function (s) { return s.studioId === id && (s.status === 'berjalan' || s.status === 'menunggu_hasil'); });
  }
  function showErr(msg) { var e = document.getElementById('s-err'); e.textContent = msg; e.style.display = 'block'; }

  function render() {
    var list = HL.studios.slice().sort(function (a, b) { return a.order - b.order; });
    document.getElementById('rows').innerHTML = list.map(function (st, i) {
      var allowed = st.allowedHostIds === null ? 'Semua host'
        : st.allowedHostIds.map(function (id) { var h = HL.hostBy(id); return h ? esc(h.name) : '?'; }).join(', ') || '<span class="text-muted">Tidak ada</span>';
      return '<tr><td>' + st.order + '</td><td><strong>' + esc(st.name) + '</strong></td>' +
        '<td>' + HL.hhmm(st.openHour * 60) + ' - ' + HL.hhmm(st.closeHour * 60) + '</td>' +
        '<td>' + (st.dates24h.length ? st.dates24h.map(function (d) { return HL.fmtDate(d); }).join(', ') : '<span class="text-muted">-</span>') + '</td>' +
        '<td>' + allowed + '</td>' +
        '<td>' + (st.active ? '<span class="badge badge-success">Aktif</span>' : '<span class="badge badge-secondary">Nonaktif</span>') + '</td>' +
        '<td class="text-right text-nowrap"><button class="btn btn-sm btn-outline-primary btn-edit" data-id="' + st.id + '">Ubah</button></td></tr>';
    }).join('');
  }

  function buildHostChecks(selected) {
    document.getElementById('s-hosts').innerHTML = HL.hosts.filter(function (h) { return h.role === 'host' && !h.archived; }).map(function (h) {
      return '<div class="custom-control custom-checkbox"><input type="checkbox" class="custom-control-input s-host" id="sh-' + h.id + '" value="' + h.id + '"' +
        (selected && selected.indexOf(h.id) >= 0 ? ' checked' : '') + '><label class="custom-control-label" for="sh-' + h.id + '">' + esc(h.name) + '</label></div>';
    }).join('');
  }
  function syncAll() {
    var all = document.getElementById('s-all').checked;
    $('.s-host').prop('disabled', all);
    document.getElementById('s-hosts').style.opacity = all ? 0.5 : 1;
  }
  document.getElementById('s-all').addEventListener('change', syncAll);

  document.getElementById('btn-new').addEventListener('click', function () {
    editId = null;
    document.getElementById('studioModalTitle').textContent = 'Tambah Studio';
    document.getElementById('s-name').value = '';
    document.getElementById('s-open').value = 6;
    document.getElementById('s-close').value = 22;
    document.getElementById('s-dates').value = '';
    document.getElementById('s-all').checked = true;
    document.getElementById('s-active').checked = true;
    document.getElementById('s-err').style.display = 'none';
    buildHostChecks([]); syncAll();
    $('#studioModal').modal('show');
  });

  $(document).on('click', '.btn-edit', function () {
    var st = HL.studioBy($(this).data('id'));
    if (!st) return;
    editId = st.id;
    document.getElementById('studioModalTitle').textContent = 'Ubah Studio';
    document.getElementById('s-name').value = st.name;
    document.getElementById('s-open').value = st.openHour;
    document.getElementById('s-close').value = st.closeHour;
    document.getElementById('s-dates').value = st.dates24h.join(', ');
    document.getElementById('s-all').checked = st.allowedHostIds === null;
    document.getElementById('s-active').checked = st.active;
    document.getElementById('s-err').style.display = 'none';
    buildHostChecks(st.allowedHostIds || []); syncAll();
    $('#studioModal').modal('show');
  });

  document.getElementById('s-save').addEventListener('click', function () {
    var name = document.getElementById('s-name').value.trim().replace(/\s+/g, ' ');
    var open = Number(document.getElementById('s-open').value);
    var close = Number(document.getElementById('s-close').value);
    var active = document.getElementById('s-active').checked;
    var rawDates = document.getElementById('s-dates').value.split(/[,\s]+/).filter(Boolean);

    if (name.length < 2 || name.length > 40) return showErr('Nama studio harus 2-40 karakter.');
    var dup = HL.studios.some(function (s) { return s.id !== editId && s.name.toLowerCase() === name.toLowerCase(); });
    if (dup) return showErr('Nama studio sudah dipakai.');
    if (!Number.isInteger(open) || open < 0 || open > 23) return showErr('Jam buka harus bilangan bulat 0-23.');
    if (!Number.isInteger(close) || close < 1 || close > 24) return showErr('Jam tutup harus bilangan bulat 1-24.');
    if (open >= close) return showErr('Jam buka harus lebih kecil dari jam tutup.');
    for (var i = 0; i < rawDates.length; i++) if (!isValidDate(rawDates[i])) return showErr('Tanggal tidak valid: ' + rawDates[i] + '. Gunakan format YYYY-MM-DD.');
    var dates = rawDates.filter(function (d, idx) { return rawDates.indexOf(d) === idx; }).sort();

    var allowed = null;
    if (!document.getElementById('s-all').checked) {
      allowed = $('.s-host:checked').map(function () { return this.value; }).get();
    }

    if (editId === null) {
      var maxOrder = HL.studios.reduce(function (m, s) { return Math.max(m, s.order); }, 0);
      var st = { id: 'studio_' + Date.now(), name: name, openHour: open, closeHour: close, dates24h: dates,
        allowedHostIds: allowed, active: active, order: maxOrder + 1 };
      HL.studios.push(st);
      logAudit('studio.create', st, 'Tambah studio ' + name, null, snap(st));
      HL.ui.toast('Studio ditambahkan.');
    } else {
      var t = HL.studioBy(editId);
      if (t.active && !active && openSessions(t.id)) return showErr('Studio tidak bisa dinonaktifkan: masih ada sesi berjalan atau menunggu hasil.');
      var before = snap(t);
      t.name = name; t.openHour = open; t.closeHour = close; t.dates24h = dates; t.allowedHostIds = allowed; t.active = active;
      logAudit('studio.update', t, 'Ubah studio ' + name, before, snap(t));
      HL.ui.toast('Studio diperbarui.');
    }
    $('#studioModal').modal('hide');
    render();
  });

  render();
})();
