import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AuthState } from '@/types';

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      isAuthenticated: false,
      token: null,
      setAuthenticated: (val) => set({ isAuthenticated: val }),
      setToken: (val) => set({ token: val }),
      logout: () => set({ isAuthenticated: false, token: null }),
    }),
    {
      name: 'chirp-auth-storage',
    }
  )
);


export const useSidebarStore = create<{
  isMobileOpen: boolean;
  isCollapsed: boolean;
  setMobileOpen: (open: boolean) => void;
  toggleMobile: () => void;
  setCollapsed: (collapsed: boolean) => void;
  toggleCollapsed: () => void;
}>((set) => ({
  isMobileOpen: false,
  isCollapsed: false,
  setMobileOpen: (open) => set({ isMobileOpen: open }),
  toggleMobile: () => set((state) => ({ isMobileOpen: !state.isMobileOpen })),
  setCollapsed: (collapsed) => set({ isCollapsed: collapsed }),
  toggleCollapsed: () => set((state) => ({ isCollapsed: !state.isCollapsed })),
}));
