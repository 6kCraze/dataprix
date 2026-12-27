import type { Metadata } from "next";
import { Explorer } from "@/components/explore/Explorer";
import type { Index } from "@/components/explore/types";
import index from "@/public/data/explore/index.json";

export const metadata: Metadata = { title: "Race explorer | DataPrix", description: "Positions, gaps, safety cars and tyre strategy for every Formula 1 race from 2021 to 2026." };

export default function Page() {
  return <Explorer index={index as unknown as Index} />;
}
