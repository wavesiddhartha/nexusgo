import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { Toaster } from 'sonner';
import '@astryxdesign/core/astryx.css';
import '@astryxdesign/theme-neutral/theme.css';
import './globals.css';

// Vendored SIL OFL files in src/fonts. next/font/google fetches Google at build time
// and the CSS it returns is not stable across machines (Node 26 on macOS failed with
// "Cannot read properties of null (reading '1')" in the Google font loader).
const dmSans = localFont({
  src: [
    { path: '../fonts/DMSans-400.woff2', weight: '400', style: 'normal' },
    { path: '../fonts/DMSans-500.woff2', weight: '500', style: 'normal' },
    { path: '../fonts/DMSans-600.woff2', weight: '600', style: 'normal' },
    { path: '../fonts/DMSans-700.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-sans',
  display: 'swap',
});

const outfit = localFont({
  src: [
    { path: '../fonts/Outfit-300.woff2', weight: '300', style: 'normal' },
    { path: '../fonts/Outfit-400.woff2', weight: '400', style: 'normal' },
    { path: '../fonts/Outfit-500.woff2', weight: '500', style: 'normal' },
  ],
  variable: '--font-display',
  display: 'swap',
});

// Playful hand lettering for character names (SIL OFL, src/fonts/OFL-GochiHand.txt).
const hand = localFont({
  src: [{ path: '../fonts/GochiHand-400.woff2', weight: '400', style: 'normal' }],
  variable: '--font-hand',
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
    <html lang="en" className={`${dmSans.variable} ${dmMono.variable} ${hand.variable} ${outfit.variable}`}>
      <body className="font-sans antialiased">
        {children}
        <Toaster
          position="bottom-center"
          offset={84}
          toastOptions={{
            style: {
              background:    '#080808',
              color:         '#fff',
              border:        'none',
              borderRadius:  '16px',
              fontFamily:    'var(--font-sans), DM Sans, sans-serif',
              fontSize:      '14px',
              fontWeight:    '500',
              padding:       '12px 16px',
              boxShadow:     '0 8px 24px rgba(0,0,0,0.16)',
            },
          }}
        />
      </body>
    </html>
  );
}
