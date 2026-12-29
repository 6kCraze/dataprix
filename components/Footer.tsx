import Link from "next/link";
import { Mark } from "./Nav";

const A = "underline decoration-line-strong decoration-2 underline-offset-4 transition-colors hover:text-ink hover:decoration-ver";

export function Footer() {
  return (
    <footer className="night overflow-hidden bg-bg text-[16px] leading-[1.55] text-soft">
      <div className="kerb h-3" />
      <div className="wrap relative z-10 grid gap-x-12 gap-y-10 pt-16 md:grid-cols-[1.2fr_1fr_1fr]">
        <div><p className="flex items-center gap-3 text-[24px] font-extrabold text-ink"><Mark className="size-7" />DataPrix</p><p className="mt-3 max-w-[40ch]">Did Hamilton make the wrong call? A data science investigation using 137 Formula 1 races.</p>
          <p className="mt-5 flex flex-wrap gap-x-6 gap-y-2 font-bold text-ink"><Link href="/research" className={A}>Research</Link><Link href="/explore" className={A}>Race explorer</Link><a href="https://github.com/6kCraze/dataprix" className={A}>Code on GitHub</a></p></div>
        <div><p className="font-extrabold text-ink">Data</p><p className="mt-2">Timing and telemetry from <a className={A} href="https://docs.fastf1.dev/">FastF1</a> and <a className={A} href="https://openf1.org/">OpenF1</a>. Results from <a className={A} href="https://github.com/jolpica/jolpica-f1">Jolpica</a>.</p></div>
        <div><p className="font-extrabold text-ink">Models and credits</p><p className="mt-2">&ldquo;<a className={A} href="https://sketchfab.com/3d-models/c2703044775148ba8f1b5bbfbfcd7938">Red Bull Racing</a>&rdquo; by Jan Esch and &ldquo;<a className={A} href="https://sketchfab.com/3d-models/967ecec37468412083c40c62b3d7234d">F1 2021 McLaren MCL35M</a>&rdquo; by Excalibur (repainted as Hamilton&rsquo;s car, logos removed), both <a className={A} href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, resized for the web. The car pictures are renders of the same models. Interface parts from <a className={A} href="https://magicui.design/">Magic UI</a>.</p></div>
      </div>
      <div className="pointer-events-none relative mx-auto mt-16 max-w-[1880px] md:mt-24" aria-hidden>{/* decoration: must never catch clicks meant for the links above */}
        <p className="display text-center text-[clamp(6rem,30.5vw,36rem)] leading-[0.74] whitespace-nowrap text-[#1a212b] select-none">DataPrix</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/cars/ham-rear.webp" alt="" loading="lazy" className="absolute bottom-[4%] left-[7%] w-[40%] drop-shadow-[0_18px_14px_rgb(0_0_0/0.7)]" />{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/cars/ver-rear.webp" alt="" loading="lazy" className="absolute bottom-[1%] left-[49%] w-[44%] drop-shadow-[0_18px_14px_rgb(0_0_0/0.7)]" />
      </div>
      <div className="relative bg-[#04060a]"><p className="wrap py-6 text-[14.5px]">An independent student project. Not affiliated with Formula 1, any team or any driver. Names and logos belong to their owners.</p></div>
    </footer>
  );
}
