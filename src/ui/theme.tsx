import AsyncStorage from '@react-native-async-storage/async-storage';
import { colorScheme, useColorScheme } from 'nativewind';
import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';
const KEY = 'sudoku.themePreference';

/** Colori per ciò che non usa className (icone, barra di stato, navigazione). */
export const palette = {
  light: {
    bg: '#ffffff',
    surface: '#f1f5f9',
    text: '#0f172a',
    muted: '#64748b',
    accent: '#4f46e5',
    danger: '#dc2626',
    border: '#cbd5e1',
  },
  dark: {
    bg: '#000000',
    surface: '#171717',
    text: '#f5f5f5',
    muted: '#a3a3a3',
    accent: '#38bdf8',
    danger: '#f87171',
    border: '#262626',
  },
};

interface ThemeCtx {
  preference: ThemePreference;
  setPreference: (p: ThemePreference) => void;
  isDark: boolean;
  colors: typeof palette.light;
}

const Ctx = createContext<ThemeCtx | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPref] = useState<ThemePreference>('system');
  const { colorScheme: scheme } = useColorScheme();

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => {
        if (v === 'light' || v === 'dark' || v === 'system') {
          setPref(v);
          colorScheme.set(v);
        }
      })
      .catch(() => {});
  }, []);

  const value = useMemo<ThemeCtx>(() => {
    const isDark = scheme === 'dark';
    return {
      preference,
      isDark,
      colors: isDark ? palette.dark : palette.light,
      setPreference: (p) => {
        setPref(p);
        colorScheme.set(p);
        AsyncStorage.setItem(KEY, p).catch(() => {});
      },
    };
  }, [preference, scheme]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useTheme fuori da ThemeProvider');
  return ctx;
}
