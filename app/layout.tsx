import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Αυτόματη συμπλήρωση λογαριασμού",
  description: "Συμπλήρωση φόρμας από λογαριασμό ρεύματος με AI",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="el" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
