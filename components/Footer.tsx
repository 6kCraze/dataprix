import { Mark } from "./Nav";

export function Footer() {
  return (
    <footer className="mt-28 border-t border-line py-12 text-[14px] leading-relaxed text-soft">
      <div className="wrap grid gap-10 md:grid-cols-[1.2fr_1fr_1fr]">
        <div><p className="flex items-center gap-2.5 text-lg font-extrabold text-ink"><Mark />DataPrix</p><p className="mt-3 max-w-[44ch]">Did Hamilton make the wrong call? A data science investigation using 137 Formula 1 races.</p></div>
        <div><p className="font-bold text-ink">Data</p><p className="mt-2">Timing and telemetry from <a className="underline underline-offset-4 hover:text-ink" href="https://docs.fastf1.dev/">FastF1</a> and <a className="underline underline-offset-4 hover:text-ink" href="https://openf1.org/">OpenF1</a>. Results from <a className="underline underline-offset-4 hover:text-ink" href="https://github.com/jolpica/jolpica-f1">Jolpica</a>.</p></div>
        <div><p className="font-bold text-ink">Models and credits</p><p className="mt-2">&ldquo;<a className="underline underline-offset-4 hover:text-ink" href="https://sketchfab.com/3d-models/c2703044775148ba8f1b5bbfbfcd7938">Red Bull Racing</a>&rdquo; by Jan Esch and &ldquo;<a className="underline underline-offset-4 hover:text-ink" href="https://sketchfab.com/3d-models/967ecec37468412083c40c62b3d7234d">F1 2021 McLaren MCL35M</a>&rdquo; by Excalibur (repainted as Hamilton&rsquo;s car, logos removed), both <a className="underline underline-offset-4 hover:text-ink" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, resized for the web. Interface parts from <a className="underline underline-offset-4 hover:text-ink" href="https://magicui.design/">Magic UI</a>.</p></div>
      </div>
      <p className="wrap mt-10 text-[13px] text-dim">An independent student project. Not affiliated with Formula 1, any team or any driver. Names and logos belong to their owners.</p>
    </footer>
  );
}
