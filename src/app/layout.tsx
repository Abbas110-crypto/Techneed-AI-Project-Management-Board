import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Techneed Management Dashboard",
  description: "A Trello-style project management dashboard for Techneed teams.",
  icons: {
    icon: [{ url: "/techneed-icon.png", type: "image/png" }],
    shortcut: "/techneed-icon.png",
    apple: "/techneed-icon.png"
  }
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
