import { useState } from 'react';

export type Theme = { other: 'dark' | 'light'; change: () => void };

export function useTheme(): Theme {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const other = theme === 'dark' ? 'light' : 'dark';
  const change = () => {
    document.documentElement.dataset.theme = other;
    setTheme(other);
  };
  return { other, change };
}
