import type { ReactNode } from 'react';

export const metadata = {
  title: 'Masterclass Tanzania',
  description: 'Masterclass Tanzania Management System',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
