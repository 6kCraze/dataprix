import type { Metadata } from "next";
import { Archivo, JetBrains_Mono } from "next/font/google";
import { Footer } from "@/components/Footer";
import { Nav } from "@/components/Nav";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo", display: "swap" });
const code = JetBrains_Mono({ subsets: ["latin"], variable: "--font-code", display: "swap" });

export const metadata: Metadata = {
  title: "BoxBox: should Hamilton have pitted?",
  description: "Abu Dhabi 2021, decided on the last lap. A data science investigation using 137 Formula 1 races.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={`dark ${archivo.variable} ${code.variable}`}><body><Nav />{children}<Footer /></body></html>;
}
