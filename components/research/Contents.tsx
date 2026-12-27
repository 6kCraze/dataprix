"use client";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export function Contents({ items }: { items: { id: string; title: string }[] }) {
  const [now, setNow] = useState(items[0].id);
  useEffect(() => {
    const f = () => { let at = items[0].id; for (const i of items) if ((document.getElementById(i.id)?.getBoundingClientRect().top ?? 1e9) < innerHeight * 0.35) at = i.id; setNow(at); };
    f(); addEventListener("scroll", f, { passive: true }); return () => removeEventListener("scroll", f);
  }, [items]);
  return (
    <nav aria-label="Contents" className="sticky top-24 hidden max-h-[calc(100vh-8rem)] self-start overflow-y-auto lg:block"><ol className="relative border-l border-line">{items.map((i) => <li key={i.id}><a href={`#${i.id}`} aria-current={now === i.id ? "location" : undefined} className={cn("-ml-px block border-l-2 border-transparent py-1.5 pl-4 text-[14px] leading-snug text-soft transition-colors hover:text-ink", now === i.id && "border-ver font-semibold text-ink")}>{i.title}</a></li>)}</ol></nav>
  );
}
