import type { Metadata } from "next";
import { Contents } from "@/components/research/Contents";
import { Section, type Part } from "@/components/research/Section";
import research from "@/public/data/research.json";

export const metadata: Metadata = { title: "The research | DataPrix", description: research.summary };

export default function Page() {
  const parts = research.sections as unknown as Part[], queries = parts.filter((p) => p.sql).length;
  return (
    <main className="wrap pt-32">
      <header className="grid gap-x-14 gap-y-6 border-b border-line pb-14 lg:grid-cols-[1.05fr_1fr]">
        <h1 className="text-[clamp(2.6rem,5.6vw,4.6rem)] leading-[0.98] font-extrabold">{research.title}</h1>
        <div className="self-end"><p className="text-[17.5px] leading-relaxed text-soft">{research.summary}</p><p className="mt-5 text-[14px] text-dim">{parts.length} questions, {queries} live SQL queries. Every number is filled in from the data when the page is built.</p></div>
      </header>
      <div className="mt-14 grid gap-14 lg:grid-cols-[200px_minmax(0,1fr)]">
        <Contents items={parts.map(({ id, title }) => ({ id, title }))} />
        <article className="min-w-0">{parts.map((p) => <Section key={p.id} part={p} />)}</article>
      </div>
    </main>
  );
}
