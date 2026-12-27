"use client";
import { useMemo } from "react";
import { Replay } from "@/components/replay/Replay";
import { Clock, useJson } from "@/lib/replay";
import type { Lap, Model } from "@/lib/types";

export function Home({ model }: { model: Model }) {
  const lap = useJson<Lap>("/data/lap58.json");
  const clock = useMemo(() => (lap ? new Clock(lap.drivers.HAM.t[lap.drivers.HAM.t.length - 1]) : null), [lap]);
  return <main><Replay lap={lap} clock={clock} /></main>;
}
