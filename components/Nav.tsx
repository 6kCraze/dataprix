"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ScrollProgress } from "@/components/ui/scroll-progress";
import { cn } from "@/lib/utils";

const LINKS = [["/#replay", "Replay"], ["/#decision", "The call"], ["/#evidence", "Evidence"], ["/#engineer", "Ask the data"], ["/research", "Research"], ["/explore", "Race explorer"]] as const;

export function Nav() {
  const path = usePathname(), [solid, setSolid] = useState(false);
  useEffect(() => { const f = () => setSolid(scrollY > 40); f(); addEventListener("scroll", f, { passive: true }); return () => removeEventListener("scroll", f); }, []);
  return (
    <header className={cn("fixed inset-x-0 top-0 z-50 border-b border-transparent transition-colors duration-300", (solid || path !== "/") && "border-white/8 bg-[#07090d]/85 backdrop-blur-xl")}>
      <nav className="wrap flex h-16 items-center justify-between gap-6" aria-label="Main">
        <Link href="/" className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight" style={{ fontStretch: "118%" }}><Mark />BoxBox</Link>
        <div className="flex gap-0.5 overflow-x-auto [scrollbar-width:none]">{LINKS.map(([href, label]) => <Link key={href} href={href} className={cn("rounded-md px-3 py-2 text-[14px] font-medium whitespace-nowrap text-soft transition-colors hover:bg-white/8 hover:text-ink", path === href && "text-ink", href.startsWith("/#") && "hidden md:block")}>{label}</Link>)}</div>
      </nav>
      {path === "/" && <ScrollProgress className="top-16 h-[2px] bg-linear-to-r from-ham via-ink to-ver" />}
    </header>
  );
}

export function Mark({ className }: { className?: string }) { // two boxes: the radio call, and the pit box
  return <svg viewBox="0 0 28 28" className={cn("size-6", className)} aria-hidden><rect x="1.5" y="1.5" width="17" height="17" rx="4" fill="none" stroke="var(--color-ham-hi)" strokeWidth="3" /><rect x="9.5" y="9.5" width="17" height="17" rx="4" fill="var(--color-ver-hi)" /></svg>;
}
