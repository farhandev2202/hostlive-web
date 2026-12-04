/* Hostlive shell: sidebar + header + penjagaan akses sisi klien (PRD bagian 2 & 7.1).
   Penegakan sebenarnya tetap di API; ini hanya redirect. Dimuat SEBELUM pcoded.min.js. */
(function () {
  'use strict';
  var body = document.body;
  var role = body.getAttribute('data-role');   // 'admin' | 'host'
  var page = body.getAttribute('data-page');
  var title = body.getAttribute('data-title') || 'Hostlive';
  var crumbs = (body.getAttribute('data-crumbs') || '').split('|').filter(Boolean);

  var user = HL.currentUser();
  if (!user) { location.replace(role === 'admin' ? 'login-admin.html' : 'login-user.html'); return; }
  if (role === 'admin' && user.role !== 'admin') { location.replace('host.html'); return; }

  var MENU = {
    admin: [
      { cap: 'Pantau' },
      { id: 'dashboard', href: 'dashboard.html', icon: 'home', text: 'Dashboard' },
      { id: 'sessions', href: 'dashboard-sessions.html', icon: 'video', text: 'Sesi' },
      { cap: 'Kelola' },
      { id: 'hosts', href: 'dashboard-hosts.html', icon: 'users', text: 'Host' },
      { id: 'studios', href: 'dashboard-studios.html', icon: 'box', text: 'Studio' },
      { cap: 'Laporan' },
      { id: 'reports', href: 'dashboard-reports.html', icon: 'pie-chart', text: 'Rekap Bulanan' },
      { id: 'audit', href: 'dashboard-audit.html', icon: 'file-text', text: 'Audit Log' },
      { cap: 'Akun' },
      { id: 'host', href: 'host.html', icon: 'radio', text: 'Area Host' }
    ],
    host: [
      { cap: 'Live' },
      { id: 'host', href: 'host.html', icon: 'radio', text: 'Sesi Live' },
      { id: 'performa', href: 'host-performa.html', icon: 'trending-up', text: 'Performa' },
      { cap: 'Akun' },
      { id: 'profil', href: 'host-profil.html', icon: 'user', text: 'Profil' }
    ]
  };
  // Admin yang membuka area host memakai menu host + tautan kembali ke dashboard
  var menuRole = (role === 'host' && user.role === 'admin') ? 'host' : role;
  var items = MENU[menuRole].slice();
  if (menuRole === 'host' && user.role === 'admin') items.push({ id: 'dashboard', href: 'dashboard.html', icon: 'home', text: 'Kembali ke Dashboard' });

  var menuHtml = items.map(function (m) {
    if (m.cap) return '<li class="nav-item pcoded-menu-caption"><label>' + m.cap + '</label></li>';
    return '<li class="nav-item' + (m.id === page ? ' active' : '') + '"><a href="' + m.href + '" class="nav-link">' +
      '<span class="pcoded-micon"><i class="feather icon-' + m.icon + '"></i></span><span class="pcoded-mtext">' + m.text + '</span></a></li>';
  }).join('');

  var nav =
    '<nav class="pcoded-navbar"><div class="navbar-wrapper"><div class="navbar-content scroll-div">' +
      '<div class="main-menu-header"><div class="img-radius d-flex align-items-center justify-content-center bg-primary text-white" style="width:40px;height:40px;font-weight:600">' + user.initials + '</div>' +
        '<div class="user-details"><span>' + user.name + '</span><div>' + (user.role === 'admin' ? 'Pengelola' : 'Host') + '</div></div></div>' +
      '<ul class="nav pcoded-inner-navbar">' + menuHtml + '</ul>' +
    '</div></div></nav>';

  var header =
    '<header class="navbar pcoded-header navbar-expand-lg navbar-light header-dark">' +
      '<div class="m-header"><a class="mobile-menu" id="mobile-collapse" href="#!"><span></span></a>' +
        '<a href="#!" class="b-brand"><span class="text-white f-w-600 f-18">Hostlive</span></a>' +
        '<a href="#!" class="mob-toggler"><i class="feather icon-more-vertical"></i></a></div>' +
      '<div class="collapse navbar-collapse">' +
        '<ul class="navbar-nav mr-auto"><li class="nav-item"><span class="text-white-50" id="hl-clock"></span></li></ul>' +
        '<ul class="navbar-nav ml-auto"><li><div class="dropdown drp-user">' +
          '<a href="#" class="dropdown-toggle" data-toggle="dropdown"><i class="feather icon-user"></i></a>' +
          '<div class="dropdown-menu dropdown-menu-right profile-notification">' +
            '<div class="pro-head"><span>' + user.name + '</span><a href="#!" class="dud-logout" id="hl-logout" title="Keluar"><i class="feather icon-log-out"></i></a></div>' +
            '<ul class="pro-body"><li><a href="' + (role === 'admin' ? 'dashboard.html' : 'host-profil.html') + '" class="dropdown-item"><i class="feather icon-user"></i> Profil</a></li>' +
            '<li><a href="#!" class="dropdown-item" id="hl-logout2"><i class="feather icon-log-out"></i> Keluar</a></li></ul>' +
          '</div></div></li></ul>' +
      '</div></header>';

  body.insertAdjacentHTML('afterbegin', nav + header);

  // Judul halaman + breadcrumb di atas konten
  var content = document.getElementById('hl-content');
  if (content) {
    var bc = '<li class="breadcrumb-item"><a href="' + (role === 'admin' ? 'dashboard.html' : 'host.html') + '"><i class="feather icon-home"></i></a></li>' +
      crumbs.map(function (c) { return '<li class="breadcrumb-item"><a href="#!">' + c + '</a></li>'; }).join('');
    content.insertAdjacentHTML('afterbegin',
      '<div class="page-header"><div class="page-block"><div class="row align-items-center"><div class="col-md-12">' +
      '<div class="page-header-title"><h5 class="m-b-10">' + title + '</h5></div><ul class="breadcrumb">' + bc + '</ul></div></div></div></div>');
  }

  function doLogout(e) { e.preventDefault(); HL.logout(); location.href = role === 'admin' ? 'login-admin.html' : 'login-user.html'; }
  document.getElementById('hl-logout').addEventListener('click', doLogout);
  document.getElementById('hl-logout2').addEventListener('click', doLogout);

  // Jam WIB di header
  function tick() {
    var d = HL.jakartaNow(), p = function (n) { return (n < 10 ? '0' : '') + n; };
    var el = document.getElementById('hl-clock');
    if (el) el.textContent = HL.fmtDate(HL.jakartaDate(d)) + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ' WIB';
  }
  tick(); setInterval(tick, 30000);

  // Util UI bersama untuk halaman
  HL.ui = {
    user: user,
    badge: function (s) {
      var map = { berjalan: ['badge-success', 'Berjalan'], menunggu_hasil: ['badge-warning', 'Menunggu hasil'], selesai: ['badge-secondary', 'Selesai'] };
      var m = map[s] || ['badge-light', s];
      return '<span class="badge ' + m[0] + '">' + m[1] + '</span>';
    },
    toast: function (msg, type) {
      var id = 'hl-t' + Date.now();
      var el = '<div id="' + id + '" class="alert alert-' + (type || 'success') + ' shadow" style="position:fixed;top:80px;right:20px;z-index:2000;min-width:260px">' + msg + '</div>';
      document.body.insertAdjacentHTML('beforeend', el);
      setTimeout(function () { var n = document.getElementById(id); if (n) n.remove(); }, 3500);
    },
    esc: function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  };
})();
