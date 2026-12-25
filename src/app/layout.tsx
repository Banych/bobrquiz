import type { Metadata } from 'next';
import { Geist, Geist_Mono, Onest } from 'next/font/google';
import './globals.css';
import { AppProviders } from './providers';
import { validateEnvironment } from '@lib/env-validation';
import { SITE_URL } from '@lib/site-url';

// Validate environment variables at startup
if (typeof window === 'undefined') {
  validateEnvironment();
}

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

/**
 * Only the svoyak mode uses it (`pine` and `pine-light` in globals.css). It is
 * declared here, so that dialogs outside a screen have it too; without a
 * preload no other page downloads it.
 */
const onest = Onest({
  variable: '--font-onest',
  subsets: ['latin', 'cyrillic'],
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Bobr Quiz',
  description:
    'Host live multiplayer quiz sessions with real-time scoring, speed bonuses, and instant leaderboards.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${onest.variable} antialiased`}
      >
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
