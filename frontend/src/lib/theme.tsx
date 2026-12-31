import React, { createContext, useContext, useMemo, useState } from 'react';

export type ExperienceProfile = 'beginner' | 'professional' | 'executive';

interface ThemeContextValue {
  profile: ExperienceProfile;
  setProfile: (profile: ExperienceProfile) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  profile: 'professional',
  setProfile: () => {},
});

/**
 * Modern Editorial Intelligence — Official Chart & Data Visualization Palette
 * Primary: Forest Green & Muted Teal; Supporting: Soft Blue, Warm Amber, Soft Lavender, Sage
 */
export const CHART_PALETTE = [
  '#174B3A', // Forest green
  '#4D8B72', // Muted teal
  '#5586B8', // Editorial blue
  '#C58B35', // Warm amber
  '#8B7AA8', // Muted lavender
  '#2E8060', // Primary emerald
  '#87938A', // Warm muted slate
];

export const EDITORIAL_CHART_THEME = {
  grid: '#E2E8E2',
  tick: '#65736B',
  tooltipBg: '#FDFDFC',
  tooltipBorder: '#D9E1DA',
  tooltipText: '#25352D',
  primarySeries: '#174B3A',
  secondarySeries: '#4D8B72',
  accentAmber: '#E6B878',
  accentBlue: '#B8D2E8',
  accentLavender: '#D9C9E8',
};

export function getChartTheme() {
  return EDITORIAL_CHART_THEME;
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [profile, setProfileState] = useState<ExperienceProfile>(() => {
    try {
      const saved = localStorage.getItem('ra_profile') as ExperienceProfile | null;
      if (saved === 'beginner' || saved === 'professional' || saved === 'executive') return saved;
    } catch {
      // ignore
    }
    return 'professional';
  });

  const setProfile = (next: ExperienceProfile) => {
    setProfileState(next);
    try {
      localStorage.setItem('ra_profile', next);
    } catch {
      // ignore
    }
  };

  const value = useMemo(() => ({ profile, setProfile }), [profile]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export function useTheme() {
  return useContext(ThemeContext);
}
