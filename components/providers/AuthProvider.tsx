"use client";

import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { getMe, logout as apiLogout } from '@/lib/api-service';
import { useRouter } from 'next/navigation';

interface User {
  id: string;
  name: string;
  role: 'host' | 'admin' | 'owner';
  initials: string;
  email?: string;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  const fetchUser = async () => {
    try {
      const res = await getMe();
      if (res.ok && res.user) {
        setUser({
          id: res.user.id,
          name: res.user.name,
          role: res.user.role as 'host' | 'admin' | 'owner',
          initials: res.user.initials,
          email: res.user.email,
        });
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUser();
  }, []);

  const logout = async () => {
    await apiLogout();
    setUser(null);
    router.push('/login');
  };

  const refresh = async () => {
    await fetchUser();
  };

  return (
    <AuthContext.Provider value={{ user, loading, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}