import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { Toaster } from 'sonner';
import '@astryxdesign/core/astryx.css';
import '@astryxdesign/theme-neutral/theme.css';
import './globals.css';

// Vendored SIL OFL files in src/fonts. next/font/google fetches Google at build time
// and the CSS it returns is not stable across machines (Node 26 on macOS failed with
// "Cannot read properties of null (reading '1')" in the Google font loader).
// Inter (SIL OFL, src/fonts/OFL-Inter.txt): the neutral UI sans, regular (400) to semibold (600). No light weights.
const inter = localFont({
  src: [{ path: '../fonts/Inter-Variable.woff2', weight: '100 900', style: 'normal' }],
  variable: '--font-sans',
  display: 'swap',
});

// Bodoni Moda (SIL OFL, src/fonts/OFL-BodoniModa.txt): Didone for the NEXUSGO wordmark, screen titles and the chat-header name.
// Used at weight 500-600 with optical sizing so the hairlines stay visible.
const bodoni = localFont({
  src: [{ path: '../fonts/BodoniModa-Variable.woff2', weight: '400 900', style: 'normal' }],
  variable: '--font-didone',
  display: 'swap',
});

// Tinos (SIL OFL, src/fonts/OFL-Tinos.txt): Times New Roman-metric serif for body and list text.
const tinos = localFont({
  src: [
    { path: '../fonts/Tinos-Regular.woff2', weight: '400', style: 'normal' },
    { path: '../fonts/Tinos-Bold.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-serif',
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
    <html lang="en" className={`${inter.variable} ${bodoni.variable} ${tinos.variable} ${dmMono.variable}`}>
      <body className="antialiased">
        {children}
        <Toaster
          position="bottom-center"
          offset={84}
          toastOptions={{
            style: {
              background:    '#000000',
              color:         '#ffffff',
              border:        'none',
              borderRadius:  '0px',
              fontFamily:    'var(--font-sans), Inter, sans-serif',
              fontSize:      '14px',
              fontWeight:    '500',
              letterSpacing: '0.03em',
              textTransform: 'uppercase',
              padding:       '14px 16px',
              boxShadow:     'none',
            },
          }}
        />
      </body>
    </html>
  );
}
