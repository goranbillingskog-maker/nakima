import { supabase, type DatabaseClinic } from "./supabase";
import { type CitySlug, type ServiceSlug } from "./clinics-data";
import { sanitizeClinicDescription } from "./clinic-utils";

function normalizeServices(rawServices: any): ServiceSlug[] {
  if (!rawServices) return [];
  let list: string[] = [];
  if (Array.isArray(rawServices)) {
    list = rawServices.flatMap(s => typeof s === "string" ? s.split(/[|,]/) : []);
  } else if (typeof rawServices === "string") {
    list = rawServices.split(/[|,]/);
  }
  const mapped = list.map(s => {
    const clean = s.trim().toLowerCase();
    if (clean.includes("naprapat")) return "naprapat";
    if (clean.includes("kiroprakt")) return "kiropraktor";
    if (clean.includes("massage") || clean.includes("massör")) return "massage";
    if (clean.includes("fysiotera") || clean.includes("sjukgymnast") || clean.includes("fysio")) return "fysioterapeut";
    return null;
  }).filter((s): s is ServiceSlug => s !== null);
  return Array.from(new Set(mapped));
}

function mapClinicFields(clinic: any): DatabaseClinic {
  if (!clinic) return clinic;
  const services = normalizeServices(clinic.services);
  let email = clinic.email || null;
  if (!email && Array.isArray(clinic.practitioners)) {
    const emailItem = clinic.practitioners.find((p: string) => typeof p === "string" && p.startsWith("email:"));
    if (emailItem) email = emailItem.replace("email:", "").trim();
  }
  return {
    ...clinic,
    description: sanitizeClinicDescription(clinic.description),
    email,
    services,
    reviewCount: clinic.review_count !== undefined && clinic.review_count !== null ? clinic.review_count : (clinic.reviewCount !== undefined && clinic.reviewCount !== null ? clinic.reviewCount : null),
    ratingSource: clinic.rating_source ?? clinic.ratingSource ?? null,
    priceLevel: clinic.price_level ?? clinic.priceLevel ?? null,
    bookingUrl: clinic.booking_url ?? clinic.bookingUrl ?? null,
    updated_at: clinic.updated_at ?? null,
    has_regionavtal: clinic.has_regionavtal ?? clinic.regionavtal ?? null,
    has_egenremiss: clinic.has_egenremiss ?? clinic.egenremiss ?? null,
    has_frikort: clinic.has_frikort ?? clinic.frikort ?? null,
    clinic_verified_at: clinic.clinic_verified_at ?? null,
    symptoms: Array.isArray(clinic.symptoms) ? clinic.symptoms : [],
    prices: Array.isArray(clinic.prices)
      ? clinic.prices.filter(
          (item: any) =>
            item &&
            typeof item.label === "string" &&
            item.label.trim().length > 0 &&
            typeof item.price_sek === "number" &&
            item.price_sek > 0
        )
      : [],
    price_source_url: clinic.price_source_url ?? null,
    price_verified_at: clinic.price_verified_at ?? null,
  };
}

const CITY_LIST_COLUMNS = [
  "slug",
  "name",
  "region",
  "city",
  "neighborhood",
  "street",
  "postal",
  "lat",
  "lng",
  "phone",
  "booking_url",
  "rating",
  "review_count",
  "price_level",
  "price_first_visit_sek",
  "featured",
  "specialties",
  "opening_hours_summary",
  "hours_mon",
  "hours_tue",
  "hours_wed",
  "hours_thu",
  "hours_fri",
  "hours_sat",
  "hours_sun",
  "languages",
  "image_url",
  "image_alt",
  "last_verified_at",
  "updated_at",
  "has_regionavtal",
  "has_egenremiss",
  "has_frikort",
  "clinic_verified_at",
  "symptoms",
].join(",");

export async function fetchClinicsByCity(region: string, service: string): Promise<DatabaseClinic[]> {
  if (!supabase) {
    console.warn("Supabase client not initialized. Database queries skipped.");
    return [];
  }
  let query = supabase.from("clinics").select(CITY_LIST_COLUMNS).eq("region", region);

  if (service === "naprapat") {
    query = query.eq("has_naprapat", true);
  } else if (service === "kiropraktor") {
    query = query.eq("has_kiropraktor", true);
  } else if (service === "massage") {
    query = query.eq("has_massage", true);
  } else if (service === "fysioterapeut") {
    query = query.eq("has_fysioterapeut", true);
  }

  const { data, error } = await query;

  if (error) {
    console.error("Error fetching clinics:", error);
    return [];
  }

  // Sort: featured first, then rating descending
  return (data as DatabaseClinic[]).map(mapClinicFields).sort((a, b) => {
    if (a.featured && !b.featured) return -1;
    if (!a.featured && b.featured) return 1;
    return (b.rating ?? 0) - (a.rating ?? 0);
  });
}

export async function fetchClinicBySlug(region: string, slug: string): Promise<DatabaseClinic | null> {
  if (!supabase) {
    console.warn("Supabase client not initialized. Database queries skipped.");
    return null;
  }
  const { data, error } = await supabase
    .from("clinics")
    .select("*")
    .eq("region", region)
    .eq("slug", slug)
    .maybeSingle();

  if (error) {
    console.error(`Error fetching clinic ${slug}:`, error);
    return null;
  }

  return mapClinicFields(data as DatabaseClinic | null);
}

export async function fetchRelatedClinics(clinic: DatabaseClinic, limit = 3): Promise<DatabaseClinic[]> {
  if (!supabase) {
    console.warn("Supabase client not initialized. Database queries skipped.");
    return [];
  }
  const { data, error } = await supabase
    .from("clinics")
    .select("*")
    .eq("region", clinic.region)
    .neq("slug", clinic.slug)
    .limit(20); // fetch a pool to sort in-memory by neighborhood match

  if (error) {
    console.error("Error fetching related clinics:", error);
    return [];
  }

  return (data as DatabaseClinic[])
    .map(mapClinicFields)
    .sort((a, b) => {
      // Prioritize same neighborhood
      const aSame = a.neighborhood === clinic.neighborhood ? 1 : 0;
      const bSame = b.neighborhood === clinic.neighborhood ? 1 : 0;
      if (aSame !== bSame) return bSame - aSame;
      return (b.rating ?? 0) - (a.rating ?? 0);
    })
    .slice(0, limit);
}

export async function fetchCityClinicCount(region: string, service?: string): Promise<number> {
  if (!supabase) {
    console.warn("Supabase client not initialized. Database queries skipped.");
    return 0;
  }
  let query = supabase
    .from("clinics")
    .select("*", { count: "exact", head: true })
    .eq("region", region);

  if (service === "naprapat") {
    query = query.eq("has_naprapat", true);
  } else if (service === "kiropraktor") {
    query = query.eq("has_kiropraktor", true);
  } else if (service === "massage") {
    query = query.eq("has_massage", true);
  } else if (service === "fysioterapeut") {
    query = query.eq("has_fysioterapeut", true);
  }

  const { count, error } = await query;
  if (error) {
    console.error(`Error fetching clinic count for ${region}:`, error);
    return 0;
  }

  return count || 0;
}

export async function fetchAllClinicsForSitemap(): Promise<DatabaseClinic[]> {
  if (!supabase) {
    console.warn("Supabase client not initialized. Database queries skipped.");
    return [];
  }
  
  const allRows: any[] = [];
  const pageSize = 1000;
  let from = 0;
  let hasMore = true;

  while (hasMore) {
    const { data, error } = await supabase
      .from("clinics")
      .select("slug, region, has_naprapat, has_kiropraktor, has_massage, has_fysioterapeut, last_verified_at")
      .range(from, from + pageSize - 1);

    if (error) {
      console.error("Error fetching sitemap clinics:", error);
      break;
    }

    if (data && data.length > 0) {
      allRows.push(...data);
      if (data.length < pageSize) {
        hasMore = false;
      } else {
        from += pageSize;
      }
    } else {
      hasMore = false;
    }
  }

  return (allRows as DatabaseClinic[]).map(mapClinicFields);
}

/**
 * Returns which of the candidate city slugs have at least 1 clinic for the given service.
 */
export async function fetchAvailableCitiesForService(
  service: ServiceSlug,
  candidateCities: CitySlug[]
): Promise<CitySlug[]> {
  if (!supabase || candidateCities.length === 0) return [];
  const serviceCol =
    service === "naprapat"
      ? "has_naprapat"
      : service === "kiropraktor"
        ? "has_kiropraktor"
        : service === "massage"
          ? "has_massage"
          : "has_fysioterapeut";

  const { data, error } = await supabase
    .from("clinics")
    .select("region")
    .in("region", candidateCities)
    .eq(serviceCol, true);

  if (error || !data) return [];
  const availableSet = new Set<string>(data.map((r: { region: string }) => r.region));
  return candidateCities.filter((c) => availableSet.has(c));
}

/**
 * Returns which services have at least 1 clinic in the given city.
 */
export async function fetchAvailableServicesInCity(
  citySlug: CitySlug
): Promise<ServiceSlug[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("clinics")
    .select("has_naprapat, has_kiropraktor, has_massage, has_fysioterapeut")
    .eq("region", citySlug);

  if (error || !data) return [];
  const found: ServiceSlug[] = [];
  if (data.some((r: any) => r.has_naprapat)) found.push("naprapat");
  if (data.some((r: any) => r.has_kiropraktor)) found.push("kiropraktor");
  if (data.some((r: any) => r.has_massage)) found.push("massage");
  if (data.some((r: any) => r.has_fysioterapeut)) found.push("fysioterapeut");
  return found;
}

export interface ServiceOverviewData {
  totalClinics: number;
  onlineBookingCount: number;
  regionavtalCount: number;
  latestUpdated: string | null;
  cities: Array<{
    slug: CitySlug;
    count: number;
    onlineCount: number;
  }>;
}

/**
 * Fetches aggregate per-city counts for a given service in a single lightweight query.
 */
export async function fetchServiceOverview(
  service: ServiceSlug
): Promise<ServiceOverviewData> {
  if (!supabase) {
    return {
      totalClinics: 0,
      onlineBookingCount: 0,
      regionavtalCount: 0,
      latestUpdated: null,
      cities: [],
    };
  }

  const serviceCol =
    service === "naprapat"
      ? "has_naprapat"
      : service === "kiropraktor"
        ? "has_kiropraktor"
        : service === "massage"
          ? "has_massage"
          : "has_fysioterapeut";

  const allRows: Array<{
    region: string;
    booking_url: string | null;
    has_regionavtal: boolean | null;
    updated_at: string | null;
    last_verified_at: string | null;
  }> = [];

  const pageSize = 1000;
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from("clinics")
      .select("region, booking_url, has_regionavtal, updated_at, last_verified_at")
      .eq(serviceCol, true)
      .range(from, from + pageSize - 1);

    if (error || !data || data.length === 0) break;
    allRows.push(...(data as any[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }

  const cityMap = new Map<string, { count: number; onlineCount: number }>();
  let onlineBookingCount = 0;
  let regionavtalCount = 0;
  let latestTs = 0;
  let latestStr: string | null = null;

  for (const row of allRows) {
    const entry = cityMap.get(row.region) ?? { count: 0, onlineCount: 0 };
    entry.count += 1;
    if (row.booking_url) {
      entry.onlineCount += 1;
      onlineBookingCount += 1;
    }
    if (row.has_regionavtal) {
      regionavtalCount += 1;
    }
    cityMap.set(row.region, entry);

    const candidate = row.updated_at || row.last_verified_at;
    if (candidate) {
      const ts = new Date(candidate).getTime();
      if (!Number.isNaN(ts) && ts > latestTs) {
        latestTs = ts;
        latestStr = candidate;
      }
    }
  }

  const cities = Array.from(cityMap.entries())
    .map(([slug, stats]) => ({
      slug: slug as CitySlug,
      count: stats.count,
      onlineCount: stats.onlineCount,
    }))
    .sort((a, b) => b.count - a.count);

  return {
    totalClinics: allRows.length,
    onlineBookingCount,
    regionavtalCount,
    latestUpdated: latestStr,
    cities,
  };
}

export interface AiInfoCategoryCount {
  key: string;
  label: string;
  count: number;
}

export interface AiInfoStats {
  totalClinics: number;
  categories: AiInfoCategoryCount[];
  cityCount: number;
  latestUpdatedIso: string | null;
}

/**
 * Fetches live aggregate statistics across all published clinics for /ai-info.
 */
export async function fetchAiInfoStats(): Promise<AiInfoStats> {
  if (!supabase) {
    return {
      totalClinics: 0,
      categories: [
        { key: "massage", label: "Massage", count: 0 },
        { key: "naprapat", label: "Naprapat", count: 0 },
        { key: "fysioterapeut", label: "Fysioterapi", count: 0 },
        { key: "kiropraktor", label: "Kiropraktor", count: 0 },
      ],
      cityCount: 0,
      latestUpdatedIso: null,
    };
  }

  const allRows: Array<{
    region: string | null;
    has_naprapat: boolean | null;
    has_kiropraktor: boolean | null;
    has_massage: boolean | null;
    has_fysioterapeut: boolean | null;
    services: string[] | string | null;
    updated_at: string | null;
    last_verified_at: string | null;
  }> = [];

  const pageSize = 1000;
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from("clinics")
      .select(
        "region, has_naprapat, has_kiropraktor, has_massage, has_fysioterapeut, services, updated_at, last_verified_at"
      )
      .range(from, from + pageSize - 1);

    if (error) {
      console.error("Error fetching AI info stats:", error);
      break;
    }
    if (!data || data.length === 0) break;
    allRows.push(...(data as any[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }

  let massageCount = 0;
  let naprapatCount = 0;
  let fysioterapiCount = 0;
  let kiropraktorCount = 0;
  const extraCategories = new Map<string, { label: string; count: number }>();
  const citySet = new Set<string>();
  let latestTs = 0;
  let latestStr: string | null = null;

  for (const row of allRows) {
    if (row.has_massage) massageCount += 1;
    if (row.has_naprapat) naprapatCount += 1;
    if (row.has_fysioterapeut) fysioterapiCount += 1;
    if (row.has_kiropraktor) kiropraktorCount += 1;

    if (row.region && row.region.trim()) {
      citySet.add(row.region.trim().toLowerCase());
    }

    // Check services column for any additional categories beyond the 4 boolean columns
    if (row.services) {
      const rawTokens = Array.isArray(row.services)
        ? row.services.flatMap((s) => (typeof s === "string" ? s.split(/[|,]/) : []))
        : typeof row.services === "string"
          ? row.services.split(/[|,]/)
          : [];
      const seenExtraForRow = new Set<string>();
      for (const token of rawTokens) {
        const trimmed = token.trim();
        if (!trimmed) continue;
        const lower = trimmed.toLowerCase();
        const isKnown =
          lower.includes("naprapat") ||
          lower.includes("kiroprakt") ||
          lower.includes("massage") ||
          lower.includes("massör") ||
          lower.includes("fysiotera") ||
          lower.includes("sjukgymnast") ||
          lower.includes("fysio");
        if (isKnown || seenExtraForRow.has(lower)) continue;
        seenExtraForRow.add(lower);
        const existing = extraCategories.get(lower);
        if (existing) {
          existing.count += 1;
        } else {
          const label = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
          extraCategories.set(lower, { label, count: 1 });
        }
      }
    }

    for (const candidate of [row.updated_at, row.last_verified_at]) {
      if (!candidate) continue;
      const ts = new Date(candidate).getTime();
      if (!Number.isNaN(ts) && ts > latestTs) {
        latestTs = ts;
        latestStr = candidate;
      }
    }
  }

  const categories: AiInfoCategoryCount[] = [
    { key: "massage", label: "Massage", count: massageCount },
    { key: "naprapat", label: "Naprapat", count: naprapatCount },
    { key: "fysioterapeut", label: "Fysioterapi", count: fysioterapiCount },
    { key: "kiropraktor", label: "Kiropraktor", count: kiropraktorCount },
  ];

  const sortedExtras = Array.from(extraCategories.entries())
    .sort((a, b) => b[1].count - a[1].count)
    .map(([key, val]) => ({ key, label: val.label, count: val.count }));

  categories.push(...sortedExtras);

  return {
    totalClinics: allRows.length,
    categories,
    cityCount: citySet.size,
    latestUpdatedIso: latestStr,
  };
}
