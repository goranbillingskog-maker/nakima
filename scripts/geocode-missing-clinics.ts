/**
 * Geocode all clinics in Supabase that are missing valid coordinates
 * (lat/lng is null, or exact Stockholm fallback centroid 59.3293, 18.0686)
 * using OpenStreetMap Nominatim (respecting 1 req/sec rate limit).
 *
 * Usage: npx tsx scripts/geocode-missing-clinics.ts
 */
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });
import { createClient } from "@supabase/supabase-js";
import { hasValidCoordinates, parsePostalAddress } from "../src/lib/clinic-utils";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY);

const SLEEP_MS = 1100; // Nominatim usage policy: max 1 request/second
const USER_AGENT = "nakima.se-geocoder/1.0 (info@nakima.se)";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function nominatimSearch(query: string): Promise<{ lat: number; lng: number } | null> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=se&limit=1&q=${encodeURIComponent(
    query
  )}`;
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        "Accept-Language": "sv",
      },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as Array<{ lat: string; lon: string }>;
    if (!json || json.length === 0) return null;
    const lat = Number(json[0].lat);
    const lng = Number(json[0].lon);
    // Sanity check: inside Sweden and not Stockholm fallback centroid
    if (
      Number.isNaN(lat) ||
      Number.isNaN(lng) ||
      lat < 55.0 ||
      lat > 69.5 ||
      lng < 10.5 ||
      lng > 24.5
    ) {
      return null;
    }
    if (Math.abs(lat - 59.3293) < 0.0001 && Math.abs(lng - 18.0686) < 0.0001) {
      return null;
    }
    return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
  } catch {
    return null;
  }
}

async function geocodeClinic(clinic: {
  street: string | null;
  postal: string | null;
  city: string | null;
  neighborhood: string | null;
}): Promise<{ lat: number; lng: number } | null> {
  const street = (clinic.street || "").replace(/\s*\(.*?\)\s*/g, " ").trim();
  if (!street || street.length < 3) return null;

  const { postalCode, addressLocality } = parsePostalAddress(
    clinic.postal,
    clinic.city || clinic.neighborhood || ""
  );

  // Attempt 1: street + postalCode + locality
  const q1 = [street, postalCode, addressLocality, "Sweden"].filter(Boolean).join(", ");
  const r1 = await nominatimSearch(q1);
  if (r1) return r1;

  // Attempt 2: strip apartment/floor suffixes (e.g. "10B", "tr 2", "/ Esplanaden 9") and retry with street + locality
  const simpleStreet = street
    .split("/")[0]
    .replace(/\b(?:bv|nb|tr|vån|plan|ingång|c\/o)\b.*$/i, "")
    .trim();
  if (simpleStreet && addressLocality) {
    await sleep(SLEEP_MS);
    const q2 = `${simpleStreet}, ${addressLocality}, Sweden`;
    const r2 = await nominatimSearch(q2);
    if (r2) return r2;
  }

  return null;
}

async function main() {
  let all: any[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from("clinics")
      .select("slug, name, region, city, neighborhood, street, postal, lat, lng")
      .range(from, from + 999);
    if (error) throw error;
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < 1000) break;
    from += 1000;
  }

  const targets = all.filter(
    (c) => !hasValidCoordinates(c) && c.street && c.street.trim().length >= 3
  );

  console.log(`Found ${targets.length} clinics to geocode (out of ${all.length} total).`);

  let updated = 0;
  let failed = 0;
  const failedSlugs: string[] = [];

  for (let i = 0; i < targets.length; i++) {
    const c = targets[i];
    const coords = await geocodeClinic(c);
    if (coords) {
      const { error } = await supabase
        .from("clinics")
        .update({ lat: coords.lat, lng: coords.lng })
        .eq("slug", c.slug);
      if (error) {
        failed++;
        failedSlugs.push(c.slug);
      } else {
        updated++;
      }
    } else {
      failed++;
      failedSlugs.push(c.slug);
    }

    if ((i + 1) % 25 === 0 || i + 1 === targets.length) {
      console.log(
        `Progress: ${i + 1}/${targets.length} — updated: ${updated}, not found: ${failed}`
      );
    }

    await sleep(SLEEP_MS);
  }

  console.log("Geocoding complete:", { totalProcessed: targets.length, updated, failed });
  if (failedSlugs.length > 0) {
    console.log("Could not geocode slugs (first 30):", failedSlugs.slice(0, 30));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
