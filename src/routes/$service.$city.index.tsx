import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { zodValidator } from "@tanstack/zod-adapter";
import { MapPin, SlidersHorizontal, ArrowUpDown, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { ClinicCard } from "@/components/ClinicCard";
import { ClinicMap } from "@/components/ClinicMap";
import { SiteHeader } from "@/components/SiteHeader";
import {
  getCity,
  serviceLabels,
  type CitySlug,
  type ServiceSlug,
} from "@/lib/clinics-data";
import {
  ALL_SERVICES,
  NEARBY_CITIES,
  SYMPTOM_OPTIONS,
  formatClinicCount,
  getLatestUpdatedDate,
  hasEnglishLanguage,
  hasEveningOrWeekendHours,
  hasSportsInjurySpecialty,
  hasValidCoordinates,
  normalizeNeighborhood,
  parsePostalAddress,
  sortRecommended,
} from "@/lib/clinic-utils";
import {
  fetchAvailableCitiesForService,
  fetchAvailableServicesInCity,
  fetchClinicsByCity,
} from "@/lib/db";
import type { DatabaseClinic } from "@/lib/supabase";

const sortOptions = ["recommended", "distance", "rating", "price"] as const;
type SortOption = (typeof sortOptions)[number];

const PAGE_SIZE = 20;

// Haversine great-circle distance in km between two WGS84 points.
function distanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

// All search params are optional so clean URLs like /naprapat/stockholm
// respond directly with 200 without redirecting to ?q=&omrade=&sort=...
const searchSchema = z.object({
  q: z.string().optional(),
  omrade: z.string().optional(),
  sort: z.enum(sortOptions).optional(),
  besvar: z.string().optional(),
  boka: z.boolean().optional(),
  kvall: z.boolean().optional(),
  engelska: z.boolean().optional(),
  idrott: z.boolean().optional(),
  pris: z.coerce.number().int().min(1).max(3).optional(),
});

type SearchParams = z.infer<typeof searchSchema>;

interface FaqItem {
  q: string;
  a: string;
  hasComparisonLink?: boolean;
}

function getCityFaqs(cityName: string, service: ServiceSlug): FaqItem[] {
  const singularLower = serviceLabels[service].singular.toLowerCase();
  const definiteLower =
    singularLower === "massage" ? "massagen" : `${singularLower}en`;

  const priceAnswer =
    service === "fysioterapeut"
      ? `Hos en fysioterapeut med regionavtal i ${cityName} betalar du vanlig patientavgift och högkostnadsskyddet gäller. Ett privat besök kostar oftast 600–900 kr.`
      : `Ett förstabesök hos en ${singularLower} i ${cityName} kostar typiskt 600–900 kr. Uppföljande behandlingar ligger på 550–800 kr. Många kliniker accepterar friskvårdsbidrag.`;

  return [
    {
      q: `Vad kostar ett besök hos en ${singularLower} i ${cityName}?`,
      a: priceAnswer,
    },
    {
      q: `Hur vet jag att ${definiteLower} är legitimerad eller certifierad?`,
      a: `Alla naprapater, kiropraktorer och fysioterapeuter vi listar har legitimation från Socialstyrelsen. Massörer har certifierad yrkesutbildning. Du kan verifiera legitimationer via Socialstyrelsens register (HOSP).`,
    },
    {
      q: `Naprapat, kiropraktor eller massage – vad passar mig?`,
      a: `Naprapater och kiropraktorer utreder och behandlar besvär i rygg, nacke, leder och muskler med manuell behandling och träning, medan massage främst fokuserar på muskelspänningar och avslappning. Vid behov av långsiktig rehabilitering eller regionansluten vård är fysioterapeut ofta ett bra förstahandsval.`,
      hasComparisonLink: true,
    },
  ];
}

export const Route = createFileRoute("/$service/$city/")({
  validateSearch: zodValidator(searchSchema),
  loader: async ({ params }) => {
    const city = getCity(params.city);
    if (!city) throw notFound();

    const serviceSlug = params.service as ServiceSlug;
    const nearbyCandidates = NEARBY_CITIES[city.slug as CitySlug] ?? [];

    const [clinics, availableNearbySlugs, availableServicesInCity] =
      await Promise.all([
        fetchClinicsByCity(city.slug as CitySlug, serviceSlug),
        fetchAvailableCitiesForService(serviceSlug, nearbyCandidates),
        fetchAvailableServicesInCity(city.slug as CitySlug),
      ]);

    const nearbyCities = availableNearbySlugs
      .map((slug) => getCity(slug))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));

    const otherServices = ALL_SERVICES.filter(
      (s) => s !== serviceSlug && availableServicesInCity.includes(s)
    );

    return {
      city,
      clinics,
      service: serviceSlug,
      nearbyCities,
      otherServices,
    };
  },
  head: ({ loaderData }) => {
    if (!loaderData) return {};
    const { city, clinics, service } = loaderData;
    const label = serviceLabels[service];
    const canonicalUrl = `https://nakima.se/${service}/${city.slug}`;
    const countText = formatClinicCount(clinics.length);
    const title = `${label.plural} i ${city.name} – ${countText} | Nakima`;
    const description = `Hitta ${label.singular.toLowerCase()} i ${city.name}. ${countText} med betyg, priser och direktbokning. Uppdaterad ${new Date().getFullYear()}.`;
    const faqs = getCityFaqs(city.name, service);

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
            name: `${label.plural} i ${city.name}`,
            numberOfItems: clinics.length,
            itemListElement: clinics.map((c: DatabaseClinic, i: number) => {
              const { postalCode, addressLocality } = parsePostalAddress(
                c.postal,
                c.city || city.name
              );
              return {
                "@type": "ListItem",
                position: i + 1,
                item: {
                  "@type": "MedicalBusiness",
                  "@id": `https://nakima.se/${service}/${city.slug}/${c.slug}`,
                  name: c.name,
                  url: `https://nakima.se/${service}/${city.slug}/${c.slug}`,
                  address: {
                    "@type": "PostalAddress",
                    streetAddress: c.street || "",
                    addressLocality,
                    postalCode,
                    addressCountry: "SE",
                  },
                  ...(c.phone ? { telephone: c.phone } : {}),
                },
              };
            }),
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
                item: `https://nakima.se/${service}`,
              },
              {
                "@type": "ListItem",
                position: 3,
                name: city.name,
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
  component: CityPage,
  errorComponent: ({ error }: { error: any }) => (
    <div className="min-h-screen bg-paper text-ink flex items-center justify-center px-6">
      <div className="max-w-md text-center">
        <h1 className="font-serif text-3xl mb-3">Något gick fel</h1>
        <p className="text-[#55635A]">{error?.message || "Ett fel uppstod"}</p>
      </div>
    </div>
  ),
  notFoundComponent: () => (
    <div className="min-h-screen bg-paper text-ink flex items-center justify-center px-6">
      <div className="max-w-md text-center">
        <h1 className="font-serif text-4xl mb-3">Sidan hittades inte</h1>
        <p className="text-[#55635A] mb-6">
          Den här staden eller tjänsten finns inte i vår katalog ännu.
        </p>
        <Link to="/" className="underline text-ink">
          Till startsidan
        </Link>
      </div>
    </div>
  ),
});

const sortLabels: Record<SortOption, string> = {
  recommended: "Rekommenderade",
  distance: "Närmast mig",
  rating: "Betyg",
  price: "Pris",
};

function CityPage() {
  const { city, clinics, service, nearbyCities, otherServices } =
    Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const q = search.q ?? "";
  const omrade = search.omrade ?? "";
  const sort: SortOption = search.sort ?? "recommended";
  const besvar = search.besvar ?? "";
  const boka = Boolean(search.boka);
  const kvall = Boolean(search.kvall);
  const engelska = Boolean(search.engelska);
  const idrott = Boolean(search.idrott);
  const pris = search.pris;

  const label = serviceLabels[service];
  const faqs = getCityFaqs(city.name, service);
  const latestUpdated = useMemo(() => getLatestUpdatedDate(clinics), [clinics]);

  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [hoveredSlug, setHoveredSlug] = useState<string | null>(null);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<"list" | "map">("list");
  const [mobileSheet, setMobileSheet] = useState<"filter" | "sort" | null>(null);
  const [userPos, setUserPos] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [geoStatus, setGeoStatus] = useState<
    "idle" | "loading" | "denied" | "unavailable"
  >("idle");
  const desktopSearchRef = useRef<HTMLInputElement | null>(null);

  // Reset pagination when filters change
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
    setSelectedSlug(null);
  }, [q, omrade, sort, besvar, boka, kvall, engelska, idrott, pris, city.slug, service]);

  const handleMarkerSelect = (slug: string) => {
    setSelectedSlug(slug);
    if (typeof document !== "undefined" && window.innerWidth >= 1024) {
      const el = document.getElementById(`clinic-card-${slug}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  };

  // Restore cached geolocation
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem("nakima:userpos");
      if (!raw) return;
      const cached = JSON.parse(raw) as { lat: number; lng: number; ts: number };
      if (Date.now() - cached.ts < 30 * 60 * 1000) {
        setUserPos({ lat: cached.lat, lng: cached.lng });
      } else {
        window.localStorage.removeItem("nakima:userpos");
      }
    } catch {
      /* ignore */
    }
  }, []);

  const updateSearch = (patch: Partial<SearchParams>) => {
    navigate({
      search: (prev: SearchParams) => {
        const merged: SearchParams = { ...prev, ...patch };
        const cleaned: SearchParams = {};
        if (merged.q && merged.q.trim()) cleaned.q = merged.q;
        if (merged.omrade && merged.omrade.trim()) cleaned.omrade = merged.omrade;
        if (merged.sort && merged.sort !== "recommended") cleaned.sort = merged.sort;
        if (merged.besvar && merged.besvar.trim()) cleaned.besvar = merged.besvar;
        if (merged.boka) cleaned.boka = true;
        if (merged.kvall) cleaned.kvall = true;
        if (merged.engelska) cleaned.engelska = true;
        if (merged.idrott) cleaned.idrott = true;
        if (merged.pris) cleaned.pris = merged.pris;
        return cleaned;
      },
      replace: true,
    });
  };

  const resetFilters = () => {
    navigate({ search: {}, replace: true });
  };

  const requestLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoStatus("unavailable");
      return;
    }
    setGeoStatus("loading");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserPos(next);
        try {
          window.localStorage.setItem(
            "nakima:userpos",
            JSON.stringify({ ...next, ts: Date.now() })
          );
        } catch {
          /* ignore */
        }
        setGeoStatus("idle");
        updateSearch({ sort: "distance" });
      },
      () => setGeoStatus("denied"),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 5 * 60 * 1000 }
    );
  };

  const handleSortChange = (nextSort: SortOption) => {
    if (nextSort === "distance" && !userPos) {
      requestLocation();
    } else {
      updateSearch({ sort: nextSort });
    }
  };

  // Normalized neighborhoods list (deduplicated & cleaned)
  const neighborhoods = useMemo<string[]>(() => {
    const set = new Set<string>();
    for (const c of clinics) {
      const norm = normalizeNeighborhood(c.neighborhood, city.slug);
      if (norm) set.add(norm);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "sv"));
  }, [clinics, city.slug]);

  // Dynamic data-driven availability for filter toggles
  const filterCapabilities = useMemo(() => {
    const hasBooking = clinics.some((c) => Boolean(c.booking_url));
    const hasEveningWeekend = clinics.some(hasEveningOrWeekendHours);
    const hasEnglish = clinics.some(hasEnglishLanguage);
    const hasSports = clinics.some(hasSportsInjurySpecialty);
    const hasPriceLevel = clinics.some((c) => c.price_level != null);
    const hasPriceSek = clinics.some(
      (c) => c.price_first_visit_sek != null && c.price_first_visit_sek > 0
    );
    return {
      hasBooking,
      hasEveningWeekend,
      hasEnglish,
      hasSports,
      hasPriceLevel,
      hasPriceSek,
    };
  }, [clinics]);

  // Summary counts for "Kort svar"
  const onlineBookingCount = useMemo(
    () => clinics.filter((c) => Boolean(c.booking_url)).length,
    [clinics]
  );
  const regionavtalCount = useMemo(
    () => clinics.filter((c) => Boolean(c.has_regionavtal)).length,
    [clinics]
  );

  // Distance calculation when user shared location
  const withDistance = useMemo(() => {
    return clinics.map((clinic) => ({
      clinic,
      distance:
        userPos && hasValidCoordinates(clinic)
          ? distanceKm(userPos, { lat: clinic.lat!, lng: clinic.lng! })
          : null,
    }));
  }, [clinics, userPos]);

  // Only show symptom buttons that actually have matching clinics on this city page
  const availableSymptoms = useMemo(() => {
    return SYMPTOM_OPTIONS.map((opt) => ({
      ...opt,
      count: clinics.filter((c) => c.symptoms?.includes(opt.slug)).length,
    })).filter((opt) => opt.count > 0);
  }, [clinics]);

  // Filtered and sorted clinic list
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = withDistance.filter(({ clinic }) => {
      if (omrade) {
        const norm = normalizeNeighborhood(clinic.neighborhood, city.slug);
        if (norm !== omrade) return false;
      }
      if (besvar && !clinic.symptoms?.includes(besvar)) return false;
      if (boka && !clinic.booking_url) return false;
      if (kvall && !hasEveningOrWeekendHours(clinic)) return false;
      if (engelska && !hasEnglishLanguage(clinic)) return false;
      if (idrott && !hasSportsInjurySpecialty(clinic)) return false;
      if (pris && clinic.price_level !== pris) return false;
      if (!needle) return true;
      return (
        clinic.name.toLowerCase().includes(needle) ||
        (clinic.neighborhood &&
          clinic.neighborhood.toLowerCase().includes(needle)) ||
        (clinic.street && clinic.street.toLowerCase().includes(needle))
      );
    });

    return [...list].sort((a, b) => {
      if (sort === "distance" && userPos) {
        const ad = a.distance ?? Infinity;
        const bd = b.distance ?? Infinity;
        if (ad !== bd) return ad - bd;
      }
      if (sort === "rating") {
        const aRev = a.clinic.reviewCount ?? a.clinic.review_count ?? 0;
        const bRev = b.clinic.reviewCount ?? b.clinic.review_count ?? 0;
        const aRat = aRev > 0 ? (a.clinic.rating ?? -1) : -1;
        const bRat = bRev > 0 ? (b.clinic.rating ?? -1) : -1;
        if (bRat !== aRat) return bRat - aRat;
        return bRev - aRev;
      }
      if (sort === "price") {
        const ap = a.clinic.price_first_visit_sek ?? (a.clinic.price_level ? a.clinic.price_level * 1000 : Infinity);
        const bp = b.clinic.price_first_visit_sek ?? (b.clinic.price_level ? b.clinic.price_level * 1000 : Infinity);
        if (ap !== bp) return ap - bp;
      }
      return sortRecommended(a.clinic, b.clinic);
    });
  }, [
    withDistance,
    q,
    omrade,
    sort,
    besvar,
    boka,
    kvall,
    engelska,
    idrott,
    pris,
    userPos,
    city.slug,
  ]);

  const visibleItems = filtered.slice(0, visibleCount);
  const remainingCount = Math.max(0, filtered.length - visibleItems.length);
  const hasAnyMapPins = useMemo(
    () => visibleItems.some(({ clinic }) => hasValidCoordinates(clinic)),
    [visibleItems]
  );
  const selectedItem = useMemo(
    () =>
      selectedSlug
        ? visibleItems.find(({ clinic }) => clinic.slug === selectedSlug) ?? null
        : null,
    [selectedSlug, visibleItems]
  );

  // Active filter chips (for mobile badge count & removable pills)
  const activeFilters: Array<{ key: string; label: string; onRemove: () => void }> = [];
  if (q.trim()) {
    activeFilters.push({
      key: "q",
      label: `"${q.trim()}"`,
      onRemove: () => updateSearch({ q: undefined }),
    });
  }
  if (omrade) {
    activeFilters.push({
      key: "omrade",
      label: omrade,
      onRemove: () => updateSearch({ omrade: undefined }),
    });
  }
  if (besvar) {
    const symptomLabel =
      SYMPTOM_OPTIONS.find((s) => s.slug === besvar)?.label ?? besvar;
    activeFilters.push({
      key: "besvar",
      label: symptomLabel,
      onRemove: () => updateSearch({ besvar: undefined }),
    });
  }
  if (boka) {
    activeFilters.push({
      key: "boka",
      label: "Boka online",
      onRemove: () => updateSearch({ boka: undefined }),
    });
  }
  if (kvall) {
    activeFilters.push({
      key: "kvall",
      label: "Öppet kväll & helg",
      onRemove: () => updateSearch({ kvall: undefined }),
    });
  }
  if (engelska) {
    activeFilters.push({
      key: "engelska",
      label: "Behandlar på engelska",
      onRemove: () => updateSearch({ engelska: undefined }),
    });
  }
  if (idrott) {
    activeFilters.push({
      key: "idrott",
      label: "Idrottsskador",
      onRemove: () => updateSearch({ idrott: undefined }),
    });
  }
  if (pris) {
    activeFilters.push({
      key: "pris",
      label: pris === 1 ? "Prisnivå: Låg" : pris === 2 ? "Prisnivå: Medel" : "Prisnivå: Hög",
      onRemove: () => updateSearch({ pris: undefined }),
    });
  }

  // Alphabetical list of ALL clinics for SEO (Section 10)
  const alphabeticalClinics = useMemo(
    () => [...clinics].sort((a, b) => a.name.localeCompare(b.name, "sv")),
    [clinics]
  );

  const rangeText =
    filtered.length === 0
      ? `Visar 0 av ${formatClinicCount(clinics.length)}`
      : `Visar 1–${visibleItems.length} av ${formatClinicCount(filtered.length)}`;

  const neighborhoodCountText =
    neighborhoods.length === 1
      ? "1 stadsdel"
      : `${neighborhoods.length} stadsdelar`;

  return (
    <div className="min-h-screen bg-paper text-ink font-sans pb-16 lg:pb-0">
      {/* 1. Sidhuvud */}
      <SiteHeader
        activeService={service}
        onMobileSearchClick={() => setMobileSheet("filter")}
      />

      {/* 2. Brödsmulor */}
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
        <Link
          to="/$service"
          params={{ service }}
          className="hover:underline text-[#55635A]"
        >
          {label.singular}
        </Link>
        <span className="mx-2" aria-hidden="true">
          /
        </span>
        <span className="text-ink">{city.name}</span>
      </nav>

      {/* 3. Rubrikblock */}
      <header className="max-w-7xl mx-auto px-4 md:px-6 pt-5 pb-6 md:pt-7 md:pb-8">
        <span className="inline-block bg-sage text-ink px-3 py-1 text-[10px] font-bold uppercase tracking-widest mb-4">
          STADSGUIDE · {city.region}
        </span>
        <h1 className="font-serif text-[40px] md:text-6xl leading-[1.05] tracking-tight mb-4 max-w-4xl">
          {label.plural} i{" "}
          <span className="italic text-orange">{city.name}</span>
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

      {/* 4. Rutan "Kort svar" (SSR HTML) */}
      <section
        aria-label="Kort svar"
        className="max-w-7xl mx-auto px-4 md:px-6 pb-6 md:pb-8"
      >
        <div className="bg-white border border-ink/12 p-5 md:p-7">
          <div className="text-[11px] font-bold uppercase tracking-widest text-[#55635A] mb-2">
            KORT SVAR
          </div>

          {service === "fysioterapeut" ? (
            <>
              <p className="hidden md:block text-base text-ink leading-relaxed mb-5 max-w-3xl">
                Med regionavtal betalar du patientavgift och högkostnadsskyddet
                gäller. I många regioner kan du söka direkt utan remiss. Här
                jämför du {formatClinicCount(clinics.length)}
                {neighborhoods.length > 0
                  ? ` i ${neighborhoodCountText}`
                  : ""}
                .
              </p>
              <p className="md:hidden text-sm text-ink leading-relaxed mb-4">
                Med regionavtal betalar du patientavgift och högkostnadsskyddet
                gäller. I många regioner kan du söka direkt utan remiss.
              </p>
            </>
          ) : (
            <>
              <p className="hidden md:block text-base text-ink leading-relaxed mb-5 max-w-3xl">
                Ett första besök hos en {label.singular.toLowerCase()} i{" "}
                {city.name} kostar oftast <strong>600–900 kr</strong>. Du
                behöver ingen remiss och kan boka direkt. Här jämför du{" "}
                {formatClinicCount(clinics.length)}
                {neighborhoods.length > 0
                  ? ` i ${neighborhoodCountText}`
                  : ""}
                .
              </p>
              <p className="md:hidden text-sm text-ink leading-relaxed mb-4">
                Första besöket kostar oftast <strong>600–900 kr</strong>. Ingen
                remiss behövs.
              </p>
            </>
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
              regionavtalCount > 0 ? (
                <div>
                  <dt className="font-serif text-xl md:text-2xl text-ink">
                    {regionavtalCount}
                  </dt>
                  <dd className="text-xs text-[#55635A] mt-0.5">Regionavtal</dd>
                </div>
              ) : null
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
                {clinics.length}
              </dt>
              <dd className="text-xs text-[#55635A] mt-0.5">
                {clinics.length === 1 ? "Klinik" : "Kliniker"}
                {neighborhoods.length > 0 ? ` i ${neighborhoodCountText}` : ""}
              </dd>
            </div>

            <div>
              <dt className="font-serif text-xl md:text-2xl text-ink">
                {onlineBookingCount}
              </dt>
              <dd className="text-xs text-[#55635A] mt-0.5">
                Går att boka online
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* 5. "Var har du ont?" — visas bara när minst 2 besvär matchar kliniker på sidan */}
      {availableSymptoms.length >= 2 && (
        <section aria-label="Filtrera efter besvär" className="max-w-7xl mx-auto px-4 md:px-6 pb-6">
          <div className="border-t border-ink/10 pt-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
              <h2 className="font-serif text-2xl text-ink">Var har du ont?</h2>
              <Link
                to="/magasin/$slug"
                params={{ slug: "naprapat-kiropraktor-eller-fysioterapeut" }}
                className="text-sm font-medium text-ink underline underline-offset-4 hover:opacity-80"
              >
                Osäker på yrke? Jämför naprapat, kiropraktor och fysio →
              </Link>
            </div>

            <div className="flex flex-nowrap md:flex-wrap gap-2 overflow-x-auto pb-1 -mx-4 px-4 md:mx-0 md:px-0">
              {availableSymptoms.map((opt) => {
                const isActive = besvar === opt.slug;
                return (
                  <button
                    key={opt.slug}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() =>
                      updateSearch({ besvar: isActive ? undefined : opt.slug })
                    }
                    className={`shrink-0 min-h-[44px] px-4 py-2 text-sm font-medium border transition-colors whitespace-nowrap ${
                      isActive
                        ? "bg-ink text-paper border-ink"
                        : "bg-white text-ink border-ink/20 hover:border-ink hover:bg-sage/40"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* 6. Filterrad (Desktop sticky + Mobile sticky) */}
      <section
        id="kliniker"
        aria-label="Filtrera och sortera kliniker"
        className="sticky top-0 z-30 bg-paper/95 backdrop-blur border-y border-ink/12"
      >
        {/* Desktop filter bar */}
        <div className="hidden lg:block max-w-7xl mx-auto px-6 py-4">
          <div className="grid grid-cols-[1fr_220px_200px] gap-3 items-end">
            <label className="block">
              <span className="block text-[10px] font-bold uppercase tracking-widest text-[#55635A] mb-1">
                Sök klinik eller adress
              </span>
              <input
                ref={desktopSearchRef}
                type="search"
                inputMode="search"
                placeholder={`T.ex. ${neighborhoods[0] || city.name}, gatuadress, kliniknamn…`}
                value={q}
                onChange={(e) => updateSearch({ q: e.target.value })}
                className="w-full h-11 bg-white border border-ink/20 px-3.5 text-sm text-ink placeholder:text-[#55635A]/60 focus:outline-none focus:border-ink"
              />
            </label>

            <label className="block">
              <span className="block text-[10px] font-bold uppercase tracking-widest text-[#55635A] mb-1">
                Stadsdel
              </span>
              <select
                value={omrade}
                onChange={(e) => updateSearch({ omrade: e.target.value })}
                className="w-full h-11 bg-white border border-ink/20 px-3 text-sm text-ink focus:outline-none focus:border-ink"
              >
                <option value="">Alla stadsdelar</option>
                {neighborhoods.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-[10px] font-bold uppercase tracking-widest text-[#55635A] mb-1">
                Sortera
              </span>
              <select
                value={sort}
                onChange={(e) => handleSortChange(e.target.value as SortOption)}
                className="w-full h-11 bg-white border border-ink/20 px-3 text-sm text-ink focus:outline-none focus:border-ink"
              >
                {sortOptions.map((s) => (
                  <option key={s} value={s}>
                    {sortLabels[s]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-3 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              {filterCapabilities.hasEveningWeekend && (
                <button
                  type="button"
                  aria-pressed={kvall}
                  onClick={() => updateSearch({ kvall: !kvall })}
                  className={`px-3 py-1.5 text-xs font-medium border transition-colors ${
                    kvall
                      ? "bg-ink text-paper border-ink"
                      : "bg-paper text-ink border-ink/20 hover:border-ink"
                  }`}
                >
                  Öppet kväll & helg
                </button>
              )}

              {filterCapabilities.hasBooking && (
                <button
                  type="button"
                  aria-pressed={boka}
                  onClick={() => updateSearch({ boka: !boka })}
                  className={`px-3 py-1.5 text-xs font-medium border transition-colors ${
                    boka
                      ? "bg-ink text-paper border-ink"
                      : "bg-paper text-ink border-ink/20 hover:border-ink"
                  }`}
                >
                  Boka online
                </button>
              )}

              {filterCapabilities.hasEnglish && (
                <button
                  type="button"
                  aria-pressed={engelska}
                  onClick={() => updateSearch({ engelska: !engelska })}
                  className={`px-3 py-1.5 text-xs font-medium border transition-colors ${
                    engelska
                      ? "bg-ink text-paper border-ink"
                      : "bg-paper text-ink border-ink/20 hover:border-ink"
                  }`}
                >
                  Behandlar på engelska
                </button>
              )}

              {filterCapabilities.hasSports && (
                <button
                  type="button"
                  aria-pressed={idrott}
                  onClick={() => updateSearch({ idrott: !idrott })}
                  className={`px-3 py-1.5 text-xs font-medium border transition-colors ${
                    idrott
                      ? "bg-ink text-paper border-ink"
                      : "bg-paper text-ink border-ink/20 hover:border-ink"
                  }`}
                >
                  Idrottsskador
                </button>
              )}

              {filterCapabilities.hasPriceLevel && (
                <select
                  aria-label="Filtrera på prisnivå"
                  value={pris ?? ""}
                  onChange={(e) =>
                    updateSearch({
                      pris: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                  className={`px-3 py-1.5 text-xs font-medium border transition-colors ${
                    pris
                      ? "bg-ink text-paper border-ink"
                      : "bg-paper text-ink border-ink/20 hover:border-ink"
                  }`}
                >
                  <option value="">Prisnivå</option>
                  <option value="1">Prisnivå: Låg (kr)</option>
                  <option value="2">Prisnivå: Medel (kr kr)</option>
                  <option value="3">Prisnivå: Hög (kr kr kr)</option>
                </select>
              )}

              {activeFilters.length > 0 && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-2 py-1.5 text-xs font-medium underline text-[#55635A] hover:text-ink"
                >
                  Rensa filter
                </button>
              )}
            </div>

            <div className="text-xs text-[#55635A] shrink-0">
              {geoStatus === "loading" ? "Hämtar plats…" : rangeText}
            </div>
          </div>
        </div>

        {/* Mobile filter bar */}
        <div className="lg:hidden px-4 py-3">
          <div className={`grid gap-2 ${hasAnyMapPins ? "grid-cols-3" : "grid-cols-2"}`}>
            <button
              type="button"
              onClick={() => setMobileSheet("filter")}
              className={`min-h-[44px] border px-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                activeFilters.length > 0
                  ? "bg-ink text-paper border-ink"
                  : "bg-white text-ink border-ink/20"
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Filter{activeFilters.length > 0 ? ` (${activeFilters.length})` : ""}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMobileSheet("sort")}
              className="min-h-[44px] border border-ink/20 bg-white text-ink px-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sortera</span>
            </button>

            {hasAnyMapPins && (
              <button
                type="button"
                onClick={() =>
                  setMobileView((v) => (v === "list" ? "map" : "list"))
                }
                className={`min-h-[44px] border px-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                  mobileView === "map"
                    ? "bg-ink text-paper border-ink"
                    : "bg-white text-ink border-ink/20"
                }`}
              >
                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{mobileView === "map" ? "Lista" : "Karta"}</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Mobile summary & active filter pills */}
      <div className="lg:hidden max-w-7xl mx-auto px-4 pt-3 flex flex-wrap items-center gap-2 text-xs text-[#55635A]">
        <span>{rangeText}</span>
        {activeFilters.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={f.onRemove}
            className="inline-flex items-center gap-1 bg-sage text-ink px-2.5 py-1 text-xs font-medium"
          >
            <span>{f.label}</span>
            <X className="w-3 h-3" aria-hidden="true" />
          </button>
        ))}
      </div>

      {/* 7. Lista + karta */}
      <main className="max-w-7xl mx-auto px-4 md:px-6 pt-5 pb-14">
        {filtered.length === 0 ? (
          <div className="border border-ink/12 bg-sage/40 px-6 py-14 text-center">
            <h2 className="font-serif text-3xl mb-2">Inga kliniker matchar</h2>
            <p className="text-sm text-[#55635A] max-w-md mx-auto">
              Prova att rensa något filter eller sök på en annan stadsdel.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-6 min-h-[44px] inline-flex items-center justify-center border border-ink px-5 py-2.5 text-xs font-bold uppercase tracking-widest hover:bg-ink hover:text-paper transition-colors"
            >
              Rensa filter
            </button>
          </div>
        ) : (
          <div
            className={
              hasAnyMapPins
                ? "grid grid-cols-1 lg:grid-cols-[1fr_380px] xl:grid-cols-[1fr_420px] gap-6 items-start"
                : "max-w-4xl"
            }
          >
            {/* Left column: Clinic cards (hidden on mobile when map view is active) */}
            <div
              className={
                hasAnyMapPins && mobileView === "map"
                  ? "hidden lg:block"
                  : "block"
              }
            >
              <div className="space-y-4">
                {visibleItems.map(({ clinic, distance }, idx) => (
                  <ClinicCard
                    key={clinic.slug}
                    clinic={clinic}
                    service={service}
                    citySlug={city.slug}
                    cityName={city.name}
                    distance={distance}
                    index={hasAnyMapPins ? idx + 1 : undefined}
                    isHighlighted={hoveredSlug === clinic.slug}
                    isSelected={selectedSlug === clinic.slug}
                    onMouseEnter={() => setHoveredSlug(clinic.slug)}
                    onMouseLeave={() => setHoveredSlug(null)}
                  />
                ))}
              </div>

              {remainingCount > 0 && (
                <div className="mt-8 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                    className="min-h-[44px] border border-ink bg-paper text-ink px-8 py-3 text-xs font-bold uppercase tracking-widest hover:bg-ink hover:text-paper transition-colors"
                  >
                    Visa {Math.min(PAGE_SIZE, remainingCount)} kliniker till
                  </button>
                </div>
              )}
            </div>

            {/* Right column: Sticky map on desktop; full view on mobile when toggled (hidden when 0 mappable clinics) */}
            {hasAnyMapPins && (
              <aside
                className={
                  mobileView === "map"
                    ? "block lg:sticky lg:top-36"
                    : "hidden lg:block lg:sticky lg:top-36"
                }
              >
                <ClinicMap
                  clinics={visibleItems.map((i) => i.clinic)}
                  service={service}
                  citySlug={city.slug}
                  hoveredSlug={hoveredSlug}
                  selectedSlug={selectedSlug}
                  onMarkerHover={setHoveredSlug}
                  onMarkerSelect={handleMarkerSelect}
                  eager={mobileView === "map"}
                  className="h-[65vh] lg:h-[calc(100vh-11rem)] min-h-[420px]"
                />
                {mobileView === "map" && selectedItem && (
                  <div className="lg:hidden mt-4">
                    <div className="flex items-center justify-between mb-2 text-xs text-[#55635A]">
                      <span className="uppercase tracking-widest font-bold">
                        Vald på kartan
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedSlug(null)}
                        className="underline text-ink"
                      >
                        Stäng
                      </button>
                    </div>
                    <ClinicCard
                      clinic={selectedItem.clinic}
                      service={service}
                      citySlug={city.slug}
                      cityName={city.name}
                      distance={selectedItem.distance}
                      isSelected
                    />
                  </div>
                )}
              </aside>
            )}
          </div>
        )}
      </main>

      {/* 8. Under listan, tre spalter */}
      <section className="border-t border-ink/12 bg-paper">
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-14 grid grid-cols-1 md:grid-cols-3 gap-8">
          {/* Spalt 1: Närliggande städer */}
          <div>
            <h2 className="font-serif text-2xl text-ink mb-4">
              {label.singular} i närheten
            </h2>
            {nearbyCities.length > 0 ? (
              <ul className="space-y-2 text-sm">
                {nearbyCities.map((nc) => (
                  <li key={nc.slug}>
                    <Link
                      to="/$service/$city"
                      params={{ service, city: nc.slug }}
                      className="text-ink underline underline-offset-4 hover:opacity-75"
                    >
                      {label.plural} i {nc.name}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[#55635A]">
                Vi utökar katalogen med fler orter löpande.
              </p>
            )}
          </div>

          {/* Spalt 2: Andra yrken i samma stad */}
          <div>
            <h2 className="font-serif text-2xl text-ink mb-4">
              Andra yrken i {city.name}
            </h2>
            {otherServices.length > 0 ? (
              <ul className="space-y-2 text-sm">
                {otherServices.map((s) => (
                  <li key={s}>
                    <Link
                      to="/$service/$city"
                      params={{ service: s, city: city.slug }}
                      className="text-ink underline underline-offset-4 hover:opacity-75"
                    >
                      {serviceLabels[s].plural} i {city.name}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[#55635A]">
                Fler yrkesgrupper i {city.name} läggs till löpande.
              </p>
            )}
          </div>

          {/* Spalt 3: Så granskar vi */}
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

      {/* 9. FAQ (hopfällbara <details>) */}
      <section className="border-t border-ink/12 bg-sage/30">
        <div className="max-w-4xl mx-auto px-4 md:px-6 py-16">
          <span className="inline-block bg-paper text-ink px-3 py-1 text-[10px] font-bold uppercase tracking-widest mb-4 border border-ink/12">
            Vanliga frågor
          </span>
          <h2 className="font-serif text-3xl md:text-4xl mb-8 leading-tight text-ink">
            Att välja {label.singular.toLowerCase()} i {city.name}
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

      {/* 10. Kompakt A–Ö-lista med alla kliniker (SEO-krav) */}
      <section className="border-t border-ink/12 bg-paper">
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-12">
          <h2 className="font-serif text-xl text-ink mb-4">
            Alla {clinics.length}{" "}
            {clinics.length === 1
              ? label.singular.toLowerCase()
              : label.plural.toLowerCase()}{" "}
            i {city.name} A–Ö
          </h2>
          <ul className="columns-2 sm:columns-3 lg:columns-4 gap-x-6 space-y-1.5 text-xs text-[#55635A]">
            {alphabeticalClinics.map((c) => (
              <li key={c.slug} className="break-inside-avoid">
                <Link
                  to="/$service/$city/$clinic"
                  params={{ service, city: city.slug, clinic: c.slug }}
                  className="hover:text-ink hover:underline"
                >
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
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
                Städer
              </div>
              <ul className="space-y-2">
                {["stockholm", "goteborg", "malmo"].map((cSlug) => (
                  <li key={cSlug}>
                    <Link
                      to="/$service/$city"
                      params={{ service, city: cSlug }}
                      className="hover:text-paper capitalize"
                    >
                      {cSlug === "goteborg"
                        ? "Göteborg"
                        : cSlug === "malmo"
                          ? "Malmö"
                          : cSlug}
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

      {/* Mobile sticky bottom button: "Visa på karta" */}
      {filtered.length > 0 && hasAnyMapPins && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-paper border-t border-ink/12 p-3">
          <button
            type="button"
            onClick={() =>
              setMobileView((v) => (v === "list" ? "map" : "list"))
            }
            className="w-full min-h-[44px] bg-ink text-paper text-xs font-bold uppercase tracking-widest inline-flex items-center justify-center gap-2"
          >
            <MapPin className="w-4 h-4" aria-hidden="true" />
            <span>
              {mobileView === "map" ? "Visa lista" : "Visa på karta"}
            </span>
          </button>
        </div>
      )}

      {/* Mobile bottom sheet: Filter */}
      {mobileSheet === "filter" && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Filtrera kliniker"
        >
          <div
            className="fixed inset-0 bg-ink/40"
            onClick={() => setMobileSheet(null)}
            aria-hidden="true"
          />
          <div className="relative bg-paper border-t border-ink/12 p-5 max-h-[85vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between border-b border-ink/12 pb-3">
              <h2 className="font-serif text-2xl text-ink">Filter</h2>
              <button
                type="button"
                onClick={() => setMobileSheet(null)}
                aria-label="Stäng filter"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-ink"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <label className="block">
              <span className="block text-[10px] font-bold uppercase tracking-widest text-[#55635A] mb-1.5">
                Sök klinik eller adress
              </span>
              <input
                type="search"
                inputMode="search"
                placeholder={`T.ex. ${neighborhoods[0] || city.name}, kliniknamn…`}
                value={q}
                onChange={(e) => updateSearch({ q: e.target.value })}
                className="w-full min-h-[44px] bg-white border border-ink/20 px-3.5 text-sm text-ink"
              />
            </label>

            <label className="block">
              <span className="block text-[10px] font-bold uppercase tracking-widest text-[#55635A] mb-1.5">
                Stadsdel
              </span>
              <select
                value={omrade}
                onChange={(e) => updateSearch({ omrade: e.target.value })}
                className="w-full min-h-[44px] bg-white border border-ink/20 px-3 text-sm text-ink"
              >
                <option value="">Alla stadsdelar</option>
                {neighborhoods.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-2">
              <span className="block text-[10px] font-bold uppercase tracking-widest text-[#55635A]">
                Alternativ
              </span>
              <div className="flex flex-wrap gap-2">
                {filterCapabilities.hasEveningWeekend && (
                  <button
                    type="button"
                    aria-pressed={kvall}
                    onClick={() => updateSearch({ kvall: !kvall })}
                    className={`min-h-[44px] px-3.5 text-xs font-medium border ${
                      kvall
                        ? "bg-ink text-paper border-ink"
                        : "bg-white text-ink border-ink/20"
                    }`}
                  >
                    Öppet kväll & helg
                  </button>
                )}
                {filterCapabilities.hasBooking && (
                  <button
                    type="button"
                    aria-pressed={boka}
                    onClick={() => updateSearch({ boka: !boka })}
                    className={`min-h-[44px] px-3.5 text-xs font-medium border ${
                      boka
                        ? "bg-ink text-paper border-ink"
                        : "bg-white text-ink border-ink/20"
                    }`}
                  >
                    Boka online
                  </button>
                )}
                {filterCapabilities.hasEnglish && (
                  <button
                    type="button"
                    aria-pressed={engelska}
                    onClick={() => updateSearch({ engelska: !engelska })}
                    className={`min-h-[44px] px-3.5 text-xs font-medium border ${
                      engelska
                        ? "bg-ink text-paper border-ink"
                        : "bg-white text-ink border-ink/20"
                    }`}
                  >
                    Behandlar på engelska
                  </button>
                )}
                {filterCapabilities.hasSports && (
                  <button
                    type="button"
                    aria-pressed={idrott}
                    onClick={() => updateSearch({ idrott: !idrott })}
                    className={`min-h-[44px] px-3.5 text-xs font-medium border ${
                      idrott
                        ? "bg-ink text-paper border-ink"
                        : "bg-white text-ink border-ink/20"
                    }`}
                  >
                    Idrottsskador
                  </button>
                )}
              </div>
            </div>

            {filterCapabilities.hasPriceLevel && (
              <label className="block">
                <span className="block text-[10px] font-bold uppercase tracking-widest text-[#55635A] mb-1.5">
                  Prisnivå
                </span>
                <select
                  value={pris ?? ""}
                  onChange={(e) =>
                    updateSearch({
                      pris: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                  className="w-full min-h-[44px] bg-white border border-ink/20 px-3 text-sm text-ink"
                >
                  <option value="">Alla prisnivåer</option>
                  <option value="1">Låg (kr)</option>
                  <option value="2">Medel (kr kr)</option>
                  <option value="3">Hög (kr kr kr)</option>
                </select>
              </label>
            )}

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={resetFilters}
                className="flex-1 min-h-[44px] border border-ink text-ink text-xs font-bold uppercase tracking-widest"
              >
                Rensa
              </button>
              <button
                type="button"
                onClick={() => setMobileSheet(null)}
                className="flex-[2] min-h-[44px] bg-ink text-paper text-xs font-bold uppercase tracking-widest"
              >
                Visa {formatClinicCount(filtered.length)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile bottom sheet: Sort */}
      {mobileSheet === "sort" && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Sortera kliniker"
        >
          <div
            className="fixed inset-0 bg-ink/40"
            onClick={() => setMobileSheet(null)}
            aria-hidden="true"
          />
          <div className="relative bg-paper border-t border-ink/12 p-5 space-y-2">
            <div className="flex items-center justify-between border-b border-ink/12 pb-3 mb-2">
              <h2 className="font-serif text-2xl text-ink">Sortera</h2>
              <button
                type="button"
                onClick={() => setMobileSheet(null)}
                aria-label="Stäng sortering"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-ink"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            {sortOptions.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => {
                  handleSortChange(option);
                  setMobileSheet(null);
                }}
                className={`w-full min-h-[44px] px-4 text-left text-sm font-medium border flex items-center justify-between ${
                  sort === option
                    ? "bg-ink text-paper border-ink"
                    : "bg-white text-ink border-ink/15"
                }`}
              >
                <span>{sortLabels[option]}</span>
                {sort === option && <span aria-hidden="true">✓</span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
