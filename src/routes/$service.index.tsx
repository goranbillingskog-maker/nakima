import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import {
  getCity,
  serviceLabels,
  treatmentDescriptions,
  type City,
  type ServiceSlug,
} from "@/lib/clinics-data";
import {
  ALL_SERVICES,
  formatClinicCount,
  formatSwedishDate,
} from "@/lib/clinic-utils";
import { fetchServiceOverview } from "@/lib/db";

const VALID_SERVICES: ServiceSlug[] = [
  "naprapat",
  "kiropraktor",
  "massage",
  "fysioterapeut",
];

interface FaqItem {
  q: string;
  a: string;
  hasComparisonLink?: boolean;
}

function getServiceFaqs(service: ServiceSlug): FaqItem[] {
  const singularLower = serviceLabels[service].singular.toLowerCase();
  const definiteLower =
    singularLower === "massage" ? "massagen" : `${singularLower}en`;

  const priceAnswer =
    service === "fysioterapeut"
      ? "Hos en fysioterapeut med regionavtal betalar du vanlig patientavgift och högkostnadsskyddet gäller. Ett privat besök kostar oftast 600–900 kr."
      : `Ett förstabesök hos en ${singularLower} i Sverige kostar oftast 600–900 kr. Uppföljande behandlingar ligger vanligtvis på 550–800 kr.`;

  const remissAnswer =
    service === "fysioterapeut"
      ? "I de flesta regioner kan du boka tid hos fysioterapeut direkt utan remiss (egenremiss). Vid privat mottagning behövs aldrig remiss."
      : `Nej, du behöver ingen remiss för att besöka en ${singularLower}. Du bokar tid direkt hos den klinik du väljer.`;

  return [
    {
      q: `Vad kostar ett besök hos en ${singularLower}?`,
      a: priceAnswer,
    },
    {
      q: `Behöver jag remiss för att gå till ${singularLower}?`,
      a: remissAnswer,
    },
    {
      q: `Hur vet jag att ${definiteLower} är legitimerad eller certifierad?`,
      a:
        service === "massage"
          ? "Massörer har ingen statlig legitimation i Sverige, utan blir certifierade eller diplomerade via branschgodkända yrkesutbildningar."
          : "Alla naprapater, kiropraktorer och fysioterapeuter har legitimation utfärdad av Socialstyrelsen, som går att kontrollera i Socialstyrelsens register (HOSP).",
    },
    {
      q: "Naprapat, kiropraktor, fysioterapeut eller massage – vad passar mig?",
      a: "Naprapater och kiropraktorer behandlar besvär i rygg, nacke, leder och muskler med manuell behandling och träning, medan fysioterapeuter ofta fokuserar på rehabilitering och kan ha regionavtal. Massage passar bäst vid muskelspänningar, stress och förebyggande återhämtning.",
      hasComparisonLink: true,
    },
  ];
}

export const Route = createFileRoute("/$service/")({
  loader: async ({ params }) => {
    if (!VALID_SERVICES.includes(params.service as ServiceSlug)) {
      throw notFound();
    }
    const service = params.service as ServiceSlug;
    const overview = await fetchServiceOverview(service);

    const populatedCities = overview.cities
      .map((entry) => {
        const city = getCity(entry.slug);
        if (!city) return null;
        return {
          city,
          count: entry.count,
          onlineCount: entry.onlineCount,
        };
      })
      .filter(
        (x): x is { city: City; count: number; onlineCount: number } =>
          Boolean(x)
      );

    return {
      service,
      overview,
      populatedCities,
    };
  },
  head: ({ loaderData }) => {
    if (!loaderData) return {};
    const { service, overview, populatedCities } = loaderData;
    const label = serviceLabels[service];
    const canonicalUrl = `https://nakima.se/${service}`;
    const countText = formatClinicCount(overview.totalClinics);
    const cityCount = populatedCities.length;
    const title = `Hitta ${label.singular.toLowerCase()} i Sverige – ${countText} i ${cityCount} städer | Nakima`;
    const description = `Jämför ${countText} inom ${treatmentDescriptions[service].title.toLowerCase()} i ${cityCount} svenska städer. Se betyg, priser, gatuadresser och boka tid direkt på Nakima.`;
    const faqs = getServiceFaqs(service);

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { property: "og:url", content: canonicalUrl },
        { property: "og:locale", content: "sv_SE" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: [{ rel: "canonical", href: canonicalUrl }],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: `${label.plural} i Sverige – städer`,
            numberOfItems: populatedCities.length,
            itemListElement: populatedCities.map((item, i) => ({
              "@type": "ListItem",
              position: i + 1,
              name: `${label.plural} i ${item.city.name}`,
              url: `https://nakima.se/${service}/${item.city.slug}`,
            })),
          }),
        },
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              {
                "@type": "ListItem",
                position: 1,
                name: "Nakima",
                item: "https://nakima.se/",
              },
              {
                "@type": "ListItem",
                position: 2,
                name: label.singular,
                item: canonicalUrl,
              },
            ],
          }),
        },
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: faqs.map((f) => ({
              "@type": "Question",
              name: f.q,
              acceptedAnswer: { "@type": "Answer", text: f.a },
            })),
          }),
        },
      ],
    };
  },
  component: ServiceLandingPage,
  notFoundComponent: () => (
    <div className="min-h-screen bg-paper text-ink flex items-center justify-center px-6">
      <div className="max-w-md text-center">
        <h1 className="font-serif text-4xl mb-3">Sidan hittades inte</h1>
        <p className="text-[#55635A] mb-6">
          Den här sidan finns inte på Nakima.
        </p>
        <Link to="/" className="underline text-ink">
          Till startsidan
        </Link>
      </div>
    </div>
  ),
});

function ServiceLandingPage() {
  const { service, overview, populatedCities } = Route.useLoaderData();
  const [cityQuery, setCityQuery] = useState("");

  const label = serviceLabels[service];
  const treatment = treatmentDescriptions[service];
  const faqs = getServiceFaqs(service);
  const latestUpdated = formatSwedishDate(overview.latestUpdated);
  const otherServices = ALL_SERVICES.filter((s) => s !== service);

  const topCities = populatedCities.slice(0, 6);

  const alphabeticalCities = useMemo(() => {
    const sorted = [...populatedCities].sort((a, b) =>
      a.city.name.localeCompare(b.city.name, "sv")
    );
    const needle = cityQuery.trim().toLowerCase();
    if (!needle) return sorted;
    return sorted.filter(
      (item) =>
        item.city.name.toLowerCase().includes(needle) ||
        item.city.region.toLowerCase().includes(needle)
    );
  }, [populatedCities, cityQuery]);

  return (
    <div className="min-h-screen bg-paper text-ink font-sans">
      <SiteHeader activeService={service} />

      {/* Brödsmulor */}
      <nav
        aria-label="Brödsmulor"
        className="max-w-7xl mx-auto px-4 md:px-6 pt-4 pb-2 text-xs uppercase tracking-widest text-[#55635A]"
      >
        <Link to="/" className="hover:underline text-[#55635A]">
          Nakima
        </Link>
        <span className="mx-2" aria-hidden="true">
          /
        </span>
        <span className="text-ink">{label.singular}</span>
      </nav>

      {/* Rubrikblock */}
      <header className="max-w-7xl mx-auto px-4 md:px-6 pt-5 pb-6 md:pt-7 md:pb-8">
        <span className="inline-block bg-sage text-ink px-3 py-1 text-[10px] font-bold uppercase tracking-widest mb-4">
          YRKESGUIDE · SVERIGE
        </span>
        <h1 className="font-serif text-[40px] md:text-6xl leading-[1.05] tracking-tight mb-4 max-w-4xl">
          Hitta {label.singular.toLowerCase()} i{" "}
          <span className="italic text-orange">Sverige</span>
        </h1>
        <p className="text-xs md:text-sm text-[#55635A] flex flex-wrap items-center gap-x-2 gap-y-1">
          {latestUpdated && (
            <>
              <span>Uppdaterad {latestUpdated}</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span>Granskad av Nakimas redaktion</span>
          <span aria-hidden="true">·</span>
          <Link
            to="/sa-granskar-vi"
            className="underline underline-offset-4 text-ink hover:opacity-80"
          >
            Så granskar vi kliniker
          </Link>
        </p>
      </header>

      {/* Kort svar (SSR) */}
      <section
        aria-label="Kort svar"
        className="max-w-7xl mx-auto px-4 md:px-6 pb-8"
      >
        <div className="bg-white border border-ink/12 p-5 md:p-7">
          <div className="text-[11px] font-bold uppercase tracking-widest text-[#55635A] mb-2">
            KORT SVAR
          </div>

          {service === "fysioterapeut" ? (
            <p className="text-sm md:text-base text-ink leading-relaxed mb-5 max-w-3xl">
              Med regionavtal betalar du patientavgift och högkostnadsskyddet
              gäller. I många regioner kan du söka direkt utan remiss. På Nakima
              jämför du {formatClinicCount(overview.totalClinics)} i{" "}
              {populatedCities.length} svenska städer.
            </p>
          ) : (
            <p className="text-sm md:text-base text-ink leading-relaxed mb-5 max-w-3xl">
              Ett första besök hos en {label.singular.toLowerCase()} i Sverige
              kostar oftast <strong>600–900 kr</strong>. Du behöver ingen remiss
              och kan boka direkt. Här jämför du{" "}
              {formatClinicCount(overview.totalClinics)} i{" "}
              {populatedCities.length} städer.
            </p>
          )}

          <dl className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6 pt-4 border-t border-ink/12">
            <div>
              <dt className="font-serif text-xl md:text-2xl text-ink">
                600–900 kr
              </dt>
              <dd className="text-xs text-[#55635A] mt-0.5">
                {service === "fysioterapeut"
                  ? "Privat första besök"
                  : "Första besöket"}
              </dd>
            </div>

            {service === "fysioterapeut" ? (
              overview.regionavtalCount > 0 ? (
                <div>
                  <dt className="font-serif text-xl md:text-2xl text-ink">
                    {overview.regionavtalCount}
                  </dt>
                  <dd className="text-xs text-[#55635A] mt-0.5">Regionavtal</dd>
                </div>
              ) : (
                <div>
                  <dt className="font-serif text-xl md:text-2xl text-ink">
                    Region & privat
                  </dt>
                  <dd className="text-xs text-[#55635A] mt-0.5">
                    Högkostnadsskydd med avtal
                  </dd>
                </div>
              )
            ) : (
              <div>
                <dt className="font-serif text-xl md:text-2xl text-ink">
                  Ingen remiss
                </dt>
                <dd className="text-xs text-[#55635A] mt-0.5">
                  Boka direkt hos kliniken
                </dd>
              </div>
            )}

            <div>
              <dt className="font-serif text-xl md:text-2xl text-ink">
                {overview.totalClinics}
              </dt>
              <dd className="text-xs text-[#55635A] mt-0.5">
                Kliniker i {populatedCities.length} städer
              </dd>
            </div>

            <div>
              <dt className="font-serif text-xl md:text-2xl text-ink">
                {overview.onlineBookingCount}
              </dt>
              <dd className="text-xs text-[#55635A] mt-0.5">
                Går att boka online
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Största städer */}
      <main className="max-w-7xl mx-auto px-4 md:px-6 pb-14 space-y-12">
        <section>
          <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
            <div>
              <h2 className="font-serif text-3xl text-ink">
                Största städer för {label.singular.toLowerCase()}
              </h2>
              <p className="text-sm text-[#55635A] mt-1">
                Välj stad för att se kliniker, priser, omdömen och karta.
              </p>
            </div>
            <Link
              to="/magasin/$slug"
              params={{ slug: "naprapat-kiropraktor-eller-fysioterapeut" }}
              className="text-sm font-medium text-ink underline underline-offset-4 hover:opacity-80"
            >
              Osäker på yrke? Jämför naprapat, kiropraktor och fysio →
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {topCities.map(({ city, count, onlineCount }) => (
              <Link
                key={city.slug}
                to="/$service/$city"
                params={{ service, city: city.slug }}
                className="group bg-paper border border-ink/12 p-5 hover:border-ink hover:bg-sage/25 transition-colors flex flex-col justify-between min-h-[120px]"
              >
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-[#55635A] mb-1">
                    {city.region}
                  </div>
                  <h3 className="font-serif text-2xl text-ink group-hover:underline underline-offset-4">
                    {label.plural} i {city.name}
                  </h3>
                </div>
                <div className="mt-4 flex items-center justify-between text-xs text-[#55635A] pt-3 border-t border-ink/10">
                  <span className="font-medium text-ink">
                    {formatClinicCount(count)}
                  </span>
                  {onlineCount > 0 && (
                    <span>{onlineCount} med onlinebokning</span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Alla städer A–Ö */}
        <section className="border-t border-ink/12 pt-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="font-serif text-3xl text-ink">
                Alla städer A–Ö ({populatedCities.length})
              </h2>
              <p className="text-sm text-[#55635A] mt-1">
                Samtliga orter där vi har listade {label.plural.toLowerCase()}.
              </p>
            </div>

            <label className="block w-full sm:w-64">
              <span className="sr-only">Sök stad</span>
              <input
                type="search"
                inputMode="search"
                placeholder="Filtrera stad eller län…"
                value={cityQuery}
                onChange={(e) => setCityQuery(e.target.value)}
                className="w-full min-h-[44px] bg-white border border-ink/20 px-3.5 text-sm text-ink placeholder:text-[#55635A]/60 focus:outline-none focus:border-ink"
              />
            </label>
          </div>

          {alphabeticalCities.length === 0 ? (
            <p className="text-sm text-[#55635A] py-6">
              Ingen stad matchar &ldquo;{cityQuery}&rdquo;.
            </p>
          ) : (
            <ul className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
              {alphabeticalCities.map(({ city, count }) => (
                <li key={city.slug}>
                  <Link
                    to="/$service/$city"
                    params={{ service, city: city.slug }}
                    className="min-h-[44px] px-4 py-2.5 bg-white border border-ink/12 hover:border-ink hover:bg-sage/25 transition-colors flex items-center justify-between gap-2 text-sm"
                  >
                    <span className="font-medium text-ink">{city.name}</span>
                    <span className="text-xs text-[#55635A] shrink-0">
                      {formatClinicCount(count)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Redaktionell guide + Andra yrken + Så granskar vi */}
        <section className="border-t border-ink/12 pt-10 grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2">
            <h2 className="font-serif text-3xl text-ink mb-4">
              Vad är {treatment.title.toLowerCase()}?
            </h2>
            <p className="text-base text-[#55635A] leading-relaxed mb-6">
              {treatment.description}
            </p>
            <h3 className="font-serif text-xl text-ink mb-3">
              Vanliga besvär som behandlas
            </h3>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-[#55635A]">
              {treatment.treats.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span className="text-[#B8521F] mt-0.5" aria-hidden="true">
                    •
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-6">
            <div className="bg-paper border border-ink/12 p-6">
              <h2 className="font-serif text-2xl text-ink mb-4">
                Andra yrken på Nakima
              </h2>
              <ul className="space-y-2.5 text-sm">
                {otherServices.map((s) => (
                  <li key={s}>
                    <Link
                      to="/$service"
                      params={{ service: s }}
                      className="text-ink underline underline-offset-4 hover:opacity-75"
                    >
                      Hitta {serviceLabels[s].singular.toLowerCase()} i Sverige
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-sage p-6 border border-ink/10">
              <div className="text-[10px] font-bold uppercase tracking-widest text-ink mb-2">
                SÅ GRANSKAR VI
              </div>
              <p className="text-sm text-ink/90 leading-relaxed mb-4">
                Nakima är en oberoende guide. Vi kontrollerar legitimation,
                kontaktuppgifter och visar alltid antalet omdömen – under 10
                omdömen visar vi ingen stor betygssiffra.
              </p>
              <Link
                to="/sa-granskar-vi"
                className="text-xs font-bold uppercase tracking-widest text-ink underline underline-offset-4 hover:opacity-75"
              >
                Läs hela metoden →
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* FAQ */}
      <section className="border-t border-ink/12 bg-sage/30">
        <div className="max-w-4xl mx-auto px-4 md:px-6 py-16">
          <span className="inline-block bg-paper text-ink px-3 py-1 text-[10px] font-bold uppercase tracking-widest mb-4 border border-ink/12">
            Vanliga frågor
          </span>
          <h2 className="font-serif text-3xl md:text-4xl mb-8 leading-tight text-ink">
            Vanliga frågor om {treatment.title.toLowerCase()}
          </h2>
          <div className="divide-y divide-ink/12 border-y border-ink/12">
            {faqs.map((f, idx) => (
              <details key={f.q} open={idx === 0} className="group py-4">
                <summary className="cursor-pointer list-none flex items-center justify-between gap-4 font-serif text-xl text-ink min-h-[44px]">
                  <span>{f.q}</span>
                  <span
                    aria-hidden="true"
                    className="text-lg font-sans text-[#55635A] group-open:rotate-45 transition-transform shrink-0"
                  >
                    +
                  </span>
                </summary>
                <div className="pt-2 pb-2 text-sm md:text-base text-[#55635A] leading-relaxed">
                  <p>
                    {f.a}
                    {f.hasComparisonLink && (
                      <>
                        {" "}
                        <Link
                          to="/magasin/$slug"
                          params={{
                            slug: "naprapat-kiropraktor-eller-fysioterapeut",
                          }}
                          className="underline text-ink hover:opacity-80"
                        >
                          Läs hela jämförelsen
                        </Link>
                      </>
                    )}
                  </p>
                </div>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-ink text-paper/80 px-4 md:px-6 py-14">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between gap-10">
          <div>
            <div className="font-serif text-3xl text-paper mb-2">
              Nakima<span className="text-orange">.</span>
            </div>
            <p className="text-sm max-w-xs">
              Sveriges redaktionella guide till manuell medicin.
            </p>
          </div>
          <div className="flex gap-14 text-sm">
            <div>
              <div className="text-xs uppercase tracking-widest text-paper mb-3">
                Yrken
              </div>
              <ul className="space-y-2">
                {ALL_SERVICES.map((s) => (
                  <li key={s}>
                    <Link
                      to="/$service"
                      params={{ service: s }}
                      className="hover:text-paper"
                    >
                      {serviceLabels[s].plural}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <div className="text-xs uppercase tracking-widest text-paper mb-3">
                Information
              </div>
              <ul className="space-y-2">
                <li>
                  <Link to="/ai-info" className="hover:text-paper">
                    Fakta om Nakima
                  </Link>
                </li>
                <li>
                  <Link to="/sa-granskar-vi" className="hover:text-paper">
                    Så granskar vi
                  </Link>
                </li>
                <li>
                  <Link to="/kontakt" className="hover:text-paper">
                    Kontakta oss
                  </Link>
                </li>
                <li>
                  <Link
                    to="/kontakt"
                    search={{ amne: "klinik" }}
                    className="hover:text-paper"
                  >
                    För kliniker
                  </Link>
                </li>
                <li>
                  <Link to="/integritetspolicy" className="hover:text-paper">
                    Integritetspolicy
                  </Link>
                </li>
                <li>
                  <Link to="/ansvarsfriskrivning" className="hover:text-paper">
                    Ansvarsfriskrivning
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>
        <div className="max-w-7xl mx-auto mt-10 pt-6 border-t border-paper/10 text-xs text-paper/60 flex justify-between items-center flex-wrap gap-4">
          <div>© {new Date().getFullYear()} Nakima – del av Billingskog.</div>
          <a
            href="mailto:info@nakima.se"
            className="hover:text-paper transition-colors"
          >
            info@nakima.se
          </a>
        </div>
      </footer>
    </div>
  );
}
