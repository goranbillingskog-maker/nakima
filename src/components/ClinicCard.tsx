import { Link } from "@tanstack/react-router";
import { useState } from "react";
import type { ServiceSlug } from "@/lib/clinics-data";
import {
  getCleanSpecialtyTags,
  getTodayOpeningLabel,
  hasAnyOpeningHours,
  hasEnglishLanguage,
  normalizeNeighborhood,
} from "@/lib/clinic-utils";
import type { DatabaseClinic } from "@/lib/supabase";

interface ClinicCardProps {
  clinic: DatabaseClinic;
  service: ServiceSlug;
  citySlug: string;
  cityName: string;
  distance: number | null;
  index?: number;
  isHighlighted?: boolean;
  isSelected?: boolean;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

export function ClinicCard({
  clinic,
  service,
  citySlug,
  cityName,
  distance,
  index,
  isHighlighted = false,
  isSelected = false,
  onMouseEnter,
  onMouseLeave,
}: ClinicCardProps) {
  const [imgError, setImgError] = useState(false);

  const initial = (clinic.name?.trim().charAt(0) || "N").toUpperCase();
  const showImage = Boolean(clinic.image_url && !imgError);
  const isLogoImage = /\blogo(?:typ)?\b/i.test(
    `${clinic.image_url || ""} ${clinic.image_alt || ""}`
  );

  const displayNeighborhood =
    normalizeNeighborhood(clinic.neighborhood, citySlug) || cityName;

  const reviewCount = clinic.reviewCount ?? clinic.review_count ?? 0;
  const rating = clinic.rating;

  const specialtyTags = getCleanSpecialtyTags(clinic, 3);

  // Facts row: price · opening hours today · English
  const factParts: string[] = [];
  if (clinic.price_first_visit_sek && clinic.price_first_visit_sek > 0) {
    factParts.push(
      service === "massage"
        ? `Massage från ${clinic.price_first_visit_sek} kr`
        : `${clinic.price_first_visit_sek} kr första besök`
    );
  }
  const todayHours = getTodayOpeningLabel(clinic);
  if (todayHours) {
    factParts.push(todayHours);
  }
  if (hasEnglishLanguage(clinic)) {
    factParts.push("Engelska");
  }

  // Läge D: Fysioterapeut badges (only rendered when explicit boolean columns are true)
  const showRegionavtal = Boolean(clinic.has_regionavtal);
  const showEgenremiss = Boolean(clinic.has_egenremiss);
  const showFrikort = Boolean(clinic.has_frikort);
  const hasModeDBadges = showRegionavtal || showEgenremiss || showFrikort;

  // Läge C: Sparse profile prompt (without mentioning photo)
  const isSparseProfile =
    !clinic.price_first_visit_sek &&
    !hasAnyOpeningHours(clinic) &&
    !clinic.booking_url;

  const telHref = clinic.phone ? `tel:${clinic.phone.replace(/\s+/g, "")}` : null;

  return (
    <article
      id={`clinic-card-${clinic.slug}`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={`bg-paper border transition-colors p-4 md:p-6 scroll-mt-40 ${
        isSelected
          ? "border-[#E46A2E] ring-1 ring-[#E46A2E] bg-sage/25"
          : isHighlighted
            ? "border-ink bg-sage/20"
            : "border-ink/12 hover:border-ink/35"
      }`}
    >
      {/* Läge D badges (when data supports it) */}
      {hasModeDBadges && (
        <div className="flex flex-wrap items-center gap-1.5 mb-3">
          {showRegionavtal && (
            <span className="bg-ink text-paper px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest">
              REGIONAVTAL
            </span>
          )}
          {showEgenremiss && (
            <span className="bg-sage text-ink px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest">
              EGENREMISS
            </span>
          )}
          {showFrikort && (
            <span className="bg-sage text-ink px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest">
              FRIKORT GÄLLER
            </span>
          )}
        </div>
      )}

      <div className="flex flex-col md:flex-row gap-4 md:gap-5">
        {/* Top/Left block: Photo + Content */}
        <div className="flex gap-3.5 md:gap-5 flex-1 min-w-0">
          {/* Photo or initial placeholder */}
          <Link
            to="/$service/$city/$clinic"
            params={{ service, city: citySlug, clinic: clinic.slug }}
            preload="intent"
            aria-label={clinic.name}
            className={`shrink-0 w-[76px] h-[76px] md:w-[132px] md:h-[132px] border border-ink/10 flex items-center justify-center overflow-hidden ${
              showImage && isLogoImage ? "bg-paper p-2" : "bg-sage"
            }`}
          >
            {showImage ? (
              <img
                src={clinic.image_url!}
                alt={clinic.image_alt || clinic.name}
                loading="lazy"
                width={132}
                height={132}
                onError={() => setImgError(true)}
                className={
                  isLogoImage
                    ? "max-h-full max-w-full object-contain"
                    : "w-full h-full object-cover"
                }
              />
            ) : (
              <span
                aria-hidden="true"
                className="font-serif text-3xl md:text-5xl text-ink/75 select-none"
              >
                {initial}
              </span>
            )}
          </Link>

          {/* Main details */}
          <div className="flex-1 min-w-0">
            {/* Row 1: neighborhood · street · distance · verified by clinic */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#55635A] mb-1">
              {index != null && (
                <span className="hidden md:inline-block font-semibold text-ink/60">
                  {index}.
                </span>
              )}
              <span>{displayNeighborhood}</span>
              {clinic.street && clinic.street.trim() && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{clinic.street.trim()}</span>
                </>
              )}
              {distance != null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {distance < 10 ? distance.toFixed(1) : Math.round(distance)} km
                  </span>
                </>
              )}
              {clinic.clinic_verified_at && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-ink font-medium">
                    ✓ Uppdaterad av kliniken
                  </span>
                </>
              )}
            </div>

            {/* Clinic name */}
            <h2 className="font-serif text-[22px] md:text-2xl leading-snug text-ink mb-1.5">
              <Link
                to="/$service/$city/$clinic"
                params={{ service, city: citySlug, clinic: clinic.slug }}
                preload="intent"
                className="hover:underline underline-offset-4"
              >
                {clinic.name}
              </Link>
            </h2>

            {/* Rating row */}
            <div className="text-sm mb-2.5">
              {rating != null && reviewCount >= 10 ? (
                <span className="text-ink font-medium">
                  <span className="text-[#B8521F] mr-1" aria-hidden="true">
                    ★
                  </span>
                  {rating.toFixed(1)}{" "}
                  <span className="text-[#55635A] font-normal">
                    ({reviewCount} omdömen)
                  </span>
                </span>
              ) : rating != null && reviewCount >= 1 ? (
                <span className="text-[#55635A]">
                  Få omdömen än ({reviewCount} st, snitt {rating.toFixed(1)})
                </span>
              ) : (
                <span className="text-[#55635A]">Omdömen ej inlästa</span>
              )}
            </div>

            {/* Specialty tags (max 3) */}
            {specialtyTags.length > 0 && (
              <ul
                aria-label="Specialiteter"
                className="flex flex-wrap gap-1.5 mb-2.5"
              >
                {specialtyTags.map((tag) => (
                  <li
                    key={tag}
                    className="bg-[#F3EFE6] border border-ink/10 text-ink px-2 py-0.5 text-xs"
                  >
                    {tag}
                  </li>
                ))}
              </ul>
            )}

            {/* Facts row (price · opening hours · English) */}
            {factParts.length > 0 && (
              <p className="text-xs md:text-sm text-[#55635A]">
                {factParts.join(" · ")}
              </p>
            )}

            {/* Läge C: Sparse profile link */}
            {isSparseProfile && (
              <p className="mt-2.5 text-xs text-[#55635A]">
                Är det här din klinik?{" "}
                <Link
                  to="/kontakt"
                  search={{ amne: "klinik" }}
                  className="underline text-ink hover:opacity-80"
                >
                  Lägg till pris och öppettider – gratis
                </Link>
              </p>
            )}
          </div>
        </div>

        {/* Actions: right column on desktop, bottom row on mobile */}
        <div className="flex flex-row md:flex-col items-stretch md:items-end justify-between md:justify-center gap-2 md:w-40 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-ink/10">
          {clinic.booking_url ? (
            <>
              <a
                href={clinic.booking_url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="flex-[2] md:flex-none md:w-full min-h-[44px] bg-ink text-paper px-4 py-2.5 text-xs font-bold uppercase tracking-widest inline-flex items-center justify-center hover:bg-ink/90 transition-colors text-center"
              >
                Boka tid
              </a>
              {telHref && (
                <a
                  href={telHref}
                  className="flex-1 md:flex-none md:w-full min-h-[44px] border border-ink text-ink px-4 py-2.5 text-xs font-bold uppercase tracking-widest inline-flex items-center justify-center hover:bg-sage transition-colors text-center"
                >
                  Ring
                </a>
              )}
            </>
          ) : telHref ? (
            <a
              href={telHref}
              className="flex-1 md:flex-none md:w-full min-h-[44px] bg-ink text-paper px-4 py-2.5 text-xs font-bold uppercase tracking-widest inline-flex items-center justify-center hover:bg-ink/90 transition-colors text-center"
            >
              Ring kliniken
            </a>
          ) : null}

          <Link
            to="/$service/$city/$clinic"
            params={{ service, city: citySlug, clinic: clinic.slug }}
            preload="intent"
            className="hidden md:inline-flex items-center justify-center w-full py-1.5 text-xs font-medium text-[#55635A] underline underline-offset-4 hover:text-ink transition-colors"
          >
            Visa profil
          </Link>
        </div>
      </div>
    </article>
  );
}
