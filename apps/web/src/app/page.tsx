import { ArrowRight, Contact, CreditCard, LineChart, Repeat } from "lucide-react";
import Link from "next/link";
import { LocaleSwitch } from "@/components/LocaleSwitch";
import { getI18n } from "@/i18n/server";

export default async function Home() {
  const { t } = await getI18n();
  const features = [
    { icon: CreditCard, title: t.landing.f1, desc: t.landing.f1d },
    { icon: Contact, title: t.landing.f2, desc: t.landing.f2d },
    { icon: Repeat, title: t.landing.f3, desc: t.landing.f3d },
    { icon: LineChart, title: t.landing.f4, desc: t.landing.f4d },
  ];
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5">
        <span className="text-lg font-bold tracking-tight">NFSEE</span>
        <div className="flex items-center gap-2">
          <LocaleSwitch />
          <Link href="/login" className="rounded-lg px-3 py-1.5 text-sm font-medium hover:bg-black/5">
            {t.landing.signIn}
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-5">
        <section className="grid items-center gap-12 py-12 md:grid-cols-2 md:py-20">
          <div>
            <p className="ltr inline-block rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-muted">
              {t.landing.tagline}
            </p>
            <h1 className="mt-5 text-4xl font-bold leading-tight tracking-tight md:text-5xl">{t.landing.hero}</h1>
            <div className="mt-8 flex gap-3">
              <Link href="/login" className="inline-flex h-11 items-center gap-2 rounded-xl bg-foreground px-5 text-sm font-semibold text-white">
                {t.landing.cta} <ArrowRight className="size-4 rtl:rotate-180" />
              </Link>
              <Link href="/p/mustafa" className="inline-flex h-11 items-center rounded-xl border border-border bg-surface px-5 text-sm font-semibold">
                Demo
              </Link>
            </div>
          </div>
          <div className="relative mx-auto aspect-[1.586/1] w-full max-w-md rounded-3xl bg-gradient-to-br from-zinc-900 via-zinc-800 to-zinc-950 p-7 text-white shadow-2xl">
            <div className="flex h-full flex-col justify-between">
              <div className="flex items-start justify-between">
                <span className="text-lg font-bold tracking-tight">NFSEE</span>
                <svg viewBox="0 0 24 24" className="size-7 opacity-80" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M8 6c3 3 3 9 0 12M12 4c4.2 4.2 4.2 11.8 0 16M16 2c5.5 5.5 5.5 14.5 0 20" />
                </svg>
              </div>
              <div className="flex items-end justify-between">
                <div>
                  <div className="text-xl font-semibold">Your Name</div>
                  <div className="text-sm opacity-70">Founder · Company</div>
                </div>
                <div className="grid size-14 grid-cols-4 gap-0.5 rounded-md bg-white p-1.5">
                  {Array.from({ length: 16 }, (_, i) => (
                    <span key={i} className={[0, 2, 3, 5, 6, 9, 10, 12, 15].includes(i) ? "bg-black" : ""} />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
        <section className="grid gap-4 pb-20 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <div key={f.title} className="rounded-2xl border border-border bg-surface p-5">
              <f.icon className="size-5" />
              <h3 className="mt-3 font-semibold">{f.title}</h3>
              <p className="mt-1 text-sm text-muted">{f.desc}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
