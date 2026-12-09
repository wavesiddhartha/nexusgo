import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { Toaster } from 'sonner';
import './globals.css';

// Vendored SIL OFL files in src/fonts. next/font/google fetches Google at build time
// and the CSS it returns is not stable across machines (Node 26 on macOS failed with
// "Cannot read properties of null (reading '1')" in the Google font loader).
// Inter (SIL OFL, src/fonts/OFL-Inter.txt): the one face for everything, ChatGPT-style. Weights 400/500/600.
const inter = localFont({
  src: [{ path: '../fonts/Inter-Variable.woff2', weight: '100 900', style: 'normal' }],
  variable: '--font-sans',
  display: 'swap',
});

const dmMono = localFont({
  src: [
    { path: '../fonts/DMMono-300.ttf', weight: '300', style: 'normal' },
    { path: '../fonts/DMMono-400.ttf', weight: '400', style: 'normal' },
  ],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title:       'NexusGo',
  description: 'Chat, voice notes, and files with anyone on your Wi-Fi. No account.',
  manifest:    '/manifest.json',
  metadataBase: new URL('https://nexusgo.me'),
  icons: {
    icon: '/icon-192.png',
    shortcut: '/favicon.ico',
    apple: '/icon-192.png',
  },
  openGraph: {
    title:       'NexusGo',
    description: 'Chat, voice notes, and files with anyone on your Wi-Fi. No account.',
    url:         'https://nexusgo.me',
    siteName:    'NexusGo',
    type:        'website',
  },
  twitter: {
    card:        'summary',
    title:       'NexusGo',
    description: 'Chat, voice notes, and files with anyone on your Wi-Fi. No account.',
  },
  other: {
    'mobile-web-app-capable':          'yes',
    'apple-mobile-web-app-capable':    'yes',
    'apple-mobile-web-app-title':      'NexusGo',
    'apple-mobile-web-app-status-bar': 'default',
  },
};

export const viewport: Viewport = {
  width:           'device-width',
  initialScale:    1,
  maximumScale:    1,
  userScalable:    false,
  themeColor:      '#FFFFFF',
  viewportFit:     'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${dmMono.variable}`}>
      <body className="antialiased">
        {children}
        <Toaster
          position="bottom-center"
          offset={84}
          // Phones use mobileOffset; keep toasts above the tab bar and the composer.
          mobileOffset={{ bottom: 84, left: 16, right: 16 }}
          toastOptions={{
            actionButtonStyle: { height: 44, margin: '-10px -4px -10px 8px', padding: '0 14px', borderRadius: 999, background: 'var(--toast-action)', color: 'var(--toast-ink)', fontWeight: 600, fontSize: 15 },
            style: {
              background:    'var(--toast-bg)',
              color:         'var(--toast-ink)',
              border:        'none',
              borderRadius:  '999px',
              fontFamily:    'var(--font-sans), Inter, sans-serif',
              fontSize:      '15px',
              fontWeight:    '500',
              letterSpacing: '0',
              textTransform: 'none',
              padding:       '14px 16px',
              boxShadow:     'none',
            },
          }}
        />
      </body>
    </html>
  );
}
