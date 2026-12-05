export interface Host {
  id: string;
  name: string;
  username?: string;
  email?: string;
  role: string;
  active: boolean;
  archived: boolean;
  initials: string;
}

export interface CreateHostData {
  name: string;
  username: string;
  password: string;
  email?: string;
  role?: 'host' | 'admin' | 'owner';
}

export interface UpdateHostData {
  name?: string;
  role?: 'host' | 'admin' | 'owner';
  username?: string;
  password?: string;
  email?: string;
  active?: boolean;
}
