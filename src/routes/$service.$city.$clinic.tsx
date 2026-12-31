import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useId, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import {
  getCity,
  getClinicFaq,
  getPriceLevelInfo,
  priceLabel,
  priceLevelInfo,
  serviceLabels,
  treatmentDescriptions,
  weekdayLabels,
  type CitySlug,
  type ServiceSlug,
} from "@/lib/clinics-data";
import {
  parsePostalAddress,
  sanitizeClinicDescription,
} from "@/lib/clinic-utils";
import { fetchClinicBySlug, fetchRelatedClinics } from "@/lib/db";
import { type DatabaseClinic } from "@/lib/supabase";

const weekdayOrder = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export const Route = createFileRoute("/$service/$city/$clinic")({
  loader: async ({ params }) => {
    const city = getCity(params.city);
    if (!city) throw notFound();
    
    const serviceSlug = params.service as ServiceSlug;
    const clinic = await fetchClinicBySlug(city.slug as CitySlug, params.clinic);
    if (!clinic) throw notFound();
    
    // Map database shape to standard static structure if necessary
    const mappedClinic = {
      ...clinic,
      openingHours: clinic.hours_mon || clinic.hours_tue || clinic.hours_wed || clinic.hours_thu || clinic.hours_fri || clinic.hours_sat || clinic.hours_sun ? {
        mon: clinic.hours_mon || "Stängt",
        tue: clinic.hours_tue || "Stängt",
        wed: clinic.hours_wed || "Stängt",
        thu: clinic.hours_thu || "Stängt",
        fri: clinic.hours_fri || "Stängt",
        sat: clinic.hours_sat || "Stängt",
        sun: clinic.hours_sun || "Stängt",
      } : undefined
    };

    const related = await fetchRelatedClinics(clinic, 3);
    
    const priceListUrl =
      clinic.price_source_url ||
      clinic.source_urls?.find((u: string) => /\/priser\b/i.test(u)) ||
      null;

    // Create FAQ using the clinic's live database fields
    const faq = getClinicFaq(
      {
        name: clinic.name,
        street: clinic.street || "",
        postal: clinic.postal || "",
        neighborhood: clinic.neighborhood || "",
        phone: clinic.phone || "",
        website: clinic.website || null,
        bookingUrl: clinic.booking_url,
        priceLevel: (clinic.price_level ?? null) as 1 | 2 | 3 | null,
        priceFirstVisitSek: clinic.price_first_visit_sek,
        priceListUrl,
        firstVisitDurationMin: clinic.first_visit_duration_min ?? null,
        practitioners: clinic.practitioners ?? null,
        services: clinic.services as ServiceSlug[],
      },
      city
    );
    
    return { city, clinic, mappedClinic, related, faq, service: serviceSlug };
  },
  head: ({ loaderData, params }) => {
    if (!loaderData) return {};
    const { city, clinic, faq, service } = loaderData;
    const canonicalUrl = `https://nakima.se/${service}/${params.city}/${params.clinic}`;
    
    const label = serviceLabels[service];
    const serviceList = clinic.services
      .map((s: string) => serviceLabels[s as ServiceSlug]?.singular.toLowerCase() || s)
      .join(", ");
    
    const title = `${clinic.name} – ${label.singular.toLowerCase()} i ${clinic.neighborhood || city.name}, ${city.name} | Nakima`;
    const ratingStr = clinic.rating !== null && clinic.reviewCount != null && clinic.reviewCount > 0
      ? `Betyg ${clinic.rating.toFixed(1)}/5 (${clinic.reviewCount} omdömen). `
      : "";
    const description = `${clinic.name} är en ${label.singular.toLowerCase()}klinik på ${clinic.street}, ${clinic.neighborhood || city.name} i ${city.name}. ${ratingStr}Erbjuder ${serviceList}. Boka tid, se priser och kontaktuppgifter.`;

    const { postalCode, addressLocality } = parsePostalAddress(
      clinic.postal,
      clinic.city || city.name
    );
    const cleanDescription = sanitizeClinicDescription(clinic.description);

    const medicalBusiness: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": "MedicalBusiness",
      "@id": canonicalUrl,
      name: clinic.name,
      ...(cleanDescription ? { description: cleanDescription } : {}),
      url: canonicalUrl,
      ...(clinic.phone ? { telephone: clinic.phone } : {}),
      ...(clinic.image_url ? { image: clinic.image_url } : {}),
      ...(clinic.price_level != null ? { priceRange: "$".repeat(clinic.price_level) } : {}),
      address: {
        "@type": "PostalAddress",
        streetAddress: clinic.street,
        addressLocality,
        postalCode,
        addressRegion: city.region,
        addressCountry: "SE",
      },
      areaServed: { "@type": "City", name: city.name },
      medicalSpecialty: "PhysicalTherapy",
    };

    if (clinic.lat != null && clinic.lng != null) {
      medicalBusiness.geo = {
        "@type": "GeoCoordinates",
        latitude: clinic.lat,
        longitude: clinic.lng,
      };
    }
    
    if (clinic.hours_mon || clinic.hours_tue) {
      const dbHours: Record<string, string | null> = {
        mon: clinic.hours_mon,
        tue: clinic.hours_tue,
        wed: clinic.hours_wed,
        thu: clinic.hours_thu,
        fri: clinic.hours_fri,
        sat: clinic.hours_sat,
        sun: clinic.hours_sun,
      };
      const spec = weekdayOrder
        .map((d) => {
          const value = dbHours[d];
          if (!value || /stängt/i.test(value)) return null;
          const match = value.match(/(\d{1,2}[:.]\d{2})\s*[–-]\s*(\d{1,2}[:.]\d{2})/);
          if (!match) return null;
          return {
            "@type": "OpeningHoursSpecification",
            dayOfWeek: `https://schema.org/${weekdayLabels[d].schema}`,
            opens: match[1].replace(".", ":"),
            closes: match[2].replace(".", ":"),
          };
        })
        .filter(Boolean);
      if (spec.length) medicalBusiness.openingHoursSpecification = spec;
    }
    if (clinic.languages?.length) medicalBusiness.knowsLanguage = clinic.languages;
    if (clinic.payment_methods?.length)
      medicalBusiness.paymentAccepted = clinic.payment_methods.join(", ");
    if (clinic.prices && clinic.prices.length > 0) {
      medicalBusiness.makesOffer = clinic.prices.slice(0, 12).map((item) => ({
        "@type": "Offer",
        priceCurrency: "SEK",
        price: item.price_sek,
        itemOffered: {
          "@type": "Service",
          name: item.duration_min
            ? `${item.label} (${item.duration_min} min)`
            : item.label,
        },
        ...(clinic.price_source_url ? { url: clinic.price_source_url } : {}),
      }));
    } else if (clinic.price_first_visit_sek && clinic.price_first_visit_sek > 0) {
      medicalBusiness.makesOffer = [
        {
          "@type": "Offer",
          priceCurrency: "SEK",
          price: clinic.price_first_visit_sek,
          itemOffered: {
            "@type": "Service",
            name:
              clinic.has_regionavtal && clinic.price_first_visit_sek <= 400
                ? "Patientavgift (regionavtal)"
                : `${label.singular}behandling`,
          },
          ...(clinic.price_source_url ? { url: clinic.price_source_url } : {}),
        },
      ];
    }

    if (clinic.booking_url) {
      medicalBusiness.potentialAction = {
        "@type": "ReserveAction",
        target: clinic.booking_url,
        name: "Boka tid",
      };
    }

    const faqSchema = {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faq.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    };

    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { property: "og:url", content: canonicalUrl },
        { property: "og:locale", content: "sv_SE" },
        ...(clinic.image_url ? [{ property: "og:image", content: clinic.image_url }] : []),
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: [{ rel: "canonical", href: canonicalUrl }],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify(medicalBusiness),
        },
        {
          type: "application/ld+json",
          children: JSON.stringify(faqSchema),
        },
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Nakima", item: "https://nakima.se/" },
              { "@type": "ListItem", position: 2, name: label.singular, item: `https://nakima.se/${service}` },
              { "@type": "ListItem", position: 3, name: city.name, item: `https://nakima.se/${service}/${params.city}` },
              { "@type": "ListItem", position: 4, name: clinic.name, item: canonicalUrl },
            ],
          }),
        },
      ],
    };
  },
  component: ClinicPage,
  errorComponent: ({ error }: { error: any }) => (
    <div className="min-h-screen bg-paper text-ink flex items-center justify-center px-6">
      <div className="max-w-md text-center">
        <h1 className="font-serif text-3xl mb-3">Något gick fel</h1>
        <p className="text-ink-soft">{error?.message || "Ett fel uppstod"}</p>
      </div>
    </div>
  ),
  notFoundComponent: () => (
    <div className="min-h-screen bg-paper text-ink flex items-center justify-center px-6">
      <div className="max-w-md text-center">
        <h1 className="font-serif text-4xl mb-3">Kliniken hittades inte</h1>
        <p className="text-ink-soft mb-6">
          Den här kliniken finns inte i vår katalog – eller så har den bytt namn.
        </p>
        <Link to="/" className="underline text-orange">
          Gå till startsidan
        </Link>
      </div>
    </div>
  ),
});

function ClinicPage() {
  const { city, clinic, mappedClinic, related, faq, service } = Route.useLoaderData();
  const [heroImgError, setHeroImgError] = useState(false);
  const [credentialTipOpen, setCredentialTipOpen] = useState(false);
  const credentialTipId = useId();
  const tel = clinic.phone ? clinic.phone.replace(/\s/g, "") : "";
  const showHeroImage = Boolean(clinic.image_url && !heroImgError);
  const isLogoImage = /\blogo(?:typ)?\b/i.test(
    `${clinic.image_url || ""} ${clinic.image_alt || ""}`
  );
  const openingHoursNote =
    clinic.opening_hours_summary &&
    /(förbok|enligt|bokning|akut|varierar|tidsbok|endast)/i.test(
      clinic.opening_hours_summary
    )
      ? clinic.opening_hours_summary
      : null;
  const { postalCode, addressLocality } = parsePostalAddress(
    clinic.postal,
    clinic.city || city.name
  );
  const cleanDescription = sanitizeClinicDescription(clinic.description);
  
  const priceLevel = clinic.price_level ?? null;
  const price = priceLevel ? getPriceLevelInfo(priceLevel) : null;
  const priceListUrl =
    clinic.price_source_url ||
    clinic.source_urls?.find((u: string) => /\/priser\b/i.test(u)) ||
    null;
  const clinicPrices = clinic.prices ?? [];
  const hasAnyDuration = clinicPrices.some((p) => Boolean(p.duration_min));
  const primaryPriceDuration =
    clinic.first_visit_duration_min ||
    clinicPrices.find((p) => p.price_sek === clinic.price_first_visit_sek && p.duration_min)
      ?.duration_min ||
    null;
  const isRegionTariffHero = Boolean(
    clinic.has_regionavtal &&
      clinic.price_first_visit_sek &&
      clinic.price_first_visit_sek <= 400
  );
  const isMassageOnly =
    clinic.services.length > 0 &&
    clinic.services.every((s: string) => s === "massage") &&
    !clinic.has_naprapat &&
    !clinic.has_kiropraktor &&
    !clinic.has_fysioterapeut;
  const primaryService = (clinic.services[0] || service) as ServiceSlug;
  const treatment = treatmentDescriptions[primaryService] || treatmentDescriptions.massage;
  const label = serviceLabels[service];

  return (
    <div className="min-h-screen bg-paper text-ink font-sans">
      {/* Nav */}
      <SiteHeader activeService={service} />

      {/* Breadcrumbs */}
      <div className="max-w-7xl mx-auto px-6 pt-4 pb-2 text-xs uppercase tracking-widest text-ink-soft">
        <Link to="/" className="hover:text-orange">Nakima</Link>
        <span className="mx-2">/</span>
        <Link to="/$service" params={{ service }} className="hover:text-orange">
          {label.singular}
        </Link>
        <span className="mx-2">/</span>
        <Link
          to="/$service/$city"
          params={{ service, city: city.slug }}
          className="hover:text-orange"
        >
          {city.name}
        </Link>
        <span className="mx-2">/</span>
        <span className="text-ink">{clinic.name}</span>
      </div>

      {/* Hero */}
      <header className="max-w-7xl mx-auto px-6 pt-8 pb-12 border-b border-ink/10">
        <div
          className={
            showHeroImage
              ? "grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start"
              : ""
          }
        >
          <div className={showHeroImage ? "lg:col-span-8" : ""}>
            <div className="flex flex-wrap items-center gap-2 mb-6">
              <span className="inline-block bg-sage text-ink px-3 py-1 text-[10px] font-bold uppercase tracking-widest">
                {clinic.neighborhood || city.name} · {city.name}
              </span>
              {clinic.featured && (
                <span className="bg-orange text-paper text-[10px] font-bold uppercase tracking-widest px-3 py-1">
                  Redaktionens val
                </span>
              )}
              {clinic.established && (
                <span className="border border-ink/30 text-ink-soft text-[10px] font-bold uppercase tracking-widest px-3 py-1">
                  Etablerad {clinic.established}
                </span>
              )}
              {clinic.clinic_verified_at && (
                <span className="border border-ink/30 bg-sage/50 text-ink text-[10px] font-bold uppercase tracking-widest px-3 py-1">
                  ✓ Uppdaterad av kliniken
                </span>
              )}
            </div>
            <h1 className="font-serif text-5xl md:text-7xl leading-[1.05] tracking-tight mb-6 max-w-4xl">
              {clinic.name}
            </h1>
            {cleanDescription && (
              <p className="text-lg text-ink-soft max-w-3xl leading-relaxed">{cleanDescription}</p>
            )}
          </div>

          {showHeroImage && (
            <div className="lg:col-span-4">
              <div
                className={`aspect-[4/3] w-full overflow-hidden border border-ink/12 flex items-center justify-center ${
                  isLogoImage ? "bg-paper p-6" : "bg-sage/40"
                }`}
              >
                <img
                  src={clinic.image_url!}
                  alt={clinic.image_alt || clinic.name}
                  width={640}
                  height={480}
                  fetchPriority="high"
                  decoding="async"
                  onError={() => setHeroImgError(true)}
                  className={
                    isLogoImage
                      ? "max-h-full max-w-full object-contain"
                      : "w-full h-full object-cover"
                  }
                />
              </div>
            </div>
          )}
        </div>

        <div className="mt-10 grid grid-cols-2 md:grid-cols-4 gap-6 text-sm text-ink-soft border-t border-ink/10 pt-8">
          <div>
            {clinic.rating !== null && clinic.reviewCount != null && clinic.reviewCount > 0 ? (
              (clinic.reviewCount ?? 0) >= 10 ? (
                <>
                  <div className="font-serif text-3xl text-ink">★ {clinic.rating.toFixed(1)}</div>
                  <div className="uppercase tracking-widest text-[10px]">
                    av 5 · {clinic.reviewCount} omdömen {clinic.ratingSource ? `via ${clinic.ratingSource}` : ""}
                  </div>
                </>
              ) : (
                <>
                  <div className="font-serif text-3xl text-ink-soft">★ {clinic.rating.toFixed(1)}</div>
                  <div className="uppercase tracking-widest text-[10px]">
                    få omdömen
                  </div>
                </>
              )
            ) : (
              <>
                <div className="font-serif text-3xl text-ink-soft">—</div>
                <div className="uppercase tracking-widest text-[10px]">
                  Omdömen ej inlästa
                </div>
              </>
            )}
          </div>
          <div>
            {clinic.price_first_visit_sek && clinic.price_first_visit_sek > 0 ? (
              <>
                <div className="font-serif text-3xl text-ink">
                  {isMassageOnly
                    ? `från ${clinic.price_first_visit_sek} kr`
                    : `${clinic.price_first_visit_sek} kr`}
                </div>
                <div className="uppercase tracking-widest text-[10px]">
                  {isRegionTariffHero
                    ? `Patientavgift${clinic.has_frikort ? " · Frikort gäller" : ""}`
                    : isMassageOnly
                      ? `Massage${primaryPriceDuration ? ` · ${primaryPriceDuration} min` : ""}`
                      : `Första besök${primaryPriceDuration ? ` · ${primaryPriceDuration} min` : price ? ` · ${price.label}` : ""}`}
                  {priceListUrl && (
                    <>
                      {" · "}
                      <a
                        href={priceListUrl}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="underline text-ink hover:text-orange transition-colors"
                      >
                        Prislista
                      </a>
                    </>
                  )}
                </div>
              </>
            ) : priceListUrl ? (
              <>
                <div className="font-serif text-3xl text-ink">
                  <a
                    href={priceListUrl}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="underline hover:text-orange transition-colors"
                  >
                    Prislista
                  </a>
                </div>
                <div className="uppercase tracking-widest text-[10px]">
                  Aktuella priser på webbplatsen
                </div>
              </>
            ) : price && priceLevel ? (
              <>
                <div className="font-serif text-3xl text-ink">
                  {priceLabel(priceLevel as 1|2|3)}
                </div>
                <div className="uppercase tracking-widest text-[10px]">
                  {price.dots} · {price.range}
                </div>
              </>
            ) : (
              <>
                <div className="font-serif text-3xl text-ink-soft">—</div>
                <div className="uppercase tracking-widest text-[10px]">
                  Se klinikens prislista
                </div>
              </>
            )}
          </div>
          <div>
            <div className="font-serif text-3xl text-ink">
              {clinic.services.length}
            </div>
            <div className="uppercase tracking-widest text-[10px]">
              behandlingsformer
            </div>
          </div>
          <div>
            {isMassageOnly ? (
              <>
                <div className="font-serif text-3xl text-ink">Dipl.</div>
                <div className="uppercase tracking-widest text-[10px] inline-flex items-center gap-1.5">
                  <span>Massör</span>
                  <button
                    type="button"
                    popoverTarget={credentialTipId}
                    popoverTargetAction="toggle"
                    aria-expanded={credentialTipOpen}
                    aria-label="Vad betyder diplomerad massör?"
                    className="inline-flex items-center justify-center w-4 h-4 rounded-full border border-ink/30 text-[10px] font-sans normal-case tracking-normal text-ink-soft hover:text-ink hover:border-ink transition-colors cursor-pointer"
                  >
                    i
                  </button>
                </div>
                <div
                  id={credentialTipId}
                  popover="auto"
                  role="tooltip"
                  onToggle={(e) =>
                    setCredentialTipOpen(
                      (e.nativeEvent as ToggleEvent).newState === "open"
                    )
                  }
                  className="nakima-toggletip border border-ink/20 bg-paper text-ink p-4 text-xs leading-relaxed shadow-lg"
                >
                  <strong className="block font-serif text-sm mb-1">
                    Diplomerad / utbildad massör
                  </strong>
                  Massage är friskvård och inte ett legitimationsyrke hos
                  Socialstyrelsen. Kliniken erbjuder massage utförd av utbildad
                  massör.
                </div>
              </>
            ) : (
              <>
                <div className="font-serif text-3xl text-ink">Legitimerad</div>
                <div className="uppercase tracking-widest text-[10px] inline-flex items-center gap-1.5">
                  <span>Socialstyrelsen</span>
                  <button
                    type="button"
                    popoverTarget={credentialTipId}
                    popoverTargetAction="toggle"
                    aria-expanded={credentialTipOpen}
                    aria-label="Vad betyder legitimerad av Socialstyrelsen?"
                    className="inline-flex items-center justify-center w-4 h-4 rounded-full border border-ink/30 text-[10px] font-sans normal-case tracking-normal text-ink-soft hover:text-ink hover:border-ink transition-colors cursor-pointer"
                  >
                    i
                  </button>
                </div>
                <div
                  id={credentialTipId}
                  popover="auto"
                  role="tooltip"
                  onToggle={(e) =>
                    setCredentialTipOpen(
                      (e.nativeEvent as ToggleEvent).newState === "open"
                    )
                  }
                  className="nakima-toggletip border border-ink/20 bg-paper text-ink p-4 text-xs leading-relaxed shadow-lg"
                >
                  <strong className="block font-serif text-sm mb-1">
                    Legitimerad av Socialstyrelsen
                  </strong>
                  Skyddad yrkestitel som kräver godkänd högskoleutbildning och
                  innebär lagstadgad patientsäkerhet, patientförsäkring och
                  journalföring under Hälso- och sjukvårdslagen.
                </div>
              </>
            )}
          </div>
        </div>

        <div className="mt-10 flex flex-wrap items-center gap-4">
          {clinic.booking_url ? (
            <a
              href={clinic.booking_url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="bg-ink text-paper px-6 py-3 text-xs font-bold uppercase tracking-widest hover:bg-orange transition-colors"
            >
              Boka tid online
            </a>
          ) : null}
          {clinic.phone ? (
            <a
              href={`tel:${tel}`}
              className="border border-ink px-6 py-3 text-xs font-bold uppercase tracking-widest hover:bg-ink hover:text-paper transition-colors"
            >
              Ring {clinic.phone}
            </a>
          ) : null}
        </div>
      </header>

      {/* Facts + about */}
      <section className="max-w-7xl mx-auto px-6 py-16 grid grid-cols-1 lg:grid-cols-3 gap-12">
        <article className="lg:col-span-2 space-y-12">
          <div>
            <h2 className="font-serif text-3xl md:text-4xl mb-6">
              Om {clinic.name}
            </h2>
            {cleanDescription && (
              <p className="text-ink-soft leading-relaxed mb-6">{cleanDescription}</p>
            )}
            <p className="text-ink-soft leading-relaxed">
              {isMassageOnly ? (
                <>
                  Mottagningen ligger i {clinic.neighborhood || city.name}, {city.name}, och erbjuder{" "}
                  <strong className="text-ink">massage</strong>.
                </>
              ) : (
                <>
                  Kliniken ligger i {clinic.neighborhood || city.name}, {city.name}, och tar emot patienter för
                  {" "}
                  {clinic.services.map((s: string, i: number) => (
                    <span key={s}>
                      {i > 0 && (i === clinic.services.length - 1 ? " och " : ", ")}
                      <strong className="text-ink">{serviceLabels[s as ServiceSlug]?.singular.toLowerCase() || s}</strong>
                    </span>
                  ))}
                  . Nakima har redaktionellt granskat {clinic.name} och verifierat att verksamheten drivs av legitimerad personal registrerad hos Socialstyrelsen (eller certifierad yrkesutbildning för massörer).
                </>
              )}
            </p>
          </div>

          {/* Structured price table (only rendered when verified own-website prices exist) */}
          {clinicPrices.length > 0 && (
            <div>
              <h2
                id="clinic-prices-heading"
                className="font-serif text-3xl md:text-4xl mb-4"
              >
                Priser &amp; behandlingar
              </h2>
              <div
                tabIndex={0}
                role="region"
                aria-labelledby="clinic-prices-heading"
                className="overflow-x-auto border border-ink/15 bg-sage/20"
              >
                <table className="w-full text-left border-collapse text-sm">
                  <caption className="sr-only">
                    Prislista för {clinic.name}
                  </caption>
                  <thead>
                    <tr className="border-b border-ink/15 bg-sage/40 text-[10px] font-bold uppercase tracking-widest text-ink-soft">
                      <th scope="col" className="py-3 px-4">
                        Behandling
                      </th>
                      {hasAnyDuration && (
                        <th scope="col" className="py-3 px-4 whitespace-nowrap">
                          Tid
                        </th>
                      )}
                      <th
                        scope="col"
                        className="py-3 px-4 text-right whitespace-nowrap"
                      >
                        Pris
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink/10">
                    {clinicPrices.map((item, idx) => (
                      <tr key={`${item.label}-${item.price_sek}-${idx}`}>
                        <th
                          scope="row"
                          className="py-3 px-4 font-normal text-ink"
                        >
                          {item.label}
                          {item.is_region_tariff && (
                            <span className="ml-2 inline-block bg-sage px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-ink-soft">
                              Patientavgift
                            </span>
                          )}
                        </th>
                        {hasAnyDuration && (
                          <td className="py-3 px-4 text-ink-soft whitespace-nowrap">
                            {item.duration_min ? `${item.duration_min} min` : "—"}
                          </td>
                        )}
                        <td className="py-3 px-4 text-right font-medium text-ink whitespace-nowrap">
                          {item.price_sek.toLocaleString("sv-SE")} kr
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-ink-soft">
                Priser hämtade från{" "}
                {priceListUrl ? (
                  <a
                    href={priceListUrl}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="underline text-ink hover:text-orange transition-colors"
                  >
                    klinikens webbplats
                  </a>
                ) : (
                  "klinikens webbplats"
                )}
                {clinic.price_verified_at
                  ? ` (kontrollerat ${clinic.price_verified_at})`
                  : ""}
                . Kontrollera alltid aktuellt pris vid bokning.
              </p>
            </div>
          )}

          {/* Treatment explainer */}
          <div>
            <h2 className="font-serif text-3xl md:text-4xl mb-4">
              Vad är {treatment.title.toLowerCase()}?
            </h2>
            <p className="text-ink-soft leading-relaxed mb-6">
              {treatment.description}
            </p>
            <h3 className="font-serif text-xl mb-3">
              Vanliga besvär {clinic.name} behandlar
            </h3>
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
              {(clinic.specialties?.length ? clinic.specialties : treatment.treats).map((t: string) => (
                <li key={t} className="flex items-start gap-3 text-ink-soft">
                  <span className="text-orange mt-1">●</span>
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* First visit expectations */}
          <div>
            <h2 className="font-serif text-3xl md:text-4xl mb-4">
              Så går ett första besök normalt till
            </h2>
            {isMassageOnly ? (
              <ol className="space-y-4 text-ink-soft leading-relaxed">
                <li className="border-l-2 border-orange pl-4">
                  <strong className="text-ink font-serif text-lg block mb-1">1. Kort inledande samtal</strong>
                  Besöket börjar med ett kort samtal om dina önskemål, önskat tryck och vilka fokusområden du vill att behandlingen ska inriktas på.
                </li>
                <li className="border-l-2 border-orange pl-4">
                  <strong className="text-ink font-serif text-lg block mb-1">2. Behandling</strong>
                  Massage anpassad efter dina behov, önskemål och fokusområden.
                </li>
              </ol>
            ) : (
              <ol className="space-y-4 text-ink-soft leading-relaxed">
                <li className="border-l-2 border-orange pl-4">
                  <strong className="text-ink font-serif text-lg block mb-1">1. Anamnes</strong>
                  Samtal där behandlaren går igenom dina besvär, sjukdomshistorik och livssituation för att förstå orsakerna.
                </li>
                <li className="border-l-2 border-orange pl-4">
                  <strong className="text-ink font-serif text-lg block mb-1">2. Fysisk undersökning</strong>
                  Rörlighets- och funktionstester av leder, muskler och nerver för att lokalisera problemets ursprung.
                </li>
                <li className="border-l-2 border-orange pl-4">
                  <strong className="text-ink font-serif text-lg block mb-1">3. Behandling</strong>
                  Manuella tekniker anpassade efter din diagnos: mobilisering, mjukdelsbehandling och/eller manipulation.
                </li>
                <li className="border-l-2 border-orange pl-4">
                  <strong className="text-ink font-serif text-lg block mb-1">4. Träningsråd & uppföljning</strong>
                  Du får med dig hemövningar och en plan för uppföljande besök om det behövs.
                </li>
              </ol>
            )}
          </div>

          {/* Behandlingar chips */}
          <div>
            <h3 className="font-serif text-2xl mb-4">Behandlingsformer på kliniken</h3>
            <ul className="grid grid-cols-2 gap-3 text-sm">
              {clinic.services.map((s: string) => (
                <li
                  key={s}
                  className="border border-ink/15 bg-sage/30 px-4 py-3 uppercase tracking-widest text-[11px] font-bold"
                >
                  {serviceLabels[s as ServiceSlug]?.singular || s}
                </li>
              ))}
            </ul>
          </div>

          {/* FAQ */}
          <div>
            <h2 className="font-serif text-3xl md:text-4xl mb-6">Vanliga frågor</h2>
            <dl className="divide-y divide-ink/10 border-t border-b border-ink/10">
              {faq.map((f: { q: string; a: string }) => (
                <div key={f.q} className="py-5">
                  <dt className="font-serif text-lg text-ink mb-2">{f.q}</dt>
                  <dd className="text-ink-soft leading-relaxed">{f.a}</dd>
                </div>
              ))}
            </dl>
          </div>
        </article>

        <aside className="space-y-6 h-fit lg:sticky lg:top-6">
          <div className="border border-ink/15 bg-sage/30 p-6">
            <h2 className="font-serif text-2xl mb-5">Kontakt & besök</h2>
            <dl className="space-y-4 text-sm">
              <div>
                <dt className="text-[10px] font-bold uppercase tracking-widest text-ink-soft mb-1">
                  Adress
                </dt>
                <dd className="text-ink">
                  {clinic.street}
                  <br />
                  {postalCode} {addressLocality}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold uppercase tracking-widest text-ink-soft mb-1">
                  Telefon
                </dt>
                <dd>
                  {clinic.phone ? (
                    <a href={`tel:${tel}`} className="text-ink underline hover:text-orange">
                      {clinic.phone}
                    </a>
                  ) : (
                    <span className="text-ink-soft">Bokning sker via hemsida</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold uppercase tracking-widest text-ink-soft mb-1">
                  Bokning
                </dt>
                <dd>
                  {clinic.booking_url ? (
                    <a
                      href={clinic.booking_url}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="text-ink underline hover:text-orange break-all"
                    >
                      Boka online
                    </a>
                  ) : clinic.website ? (
                    <a
                      href={clinic.website}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="text-ink underline hover:text-orange"
                    >
                      Via klinikens webbplats
                    </a>
                  ) : (
                    <span className="text-ink-soft">Ring för bokning</span>
                  )}
                </dd>
              </div>
              {clinic.website && (
                <div>
                  <dt className="text-[10px] font-bold uppercase tracking-widest text-ink-soft mb-1">
                     Webbsida
                  </dt>
                  <dd>
                    <a
                      href={clinic.website}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="text-ink underline hover:text-orange break-all"
                    >
                      {clinic.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                    </a>
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-[10px] font-bold uppercase tracking-widest text-ink-soft mb-1">
                  Region
                </dt>
                <dd className="text-ink">{city.region}</dd>
              </div>
            </dl>
          </div>

          {/* Opening hours */}
          <div className="border border-ink/15 bg-paper p-6">
            <h2 className="font-serif text-2xl mb-4">Öppettider</h2>
            {mappedClinic.openingHours ? (
              <>
                <table className="w-full text-sm">
                  <tbody>
                    {weekdayOrder.map((d) => {
                      const value = mappedClinic.openingHours?.[d];
                      return (
                        <tr key={d} className="border-b border-ink/5 last:border-0">
                          <td className="py-2 text-ink-soft uppercase tracking-widest text-[10px] font-bold">
                            {weekdayLabels[d].short}
                          </td>
                          <td className="py-2 text-right text-ink">
                            {value ?? "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {openingHoursNote && (
                  <p className="mt-3 pt-3 border-t border-ink/10 text-xs text-ink-soft leading-relaxed">
                    {openingHoursNote}
                  </p>
                )}
              </>
            ) : clinic.opening_hours_summary ? (
              <p className="text-sm text-ink-soft leading-relaxed">
                {clinic.opening_hours_summary}
              </p>
            ) : (
              <p className="text-sm text-ink-soft leading-relaxed">
                Öppettider har inte verifierats. Kontakta kliniken direkt eller
                se aktuella tider i bokningssystemet.
              </p>
            )}
          </div>

          {/* Facts */}
          {(clinic.languages?.length ||
            clinic.payment_methods?.length ||
            clinic.accessibility?.length) && (
            <div className="border border-ink/15 bg-paper p-6">
              <h2 className="font-serif text-2xl mb-4">På kliniken</h2>
              <dl className="space-y-4 text-sm">
                {clinic.languages?.length ? (
                  <div>
                    <dt className="text-[10px] font-bold uppercase tracking-widest text-ink-soft mb-1">
                      Språk
                    </dt>
                    <dd className="text-ink">{clinic.languages.join(", ")}</dd>
                  </div>
                ) : null}
                {clinic.payment_methods?.length ? (
                  <div>
                    <dt className="text-[10px] font-bold uppercase tracking-widest text-ink-soft mb-1">
                      Betalning
                    </dt>
                    <dd className="text-ink">{clinic.payment_methods.join(", ")}</dd>
                  </div>
                ) : null}
                {clinic.accessibility?.length ? (
                  <div>
                    <dt className="text-[10px] font-bold uppercase tracking-widest text-ink-soft mb-1">
                      Tillgänglighet
                    </dt>
                    <dd className="text-ink">{clinic.accessibility.join(", ")}</dd>
                  </div>
                ) : null}
              </dl>
            </div>
          )}

          {/* Price */}
          <div className="border border-ink/15 bg-paper p-6">
            <h2 className="font-serif text-2xl mb-4">
              {clinic.price_first_visit_sek && clinic.price_first_visit_sek > 0
                ? "Pris"
                : priceListUrl
                  ? "Prislista"
                  : "Prisnivå"}
            </h2>
            {clinic.price_first_visit_sek && clinic.price_first_visit_sek > 0 ? (
              <>
                <div className="flex items-baseline gap-3 mb-2">
                  <span className="font-serif text-2xl text-ink">
                    {isMassageOnly
                      ? `Massage från ${clinic.price_first_visit_sek} kr`
                      : `${clinic.price_first_visit_sek} kr`}
                  </span>
                  {!isMassageOnly && (
                    <span className="text-xs uppercase tracking-widest text-ink-soft">
                      Första besök
                    </span>
                  )}
                </div>
                {priceListUrl ? (
                  <p className="text-sm text-ink-soft leading-relaxed">
                    Se aktuell prislista direkt på klinikens webbplats:{" "}
                    <a
                      href={priceListUrl}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="text-ink underline hover:text-orange break-all"
                    >
                      {priceListUrl.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                    </a>
                  </p>
                ) : (
                  <p className="text-sm text-ink-soft">
                    {isMassageOnly
                      ? "Se klinikens webbplats för aktuell prislista."
                      : "Angivet pris för ett första besök. Se klinikens webbplats för aktuell prislista."}
                  </p>
                )}
              </>
            ) : priceListUrl ? (
              <p className="text-sm text-ink-soft leading-relaxed">
                Se aktuell prislista direkt på klinikens webbplats:{" "}
                <a
                  href={priceListUrl}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="text-ink underline hover:text-orange break-all"
                >
                  {priceListUrl.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                </a>
              </p>
            ) : price ? (
              <>
                <div className="flex items-baseline gap-3 mb-2">
                  <span className="text-orange text-2xl">{price.dots}</span>
                  <span className="font-serif text-xl text-ink">{price.label}</span>
                </div>
                <p className="text-sm text-ink-soft">
                  Vanligtvis {price.range} för en behandling. Se klinikens
                  webbplats eller kontakta kliniken för aktuell prislista.
                </p>
              </>
            ) : (
              <p className="text-sm text-ink-soft">
                Se klinikens webbplats eller kontakta kliniken för aktuell prislista.
              </p>
            )}
          </div>
        </aside>
      </section>

      {/* Related */}
      {related.length > 0 && (
        <section className="border-t border-ink/10 bg-sage/30">
          <div className="max-w-7xl mx-auto px-6 py-16">
            <div className="flex items-end justify-between mb-8 flex-wrap gap-4">
              <h2 className="font-serif text-3xl md:text-4xl">
                Fler kliniker i närheten
              </h2>
              <Link
                to="/$service/$city"
                params={{ service, city: city.slug }}
                className="text-xs uppercase tracking-widest font-bold text-orange hover:underline"
              >
                Se alla i {city.name}
              </Link>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-px bg-ink/10 border border-ink/10">
              {related.map((r: DatabaseClinic) => (
                <Link
                  key={r.slug}
                  to="/$service/$city/$clinic"
                  params={{ service, city: city.slug, clinic: r.slug }}
                  className="bg-paper p-6 hover:bg-sage/50 transition-colors group"
                >
                  <div className="text-[10px] font-bold uppercase tracking-widest text-ink-soft mb-2">
                    {r.neighborhood}
                  </div>
                  <h3 className="font-serif text-xl mb-2 group-hover:text-orange transition-colors">
                    {r.name}
                  </h3>
                  <div className="text-sm text-ink-soft">
                    {r.rating !== null && r.reviewCount != null && r.reviewCount > 0 ? (
                      (r.reviewCount ?? 0) >= 10 ? (
                        `★ ${r.rating.toFixed(1)} · ${r.reviewCount} omdömen`
                      ) : (
                        `★ ${r.rating.toFixed(1)} · få omdömen`
                      )
                    ) : (
                      "Omdömen ej inlästa"
                    )}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Footer */}
      <footer className="bg-ink text-paper/80 px-6 py-16">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between gap-10">
          <div>
            <div className="font-serif text-3xl text-paper mb-2">
              Nakima<span className="text-orange">.</span>
            </div>
            <p className="text-sm max-w-xs">
              Sveriges redaktionella guide till manuell medicin.
            </p>
          </div>
          <div className="flex gap-12 text-sm">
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
                  <Link to="/kontakt" className="hover:text-paper">
                    Kontakta oss
                  </Link>
                </li>
                <li>
                  <Link to="/kontakt" search={{ amne: "klinik" }} className="hover:text-paper">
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
        <div className="max-w-7xl mx-auto mt-12 pt-6 border-t border-paper/10 text-xs text-paper/50 flex justify-between items-center">
          <div>© {new Date().getFullYear()} Nakima – del av Billingskog.</div>
          <a href="mailto:info@nakima.se" className="hover:text-paper transition-colors">info@nakima.se</a>
        </div>
      </footer>
    </div>
  );
}
