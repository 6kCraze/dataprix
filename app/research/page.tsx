import type { Metadata } from "next";
import { Contents } from "@/components/research/Contents";
import { Section, type Part } from "@/components/research/Section";
import research from "@/public/data/research.json";

export const metadata: Metadata = { title: "The research | DataPrix", description: research.summary };

export default function Page() {
  const parts = research.sections as unknown as Part[], queries = parts.filter((p) => p.sql).length;
  return (
    <main className="wrap pt-32 pb-20 md:pt-36">
      <header className="grid gap-x-14 gap-y-7 pb-20 lg:grid-cols-[1.25fr_1fr]">
        <h1 className="display text-[clamp(4rem,9.4vw,9rem)]">{research.title}</h1>
        <div className="self-end"><p className="max-w-[58ch] text-[20px] leading-[1.5]">{research.summary}</p><p className="mt-5 text-[16px] text-soft">{parts.length} questions, {queries} live SQL queries. Every number is filled in from the data when the page is built.</p></div>
      </header>
      <div className="grid gap-14 lg:grid-cols-[230px_minmax(0,1fr)]">
        <Contents items={parts.map(({ id, title }) => ({ id, title }))} />
        <article className="min-w-0">{parts.map((p) => <Section key={p.id} part={p} />)}</article>
      </div>
    </main>
  );
}
