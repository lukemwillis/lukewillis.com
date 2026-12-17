import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Luke Willis",
  description:
    "Chat-first personal hub for Luke Willis — builder, engineer, and technical advisor.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-dvh bg-[#0B0D10] text-[#F3F4F6] selection:bg-[#0A84FF]/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}
