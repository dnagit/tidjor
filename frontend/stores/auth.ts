import { defineStore } from 'pinia';

interface User {
  id: string;
  email: string;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  bio?: string | null;
  role: 'USER' | 'MODERATOR' | 'ADMIN';
}

let hydrating: Promise<void> | null = null;

export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null as User | null,
    accessToken: '' as string,
  }),

  getters: {
    isAuthenticated: (s) => !!s.user,
    isAdmin: (s) => s.user?.role === 'ADMIN',
    isModerator: (s) => s.user?.role === 'ADMIN' || s.user?.role === 'MODERATOR',
  },

  actions: {
    setSession(token: string, user: User) {
      this.accessToken = token;
      this.user = user;
      if (process.client) localStorage.setItem('tj_token', token);
    },

    async login(email: string, password: string) {
      const config = useRuntimeConfig();
      const data = await $fetch<{ accessToken: string; user: User }>('/api/auth/login', {
        baseURL: config.public.apiBase,
        method: 'POST',
        credentials: 'include',
        body: { email, password },
      });
      this.setSession(data.accessToken, data.user);
      return data;
    },

    async register(email: string, password: string, displayName: string) {
      const config = useRuntimeConfig();
      const data = await $fetch<{ accessToken: string; user: User }>('/api/auth/register', {
        baseURL: config.public.apiBase,
        method: 'POST',
        credentials: 'include',
        body: { email, password, displayName },
      });
      this.setSession(data.accessToken, data.user);
      return data;
    },

    async refresh(): Promise<boolean> {
      try {
        const config = useRuntimeConfig();
        const data = await $fetch<{ accessToken: string }>('/api/auth/refresh', {
          baseURL: config.public.apiBase,
          method: 'POST',
          credentials: 'include',
        });
        this.accessToken = data.accessToken;
        if (process.client) localStorage.setItem('tj_token', data.accessToken);
        await this.fetchMe();
        return true;
      } catch { return false; }
    },

    async fetchMe() {
      if (!this.accessToken) return;
      const config = useRuntimeConfig();
      const data = await $fetch<{ user: User }>('/api/auth/me', {
        baseURL: config.public.apiBase,
        headers: { Authorization: `Bearer ${this.accessToken}` },
      });
      this.user = data.user;
    },

    async logout() {
      const config = useRuntimeConfig();
      await $fetch('/api/auth/logout', {
        baseURL: config.public.apiBase,
        method: 'POST',
        credentials: 'include',
      }).catch(() => {});
      this.user = null;
      this.accessToken = '';
      if (process.client) localStorage.removeItem('tj_token');
    },

    // เรียกพร้อมกันหลายที่ได้ (plugin, middleware, ปุ่มที่ต้องล็อกอิน) — ทำงานจริงรอบเดียว
    hydrate(): Promise<void> {
      if (!process.client) return Promise.resolve();
      hydrating ||= (async () => {
        const t = localStorage.getItem('tj_token');
        if (!t) return;
        this.accessToken = t;
        try { await this.fetchMe(); }
        catch { await this.refresh(); }
      })().finally(() => { hydrating = null; });
      return hydrating;
    },

    // ใช้ก่อนทำสิ่งที่ต้องล็อกอิน: กดเร็วก่อนกู้สถานะเสร็จ → รอก่อน ไม่เด้งไปหน้าเข้าสู่ระบบทั้งที่ล็อกอินอยู่
    async ensure(): Promise<boolean> {
      if (!this.user) await this.hydrate();
      return !!this.user;
    },

    loginWithProvider(provider: 'google' | 'facebook' | 'line') {
      const config = useRuntimeConfig();
      // จำหน้าที่จะกลับไปหลังเข้าสู่ระบบ (OAuth เด้งกลับมาที่ /auth/callback ซึ่งไม่รู้ ?next=)
      const next = safeNext(new URLSearchParams(window.location.search).get('next'));
      if (next) localStorage.setItem('tj_next', next); else localStorage.removeItem('tj_next');
      window.location.href = `${config.public.apiBase}/api/auth/${provider}`;
    },
  },
});

// ปลายทางหลังเข้าสู่ระบบ: ต้องเป็น path ในเว็บเท่านั้น (กัน open redirect เช่น //evil.com)
export function safeNext(v: unknown): string | null {
  return typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/\\') ? v : null;
}
