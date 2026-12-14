import type { Config } from 'tailwindcss';
import animate from 'tailwindcss-animate';

const config: Config = {
  darkMode: ['class'],
  content: [
    './src/pages/**/*.{ts,tsx}',
    './src/components/**/*.{ts,tsx}',
    './src/app/**/*.{ts,tsx}',
    './src/layouts/**/*.{ts,tsx}',
  ],
  theme: {
  	container: {
  		center: true,
  		padding: '2rem',
  		screens: {
  			'2xl': '1400px'
  		}
  	},
  	extend: {
  		colors: {
  			border: 'hsl(var(--border))',
  			input: 'hsl(var(--input))',
  			ring: 'hsl(var(--ring))',
  			background: 'hsl(var(--background))',
  			foreground: 'hsl(var(--foreground))',
  			primary: {
  				DEFAULT: 'hsl(var(--primary))',
  				foreground: 'hsl(var(--primary-foreground))'
  			},
  			secondary: {
  				DEFAULT: 'hsl(var(--secondary))',
  				foreground: 'hsl(var(--secondary-foreground))'
  			},
  			destructive: {
  				DEFAULT: 'hsl(var(--destructive))',
  				foreground: 'hsl(var(--destructive-foreground))'
  			},
  			muted: {
  				DEFAULT: 'hsl(var(--muted))',
  				foreground: 'hsl(var(--muted-foreground))'
  			},
  			accent: {
  				DEFAULT: 'hsl(var(--accent))',
  				foreground: 'hsl(var(--accent-foreground))'
  			},
  			popover: {
  				DEFAULT: 'hsl(var(--popover))',
  				foreground: 'hsl(var(--popover-foreground))'
  			},
  			card: {
  				DEFAULT: 'hsl(var(--card))',
  				foreground: 'hsl(var(--card-foreground))'
  			},
  			surface: 'hsl(var(--surface))',
  			'surface-foreground': 'hsl(var(--surface-foreground))',
  			canvas: 'hsl(var(--canvas))',
  			'canvas-foreground': 'hsl(var(--canvas-foreground))',
  			ink: 'hsl(var(--ink))',
  			cream: 'hsl(var(--cream))',
  			line: 'hsl(var(--line))',
  			hair: 'hsl(var(--hair))',
  			'focus-ring': 'hsl(var(--focus-ring))',
  			status: {
  				online: 'var(--status-online)',
  				away: 'var(--status-away)',
  				offline: 'var(--status-offline)',
  				idle: 'var(--status-idle)'
  			},
  			chirp: {
  				forest: 'hsl(var(--brand))',
  				fresh: '#7AC943',
  				cream: 'hsl(var(--canvas))',
  				soft: 'hsl(var(--brand-soft))'
  			},
  			sidebar: {
  				DEFAULT: 'hsl(var(--sidebar-background))',
  				foreground: 'hsl(var(--sidebar-foreground))',
  				primary: 'hsl(var(--sidebar-primary))',
  				'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
  				accent: 'hsl(var(--sidebar-accent))',
  				'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
  				border: 'hsl(var(--sidebar-border))',
  				ring: 'hsl(var(--sidebar-ring))'
  			}
  		},
  		borderRadius: {
  			sm: '0.5rem',
  			md: '0.625rem',
  			lg: '0.75rem',
  			xl: '1rem',
  			'2xl': '1.25rem'
  		},
  		boxShadow: {
  			card: '0 1px 2px hsl(150 14% 9% / .04), 0 1px 1px hsl(150 14% 9% / .03)',
  			pop: '0 16px 40px -12px hsl(150 14% 9% / .22), 0 0 0 1px hsl(var(--border))'
  		}
  	}
  },
  plugins: [animate],
};

export default config;
