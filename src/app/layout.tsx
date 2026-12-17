import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import AppHeader from "@/components/AppHeader";
import { FundsProvider } from "@/components/FundsProvider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Skandia Intelligence - Monitor de Rentabilidades",
  description: "Monitoreo en tiempo real y análisis inteligente con Inteligencia Artificial para portafolios Skandia.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <FundsProvider>
          <div className="min-h-screen bg-slate-950 text-white p-4 sm:p-8 font-sans">
            <div className="max-w-7xl mx-auto">
              <AppHeader />
              <main>{children}</main>
            </div>
          </div>
        </FundsProvider>
      </body>
    </html>
  );
}
