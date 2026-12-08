import type { Metadata } from 'next';
import './globals.css';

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
    <html lang="en" suppressHydrationWarning>
      <body
        className="min-h-screen bg-[#F5F9FF] text-slate-900 antialiased dark:bg-[#07142A] dark:text-slate-100"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
