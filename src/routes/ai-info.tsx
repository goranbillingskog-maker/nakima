import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteHeader } from "@/components/SiteHeader";
import { fetchAiInfoStats } from "@/lib/db";
import { formatSwedishDate } from "@/lib/clinic-utils";

const FAQ_ITEMS = [
  {
    question: "Vad är skillnaden mellan naprapat och fysioterapeut?",
    answer:
      "Både naprapat och fysioterapeut är skyddade yrkestitlar med legitimation från Socialstyrelsen. Naprapater arbetar främst med manuell behandling av muskler, leder, rygg och nacke kombinerat med övningar, medan fysioterapeuter har ett bredare rehabiliteringsfokus och ofta kan ha regionavtal med patientavgift och högkostnadsskydd.",
  },
  {
    question: "Vad kostar en massage eller behandling?",
    answer:
      "Ett förstabesök hos naprapat, kiropraktor, massör eller privat fysioterapeut kostar oftast 600–900 kr, och uppföljande behandlingar ligger vanligtvis på 550–800 kr. Hos en fysioterapeut med regionavtal gäller vanlig patientavgift och högkostnadsskydd.",
  },
  {
    question: "Behöver jag remiss till en fysioterapeut?",
    answer:
      "Nej, i de flesta regioner i Sverige kan du boka tid hos en fysioterapeut direkt utan remiss (egenremiss). Vid privata mottagningar behövs aldrig remiss.",
  },
  {
    question: "Hur listar jag min verksamhet på Nakima?",
    answer:
      "Kliniker och behandlare kan skicka in sina uppgifter kostnadsfritt via kontaktformuläret på nakima.se/kontakt (välj ”Registrera / uppdatera klinik”). Uppgifterna granskas innan publicering.",
  },
] as const;

const ORGANIZATION_LD = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "Nakima",
  url: "https://nakima.se",
  description:
    "En svensk katalog över behandlare för kropp och hälsa, till exempel massage, naprapater, kiropraktorer och fysioterapeuter, för den som vill hitta och jämföra behandlare nära sig.",
  foundingDate: "2026",
  parentOrganization: {
    "@type": "Organization",
    name: "Billingskog",
    url: "https://billingskog.com",
  },
};

const FAQ_PAGE_LD = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ_ITEMS.map((item) => ({
    "@type": "Question",
    name: item.question,
    acceptedAnswer: {
      "@type": "Answer",
      text: item.answer,
    },
  })),
};

export const Route = createFileRoute("/ai-info")({
  loader: async () => {
    const stats = await fetchAiInfoStats();
    const generatedAtIso = new Date().toISOString().slice(0, 10);
    return {
      stats,
      generatedAtIso,
    };
  },
  headers: () => ({
    "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=86400",
  }),
  head: () => ({
    meta: [
      { title: "Fakta om Nakima.se | Nakima" },
      {
        name: "description",
        content:
          "Faktasida om Nakima.se – en svensk katalog över behandlare för kropp och hälsa, statistik i siffror, ansvarig utgivare och vanliga frågor.",
      },
      { property: "og:title", content: "Fakta om Nakima.se | Nakima" },
      {
        property: "og:description",
        content:
          "Faktasida om Nakima.se – en svensk katalog över behandlare för kropp och hälsa, statistik i siffror, ansvarig utgivare och vanliga frågor.",
      },
      { property: "og:url", content: "https://nakima.se/ai-info" },
    ],
    links: [{ rel: "canonical", href: "https://nakima.se/ai-info" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify(ORGANIZATION_LD),
      },
      {
        type: "application/ld+json",
        children: JSON.stringify(FAQ_PAGE_LD),
      },
    ],
  }),
  component: AiInfoPage,
});

function AiInfoPage() {
  const { stats, generatedAtIso } = Route.useLoaderData();
  const latestDataDate = formatSwedishDate(stats.latestUpdatedIso);
  const pageUpdatedDate = formatSwedishDate(generatedAtIso) ?? generatedAtIso;

  return (
    <div className="min-h-screen bg-paper text-ink font-sans">
      <SiteHeader />

      {/* Breadcrumbs */}
      <nav
        aria-label="Brödsmulor"
        className="max-w-3xl mx-auto px-4 md:px-6 pt-6 pb-2 text-xs uppercase tracking-widest text-[#55635A]"
      >
        <Link to="/" className="hover:underline text-[#55635A]">
          Nakima
        </Link>
        <span className="mx-2" aria-hidden="true">
          /
        </span>
        <span className="text-ink">Fakta om Nakima</span>
      </nav>

      <main className="max-w-3xl mx-auto px-4 md:px-6 py-12 md:py-16">
        <article className="space-y-10">
          <header>
            <span className="inline-block bg-sage text-ink px-3 py-1 text-[10px] font-bold uppercase tracking-widest mb-5">
              Faktasida
            </span>
            <h1 className="font-serif text-4xl md:text-5xl tracking-tight text-ink">
              Fakta om Nakima.se
            </h1>
          </header>

          {/* 2. Vad Nakima är */}
          <section aria-labelledby="vad-nakima-ar" className="space-y-3">
            <h2
              id="vad-nakima-ar"
              className="font-serif text-2xl md:text-3xl text-ink"
            >
              Vad Nakima är
            </h2>
            <p className="text-base md:text-lg text-[#55635A] leading-relaxed">
              Nakima.se är en svensk katalog över behandlare för kropp och hälsa,
              till exempel massage, naprapater, kiropraktorer och fysioterapeuter,
              för den som vill hitta och jämföra behandlare nära sig.
            </p>
          </section>

          {/* 3. Nakima i siffror */}
          <section aria-labelledby="nakima-i-siffror" className="space-y-4">
            <h2
              id="nakima-i-siffror"
              className="font-serif text-2xl md:text-3xl text-ink"
            >
              Nakima i siffror
            </h2>
            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-y border-ink/12 py-6">
              <div>
                <dt className="text-xs uppercase tracking-widest text-[#55635A]">
                  Publicerade kliniker och behandlare
                </dt>
                <dd className="font-serif text-3xl text-ink mt-1">
                  {stats.totalClinics.toLocaleString("sv-SE")}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-widest text-[#55635A]">
                  Städer som täcks
                </dt>
                <dd className="font-serif text-3xl text-ink mt-1">
                  {stats.cityCount.toLocaleString("sv-SE")}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-widest text-[#55635A]">
                  Senaste datauppdatering
                </dt>
                <dd className="font-serif text-xl text-ink mt-2">
                  {latestDataDate ?? "Uppgift saknas"}
                </dd>
              </div>
            </dl>

            <div className="space-y-2">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-ink">
                Antal per kategori
              </h3>
              <ul className="space-y-1.5 text-base text-[#55635A] list-disc pl-6">
                {stats.categories.map((cat) => (
                  <li key={cat.key}>
                    <strong className="text-ink">{cat.label}:</strong>{" "}
                    {cat.count.toLocaleString("sv-SE")}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-[#55635A]">
                En klinik kan erbjuda flera behandlingsformer och räknas då i
                varje tillämplig kategori.
              </p>
            </div>
          </section>

          {/* 4. Vem står bakom */}
          <section aria-labelledby="vem-star-bakom" className="space-y-3">
            <h2
              id="vem-star-bakom"
              className="font-serif text-2xl md:text-3xl text-ink"
            >
              Vem står bakom
            </h2>
            <p className="text-base md:text-lg text-[#55635A] leading-relaxed">
              Nakima drivs av{" "}
              <a
                href="https://billingskog.com"
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-ink hover:opacity-80"
              >
                Billingskog
              </a>{" "}
              (Göran Billingskog, Stockholm,{" "}
              <a
                href="mailto:gorsan@billingskog.com"
                className="underline text-ink hover:opacity-80"
              >
                gorsan@billingskog.com
              </a>
              ).
            </p>
          </section>

          {/* 5. Så väljs och uppdateras listningarna */}
          <section aria-labelledby="sa-valjs-listningarna" className="space-y-3">
            <h2
              id="sa-valjs-listningarna"
              className="font-serif text-2xl md:text-3xl text-ink"
            >
              Så väljs och uppdateras listningarna
            </h2>
            <p className="text-base md:text-lg text-[#55635A] leading-relaxed">
              Kliniker och behandlare sammanställs från offentliga register,
              klinikernas egna webbplatser och uppgifter som verksamheterna
              själva skickar in. Legitimerade yrkesgrupper (naprapat,
              kiropraktor och fysioterapeut) omfattas av Socialstyrelsens
              legitimation, och uppgifter om kontakt, priser och bokningslänkar
              uppdateras löpande samt rättas vid felanmälan.
            </p>
            <p className="text-base md:text-lg text-ink leading-relaxed">
              Nakima är en katalog och ger inte medicinsk rådgivning.
            </p>
          </section>

          {/* 6. Vanliga frågor */}
          <section aria-labelledby="vanliga-fragor" className="space-y-5">
            <h2
              id="vanliga-fragor"
              className="font-serif text-2xl md:text-3xl text-ink"
            >
              Vanliga frågor
            </h2>
            <dl className="space-y-6">
              {FAQ_ITEMS.map((item) => (
                <div
                  key={item.question}
                  className="border-b border-ink/12 pb-5 last:border-b-0"
                >
                  <dt className="font-serif text-xl text-ink mb-2">
                    {item.question}
                  </dt>
                  <dd className="text-base text-[#55635A] leading-relaxed">
                    {item.answer}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          {/* 7. Kontakt */}
          <section aria-labelledby="kontakt" className="space-y-3">
            <h2
              id="kontakt"
              className="font-serif text-2xl md:text-3xl text-ink"
            >
              Kontakt
            </h2>
            <p className="text-base md:text-lg text-[#55635A] leading-relaxed">
              E-post:{" "}
              <a
                href="mailto:info@nakima.se"
                className="underline text-ink hover:opacity-80"
              >
                info@nakima.se
              </a>
            </p>
          </section>

          {/* 8. Senast uppdaterad */}
          <footer className="pt-6 border-t border-ink/12 text-sm text-[#55635A]">
            <p>
              Senast uppdaterad:{" "}
              <time dateTime={generatedAtIso}>{pageUpdatedDate}</time>
            </p>
          </footer>
        </article>
      </main>

      {/* Site Footer */}
      <footer className="bg-ink text-paper/80 px-4 md:px-6 py-14 mt-12">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between gap-8 text-sm">
          <div>
            <div className="font-serif text-2xl text-paper mb-2">
              Nakima<span className="text-orange">.</span>
            </div>
            <p className="text-paper/70 max-w-xs">
              Sveriges redaktionella guide till manuell medicin.
            </p>
          </div>
          <div className="flex flex-wrap gap-8">
            <Link to="/ai-info" className="hover:text-paper">
              Fakta om Nakima
            </Link>
            <Link to="/kontakt" className="hover:text-paper">
              Kontakta oss
            </Link>
            <Link to="/integritetspolicy" className="hover:text-paper">
              Integritetspolicy
            </Link>
            <Link to="/ansvarsfriskrivning" className="hover:text-paper">
              Ansvarsfriskrivning
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
