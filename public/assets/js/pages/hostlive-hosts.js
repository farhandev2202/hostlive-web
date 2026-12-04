/* Manajemen host admin (PRD 7.8). */
(function () {
  'use strict';
  var esc = HL.ui.esc;
  var editId = null;   // null = tambah
  var delId = null;
  var USERNAME_RE = /^[a-zA-Z0-9_.-]{3,32}$/;
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function initials(name) {
    var w = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
    var s = w.map(function (x) { return x.charAt(0).toUpperCase(); }).join('');
    return s || 'HL';
  }
  function logAudit(action, h, summary, before, after) {
    HL.audit.unshift({ id: Date.now(), at: Date.now(), actorName: HL.ui.user.name, action: action,
      entityType: 'host', entityId: h.id, summary: summary, before: before, after: after });
  }
  function hasSessions(id) { return HL.sessions.some(function (s) { return s.hostId === id; }); }

  function render() {
    document.getElementById('month-label').textContent = 'Â· ' + HL.month;
    var data = HL.perHost(HL.month); // hanya role host, urut GMV
    var byId = {};
    data.forEach(function (r) { byId[r.host.id] = r.agg; });

    var list = HL.hosts.filter(function (h) { return h.role === 'host'; });
    document.getElementById('rows').innerHTML = list.map(function (h) {
      var a = byId[h.id] || HL.aggregate([]);
      var status = h.archived ? '<span class="badge badge-secondary">Diarsipkan</span>'
        : h.active ? '<span class="badge badge-success">Aktif</span>' : '<span class="badge badge-warning">Nonaktif</span>';
      var actions = '<button class="btn btn-sm btn-outline-primary btn-edit" data-id="' + h.id + '">Ubah</button> ';
      if (!h.archived) {
        actions += '<button class="btn btn-sm btn-outline-secondary btn-toggle" data-id="' + h.id + '">' + (h.active ? 'Nonaktifkan' : 'Aktifkan') + '</button> ';
        actions += '<button class="btn btn-sm btn-outline-danger btn-del" data-id="' + h.id + '">Hapus</button>';
      }
      return '<tr' + (h.archived ? ' class="text-muted"' : '') + '><td><a href="dashboard-host.html?id=' + encodeURIComponent(h.id) + '"><strong>' + esc(h.name) + '</strong></a></td>' +
        '<td>' + esc(h.username || '-') + '</td><td>' + esc(h.email || '-') + '</td><td>' + status + '</td>' +
        '<td class="text-right">' + a.sessions + '</td><td class="text-right">' + a.backupSessions + '</td>' +
        '<td class="text-right">' + HL.fmtRp(a.gmv) + '</td><td class="text-right text-nowrap">' + actions + '</td></tr>';
    }).join('') || '<tr><td colspan="8" class="text-center text-muted py-4">Belum ada host.</td></tr>';
  }

  function showErr(msg) { var e = document.getElementById('h-err'); e.textContent = msg; e.style.display = 'block'; }

  // Tambah
  document.getElementById('btn-new').addEventListener('click', function () {
    editId = null;
    document.getElementById('hostModalTitle').textContent = 'Tambah Host';
    ['h-name', 'h-username', 'h-email', 'h-password'].forEach(function (id) { document.getElementById(id).value = ''; });
    document.getElementById('h-password-label').textContent = 'Password';
    document.getElementById('h-password-hint').textContent = 'Minimal 8 karakter.';
    document.getElementById('h-err').style.display = 'none';
    $('#hostModal').modal('show');
  });

  // Ubah
  $(document).on('click', '.btn-edit', function () {
    var h = HL.hostBy($(this).data('id'));
    if (!h) return;
    editId = h.id;
    document.getElementById('hostModalTitle').textContent = 'Ubah Host';
    document.getElementById('h-name').value = h.name;
    document.getElementById('h-username').value = h.username || '';
    document.getElementById('h-email').value = h.email || '';
    document.getElementById('h-password').value = '';
    document.getElementById('h-password-label').textContent = 'Password baru';
    document.getElementById('h-password-hint').textContent = 'Kosongkan bila tidak diganti. Mengganti password mengeluarkan host dari semua sesi login.';
    document.getElementById('h-err').style.display = 'none';
    $('#hostModal').modal('show');
  });

  // Simpan (tambah / ubah)
  document.getElementById('h-save').addEventListener('click', function () {
    var name = document.getElementById('h-name').value.trim().slice(0, 60);
    var username = document.getElementById('h-username').value.trim();
    var email = document.getElementById('h-email').value.trim();
    var password = document.getElementById('h-password').value;

    if (name.length < 2) return showErr('Nama harus 2-60 karakter.');
    if (!USERNAME_RE.test(username)) return showErr('Username 3-32 karakter: huruf, angka, titik, garis bawah, atau strip.');
    var dup = HL.hosts.some(function (h) { return h.id !== editId && h.username && h.username.toLowerCase() === username.toLowerCase(); });
    if (dup) return showErr('Username sudah dipakai.');
    if (email && (email.length < 3 || email.length > 160 || !EMAIL_RE.test(email))) return showErr('Format email tidak valid.');
    if ((editId === null || password) && password.length < 8) return showErr('Password minimal 8 karakter.');

    if (editId === null) {
      var now = Date.now();
      var h = { id: 'host_' + now + '_' + Math.random().toString(36).slice(2, 8), name: name, initials: initials(name),
        username: username, email: email.toLowerCase(), active: true, archived: false, role: 'host' };
      HL.hosts.push(h);
      logAudit('host.create', h, 'Tambah host ' + name, null, { username: username, email: h.email });
      HL.ui.toast('Host ditambahkan.');
    } else {
      var t = HL.hostBy(editId);
      var before = { name: t.name, username: t.username, email: t.email, passwordChanged: false };
      var changed = t.name !== name || t.username !== username || (t.email || '') !== email.toLowerCase() || !!password;
      if (!changed) return showErr('Tidak ada perubahan.');
      t.name = name; t.initials = initials(name); t.username = username; t.email = email.toLowerCase();
      logAudit('host.update', t, 'Ubah host ' + name + (password ? ' (password diganti)' : ''), before,
        { name: name, username: username, email: t.email, passwordChanged: !!password });
      HL.ui.toast('Host diperbarui.');
    }
    $('#hostModal').modal('hide');
    render();
  });

  // Aktif / nonaktif
  $(document).on('click', '.btn-toggle', function () {
    var h = HL.hostBy($(this).data('id'));
    if (!h) return;
    if (h.id === HL.ui.user.id) { HL.ui.toast('Anda tidak bisa menonaktifkan akun sendiri.', 'warning'); return; }
    h.active = !h.active;
    logAudit('host.update', h, (h.active ? 'Aktifkan ' : 'Nonaktifkan ') + h.name, { active: !h.active }, { active: h.active });
    HL.ui.toast(h.active ? 'Host diaktifkan.' : 'Host dinonaktifkan dan semua login-nya dicabut.');
    render();
  });

  // Hapus / arsip
  $(document).on('click', '.btn-del', function () {
    var h = HL.hostBy($(this).data('id'));
    if (!h) return;
    if (h.id === HL.ui.user.id) { HL.ui.toast('Anda tidak bisa menghapus akun sendiri.', 'warning'); return; }
    delId = h.id;
    document.getElementById('del-info').innerHTML = hasSessions(h.id)
      ? '<strong>' + esc(h.name) + '</strong> sudah punya riwayat sesi, jadi akan <strong>diarsipkan</strong> (tidak bisa login, riwayat tetap tersimpan).'
      : '<strong>' + esc(h.name) + '</strong> belum punya sesi dan akan <strong>dihapus permanen</strong>.';
    $('#delModal').modal('show');
  });

  document.getElementById('del-confirm').addEventListener('click', function () {
    var h = HL.hostBy(delId);
    if (!h || h.id === HL.ui.user.id) { $('#delModal').modal('hide'); return; }
    if (hasSessions(h.id)) {
      h.archived = true; h.active = false;
      logAudit('host.archive', h, 'Arsipkan host ' + h.name, { archived: false }, { archived: true });
      HL.ui.toast('Host diarsipkan.');
    } else {
      HL.hosts.splice(HL.hosts.indexOf(h), 1);
      Object.keys(HL.targets).forEach(function (k) { if (k.indexOf(h.id + '|') === 0) delete HL.targets[k]; }); // tidak meninggalkan target yatim
      logAudit('host.delete', h, 'Hapus host ' + h.name, { name: h.name }, null);
      HL.ui.toast('Host dihapus.');
    }
    $('#delModal').modal('hide');
    render();
  });

  render();
})();
