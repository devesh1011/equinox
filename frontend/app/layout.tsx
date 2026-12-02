import type { Metadata } from "next";
import { Geist, Geist_Mono, Geist_Pixel, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

// design.md type system
const pixel = Geist_Pixel({ variable: "--font-pixel", subsets: ["latin"], weight: "400" });
const sans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const read = Inter({ variable: "--font-read", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-mono", subsets: ["latin"] });
const monoAlt = Geist_Mono({ variable: "--font-mono-alt", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Equinox: baskets for perps, in one click",
  description:
    "Pick a theme or build your own basket of perps. Go long, short, or both across crypto, stocks, gold and FX. Every position opens together, or none do.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const fonts = [pixel, sans, read, mono, monoAlt].map((f) => f.variable).join(" ");
  return (
    <html lang="en" className={fonts} data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  );
}
