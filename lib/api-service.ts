// API Service Client - abstraction untuk fetch ke backend API

export interface ApiError {
  ok: false;
  err: string;
}

export type ApiSuccess<T = unknown> = { ok: true } & T;

export type ApiResponse<T = unknown> = ApiSuccess<T> | ApiError;

export async function fetchApi<T = unknown>(
  endpoint: string,
  options: RequestInit = {}
): Promise<ApiResponse<T>> {
  try {
    const res = await fetch(endpoint, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
    });

    const data = await res.json();

    if (!res.ok || !data.ok) {
      return { ok: false, err: data.err || 'Terjadi kesalahan.' };
    }

    return data as ApiResponse<T>;
  } catch (err) {
    return { ok: false, err: 'Gagal terhubung ke server.' };
  }
}

// Auth
export async function login(username: string, password: string) {
  return fetchApi<{
    user?: { id: string; name: string; role: string; initials: string };
    need2fa?: boolean;
    challenge?: string;
  }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

/** Langkah kedua 2FA: verifikasi kode TOTP / kode pemulihan. */
export async function submitTwoFactor(challenge: string, code: string) {
  return fetchApi<{ user: { id: string; name: string; role: string; initials: string } }>(
    '/api/auth/2fa',
    { method: 'POST', body: JSON.stringify({ challenge, code }) }
  );
}

export async function getTwoFactorStatus() {
  return fetchApi<{ enabled: boolean; pending: boolean; recoveryRemaining: number }>(
    '/api/auth/2fa/status'
  );
}

export async function setupTwoFactor() {
  return fetchApi<{ secret: string; uri: string }>('/api/auth/2fa/setup', { method: 'POST' });
}

export async function enableTwoFactor(code: string) {
  return fetchApi<{ recoveryCodes: string[]; recoveryRemaining: number }>('/api/auth/2fa/enable', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export async function disableTwoFactor(code: string) {
  return fetchApi<{ disabled: boolean }>('/api/auth/2fa/disable', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export async function logout() {
  return fetchApi('/api/auth/logout', { method: 'POST' });
}

export async function getMe() {
  return fetchApi<{ user: { id: string; name: string; role: string; initials: string; email?: string } }>(
    '/api/auth/me'
  );
}

// Sessions
export async function getSessions(scope: 'own' | 'running' | 'open' | 'all' = 'own', month?: string) {
  const params = new URLSearchParams({ scope });
  if (month && (scope === 'all' || scope === 'own')) params.set('month', month);
  return fetchApi<{ sessions: any[] }>(`/api/sessions?${params}`);
}

export async function startSession(studioId: string, slotStart: number) {
  return fetchApi<{ session: any }>('/api/sessions', {
    method: 'POST',
    body: JSON.stringify({ action: 'start', studioId, slotStart }),
  });
}

export async function startCover(targetSessionId: string) {
  return fetchApi<{ session: any }>('/api/sessions', {
    method: 'POST',
    body: JSON.stringify({ action: 'cover', targetSessionId }),
  });
}

export async function stopSession(id: string) {
  return fetchApi<{ session: any }>(`/api/sessions/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ action: 'stop' }),
  });
}

export async function finishSession(
  id: string,
  data: { viewers: number; gmv?: number; commission?: number; closings?: number }
) {
  return fetchApi<{ session: any }>(`/api/sessions/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ action: 'finish', ...data }),
  });
}

export async function adminUpdateSession(
  id: string,
  data: { viewers: number; gmv: number; commission: number; closings: number; note?: string; verified?: boolean }
) {
  return fetchApi<{ session: any }>(`/api/sessions/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ action: 'adminUpdate', ...data }),
  });
}

export async function resolveSession(id: string, note?: string) {
  return fetchApi<{ session: any }>(`/api/sessions/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ action: 'resolve', note }),
  });
}

export async function createManualSession(data: {
  hostId: string;
  studioId: string;
  date: string;
  startTime: string;
  endTime: string;
  viewers: string | number;
  gmv: string | number;
  commission: string | number;
  closings: string | number;
  note?: string;
  verified?: boolean;
}) {
  return fetchApi<{ session: any }>('/api/sessions/manual', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function verifySessions(ids: string[]) {
  return fetchApi<{ count: number }>('/api/sessions/verify', {
    method: 'POST',
    body: JSON.stringify({ ids }),
  });
}

// Hosts
export async function getHosts() {
  return fetchApi<{ hosts: any[] }>('/api/hosts');
}

export async function createHost(data: {
  name: string;
  username: string;
  password: string;
  email?: string;
  role?: 'host' | 'admin' | 'owner';
}) {
  return fetchApi<{ host: any }>('/api/hosts', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateHost(id: string, data: Record<string, any>) {
  return fetchApi<{ host: any }>(`/api/hosts/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function deleteHost(id: string) {
  return fetchApi<{ archived: boolean }>(`/api/hosts/${id}`, {
    method: 'DELETE',
  });
}

// Studios
export async function getStudios(all = false) {
  const params = all ? '?all=1' : '';
  return fetchApi<{ studios: any[] }>(`/api/studios${params}`);
}

export async function createStudio(data: Record<string, any>) {
  return fetchApi<{ id: string }>('/api/studios', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateStudio(id: string, data: Record<string, any>) {
  return fetchApi<{ studio: any }>(`/api/studios/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

// Targets
export async function getTargets(month: string) {
  return fetchApi<{ targets: any[] }>(`/api/targets?month=${month}`);
}

export async function setTarget(data: {
  hostId: string;
  month: string;
  targetGmv: number;
  targetSessions: number;
}) {
  return fetchApi<{ target: any }>('/api/targets', {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

// Audit
export async function getAuditLog(params?: { entityType?: string; entityId?: string; limit?: number }) {
  const searchParams = new URLSearchParams();
  if (params?.entityType) searchParams.set('entityType', params.entityType);
  if (params?.entityId) searchParams.set('entityId', params.entityId);
  if (params?.limit) searchParams.set('limit', String(params.limit));
  return fetchApi<{ entries: any[] }>(`/api/audit?${searchParams}`);
}

// Reports
export async function setReportStatus(data: { month: string; status: 'draft' | 'final'; note?: string }) {
  return fetchApi<{ month: string; status: string; note: string | null }>('/api/reports/status', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function getReports(month: string) {
  return fetchApi<{
    month: string;
    totals: any;
    perHost: any[];
    leaderboard: { covering: any[]; covered: any[] };
    dailyTrend?: any[];
    studioBreakdown?: any[];
    previous?: any;
    targets?: any[];
    targetSummary?: any;
    weekly?: any[];
    quality?: any;
    topProducts?: any[];
    topStores?: any[];
    insights?: any;
    status?: any;
    mine: any;
  }>(`/api/reports?month=${month}`);
}