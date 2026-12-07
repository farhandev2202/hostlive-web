export const hostSections = [
  { href: '/host', label: 'Beranda' },
  { href: '/host/live', label: 'Live' },
  { href: '/host/performa', label: 'Performa' },
  { href: '/host/profil', label: 'Profil' },
] as const;

export function hostSectionPath(pathname: string) {
  if (pathname === '/host/analisis') return '/host/performa';
  if (pathname === '/host/jadwal') return '/host/live';
  return pathname;
}

export function hostShowsPeriod(pathname: string) {
  return ['/host', '/host/performa', '/host/analisis', '/host/notifikasi'].includes(pathname);
}
