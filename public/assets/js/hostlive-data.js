/* Hostlive - data contoh + fungsi bantu (mengikuti PRD.md). Ganti dengan fetch ke /api/* nanti. */
(function (w) {
  'use strict';

  var WIB = 7 * 3600 * 1000;
  var SLOT_LEAD_MIN = 10;

  /* ---------- Waktu (bagian 5 PRD) ---------- */
  function jakartaNow() { return new Date(Date.now() + WIB); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function jakartaDate(d) { d = d || jakartaNow(); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function jakartaMonth(d) { return jakartaDate(d).slice(0, 7); }
  function jakartaMinutes(d) { d = d || jakartaNow(); return d.getUTCHours() * 60 + d.getUTCMinutes(); }
  function fmtDate(s) { var p = s.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  function fmtTime(ms) { var d = new Date(ms + WIB); return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); }
  function fmtDuration(ms) {
    var m = Math.round(ms / 60000);
    if (m < 60) return m + 'm';
    return Math.floor(m / 60) + 'j ' + (m % 60) + 'm';
  }
  function fmtNum(n) { return (n == null ? 0 : n).toLocaleString('id-ID'); }
  function fmtRp(n) { return 'Rp' + fmtNum(n); }
  function hhmm(min) { return pad(Math.floor(min / 60)) + ':' + pad(min % 60); }

  /* Slot per studio: jam buka..tutup, atau 0..24 pada tanggal di dates24h */
  function slotsFor(studio, date) {
    var is24 = (studio.dates24h || []).indexOf(date) >= 0;
    var open = is24 ? 0 : studio.openHour, close = is24 ? 24 : studio.closeHour;
    var now = jakartaMinutes(), out = [];
    for (var h = open; h < close; h++) {
      var m = h * 60;
      if (m + 60 <= now) continue; // slot yang sudah lewat disembunyikan
      out.push(m);
    }
    return out;
  }
  function slotStartable(slotMin) {
    var now = jakartaMinutes();
    return now >= slotMin - SLOT_LEAD_MIN && now < slotMin + 60;
  }
  /* Sesi menggantung: berjalan > 2 jam, menunggu_hasil > 1 jam sejak ended_at */
  function isHanging(s) {
    var now = Date.now();
    if (s.status === 'berjalan') return now - s.startedAt > 2 * 3600 * 1000;
    if (s.status === 'menunggu_hasil') return !!s.endedAt && now - s.endedAt > 3600 * 1000;
    return false;
  }

  /* ---------- Data contoh ---------- */
  var MIN = 60000, HR = 3600000;
  var now = Date.now();
  var today = jakartaDate();
  var month = jakartaMonth();

  var hosts = [
    { id: 'seed_host_1', name: 'Raka Pratama', initials: 'RP', username: 'raka', email: 'raka@hostlive.id', active: true, archived: false, role: 'host' },
    { id: 'seed_host_2', name: 'Dina Lestari', initials: 'DL', username: 'dina', email: 'dina@hostlive.id', active: true, archived: false, role: 'host' },
    { id: 'seed_host_3', name: 'Bima Santoso', initials: 'BS', username: 'bima', email: 'bima@hostlive.id', active: true, archived: false, role: 'host' },
    { id: 'seed_host_4', name: 'Sari Wulandari', initials: 'SW', username: 'sari', email: 'sari@hostlive.id', active: true, archived: false, role: 'host' },
    { id: 'seed_host_5', name: 'Nadia Putri', initials: 'NP', username: 'nadia', email: 'nadia@hostlive.id', active: true, archived: false, role: 'host' },
    { id: 'seed_host_6', name: 'Fajar Nugroho', initials: 'FN', username: 'fajar', email: 'fajar@hostlive.id', active: false, archived: false, role: 'host' },
    { id: 'admin_1', name: 'Pengelola', initials: 'PG', username: 'admin', email: 'admin@hostlive.id', active: true, archived: false, role: 'admin' }
  ];

  var studios = [
    { id: 'studio_1', name: 'Elektronik', openHour: 6, closeHour: 22, dates24h: [], allowedHostIds: null, active: true, order: 1 },
    { id: 'studio_2', name: 'Furniture', openHour: 6, closeHour: 22, dates24h: [], allowedHostIds: null, active: true, order: 2 },
    { id: 'studio_3', name: 'Cellular', openHour: 8, closeHour: 24, dates24h: [today], allowedHostIds: ['seed_host_2', 'seed_host_3', 'seed_host_5'], active: true, order: 3 }
  ];

  function hostBy(id) { return hosts.filter(function (h) { return h.id === id; })[0]; }
  function studioBy(id) { return studios.filter(function (s) { return s.id === id; })[0]; }

  function mk(id, hostId, studioId, date, slot, startedAt, endedAt, status, r, extra) {
    var h = hostBy(hostId), st = studioBy(studioId);
    var o = {
      id: id, hostId: hostId, hostName: h.name, hostInitials: h.initials,
      studioId: studioId, studioName: st.name, date: date,
      slotStart: slot, slotEnd: slot + 60,
      startedAt: startedAt, endedAt: endedAt, status: status,
      viewers: r ? r[0] : null, gmv: r ? r[1] : null, commission: r ? r[2] : null, closings: r ? r[3] : null,
      verified: false, coverOf: null, coversHostName: null, note: ''
    };
    for (var k in (extra || {})) o[k] = extra[k];
    return o;
  }

  var d1 = jakartaDate(new Date(Date.now() + WIB - 1 * 86400000));
  var d2 = jakartaDate(new Date(Date.now() + WIB - 2 * 86400000));
  var d3 = jakartaDate(new Date(Date.now() + WIB - 3 * 86400000));

  var sessions = [
    /* sedang berjalan */
    mk('sess_live_1', 'seed_host_1', 'studio_1', today, jakartaMinutes() - (jakartaMinutes() % 60), now - 35 * MIN, null, 'berjalan'),
    mk('sess_live_2', 'seed_host_3', 'studio_3', today, jakartaMinutes() - (jakartaMinutes() % 60), now - 150 * MIN, null, 'berjalan'), // menggantung (>2 jam)
    /* menunggu hasil */
    mk('sess_wait_1', 'seed_host_2', 'studio_2', today, 8 * 60, now - 4 * HR, now - 3 * HR - 10 * MIN, 'menunggu_hasil'), // menggantung (>1 jam)
    /* selesai */
    mk('sess_d1_1', 'seed_host_1', 'studio_1', d1, 9 * 60, now - 30 * HR, now - 29 * HR, 'selesai', [1820, 14500000, 725000, 38], { verified: true }),
    mk('sess_d1_2', 'seed_host_2', 'studio_2', d1, 13 * 60, now - 26 * HR, now - 25 * HR, 'selesai', [940, 6200000, 310000, 17]),
    mk('sess_d1_3', 'seed_host_4', 'studio_1', d1, 19 * 60, now - 20 * HR, now - 19 * HR, 'selesai', [2410, 21800000, 1090000, 52]),
    mk('sess_d2_1', 'seed_host_5', 'studio_3', d2, 10 * 60, now - 52 * HR, now - 51 * HR, 'selesai', [760, 4100000, 205000, 11], { verified: true }),
    mk('sess_d2_2', 'seed_host_3', 'studio_2', d2, 15 * 60, now - 46 * HR, now - 45 * HR, 'selesai', [1330, 9700000, 485000, 24]),
    mk('sess_d3_1', 'seed_host_1', 'studio_1', d3, 20 * 60, now - 76 * HR, now - 75 * HR, 'selesai', [3050, 28400000, 1420000, 66], { verified: true }),
    mk('sess_d3_2', 'seed_host_2', 'studio_3', d3, 11 * 60, now - 80 * HR, now - 79 * HR, 'selesai', [510, 2900000, 145000, 8], { note: 'Sinyal sempat putus 5 menit.' }),
    /* contoh backup selesai (tanpa hasil) */
    mk('cov_d2_1', 'seed_host_4', 'studio_2', d2, 15 * 60, now - 46 * HR + 20 * MIN, now - 46 * HR + 45 * MIN, 'selesai', null, { coverOf: 'sess_d2_2', coversHostName: 'Bima Santoso' })
  ];

  var targets = {};
  hosts.forEach(function (h) { if (h.role === 'host') targets[h.id + '|' + month] = { targetGmv: 60000000, targetSessions: 20 }; });

  var audit = [
    { id: 5, at: now - 2 * HR, actorName: 'Pengelola', action: 'session.verify', entityType: 'session', entityId: 'bulk', summary: 'Verifikasi 3 sesi' },
    { id: 4, at: now - 9 * HR, actorName: 'Pengelola', action: 'session.adminUpdate', entityType: 'session', entityId: 'sess_d2_2', summary: 'Koreksi GMV 9.200.000 â†’ 9.700.000', before: { gmv: 9200000 }, after: { gmv: 9700000 } },
    { id: 3, at: now - 27 * HR, actorName: 'Pengelola', action: 'target.set', entityType: 'target', entityId: 'seed_host_1', summary: 'Target Raka Pratama ' + month, before: { targetGmv: 50000000 }, after: { targetGmv: 60000000 } },
    { id: 2, at: now - 50 * HR, actorName: 'Pengelola', action: 'studio.update', entityType: 'studio', entityId: 'studio_3', summary: 'Jam operasional Cellular 8-24', before: { closeHour: 22 }, after: { closeHour: 24 } },
    { id: 1, at: now - 70 * HR, actorName: 'Pengelola', action: 'session.resolve', entityType: 'session', entityId: 'sess_d3_2', summary: 'Tutup paksa sesi menggantung' }
  ];

  /* ---------- Laporan (bagian 8 PRD) ---------- */
  function effectiveMs(s) {
    if (!s.endedAt) return 0;
    var bruto = Math.max(0, s.endedAt - s.startedAt);
    if (s.coverOf) return bruto;
    var covered = sessions.filter(function (c) { return c.coverOf === s.id && c.status === 'selesai' && c.endedAt; })
      .reduce(function (a, c) { return a + (c.endedAt - c.startedAt); }, 0);
    return Math.max(0, bruto - covered);
  }
  function aggregate(list) {
    var a = { sessions: 0, minutes: 0, viewers: 0, gmv: 0, commission: 0, closings: 0, verified: 0, backupSessions: 0, backupMinutes: 0 };
    var msMain = 0, msBackup = 0;
    list.forEach(function (s) {
      if (s.status !== 'selesai') return;
      if (s.coverOf) { a.backupSessions++; msBackup += (s.endedAt - s.startedAt); return; }
      a.sessions++; msMain += effectiveMs(s);
      a.viewers += s.viewers || 0; a.gmv += s.gmv || 0; a.commission += s.commission || 0; a.closings += s.closings || 0;
      if (s.verified) a.verified++;
    });
    a.minutes = Math.round(msMain / 60000);
    a.backupMinutes = Math.round(msBackup / 60000);
    return a;
  }
  function perHost(monthStr) {
    var inMonth = sessions.filter(function (s) { return s.date.slice(0, 7) === monthStr; });
    return hosts.filter(function (h) { return h.role === 'host'; }).map(function (h) {
      return { host: h, agg: aggregate(inMonth.filter(function (s) { return s.hostId === h.id; })) };
    }).sort(function (x, y) { return y.agg.gmv - x.agg.gmv || x.host.name.localeCompare(y.host.name); });
  }
  function csvEscape(v) { v = String(v == null ? '' : v); return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function monthlyCsv(monthStr) {
    var head = ['Bulan', 'Host', 'Status', 'Sesi Utama', 'Sesi Backup', 'Jam Utama', 'Jam Backup', 'Total Jam Kerja', 'Viewers', 'GMV (Rp)', 'Estimasi Komisi (Rp)', 'Closing', 'Terverifikasi'];
    var rows = perHost(monthStr).map(function (r) {
      var a = r.agg;
      return [monthStr, r.host.name, r.host.active ? 'Aktif' : 'Nonaktif', a.sessions, a.backupSessions,
        (a.minutes / 60).toFixed(1), (a.backupMinutes / 60).toFixed(1), ((a.minutes + a.backupMinutes) / 60).toFixed(1),
        a.viewers, a.gmv, a.commission, a.closings, a.verified];
    });
    return '\uFEFF' + [head].concat(rows).map(function (r) { return r.map(csvEscape).join(','); }).join('\r\n');
  }

  /* ---------- Sesi (user login contoh, disimpan di sessionStorage) ---------- */
  function currentUser() {
    try { return JSON.parse(sessionStorage.getItem('hl_user') || 'null'); } catch (e) { return null; }
  }
  function setUser(u) { try { sessionStorage.setItem('hl_user', JSON.stringify(u)); } catch (e) {} }
  function logout() { try { sessionStorage.removeItem('hl_user'); } catch (e) {} }

  w.HL = {
    hosts: hosts, studios: studios, sessions: sessions, targets: targets, audit: audit,
    hostBy: hostBy, studioBy: studioBy,
    today: today, month: month,
    jakartaNow: jakartaNow, jakartaDate: jakartaDate, jakartaMonth: jakartaMonth, jakartaMinutes: jakartaMinutes,
    fmtDate: fmtDate, fmtTime: fmtTime, fmtDuration: fmtDuration, fmtNum: fmtNum, fmtRp: fmtRp, hhmm: hhmm,
    slotsFor: slotsFor, slotStartable: slotStartable, isHanging: isHanging,
    effectiveMs: effectiveMs, aggregate: aggregate, perHost: perHost, monthlyCsv: monthlyCsv,
    currentUser: currentUser, setUser: setUser, logout: logout
  };
})(window);
