import React from 'react';
export const metadata = {
  title: 'Cái tiệm lộn xộn — Ốp Lưng Điện Thoại, iPad & Tự Thiết Kế 2D/3D',
  description: 'Website thương mại điện tử Cái tiệm lộn xộn'
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="vi"><body>{children}</body></html>;
}
