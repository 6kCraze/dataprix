"use client";
import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const LINKS = [["/#replay", "The race"], ["/#answer", "The answer"], ["/#decision", "Make the call"], ["/#evidence", "Evidence"], ["/#engineer", "Ask the data"], ["/research", "Research"], ["/explore", "Race explorer"]] as const;

/** Clear over the race, solid over the pages. It takes the colours of whatever is under it. */
export function Nav() {
  const path = usePathname(), [dark, setDark] = useState(path === "/"), [clear, setClear] = useState(path === "/"), [open, setOpen] = useState(false);
  useEffect(() => {
    const f = () => { const under = document.elementsFromPoint(innerWidth / 2, 34).find((e) => !e.closest("header")); setDark(!!under?.closest(".night") && !under.closest("[data-day]")); setClear(!!under?.closest("#replay")); };
    f(); const id = setTimeout(f, 300); addEventListener("scroll", f, { passive: true }); addEventListener("resize", f); return () => { clearTimeout(id); removeEventListener("scroll", f); removeEventListener("resize", f); };
  }, [path]);
  useEffect(() => setOpen(false), [path]);
  const item = "rounded-[3px] px-3 py-2 text-[16px] font-bold whitespace-nowrap transition-colors hover:bg-ink hover:text-bg";
  return (
    <header className={cn("fixed inset-x-0 top-0 z-50 text-ink transition-colors duration-300", dark && "night", clear ? dark && "bg-[linear-gradient(180deg,rgb(4_6_10/0.55),transparent)]" : dark ? "bg-bg" : "border-b border-line bg-bg")}>
      <nav className="wrap flex h-16 items-center justify-between gap-6" aria-label="Main">
        <Link href="/" className="flex items-center gap-2.5 text-[22px] font-extrabold tracking-tight"><Mark />DataPrix</Link>
        <div className="-mr-3 hidden lg:flex">{LINKS.map(([href, label]) => <Link key={href} href={href} className={cn(item, path === href && "bg-ink text-bg")}>{label}</Link>)}</div>
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="menu" aria-label={open ? "Close menu" : "Open menu"} className="-mr-2 grid size-11 place-items-center lg:hidden">{open ? <X /> : <Menu />}</button>
      </nav>
      {open && <div id="menu" className="night border-t border-line bg-bg pb-5 text-ink lg:hidden"><div className="wrap grid pt-2">{LINKS.map(([href, label]) => <Link key={href} href={href} onClick={() => setOpen(false)} className="display border-b border-line py-3.5 text-[2.1rem]">{label}</Link>)}</div></div>}
    </header>
  );
}

export function Mark({ className }: { className?: string }) { // a bar chart built from chequered flag squares
  return <svg viewBox="0 0 28 28" className={cn("size-6", className)} aria-hidden><path d="M3 19.4h3.8a1.8 1.8 0 0 1 1.8 1.8v3.8a1.8 1.8 0 0 1-1.8 1.8h-3.8a1.8 1.8 0 0 1-1.8-1.8v-3.8a1.8 1.8 0 0 1 1.8-1.8z M12.1 10.3h3.8a1.8 1.8 0 0 1 1.8 1.8v3.8a1.8 1.8 0 0 1-1.8 1.8h-3.8a1.8 1.8 0 0 1-1.8-1.8v-3.8a1.8 1.8 0 0 1 1.8-1.8z M21.2 19.4h3.8a1.8 1.8 0 0 1 1.8 1.8v3.8a1.8 1.8 0 0 1-1.8 1.8h-3.8a1.8 1.8 0 0 1-1.8-1.8v-3.8a1.8 1.8 0 0 1 1.8-1.8z M21.2 1.2h3.8a1.8 1.8 0 0 1 1.8 1.8v3.8a1.8 1.8 0 0 1-1.8 1.8h-3.8a1.8 1.8 0 0 1-1.8-1.8v-3.8a1.8 1.8 0 0 1 1.8-1.8z" fill="var(--color-ham)" /><path d="M12.1 19.4h3.8a1.8 1.8 0 0 1 1.8 1.8v3.8a1.8 1.8 0 0 1-1.8 1.8h-3.8a1.8 1.8 0 0 1-1.8-1.8v-3.8a1.8 1.8 0 0 1 1.8-1.8z M21.2 10.3h3.8a1.8 1.8 0 0 1 1.8 1.8v3.8a1.8 1.8 0 0 1-1.8 1.8h-3.8a1.8 1.8 0 0 1-1.8-1.8v-3.8a1.8 1.8 0 0 1 1.8-1.8z" fill="var(--color-ver)" /></svg>;
}
