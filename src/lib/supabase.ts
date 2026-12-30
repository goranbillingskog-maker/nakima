import { createClient } from "@supabase/supabase-js";

const supabaseUrl =
  (typeof import.meta.env !== "undefined" && import.meta.env.VITE_SUPABASE_URL) ||
  process.env.VITE_SUPABASE_URL ||
  process.env.SUPABASE_URL ||
  "";
const supabaseAnonKey =
  (typeof import.meta.env !== "undefined" && import.meta.env.VITE_SUPABASE_ANON_KEY) ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  "";

export const supabase = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null as any;

export interface ClinicPriceItem {
  label: string;
  price_sek: number;
  duration_min?: number | null;
  is_region_tariff?: boolean;
}

export interface DatabaseClinic {
  slug: string;
  name: string;
  region: string;
  services: string[];
  has_naprapat: boolean;
  has_kiropraktor: boolean;
  has_massage: boolean;
  has_fysioterapeut: boolean;
  city: string;
  municipality: string;
  neighborhood: string;
  street: string;
  postal: string;
  address: string;
  lat: number | null;
  lng: number | null;
  phone: string;
  email?: string | null;
  website: string;
  booking_url: string | null;
  bookingUrl?: string | null;
  booking_platform: string | null;
  rating: number | null;
  review_count: number | null;
  reviewCount?: number | null;
  rating_source?: string | null;
  ratingSource?: string | null;
  price_level: number | null;
  priceLevel?: number | null;
  price_first_visit_sek: number | null;
  description: string;
  editors_pick_reason: string | null;
  featured: boolean;
  specialties: string[];
  practitioners: string[];
  opening_hours_summary: string | null;
  hours_mon: string | null;
  hours_tue: string | null;
  hours_wed: string | null;
  hours_thu: string | null;
  hours_fri: string | null;
  hours_sat: string | null;
  hours_sun: string | null;
  established: number | null;
  languages: string[];
  payment_methods: string[];
  accessibility: string[];
  image_url: string | null;
  image_source: string | null;
  image_alt: string | null;
  source_urls: string[];
  last_verified_at: string | null;
  updated_at?: string | null;
  created_at?: string | null;
  // Optional fields for Läge D (Fysioterapeut med regionavtal) and clinic-verified badge:
  has_regionavtal?: boolean | null;
  has_egenremiss?: boolean | null;
  has_frikort?: boolean | null;
  clinic_verified_at?: string | null;
  first_visit_duration_min?: number | null;
  symptoms?: string[] | null;
  // Structured clinic price list (from clinic's own website, never Bokadirekt):
  prices?: ClinicPriceItem[] | null;
  price_source_url?: string | null;
  price_verified_at?: string | null;
}
