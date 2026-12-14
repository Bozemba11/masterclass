import type { ReactNode } from 'react';

export const metadata = {
  title: 'Masterclass Tanzania',
  description: 'Masterclass Tanzania Management System',
};

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        {/* Tailwind CSS Play CDN for Walking Skeleton styling */}
        <script src="https://cdn.tailwindcss.com" />
      </head>
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
