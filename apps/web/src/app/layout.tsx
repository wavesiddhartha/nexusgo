import type { Metadata, Viewport } from 'next';
import { DM_Sans, DM_Mono, Outfit } from 'next/font/google';
import { Toaster }                 from 'sonner';
import './globals.css';

const dmSans = DM_Sans({
  subsets:  ['latin'],
  variable: '--font-sans',
  weight:   ['400', '500', '600', '700'],
  display:  'swap',
});

const outfit = Outfit({
  subsets:  ['latin'],
  variable: '--font-display',
  weight:   ['300', '400', '500'],
  display:  'swap',
});

const dmMono = DM_Mono({
  subsets:  ['latin'],
  variable: '--font-mono',
  weight:   ['300', '400'],
  display:  'swap',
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
  themeColor:      '#f7f6f3',
  viewportFit:     'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${dmSans.variable} ${dmMono.variable} ${outfit.variable}`}>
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
