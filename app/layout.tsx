import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tibia Sprite Studio",
  description: "Gerador de sprites para Tibia e OT servers com IA",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
