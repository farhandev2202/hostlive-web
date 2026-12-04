import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { Geist, Geist_Mono } from 'next/font/google';
import { ThemeProvider } from 'next-themes';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/components/providers/AuthProvider';
import { MonthProvider } from '@/components/providers/MonthProvider';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: {
    default: 'Hostlive — Studio Live Operations',
    template: '%s | Hostlive',
  },
  description: 'Sistem manajemen operasional live streaming studio affiliate',
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f9fafb' },
    { media: '(prefers-color-scheme: dark)', color: '#0f172a' },
  ],
};

/**
 * Semua halaman dirender dinamis supaya CSP nonce (dari middleware) bisa
 * disuntikkan ke script Next.js. Aplikasi ini memang selalu butuh sesi user,
 * jadi kehilangan optimasi static tidak berdampak nyata.
 */
export const dynamic = 'force-dynamic';

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Nonce dari middleware (CSP) supaya script inline next-themes ikut diizinkan.
  const nonce = (await headers()).get('x-nonce') ?? undefined;

  return (
    <html
      lang="id"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable}`}
    >
      <body className="min-h-screen bg-background text-foreground font-sans antialiased" suppressHydrationWarning>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
          nonce={nonce}
        >
          <AuthProvider>
            <MonthProvider>
              {children}
              <Toaster position="top-right" richColors closeButton />
            </MonthProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
