import type { CitySlug, ServiceSlug } from "./clinics-data";
import type { DatabaseClinic } from "./supabase";

/**
 * Parses a Swedish postal field such as "114 37 Stockholm", "11437 Stockholm",
 * or "114 37" into properly formatted postalCode ("114 37") and addressLocality ("Stockholm").
 */
export function parsePostalAddress(
  postal: string | null | undefined,
  fallbackCity: string
): { postalCode: string; addressLocality: string } {
  const cleanFallback = (fallbackCity || "").trim();
  if (!postal || !postal.trim()) {
    return { postalCode: "", addressLocality: cleanFallback };
  }
  const trimmed = postal.trim().replace(/\s+/g, " ");
  const match = trimmed.match(/^(\d{3})\s?(\d{2})(?:\s+(.+))?$/);
  if (match) {
    const postalCode = `${match[1]} ${match[2]}`;
    const locality = (match[3] || "").trim() || cleanFallback;
    return { postalCode, addressLocality: locality };
  }
  return { postalCode: "", addressLocality: trimmed || cleanFallback };
}

/**
 * Strips internal administrative notes like "F-skatt: Ja.", "Status: Aktiv.", etc.
 * from clinic descriptions so they never appear on cards or clinic pages.
 */
export function sanitizeClinicDescription(desc: string | null | undefined): string {
  if (!desc) return "";
  let cleaned = desc;
  const patterns: RegExp[] = [
    /\bAktivt bolag med F-skatt\.?/gi,
    /\bAktivt bolag med \d+ anställda\.?/gi,
    /\bF-skatt\s*:\s*(?:Ja|Nej|Registrerad)\.?/gi,
    /\bF-skatt registrerad\.?/gi,
    /\bStatus\s*:\s*Aktiv\.?/gi,
    /\bStatus validerad Aktiv(?:\s+\d{4}-\d{2})?\.?/gi,
    /\bGodkänd för F-skatt\.?/gi,
  ];
  for (const rx of patterns) {
    cleaned = cleaned.replace(rx, "");
  }
  cleaned = cleaned
    .replace(/\s{2,}/g, " ")
    .replace(/\s+\./g, ".")
    .replace(/\.{2,}/g, ".")
    .replace(/^[\s.,–-]+/, "")
    .trim();
  return cleaned;
}

/**
 * Checks whether a clinic description contains internal F-skatt/Status text.
 */
export function hasInternalDescriptionText(desc: string | null | undefined): boolean {
  if (!desc) return false;
  return /f-skatt|status\s*:/i.test(desc);
}

const STOCKHOLM_NEIGHBORHOOD_MAP: Record<string, string | null> = {
  "norra djurgården": "Norra Djurgårdsstaden",
  "haninge centrum": "Haninge",
  centrum: "Stockholm",
  "hisings backa": null,
  "västra frölunda": null,
};

/**
 * Normalizes neighborhood labels per city, merging known duplicates
 * and hiding misassigned neighborhoods.
 */
export function normalizeNeighborhood(
  neighborhood: string | null | undefined,
  citySlug: string
): string | null {
  if (!neighborhood) return null;
  const trimmed = neighborhood.trim();
  if (!trimmed) return null;
  if (citySlug === "stockholm") {
    const key = trimmed.toLowerCase();
    if (key in STOCKHOLM_NEIGHBORHOOD_MAP) {
      return STOCKHOLM_NEIGHBORHOOD_MAP[key];
    }
  }
  return trimmed;
}

/**
 * Returns true if the clinic has real coordinates (and not the Stockholm default centroid 59.3293, 18.0686).
 */
export function hasValidCoordinates(clinic: {
  lat: number | null | undefined;
  lng: number | null | undefined;
}): boolean {
  if (clinic.lat == null || clinic.lng == null) return false;
  if (Number.isNaN(clinic.lat) || Number.isNaN(clinic.lng)) return false;
  // Filter out Stockholm fallback centroid
  if (
    Math.abs(clinic.lat - 59.3293) < 0.0001 &&
    Math.abs(clinic.lng - 18.0686) < 0.0001
  ) {
    return false;
  }
  return true;
}

/**
 * Correct Swedish singular/plural grammar: "1 klinik" vs "176 kliniker".
 */
export function formatClinicCount(count: number): string {
  return count === 1 ? "1 klinik" : `${count} kliniker`;
}

const SWEDISH_MONTHS = [
  "januari",
  "februari",
  "mars",
  "april",
  "maj",
  "juni",
  "juli",
  "augusti",
  "september",
  "oktober",
  "november",
  "december",
];

/**
 * Formats an ISO date or timestamp into Swedish long date, e.g. "14 november 2026".
 */
export function formatSwedishDate(dateStr: string | null | undefined): string | null {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return null;
  const day = d.getUTCDate();
  const month = SWEDISH_MONTHS[d.getUTCMonth()];
  const year = d.getUTCFullYear();
  return `${day} ${month} ${year}`;
}

/**
 * Finds the most recent updated_at (falling back to last_verified_at) among clinics.
 */
export function getLatestUpdatedDate(clinics: DatabaseClinic[]): string | null {
  let latestTs = 0;
  let latestStr: string | null = null;
  for (const c of clinics) {
    const candidate = c.updated_at || c.last_verified_at;
    if (!candidate) continue;
    const ts = new Date(candidate).getTime();
    if (!Number.isNaN(ts) && ts > latestTs) {
      latestTs = ts;
      latestStr = candidate;
    }
  }
  return formatSwedishDate(latestStr);
}

/**
 * Extracts today's closing time if available, e.g. "Öppet till 20.00 i dag".
 */
export function getTodayOpeningLabel(clinic: DatabaseClinic, now = new Date()): string | null {
  const dayIndex = now.getDay(); // 0 = Sun, 1 = Mon, ...
  const dayFields: Array<string | null | undefined> = [
    clinic.hours_sun,
    clinic.hours_mon,
    clinic.hours_tue,
    clinic.hours_wed,
    clinic.hours_thu,
    clinic.hours_fri,
    clinic.hours_sat,
  ];
  const raw = dayFields[dayIndex];
  if (!raw || /stängt/i.test(raw)) return null;
  const match = raw.match(/(\d{1,2})[:.](\d{2})\s*[–-]\s*(\d{1,2})[:.](\d{2})/);
  if (!match) return null;
  const closeHour = match[3].padStart(2, "0");
  const closeMin = match[4];
  return `Öppet till ${closeHour}.${closeMin} i dag`;
}

export function hasAnyOpeningHours(clinic: DatabaseClinic): boolean {
  return Boolean(
    clinic.opening_hours_summary ||
      clinic.hours_mon ||
      clinic.hours_tue ||
      clinic.hours_wed ||
      clinic.hours_thu ||
      clinic.hours_fri ||
      clinic.hours_sat ||
      clinic.hours_sun
  );
}

export function hasEveningOrWeekendHours(clinic: DatabaseClinic): boolean {
  const weekendOpen = [clinic.hours_sat, clinic.hours_sun].some(
    (h) => Boolean(h && h.trim() && !/stängt/i.test(h))
  );
  if (weekendOpen) return true;

  const weekdays = [
    clinic.hours_mon,
    clinic.hours_tue,
    clinic.hours_wed,
    clinic.hours_thu,
    clinic.hours_fri,
  ];
  for (const h of weekdays) {
    if (!h || /stängt/i.test(h)) continue;
    const match = h.match(/[–-]\s*(\d{1,2})[:.](\d{2})/);
    if (match) {
      const closeHour = parseInt(match[1], 10);
      if (closeHour >= 18) return true;
    }
  }

  if (
    clinic.opening_hours_summary &&
    /(kväll|helg|lördag|söndag|19[:.]|20[:.]|21[:.])/i.test(clinic.opening_hours_summary)
  ) {
    return true;
  }

  return false;
}

export function hasEnglishLanguage(clinic: DatabaseClinic): boolean {
  if (!Array.isArray(clinic.languages)) return false;
  return clinic.languages.some((l) => /engelsk|english/i.test(l));
}

export function hasSportsInjurySpecialty(clinic: DatabaseClinic): boolean {
  if (!Array.isArray(clinic.specialties)) return false;
  return clinic.specialties.some((s) => /idrott/i.test(s));
}

/**
 * Returns clean, unique specialty tags (max 3) for the clinic card.
 */
export function getCleanSpecialtyTags(clinic: DatabaseClinic, max = 3): string[] {
  if (!Array.isArray(clinic.specialties) || clinic.specialties.length === 0) return [];
  const rawList = clinic.specialties
    .flatMap((s) => (typeof s === "string" ? s.split(/[|,]/) : []))
    .map((s) => s.trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of rawList) {
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item.charAt(0).toUpperCase() + item.slice(1));
    if (result.length >= max) break;
  }
  return result;
}

/**
 * New default sort "Rekommenderade":
 * 1. Clinics with online booking AND >= 10 reviews first, sorted by rating desc, then review count desc.
 * 2. Remaining clinics, sorted by rating desc (with >= 10 reviews prioritized), then review count desc, then name.
 */
export function sortRecommended(a: DatabaseClinic, b: DatabaseClinic): number {
  const aTop = Boolean(a.booking_url) && (a.reviewCount ?? a.review_count ?? 0) >= 10;
  const bTop = Boolean(b.booking_url) && (b.reviewCount ?? b.review_count ?? 0) >= 10;
  if (aTop !== bTop) return aTop ? -1 : 1;

  const aRat = a.rating ?? -1;
  const bRat = b.rating ?? -1;
  if (bRat !== aRat) return bRat - aRat;

  const aRev = a.reviewCount ?? a.review_count ?? -1;
  const bRev = b.reviewCount ?? b.review_count ?? -1;
  if (bRev !== aRev) return bRev - aRev;

  return a.name.localeCompare(b.name, "sv");
}

/**
 * Geographic nearby cities mapping so city pages can link to relevant nearby cities
 * (always filtered to cities that actually exist for the current service).
 */
export const NEARBY_CITIES: Record<CitySlug, CitySlug[]> = {
  stockholm: ["uppsala", "eskilstuna", "vasteras", "norrkoping", "gavle"],
  goteborg: ["boras", "varberg", "trollhattan", "uddevalla", "halmstad"],
  malmo: ["lund", "trelleborg", "landskrona", "helsingborg", "ystad"],
  uppsala: ["stockholm", "vasteras", "gavle", "eskilstuna", "orebro"],
  vasteras: ["eskilstuna", "orebro", "uppsala", "stockholm", "gavle"],
  orebro: ["vasteras", "eskilstuna", "karlstad", "linkoping", "norrkoping"],
  norrkoping: ["linkoping", "eskilstuna", "orebro", "stockholm", "jonkoping"],
  linkoping: ["norrkoping", "jonkoping", "orebro", "eskilstuna", "kalmar"],
  helsingborg: ["landskrona", "angelholm", "lund", "malmo", "halmstad"],
  jonkoping: ["boras", "linkoping", "skovde", "vaxjo", "goteborg"],
  umea: ["sundsvall", "lulea", "ostersund", "gavle", "uppsala"],
  boras: ["goteborg", "jonkoping", "varberg", "trollhattan", "skovde"],
  lund: ["malmo", "landskrona", "helsingborg", "trelleborg", "ystad"],
  halmstad: ["falkenberg", "varberg", "angelholm", "helsingborg", "goteborg"],
  eskilstuna: ["vasteras", "orebro", "stockholm", "norrkoping", "uppsala"],
  gavle: ["uppsala", "vasteras", "sundsvall", "stockholm", "orebro"],
  karlstad: ["orebro", "trollhattan", "skovde", "uddevalla", "vasteras"],
  sundsvall: ["ostersund", "gavle", "umea", "uppsala", "lulea"],
  varberg: ["falkenberg", "halmstad", "goteborg", "boras", "angelholm"],
  vaxjo: ["kalmar", "jonkoping", "kristianstad", "halmstad", "linkoping"],
  kalmar: ["vaxjo", "kristianstad", "linkoping", "jonkoping", "norrkoping"],
  skovde: ["jonkoping", "trollhattan", "boras", "orebro", "goteborg"],
  ostersund: ["sundsvall", "umea", "gavle", "lulea", "uppsala"],
  lulea: ["umea", "sundsvall", "ostersund", "gavle", "stockholm"],
  kristianstad: ["ystad", "lund", "malmo", "helsingborg", "vaxjo"],
  ystad: ["trelleborg", "malmo", "lund", "kristianstad", "landskrona"],
  falkenberg: ["varberg", "halmstad", "goteborg", "angelholm", "boras"],
  trelleborg: ["malmo", "lund", "ystad", "landskrona", "helsingborg"],
  angelholm: ["helsingborg", "halmstad", "landskrona", "lund", "falkenberg"],
  trollhattan: ["uddevalla", "goteborg", "boras", "skovde", "karlstad"],
  uddevalla: ["trollhattan", "goteborg", "boras", "karlstad", "skovde"],
  landskrona: ["helsingborg", "lund", "malmo", "angelholm", "trelleborg"],
};

export const ALL_SERVICES: ServiceSlug[] = [
  "naprapat",
  "kiropraktor",
  "massage",
  "fysioterapeut",
];

export const SYMPTOM_OPTIONS: Array<{ slug: string; label: string }> = [
  { slug: "nacke-axlar", label: "Nacke & axlar" },
  { slug: "landrygg", label: "Ländrygg" },
  { slug: "huvudvark", label: "Huvudvärk" },
  { slug: "idrottsskada", label: "Idrottsskada" },
  { slug: "kake", label: "Käke" },
  { slug: "graviditet", label: "Graviditet" },
];
