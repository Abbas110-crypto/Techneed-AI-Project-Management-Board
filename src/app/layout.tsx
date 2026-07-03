import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Techneed Project Dashboard",
  description: "A Trello-style project management dashboard for Techneed teams."
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
