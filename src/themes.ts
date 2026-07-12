import { ThemeConfig, Tenant } from './types';

export const THEMES: ThemeConfig[] = [
  {
    id: 'emerald',
    name: 'Emerald Growth (MSME Standard)',
    primaryClass: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    secondaryClass: 'text-emerald-600 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-400',
    bgGradient: 'from-emerald-500/10 via-background to-background',
    accentColor: 'border-emerald-500 text-emerald-600',
    cssVariables: {
      '--color-primary': '#059669',
      '--color-primary-hover': '#047857',
      '--color-accent': '#10b981'
    }
  },
  {
    id: 'indigo',
    name: 'Royal Indigo (Premium Retail)',
    primaryClass: 'bg-indigo-600 hover:bg-indigo-700 text-white',
    secondaryClass: 'text-indigo-600 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:text-indigo-400',
    bgGradient: 'from-indigo-500/10 via-background to-background',
    accentColor: 'border-indigo-500 text-indigo-600',
    cssVariables: {
      '--color-primary': '#4f46e5',
      '--color-primary-hover': '#4338ca',
      '--color-accent': '#6366f1'
    }
  },
  {
    id: 'amber',
    name: 'Amber Glow (Warm Cafe & Food)',
    primaryClass: 'bg-amber-600 hover:bg-amber-700 text-white',
    secondaryClass: 'text-amber-600 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-400',
    bgGradient: 'from-amber-500/10 via-background to-background',
    accentColor: 'border-amber-500 text-amber-600',
    cssVariables: {
      '--color-primary': '#d97706',
      '--color-primary-hover': '#b45309',
      '--color-accent': '#f59e0b'
    }
  },
  {
    id: 'crimson',
    name: 'Crimson Ledger (Classic Retail)',
    primaryClass: 'bg-rose-600 hover:bg-rose-700 text-white',
    secondaryClass: 'text-rose-600 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-400',
    bgGradient: 'from-rose-500/10 via-background to-background',
    accentColor: 'border-rose-500 text-rose-600',
    cssVariables: {
      '--color-primary': '#e11d48',
      '--color-primary-hover': '#be123c',
      '--color-accent': '#f43f5e'
    }
  },
  {
    id: 'cyan',
    name: 'Cyan Digital (Electronics & Tech)',
    primaryClass: 'bg-cyan-600 hover:bg-cyan-700 text-white',
    secondaryClass: 'text-cyan-600 bg-cyan-50 hover:bg-cyan-100 dark:bg-cyan-950/40 dark:text-cyan-400',
    bgGradient: 'from-cyan-500/10 via-background to-background',
    accentColor: 'border-cyan-500 text-cyan-600',
    cssVariables: {
      '--color-primary': '#0891b2',
      '--color-primary-hover': '#0e7490',
      '--color-accent': '#06b6d4'
    }
  },
  {
    id: 'slate',
    name: 'Slate Enterprise (Corporate Minimal)',
    primaryClass: 'bg-slate-700 hover:bg-slate-800 text-white',
    secondaryClass: 'text-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/40 dark:text-slate-400',
    bgGradient: 'from-slate-500/10 via-background to-background',
    accentColor: 'border-slate-500 text-slate-700',
    cssVariables: {
      '--color-primary': '#334155',
      '--color-primary-hover': '#1e293b',
      '--color-accent': '#64748b'
    }
  },
  {
    id: 'violet',
    name: 'Violet Wave (Creative & Boutique)',
    primaryClass: 'bg-violet-600 hover:bg-violet-700 text-white',
    secondaryClass: 'text-violet-600 bg-violet-50 hover:bg-violet-100 dark:bg-violet-950/40 dark:text-violet-400',
    bgGradient: 'from-violet-500/10 via-background to-background',
    accentColor: 'border-violet-500 text-violet-600',
    cssVariables: {
      '--color-primary': '#7c3aed',
      '--color-primary-hover': '#6d28d9',
      '--color-accent': '#8b5cf6'
    }
  }
];

export function applyThemeVariables(themeId: string) {
  const theme = THEMES.find(t => t.id === themeId) || THEMES[0];
  const root = document.documentElement;
  Object.entries(theme.cssVariables).forEach(([key, value]) => {
    root.style.setProperty(key, value);
  });
  root.style.setProperty('--primary', theme.cssVariables['--color-primary']);
  root.style.setProperty('--accent', theme.cssVariables['--color-accent']);
}

export function applyTenantTheme(tenant: Tenant) {
  const theme = THEMES.find(t => t.id === tenant.themeId) || THEMES[0];
  const root = document.documentElement;

  const primary = tenant.primaryColor || theme.cssVariables['--color-primary'];
  const accent = tenant.accentColor || theme.cssVariables['--color-accent'];

  root.style.setProperty('--primary', primary);
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--color-primary', primary);
  root.style.setProperty('--color-accent', accent);
  root.style.setProperty('--color-primary-hover', primary + 'DD');

  if (tenant.darkMode) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}
