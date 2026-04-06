import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { loadSettings, saveSettings } from './api';

export type Theme = 'dark' | 'darker' | 'slate' | 'light' | 'oceanic' | 'pastel' | 'contrast' | "hubbell";

interface ThemeContextValue {
    theme: Theme;
    setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const THEME_OPTIONS: Theme[] = ['dark', 'darker', 'slate', 'light', 'oceanic', 'pastel', 'contrast', 'hubbell'];

function normalizeTheme(value: unknown): Theme {
    return THEME_OPTIONS.includes(value as Theme) ? (value as Theme) : 'dark';
}

function applyTheme(theme: Theme) {
    document.documentElement.dataset.theme = theme;
}

export function initializeTheme(): Theme {
    const saved = loadSettings();
    const theme = normalizeTheme(saved?.theme);
    applyTheme(theme);
    return theme;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
    const [theme, setThemeState] = useState<Theme>(() => {
        const saved = loadSettings();
        return normalizeTheme(saved?.theme);
    });

    useEffect(() => {
        applyTheme(theme);
    }, [theme]);

    function setTheme(next: Theme) {
        const normalized = normalizeTheme(next);
        setThemeState(normalized);
        //Comment out below if you want theme to be saved only when clicking "Save Settings"
        saveSettings({ theme: normalized });
    }

    const value = useMemo(() => ({ theme, setTheme }), [theme]);

    return (
        <ThemeContext.Provider value={value}>
            {children}
        </ThemeContext.Provider>
    );
}

export function useTheme() {
    const context = useContext(ThemeContext);
    if (!context) throw new Error('useTheme must be used inside ThemeProvider');
    return context;
}
