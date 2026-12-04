/* Login contoh (PRD 7.1). Ganti dengan POST /api/auth/login saat API tersedia. */
(function () {
  'use strict';
  var portal = document.body.getAttribute('data-portal'); // 'admin' | 'user'
  var form = document.getElementById('login-form');
  var errBox = document.getElementById('login-err');

  // Sudah login: langsung arahkan
  var existing = HL.currentUser();
  if (existing) { go(existing); return; }

  function go(u) {
    if (portal === 'admin' && u.role === 'admin') location.replace('dashboard.html');
    else location.replace('host.html');
  }
  function showErr(msg) { errBox.textContent = msg; errBox.style.display = 'block'; }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    errBox.style.display = 'none';
    var username = document.getElementById('username').value.trim();
    var password = document.getElementById('password').value;
    if (!username || !password) { showErr('Username dan password wajib diisi.'); return; }

    var host = HL.hosts.filter(function (h) { return h.username && h.username.toLowerCase() === username.toLowerCase(); })[0];
    var expected = host ? (host.role === 'admin' ? 'admin12345' : 'host12345') : null;
    if (!host || password !== expected) { showErr('Username atau password salah.'); return; }
    if (host.archived || !host.active) { showErr('Akun tidak aktif. Hubungi pengelola.'); return; }

    var u = { id: host.id, name: host.name, initials: host.initials, role: host.role, username: host.username };
    HL.setUser(u);
    go(u);
  });
})();
