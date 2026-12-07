import type { Metadata } from 'next';
import { JetBrains_Mono, Plus_Jakarta_Sans, Vazirmatn } from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const vazirmatn = Vazirmatn({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-fa',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Persia Ping — Admin Console & Backend',
  description: 'Persia Ping VPN backend, admin console with 2FA, and Android VPN platform.',
  openGraph: {
    title: 'Persia Ping — Admin Console & Backend',
    description: 'Persia Ping VPN backend, admin console with 2FA, and Android VPN platform.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Persia Ping — Admin Console & Backend',
    description: 'Persia Ping VPN backend, admin console with 2FA, and Android VPN platform.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${vazirmatn.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body
        className="min-h-screen bg-[#F5F9FF] text-slate-900 antialiased dark:bg-[#07142A] dark:text-slate-100"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
