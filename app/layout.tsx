import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: '3人1組オンライン自習室｜税理士試験受験生専用',
  description: '3人一組の強制力・合格者平均比較・受験生専用SNSプラットフォーム',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body className="bg-slate-950 text-white antialiased">{children}</body>
    </html>
  );
}
