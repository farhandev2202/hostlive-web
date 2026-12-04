/* Profil host: ubah nama sendiri + preferensi tema (PRD 7.8, bagian 14). */
(function () {
  'use strict';
  var me = HL.ui.user;
  var nameEl = document.getElementById('pf-name');
  var errEl = document.getElementById('pf-err');
  var THEME_KEY = 'hl_theme';

  function initials(name) {
    var w = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
    var s = w.map(function (x) { return x.charAt(0).toUpperCase(); }).join('');
    return s || 'HL';
  }
  function showErr(msg) { errEl.textContent = msg; errEl.style.display = 'block'; }

  // Tema: simpan di localStorage dengan try/catch
  function getTheme() { try { return localStorage.getItem(THEME_KEY) || 'light'; } catch (e) { return 'light'; } }
  function applyTheme(t) {
    document.body.classList.toggle('hl-dark', t === 'dark');
    document.body.style.filter = '';
    if (t === 'dark') {
      document.documentElement.style.colorScheme = 'dark';
      document.body.style.background = '#1e2430';
    } else {
      document.documentElement.style.colorScheme = '';
      document.body.style.background = '';
    }
  }
  function setTheme(t) {
    try { localStorage.setItem(THEME_KEY, t); } catch (e) {}
    applyTheme(t);
  }

  var host = HL.hostBy(me.id);
  nameEl.value = host ? host.name : me.name;
  document.getElementById('pf-username').value = host ? (host.username || '') : (me.username || '');

  document.getElementById('pf-save').addEventListener('click', function () {
    errEl.style.display = 'none';
    var name = nameEl.value.trim().slice(0, 60);
    if (name.length < 2) return showErr('Nama harus 2-60 karakter.');
    if (!host) return showErr('Akun tidak ditemukan.');
    if (name === host.name) return showErr('Tidak ada perubahan.');
    host.name = name;
    host.initials = initials(name);
    // Perbarui sesi login; snapshot nama pada sesi lama sengaja tidak diubah (PRD 7.8)
    me.name = host.name; me.initials = host.initials;
    HL.setUser(me);
    HL.ui.toast('Nama diperbarui.');
    setTimeout(function () { location.reload(); }, 600);
  });

  var theme = getTheme();
  document.getElementById(theme === 'dark' ? 'th-dark' : 'th-light').checked = true;
  applyTheme(theme);
  $('input[name="theme"]').on('change', function () { setTheme(this.value); });
})();
