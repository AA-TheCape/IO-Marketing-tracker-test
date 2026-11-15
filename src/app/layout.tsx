import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'Marketing Tracker',
  description: 'Administrator ticket workspace',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <div className="app-shell">
          <header className="site-header">
            <span className="site-name">Marketing Tracker</span>
          </header>
          <main id="main-content">{children}</main>
        </div>
      </body>
    </html>
  );
}
