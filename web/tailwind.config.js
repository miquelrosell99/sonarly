/** @type {import('tailwindcss').Config} */
import animate from 'tailwindcss-animate';

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    // Spec grid: 480 / 768 / 1024 / 1440 (was 640 / 768 / 1024 / 1280 — only
    // sm and xl moved). Usages that must keep their old boundary use
    // explicit min-[640px]/min-[1280px] arbitrary variants.
    screens: {
      sm: '480px',
      md: '768px',
      lg: '1024px',
      xl: '1440px',
    },
    extend: {
      fontFamily: {
        sans: ['"Bricolage Grotesque"', 'system-ui', 'sans-serif'],
        display: ['"Bricolage Grotesque"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      fontSize: {
        // Small end the app actually uses (badges, kbd hints, chart axes).
        '2xs': ['0.625rem', { lineHeight: '1rem' }],
        // 11px helper/hint tier (slider ends, input explanations).
        '3xs': ['0.6875rem', { lineHeight: '1rem' }],
        // The explicit-tag glyph scales with its parent title (em-relative on
        // purpose — ExplicitTitle renders titles at several sizes).
        badge: ['0.65em', { lineHeight: '1' }],
      },
      borderRadius: {
        // Radius tokens (design system): surfaces, sheets, controls, rows.
        // Buttons are corner-full (9999px) fleet-wide (M3 corner-full at every size).
        // Centered dialogs ride 16px — 28px is reserved for edge-anchored bottom sheets.
        card: '20px',
        sheet: '28px',
        dialog: '16px',
        button: '9999px',
        input: '12px',
        item: '8px',
        popover: '4px',
      },
      boxShadow: {
        // M3 elevation tokens (--elevation-* in src/index.css, law/spec.md §5).
        // Raw Tailwind shadow-sm..2xl are banned by token-drift.
        card: 'var(--elevation-1)',
        popover: 'var(--elevation-2)',
        modal: 'var(--elevation-3)',
        overlay: 'var(--elevation-3)',
        none: 'var(--elevation-0)',
      },
      colors: {
        /* Canonical Material You roles (design-system law/spec.md
           §2; Single-track alignment). Values are
           HSL triplets in src/index.css, consumed as hsl(var(--role) /
           <alpha-value>). Cite the role, never a hue.
           ⚠ --accent is NOT the seed — per the shadcn bridge it is the HOVER
           surface (--md-sys-color-hover-overlay); the seed is `primary`.
           ⚠ `muted` is a CONTAINER (surface-container); muted TEXT is
           muted-foreground (on-surface-variant). */
        background: 'rgb(from var(--background) r g b / <alpha-value>)',
        foreground: 'rgb(from var(--foreground) r g b / <alpha-value>)',
        card: 'rgb(from var(--card) r g b / <alpha-value>)',
        'card-foreground': 'rgb(from var(--card-foreground) r g b / <alpha-value>)',
        popover: 'rgb(from var(--popover) r g b / <alpha-value>)',
        'popover-foreground': 'rgb(from var(--popover-foreground) r g b / <alpha-value>)',
        primary: 'hsl(var(--primary) / <alpha-value>)',
        'primary-foreground': 'rgb(from var(--primary-foreground) r g b / <alpha-value>)',
        secondary: 'hsl(var(--secondary) / <alpha-value>)',
        'secondary-foreground': 'rgb(from var(--secondary-foreground) r g b / <alpha-value>)',
        muted: 'rgb(from var(--muted) r g b / <alpha-value>)',
        'muted-foreground': 'rgb(from var(--muted-foreground) r g b / <alpha-value>)',
        accent: 'hsl(var(--accent) / <alpha-value>)',
        'accent-foreground': 'rgb(from var(--accent-foreground) r g b / <alpha-value>)',
        destructive: 'hsl(var(--destructive) / <alpha-value>)',
        'destructive-foreground':
          'rgb(from var(--destructive-foreground) r g b / <alpha-value>)',
        border: 'rgb(from var(--border) r g b / <alpha-value>)',
        input: 'rgb(from var(--input) r g b / <alpha-value>)',
        ring: 'hsl(var(--ring) / <alpha-value>)',
        /* Roles the app cites directly (beyond the alias layer above).
           primary-container / on-primary-container / error-soft hold FULL
           colors (color-mix outputs) — consumed raw, no hsl() wrap, no
           alpha modifiers (rulings v2.0.4/2.0.7). The TINTED surface keys
           above are also full colors (ruling 2026-12-09) — consumed via
           relative-color so alpha modifiers keep working. */
        surface: 'hsl(var(--md-sys-color-surface) / <alpha-value>)',
        'on-primary': 'hsl(var(--md-sys-color-on-primary) / <alpha-value>)',
        'on-surface': 'hsl(var(--md-sys-color-on-surface) / <alpha-value>)',
        'on-surface-variant':
          'hsl(var(--md-sys-color-on-surface-variant) / <alpha-value>)',
        'surface-container-high':
          'hsl(var(--md-sys-color-surface-container-high) / <alpha-value>)',
        outline: 'hsl(var(--md-sys-color-outline) / <alpha-value>)',
        error: 'hsl(var(--md-sys-color-error) / <alpha-value>)',
        success: 'hsl(var(--md-sys-color-success) / <alpha-value>)',
        warning: 'hsl(var(--md-sys-color-warning) / <alpha-value>)',
        info: 'hsl(var(--md-sys-color-info) / <alpha-value>)',
        'primary-container': 'var(--md-sys-color-primary-container)',
        'on-primary-container': 'var(--md-sys-color-on-primary-container)',
        'error-soft': 'var(--md-sys-color-error-soft)',
      },
    },
  },
  plugins: [animate],
};
