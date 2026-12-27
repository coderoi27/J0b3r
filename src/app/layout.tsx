import type { Metadata } from "next";
import { Figtree } from "next/font/google";
import "./globals.css";

const figtree = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Jober — Oficios y servicios confiables cerca de ti",
  description:
    "Conectamos en México a Solicitantes con Jobers verificados en tu colonia: plomería, electricidad, tecnología, eventos y más.",
  icons: {
    icon: "/brand/jober-isotipo.svg",
    apple: "/brand/jober-icono-pwa-512.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className={`${figtree.variable} h-full antialiased`}>
      <body className="min-h-full bg-[var(--bg)] font-sans text-[var(--text)] flex flex-col">
        {children}
      </body>
    </html>
  );
}
