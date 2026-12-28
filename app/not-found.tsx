import Link from "next/link";

export default function NotFound() {
  return (
    <main className="wrap flex min-h-[88svh] flex-col justify-center pt-24 pb-16">
      <h1 className="display text-[clamp(5rem,18vw,17rem)]">Off the track</h1>
      <p className="mt-5 max-w-[48ch] text-[20px] leading-[1.5] text-soft">There is no page at this address. The replay and the answer are on the home page.</p>
      <Link href="/" className="btn-sc mt-8 w-fit">Go to the home page</Link>
    </main>
  );
}
