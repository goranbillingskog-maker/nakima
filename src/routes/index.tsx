import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import heroClinic from "@/assets/hero-clinic.jpg";
import { SiteHeader } from "@/components/SiteHeader";
import {
  cities as allCities,
  getCityClinicCount,
  type ServiceSlug,
} from "@/lib/clinics-data";
import { articles } from "@/lib/articles-data";
import { fetchCityClinicCount } from "@/lib/db";

const POPULAR_CITY_SLUGS = ["stockholm", "goteborg", "malmo", "uppsala"] as const;

const CITY_ALIASES: Record<string, string> = {
  gbg: "goteborg",
  sthlm: "stockholm",
  hbg: "helsingborg",
  jkpg: "jonkoping",
};

const SYMPTOM_CARDS: Array<{
  title: string;
  recommendation: string;
  description: string;
  service: ServiceSlug;
  ctaLabel: string;
  guideSlug: string;
}> = [
  {
    title: "Rygg & ländrygg",
    recommendation: "Naprapat · Kiropraktor",
    description: "Ryggskott, ischias eller återkommande värk i ländryggen.",
    service: "naprapat",
    ctaLabel: "Hitta naprapat",
    guideSlug: "ryggskott-nar-ska-man-soka-hjalp",
  },
  {
    title: "Nacke & huvudvärk",
    recommendation: "Naprapat · Kiropraktor",
    description: "Nackspärr, stela axlar eller spänningshuvudvärk av skärmarbete.",
    service: "naprapat",
    ctaLabel: "Hitta naprapat",
    guideSlug: "darfor-far-vi-nacksmarta-av-kontorsarbete",
  },
  {
    title: "Leder & rörlighet",
    recommendation: "Kiropraktor · Naprapat",
    description: "Låsningar i bröstrygg, bäcken eller nedsatt rörlighet.",
    service: "kiropraktor",
    ctaLabel: "Hitta kiropraktor",
    guideSlug: "naprapat-kiropraktor-eller-fysioterapeut",
  },
  {
    title: "Idrottsskada & rehab",
    recommendation: "Fysioterapeut · Naprapat",
    description: "Löparknä, belastningsskador eller långsiktig rehabilitering.",
    service: "fysioterapeut",
    ctaLabel: "Hitta fysioterapeut",
    guideSlug: "fysioterapeut-i-sverige",
  },
  {
    title: "Stress & spänningar",
    recommendation: "Massage",
    description: "Ömma muskler, mental stress och förebyggande återhämtning.",
    service: "massage",
    ctaLabel: "Hitta massör",
    guideSlug: "massage-mot-stress-och-spanningar",
  },
];

function normalizeSwedish(value: string): string {
  return value.toLowerCase().replace(/å|ä/g, "a").replace(/ö/g, "o");
}

export const Route = createFileRoute("/")({
  loader: async () => {
    try {
      const counts = await Promise.all(
        allCities.map(async (c) => {
          try {
            const count = await fetchCityClinicCount(c.slug);
            return { slug: c.slug, count };
          } catch (e) {
            console.error(`Failed to fetch count for ${c.slug}:`, e);
            return { slug: c.slug, count: 0 };
          }
        })
      );
      return {
        counts: Object.fromEntries(counts.map((x) => [x.slug, x.count])),
      };
    } catch (e) {
      console.error("Failed to load city clinic counts:", e);
      return { counts: {} as Record<string, number> };
    }
  },
  head: () => ({
    meta: [{ property: "og:url", content: "https://nakima.se/" }],
    links: [{ rel: "canonical", href: "https://nakima.se/" }],
  }),
  component: Home,
});

function Home() {
  const navigate = useNavigate();
  const [service, setService] = useState<ServiceSlug>("naprapat");
  const [cityInput, setCityInput] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [selectedCity, setSelectedCity] = useState<{
    name: string;
    slug: string;
  } | null>(null);
  const cityComboboxRef = useRef<HTMLDivElement | null>(null);
  const { counts } = Route.useLoaderData();

  const cities = useMemo(
    () =>
      allCities.map((c) => {
        const dbCount = counts[c.slug] ?? 0;
        const staticCount = getCityClinicCount(c.slug);
        return {
          name: c.name,
          slug: c.slug,
          region: c.region,
          count: dbCount > 0 ? dbCount : staticCount,
        };
      }),
    [counts]
  );

  const popularCities = useMemo(
    () =>
      POPULAR_CITY_SLUGS.map((slug) => cities.find((c) => c.slug === slug)).filter(
        (c): c is (typeof cities)[number] => Boolean(c)
      ),
    [cities]
  );

  const filteredCities = useMemo(() => {
    const raw = cityInput.trim().toLowerCase();
    if (!raw) {
      return cities.slice(0, 6);
    }
    const norm = normalizeSwedish(raw);
    const aliasMatch = Object.entries(CITY_ALIASES).find(([alias]) =>
      norm.startsWith(alias)
    )?.[1];

    return cities
      .filter((c) => {
        if (aliasMatch && c.slug === aliasMatch) return true;
        const cName = c.name.toLowerCase();
        const normName = normalizeSwedish(c.name);
        return (
          cName.includes(raw) ||
          normName.includes(norm) ||
          c.slug.includes(norm)
        );
      })
      .slice(0, 6);
  }, [cities, cityInput]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        cityComboboxRef.current &&
        !cityComboboxRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const navigateToCity = (citySlug: string, queryParam?: string) => {
    setDropdownOpen(false);
    navigate({
      to: "/$service/$city",
      params: { service, city: citySlug },
      search: queryParam ? { q: queryParam } : undefined,
    });
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const input = cityInput.trim().toLowerCase();

    // If no city is entered, take the user to the national overview for the chosen discipline
    if (!input) {
      setDropdownOpen(false);
      navigate({
        to: "/$service",
        params: { service },
      });
      return;
    }

    const normInput = normalizeSwedish(input);

    let matchedSlug = Object.entries(CITY_ALIASES).find(([alias]) =>
      normInput.includes(alias)
    )?.[1];

    if (!matchedSlug) {
      const found = allCities.find((c) => {
        const cName = c.name.toLowerCase();
        const cSlug = c.slug.toLowerCase();
        const normName = normalizeSwedish(cName);
        return (
          input.includes(cName) ||
          input.includes(cSlug) ||
          normInput.includes(normName) ||
          normInput.includes(cSlug)
        );
      });
      if (found) {
        matchedSlug = found.slug;
      }
    }

    if (matchedSlug) {
      navigateToCity(matchedSlug);
    } else {
      navigateToCity("stockholm", input);
    }
  };

  const handleCityKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!dropdownOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      setDropdownOpen(true);
      setHighlightedIndex(0);
      return;
    }
    if (!dropdownOpen) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        filteredCities.length === 0 ? -1 : (prev + 1) % filteredCities.length
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        filteredCities.length === 0
          ? -1
          : (prev - 1 + filteredCities.length) % filteredCities.length
      );
    } else if (e.key === "Enter" && highlightedIndex >= 0 && filteredCities[highlightedIndex]) {
      e.preventDefault();
      const chosen = filteredCities[highlightedIndex];
      setCityInput(chosen.name);
      navigateToCity(chosen.slug);
    } else if (e.key === "Escape") {
      setDropdownOpen(false);
      setHighlightedIndex(-1);
    }
  };

  return (
    <div className="min-h-screen bg-paper text-ink font-sans">
      {/* Nav */}
      <SiteHeader />

      {/* Hero */}
      <header className="max-w-7xl mx-auto grid md:grid-cols-12 gap-12 px-6 pt-8 pb-16 md:pb-20 items-center">
        <div className="md:col-span-7">
          <span className="inline-block bg-sage text-ink px-3 py-1 text-[10px] font-bold uppercase tracking-widest mb-6">
            Granskade &amp; legitimerade kliniker i hela Sverige
          </span>
          <h1 className="font-serif text-5xl md:text-7xl leading-[1.05] tracking-tight mb-8">
            Hitta din{" "}
            <span
              className="relative inline-block align-baseline overflow-hidden text-orange italic"
              style={{
                paddingLeft: "0.4em",
                paddingRight: "0.15em",
                paddingBottom: "0.5em",
                marginBottom: "-0.5em",
                marginLeft: "-0.25em",
                minWidth: "7ch",
              }}
              aria-label="naprapat, kiropraktor, massör eller fysioterapeut"
            >
              <span className="nakima-word-1 absolute left-[0.2em] top-[0.11em] pl-[0.2em] whitespace-nowrap">
                naprapat
              </span>
              <span className="nakima-word-2 absolute left-[0.2em] top-[0.11em] pl-[0.2em] whitespace-nowrap">
                kiropraktor
              </span>
              <span className="nakima-word-3 absolute left-[0.2em] top-[0.11em] pl-[0.2em] whitespace-nowrap">
                massage
              </span>
              <span className="nakima-word-4 absolute left-[0.2em] top-[0.11em] pl-[0.2em] whitespace-nowrap">
                fysioterapeut
              </span>
              {/* Invisible sizer to reserve width for widest word */}
              <span className="invisible whitespace-nowrap">fysioterapeut</span>
            </span>
            <br />
            <span className="not-italic font-normal">nära dig.</span>
          </h1>
          <p className="text-lg text-ink-soft max-w-xl mb-8 leading-relaxed">
            Nakima samlar granskade naprapater, kiropraktorer, massörer och
            fysioterapeuter i Sverige – och hjälper dig förstå din kropp med
            tydliga, pålitliga guider. Hitta rätt hjälp när den strejkar.
          </p>

          {/* Search widget */}
          <form
            onSubmit={handleSearch}
            className="bg-card shadow-2xl border border-border p-2 flex flex-col md:flex-row gap-2 relative z-20"
          >
            <div className="flex-1 px-4 py-3 border-b md:border-b-0 md:border-r border-sage">
              <label
                htmlFor="hero-service-select"
                className="block text-[10px] uppercase tracking-wider text-muted-foreground mb-1"
              >
                Vad behöver du?
              </label>
              <select
                id="hero-service-select"
                value={service}
                onChange={(e) => setService(e.target.value as ServiceSlug)}
                className="w-full bg-transparent font-medium focus:outline-none text-ink cursor-pointer"
              >
                <option value="naprapat">Naprapat</option>
                <option value="kiropraktor">Kiropraktor</option>
                <option value="massage">Massage</option>
                <option value="fysioterapeut">Fysioterapeut</option>
              </select>
            </div>
            <div
              ref={cityComboboxRef}
              className="flex-1 px-4 py-3 relative"
            >
              <label
                htmlFor="hero-city-input"
                className="block text-[10px] uppercase tracking-wider text-muted-foreground mb-1"
              >
                Stad eller område
              </label>
              <input
                id="hero-city-input"
                type="text"
                role="combobox"
                aria-expanded={dropdownOpen && filteredCities.length > 0}
                aria-controls="hero-city-listbox"
                aria-autocomplete="list"
                autoComplete="off"
                placeholder="T.ex. Stockholm, Göteborg..."
                value={cityInput}
                onFocus={() => setDropdownOpen(true)}
                onChange={(e) => {
                  setCityInput(e.target.value);
                  setDropdownOpen(true);
                  setHighlightedIndex(-1);
                }}
                onKeyDown={handleCityKeyDown}
                className="w-full bg-transparent font-medium focus:outline-none text-ink placeholder:text-muted-foreground"
              />

              {dropdownOpen && filteredCities.length > 0 && (
                <ul
                  id="hero-city-listbox"
                  role="listbox"
                  className="absolute left-0 right-0 top-full mt-2 bg-card border border-border shadow-xl z-30 divide-y divide-border/60"
                >
                  {filteredCities.map((c, idx) => (
                    <li key={c.slug} role="option" aria-selected={highlightedIndex === idx}>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setCityInput(c.name);
                          navigateToCity(c.slug);
                        }}
                        onMouseEnter={() => setHighlightedIndex(idx)}
                        className={`w-full px-4 py-3 flex items-center justify-between text-left text-sm transition-colors ${
                          highlightedIndex === idx
                            ? "bg-sage/70 text-ink"
                            : "hover:bg-sage/40 text-ink"
                        }`}
                      >
                        <span className="font-medium">{c.name}</span>
                        <span className="text-[11px] text-muted-foreground">
                          {c.count > 0 ? `${c.count} kliniker` : c.region}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <button
              type="submit"
              className="bg-ink text-paper px-10 py-4 font-bold uppercase text-xs tracking-[0.2em] hover:bg-orange transition-colors cursor-pointer"
            >
              Hitta
            </button>
          </form>

          {/* Popular city quick chips + 30-second guide helper */}
          <div className="mt-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
              <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mr-1">
                Populära:
              </span>
              {popularCities.map((c) => (
                <button
                  key={c.slug}
                  type="button"
                  onClick={() => navigateToCity(c.slug)}
                  className="px-3 py-1 border border-border bg-paper hover:border-orange hover:text-orange transition-colors cursor-pointer"
                >
                  {c.name}
                </button>
              ))}
            </div>
            <p className="text-sm text-ink-soft">
              Osäker på vem du ska välja?{" "}
              <Link
                to="/magasin/$slug"
                params={{ slug: "naprapat-kiropraktor-eller-fysioterapeut" }}
                className="font-medium text-ink underline decoration-orange/60 underline-offset-4 hover:text-orange transition-colors"
              >
                Jämför naprapat, kiropraktor &amp; fysioterapeut på 30 sekunder →
              </Link>
            </p>
          </div>
        </div>

        <div className="md:col-span-5 relative">
          <img
            src={heroClinic}
            alt="Legitimerad terapeut undersöker en patients axlar och nacke i en ljus skandinavisk klinik"
            width={864}
            height={1152}
            className="w-full aspect-[4/5] object-cover object-[50%_20%] bg-sage shadow-inner"
          />
          <div className="absolute -bottom-6 -left-6 bg-orange text-paper p-8 hidden md:block max-w-[16rem]">
            <p className="font-serif italic leading-tight text-lg">
              "Att förstå orsaken är första steget mot en smärtfri rygg."
            </p>
          </div>
        </div>
      </header>

      {/* Trust & How it works strip */}
      <section className="border-y border-border bg-card/50">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 flex-1 w-full">
            {[
              { n: 1, t: "Välj behandling eller besvär" },
              { n: 2, t: "Jämför granskade kliniker" },
              { n: 3, t: "Boka tid direkt online" },
            ].map((s, i, arr) => (
              <div key={s.n} className="flex items-center gap-4">
                <div className="size-10 rounded-full border border-orange flex items-center justify-center font-serif italic text-orange text-base shrink-0">
                  {s.n}
                </div>
                <p className="text-sm font-medium text-ink">{s.t}</p>
                {i < arr.length - 1 && (
                  <div className="h-px w-8 bg-border hidden md:block ml-auto" />
                )}
              </div>
            ))}
          </div>
          <Link
            to="/sa-granskar-vi"
            className="text-xs font-bold uppercase tracking-widest text-ink-soft hover:text-orange border-b border-ink/30 hover:border-orange pb-1 transition-colors shrink-0"
          >
            Så granskar vi →
          </Link>
        </div>
      </section>

      {/* Symptom-first discovery strip */}
      <section aria-labelledby="symptom-heading" className="max-w-7xl mx-auto px-6 pt-20 pb-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-[0.25em] text-orange block mb-2">
              Utgå från dina besvär
            </span>
            <h2 id="symptom-heading" className="text-3xl md:text-4xl font-serif">
              Var har du ont?
            </h2>
          </div>
          <p className="text-sm text-ink-soft max-w-md leading-relaxed">
            Osäker på vilken titel som passar? Välj området som krånglar så visar
            vi rätt behandlare och guide.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {SYMPTOM_CARDS.map((item) => (
            <div
              key={item.title}
              className="border border-border bg-card p-6 flex flex-col justify-between hover:border-orange transition-colors"
            >
              <div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-orange block mb-3">
                  {item.recommendation}
                </span>
                <h3 className="font-serif text-xl text-ink mb-2">{item.title}</h3>
                <p className="text-sm text-ink-soft leading-relaxed mb-6">
                  {item.description}
                </p>
              </div>
              <div className="pt-4 border-t border-border/70 flex items-center justify-between gap-2 text-xs">
                <Link
                  to="/$service"
                  params={{ service: item.service }}
                  className="font-bold uppercase tracking-wider text-ink hover:text-orange transition-colors"
                >
                  {item.ctaLabel} →
                </Link>
                <Link
                  to="/magasin/$slug"
                  params={{ slug: item.guideSlug }}
                  className="text-muted-foreground hover:text-ink underline underline-offset-4 transition-colors"
                >
                  Guide
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Popular cities */}
      <section id="stader" className="py-20 max-w-7xl mx-auto px-6 text-center">
        <h2 className="text-xs font-bold uppercase tracking-[0.3em] mb-10 text-muted-foreground">
          Hitta kliniker i din stad
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {cities.map((c) => (
            <button
              onClick={() => setSelectedCity(c)}
              key={c.slug}
              className="py-8 border border-border hover:border-orange hover:bg-orange/5 transition-all text-center w-full focus:outline-none cursor-pointer"
            >
              <span className="block font-serif text-xl">{c.name}</span>
              <span className="text-[10px] text-muted-foreground uppercase tracking-wider">
                {c.count > 0 ? `${c.count} kliniker` : "Kommer snart"}
              </span>
            </button>
          ))}
        </div>

        {selectedCity && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 backdrop-blur-xs transition-opacity"
            onClick={() => setSelectedCity(null)}
          >
            <div
              className="bg-paper border border-ink/10 shadow-2xl p-8 max-w-sm w-full mx-4 relative text-left"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Close Button */}
              <button
                onClick={() => setSelectedCity(null)}
                className="absolute top-4 right-4 text-ink-soft hover:text-ink transition-colors cursor-pointer"
                aria-label="Stäng"
              >
                <svg
                  className="w-5 h-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>

              {/* Title */}
              <h3 className="font-serif text-2xl text-ink mb-6 text-center">
                Välj i <span className="text-orange">{selectedCity.name}</span>
              </h3>

              {/* List of Disciplines */}
              <div className="flex flex-col gap-3">
                {[
                  { name: "Naprapat", slug: "naprapat" },
                  { name: "Kiropraktor", slug: "kiropraktor" },
                  { name: "Massör", slug: "massage" },
                  { name: "Fysioterapeut", slug: "fysioterapeut" },
                ].map((discipline) => (
                  <Link
                    key={discipline.slug}
                    to="/$service/$city"
                    params={{
                      service: discipline.slug,
                      city: selectedCity.slug,
                    }}
                    className="flex items-center justify-between px-5 py-4 border border-ink/10 hover:border-orange hover:bg-orange/5 font-medium transition-all"
                  >
                    <span>{discipline.name}</span>
                    <svg
                      className="w-4 h-4 text-orange"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M9 5l7 7-7 7"
                      />
                    </svg>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Editorial rail */}
      <section id="magasin" className="bg-sage py-24">
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex justify-between items-end mb-12">
            <h2 className="text-3xl md:text-4xl font-serif">
              Senaste från magasinet
            </h2>
            <Link
              to="/magasin"
              className="text-xs font-bold uppercase tracking-widest border-b border-ink/40 pb-1 text-ink-soft hover:text-orange hover:border-orange transition-colors"
            >
              Läs alla artiklar
            </Link>
          </div>
          <div className="grid md:grid-cols-3 gap-8">
            {articles.map((a) => (
              <Link
                to="/magasin/$slug"
                params={{ slug: a.slug }}
                key={a.slug}
                className="group block"
              >
                <article>
                  <div className="w-full aspect-[16/10] mb-6 overflow-hidden bg-card">
                    <img
                      src={a.image}
                      alt={a.title}
                      loading="lazy"
                      width={1024}
                      height={640}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                    />
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-orange block mb-3">
                    {a.tag}
                  </span>
                  <h3 className="text-xl font-serif mb-3 text-ink group-hover:text-orange transition-colors">
                    {a.title}
                  </h3>
                  <p className="text-sm text-ink-soft leading-relaxed">
                    {a.excerpt}
                  </p>
                </article>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer id="for-kliniker" className="bg-ink text-paper pt-20 pb-12">
        <div className="max-w-7xl mx-auto px-6">
          <div className="grid md:grid-cols-4 gap-12 mb-20">
            <div className="md:col-span-2">
              <div className="text-2xl font-serif font-bold tracking-tight mb-6">
                Nakima<span className="text-orange">.</span>
              </div>
              <p className="text-sage/70 text-sm max-w-sm leading-relaxed">
                Sveriges redaktionella portal för manuell medicin. Vi gör det
                enkelt att hitta trygg och professionell vård – och att förstå
                vad du får hjälp med.
              </p>
            </div>
            <div>
              <h4 className="text-[10px] font-bold uppercase tracking-widest mb-6 text-orange">
                Tjänster
              </h4>
              <ul className="space-y-3 text-sm text-sage/80">
                <li>
                  <Link
                    to="/$service/$city"
                    params={{ service: "naprapat", city: "stockholm" }}
                    className="hover:text-paper transition-colors"
                  >
                    Hitta naprapat
                  </Link>
                </li>
                <li>
                  <Link
                    to="/$service/$city"
                    params={{ service: "kiropraktor", city: "stockholm" }}
                    className="hover:text-paper transition-colors"
                  >
                    Hitta kiropraktor
                  </Link>
                </li>
                <li>
                  <Link
                    to="/$service/$city"
                    params={{ service: "massage", city: "stockholm" }}
                    className="hover:text-paper transition-colors"
                  >
                    Hitta massör
                  </Link>
                </li>
                <li>
                  <Link
                    to="/$service/$city"
                    params={{ service: "fysioterapeut", city: "stockholm" }}
                    className="hover:text-paper transition-colors"
                  >
                    Hitta fysioterapeut
                  </Link>
                </li>
                <li>
                  <Link
                    to="/kontakt"
                    search={{ amne: "klinik" }}
                    className="hover:text-paper transition-colors"
                  >
                    För kliniker
                  </Link>
                </li>
              </ul>
            </div>
            <div>
              <h4 className="text-[10px] font-bold uppercase tracking-widest mb-6 text-orange">
                Information
              </h4>
              <ul className="space-y-3 text-sm text-sage/80">
                <li>
                  <Link
                    to="/ai-info"
                    className="hover:text-paper transition-colors"
                  >
                    Fakta om Nakima
                  </Link>
                </li>
                <li>
                  <Link
                    to="/kontakt"
                    className="hover:text-paper transition-colors"
                  >
                    Kontakta oss
                  </Link>
                </li>
                <li>
                  <Link
                    to="/integritetspolicy"
                    className="hover:text-paper transition-colors"
                  >
                    Integritetspolicy
                  </Link>
                </li>
                <li>
                  <Link
                    to="/ansvarsfriskrivning"
                    className="hover:text-paper transition-colors"
                  >
                    Ansvarsfriskrivning
                  </Link>
                </li>
              </ul>
            </div>
          </div>
          <div className="pt-12 border-t border-paper/10 flex flex-col md:flex-row justify-between items-center gap-4">
            <p className="text-[10px] uppercase tracking-widest text-sage/50">
              © 2026 Nakima Health Magazine
            </p>
            <div className="flex gap-6 text-[10px] uppercase tracking-widest text-sage/50">
              <span className="cursor-default" title="Kommer snart">
                Instagram
              </span>
              <span className="cursor-default" title="Kommer snart">
                LinkedIn
              </span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
