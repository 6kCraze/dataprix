import type { Metadata } from "next";
import { JetBrains_Mono, Sofia_Sans, Sofia_Sans_Extra_Condensed } from "next/font/google";
import { Footer } from "@/components/Footer";
import { Nav } from "@/components/Nav";
import "./globals.css";

const sofia = Sofia_Sans({ subsets: ["latin"], variable: "--font-sofia", display: "swap" });
const condensed = Sofia_Sans_Extra_Condensed({ subsets: ["latin"], weight: ["800", "900"], variable: "--font-sofia-xc", display: "swap" });
const code = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jet", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "dataprix.vercel.app"}`),
  openGraph: { type: "website", siteName: "DataPrix", images: [{ url: "/og.jpg", width: 1200, height: 630, alt: "Two Formula 1 cars at night under the words: Should Hamilton have pitted?" }] },
  twitter: { card: "summary_large_image" },
  title: "DataPrix: should Hamilton have pitted?",
  description: "Abu Dhabi 2021, decided on the last lap. A data science investigation using 137 Formula 1 races.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={`${sofia.variable} ${condensed.variable} ${code.variable}`}><body><Nav />{children}<Footer /></body></html>;
}
