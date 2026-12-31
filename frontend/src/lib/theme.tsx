import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

export type ThemeMode = 'dark' | 'light' | 'system';
export type ResolvedTheme = 'dark' | 'light';
export type ExperienceProfile = 'beginner' | 'professional' | 'executive';

interface ThemeContextValue {
  mode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  setMode: (mode: ThemeMode) => void;
  profile: ExperienceProfile;
  setProfile: (profile: ExperienceProfile) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'dark',
  resolvedTheme: 'dark',
  setMode: () => {},
  profile: 'professional',
  setProfile: () => {},
});

export const CHART_PALETTE = [
  '#10B981', // Primary Emerald
  '#3B82F6', // Information Blue
  '#8B5CF6', // Violet
  '#F59E0B', // Amber
  '#06B6D4', // Cyan
  '#EC4899', // Rose
  '#64748B', // Neutral Slate
];

export function getChartTheme(resolved: ResolvedTheme) {
  return resolved === 'dark'
    ? {
        grid: '#2B3B46',
        tick: '#AAB8C5',
        tooltipBg: '#20313D',
        tooltipBorder: '#2B3B46',
        tooltipText: '#F1F5F9',
        primarySeries: '#10B981',
        secondarySeries: '#3B82F6',
      }
    : {
        grid: '#DCE6E1',
        tick: '#52636B',
        tooltipBg: '#FFFFFF',
        tooltipBorder: '#DCE6E1',
        tooltipText: '#17252B',
        primarySeries: '#059669',
        secondarySeries: '#3B82F6',
      };
}

function resolveSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setModeState] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem('ra_theme') as ThemeMode | null;
      if (saved === 'dark' || saved === 'light' || saved === 'system') return saved;
    } catch {
      // ignore
    }
    return 'dark';
  });

  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(resolveSystemTheme);

  const [profile, setProfileState] = useState<ExperienceProfile>(() => {
    try {
      const saved = localStorage.getItem('ra_profile') as ExperienceProfile | null;
      if (saved === 'beginner' || saved === 'professional' || saved === 'executive') return saved;
    } catch {
      // ignore
    }
    return 'professional';
  });

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemTheme(e.matches ? 'dark' : 'light');
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const resolvedTheme: ResolvedTheme = mode === 'system' ? systemTheme : mode;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', resolvedTheme === 'dark');
    root.setAttribute('data-theme', resolvedTheme);
    try {
      localStorage.setItem('ra_theme', mode);
    } catch {
      // ignore
    }
  }, [mode, resolvedTheme]);

  const setMode = (next: ThemeMode) => setModeState(next);

  const setProfile = (next: ExperienceProfile) => {
    setProfileState(next);
    try {
      localStorage.setItem('ra_profile', next);
    } catch {
      // ignore
    }
  };

  const value = useMemo(
    () => ({ mode, resolvedTheme, setMode, profile, setProfile }),
    [mode, resolvedTheme, profile]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export function useTheme() {
  return useContext(ThemeContext);
}
