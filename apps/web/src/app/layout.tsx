import type { Metadata, Viewport } from 'next';
import { DM_Sans, DM_Mono }       from 'next/font/google';
import { Toaster }                 from 'sonner';
import './globals.css';

const dmSans = DM_Sans({
  subsets:  ['latin'],
  variable: '--font-sans',
  weight:   ['400', '500', '600', '700'],
  display:  'swap',
});

const dmMono = DM_Mono({
  subsets:  ['latin'],
  variable: '--font-mono',
  weight:   ['300', '400'],
  display:  'swap',
});

export const metadata: Metadata = {
  title:       'nexusgo',
  description: 'Instant, private, serverless communication. No accounts. No cloud.',
  manifest:    '/manifest.json',
  metadataBase: new URL('https://nexusgo.me'),
  icons: {
    icon: '/icon-192.png',
    shortcut: '/favicon.ico',
    apple: '/icon-192.png',
  },
  openGraph: {
    title:       'nexusgo',
    description: 'Instant peer-to-peer communication. No accounts. No cloud.',
    url:         'https://nexusgo.me',
    siteName:    'nexusgo',
    type:        'website',
  },
  twitter: {
    card:        'summary',
    title:       'nexusgo',
    description: 'Instant peer-to-peer communication. No accounts. No cloud.',
  },
  other: {
    'mobile-web-app-capable':          'yes',
    'apple-mobile-web-app-capable':    'yes',
    'apple-mobile-web-app-title':      'nexusgo',
    'apple-mobile-web-app-status-bar': 'default',
  },
};

export const viewport: Viewport = {
  width:           'device-width',
  initialScale:    1,
  maximumScale:    1,
  userScalable:    false,
  themeColor:      '#ffffff',
  viewportFit:     'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${dmSans.variable} ${dmMono.variable}`}>
      <body className="font-sans antialiased bg-white text-black">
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
