import { useCallback, useEffect, useState } from 'react';

export type CosTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'cos-theme';

function isTheme(value: unknown): value is CosTheme {
  return value === 'light' || value === 'dark';
}

/** `?theme=dark|light` wins (for shared links and visual QA), then the stored choice, then light. */
export function readInitialTheme(): CosTheme {
  if (typeof window === 'undefined') {
    return 'light';
  }
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('theme');
    if (isTheme(fromUrl)) {
      return fromUrl;
    }
  } catch {
    /* ignore malformed URLs */
  }
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isTheme(stored)) {
      return stored;
    }
  } catch {
    /* storage blocked */
  }
  return 'light';
}

export function storeTheme(theme: CosTheme) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* storage blocked */
  }
}

/**
 * Theme state for one surface. With `controlled`, the caller owns the value (the workspace shell);
 * without it, the hook keeps its own state persisted to `cos-theme` so a standalone console still
 * remembers the choice.
 */
export function useCosTheme(controlled?: {
  theme?: CosTheme;
  onThemeChange?: (theme: CosTheme) => void;
}) {
  const [local, setLocal] = useState<CosTheme>(() => controlled?.theme ?? readInitialTheme());
  const theme = controlled?.theme ?? local;
  const onThemeChange = controlled?.onThemeChange;

  useEffect(() => {
    if (controlled?.theme) {
      setLocal(controlled.theme);
    }
  }, [controlled?.theme]);

  const setTheme = useCallback(
    (next: CosTheme) => {
      setLocal(next);
      if (onThemeChange) {
        onThemeChange(next);
        return;
      }
      storeTheme(next);
    },
    [onThemeChange],
  );

  const toggleTheme = useCallback(
    () => setTheme(theme === 'dark' ? 'light' : 'dark'),
    [setTheme, theme],
  );

  return { theme, setTheme, toggleTheme };
}

/** Workspace-level theme: owns the stored value and keeps tabs in sync. */
export function useWorkspaceTheme() {
  const [theme, setThemeState] = useState<CosTheme>(readInitialTheme);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY && isTheme(event.newValue)) {
        setThemeState(event.newValue);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setTheme = useCallback((next: CosTheme) => {
    setThemeState(next);
    storeTheme(next);
  }, []);

  const toggleTheme = useCallback(
    () =>
      setThemeState((prev) => {
        const next: CosTheme = prev === 'dark' ? 'light' : 'dark';
        storeTheme(next);
        return next;
      }),
    [],
  );

  return { theme, setTheme, toggleTheme };
}
