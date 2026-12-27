import type { Metadata } from "next";
import { Archivo, JetBrains_Mono } from "next/font/google";
import { Footer } from "@/components/Footer";
import { Nav } from "@/components/Nav";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo", display: "swap" });
const code = JetBrains_Mono({ subsets: ["latin"], variable: "--font-code", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "boxbox-iota.vercel.app"}`),
  openGraph: { type: "website", siteName: "DataPrix", images: [{ url: "/og.jpg", width: 1200, height: 630, alt: "Two Formula 1 cars at night under the words: Should Hamilton have pitted?" }] },
  twitter: { card: "summary_large_image" },
  title: "DataPrix: should Hamilton have pitted?",
  description: "Abu Dhabi 2021, decided on the last lap. A data science investigation using 137 Formula 1 races.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={`dark ${archivo.variable} ${code.variable}`}><body><Nav />{children}<Footer /></body></html>;
}
