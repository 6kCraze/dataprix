import Link from "next/link";

export default function NotFound() {
  return (
    <main className="wrap flex min-h-[70svh] flex-col justify-center pt-24">
      <h1 className="text-[clamp(2.6rem,6vw,4.8rem)] leading-none font-extrabold">Off the track</h1>
      <p className="mt-5 max-w-[48ch] text-[17px] leading-relaxed text-soft">There is no page at this address. The replay and the answer are on the home page.</p>
      <Link href="/" className="mt-8 flex h-12 w-fit items-center rounded-lg bg-ink px-6 font-bold text-[#0a0d12]">Go to the home page</Link>
    </main>
  );
}
