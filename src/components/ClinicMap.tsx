import { useEffect, useRef, useState } from "react";
import type { ServiceSlug } from "@/lib/clinics-data";
import { hasValidCoordinates } from "@/lib/clinic-utils";
import type { DatabaseClinic } from "@/lib/supabase";

interface ClinicMapProps {
  clinics: DatabaseClinic[];
  service: ServiceSlug;
  citySlug: string;
  hoveredSlug: string | null;
  onMarkerHover?: (slug: string | null) => void;
  eager?: boolean;
  className?: string;
}

export function ClinicMap({
  clinics,
  service,
  citySlug,
  hoveredSlug,
  onMarkerHover,
  eager = false,
  className = "h-[520px]",
}: ClinicMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<any>(null);
  const markersRef = useRef<Map<string, { marker: any; index: number }>>(new Map());
  const leafletRef = useRef<any>(null);

  const [shouldLoad, setShouldLoad] = useState(eager);
  const [isLoaded, setIsLoaded] = useState(false);

  const mappable = clinics
    .map((clinic, idx) => ({ clinic, index: idx + 1 }))
    .filter(({ clinic }) => hasValidCoordinates(clinic));

  // Lazy-load map only when container enters viewport
  useEffect(() => {
    if (shouldLoad || typeof window === "undefined") return;
    const el = containerRef.current;
    if (!el) return;
    if (!("IntersectionObserver" in window)) {
      setShouldLoad(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      { rootMargin: "150px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [shouldLoad]);

  // Dynamically import Leaflet and render map
  useEffect(() => {
    if (!shouldLoad || typeof window === "undefined" || !mapElRef.current) return;
    let cancelled = false;

    async function initMap() {
      const L = (await import("leaflet")).default;
      await import("leaflet/dist/leaflet.css");
      if (cancelled || !mapElRef.current) return;

      leafletRef.current = L;

      if (!mapInstanceRef.current) {
        const defaultCenter: [number, number] =
          mappable.length > 0
            ? [mappable[0].clinic.lat!, mappable[0].clinic.lng!]
            : [59.3293, 18.0686];

        const map = L.map(mapElRef.current, {
          scrollWheelZoom: false,
        }).setView(defaultCenter, 12);

        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "&copy; OpenStreetMap",
          maxZoom: 18,
        }).addTo(map);

        mapInstanceRef.current = map;
      }

      setIsLoaded(true);
    }

    initMap();

    return () => {
      cancelled = true;
    };
  }, [shouldLoad]);

  // Clean up map on unmount
  useEffect(() => {
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
      markersRef.current.clear();
    };
  }, []);

  // Update markers when clinic list changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    const L = leafletRef.current;
    if (!isLoaded || !map || !L) return;

    // Clear existing markers
    markersRef.current.forEach(({ marker }) => marker.remove());
    markersRef.current.clear();

    const bounds: [number, number][] = [];

    const makeIcon = (num: number, highlighted: boolean) =>
      L.divIcon({
        className: "nakima-map-pin",
        html: `<div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;font-family:Inter,sans-serif;border:1px solid #FBF9F4;background:${
          highlighted ? "#E46A2E" : "#172A20"
        };color:#FBF9F4;box-shadow:0 1px 4px rgba(0,0,0,0.25);">${num}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

    for (const { clinic, index } of mappable) {
      const lat = clinic.lat!;
      const lng = clinic.lng!;
      bounds.push([lat, lng]);

      const marker = L.marker([lat, lng], {
        icon: makeIcon(index, hoveredSlug === clinic.slug),
        zIndexOffset: hoveredSlug === clinic.slug ? 1000 : 0,
      }).addTo(map);

      const safeName = clinic.name.replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const safeStreet = (clinic.street || "").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const href = `/${service}/${citySlug}/${clinic.slug}`;

      marker.bindPopup(
        `<div style="font-family:Inter,sans-serif;min-width:160px;">
          <div style="font-weight:700;margin-bottom:2px;color:#172A20;">${safeName}</div>
          ${safeStreet ? `<div style="font-size:12px;color:#55635A;margin-bottom:6px;">${safeStreet}</div>` : ""}
          <a href="${href}" style="font-size:12px;font-weight:600;color:#172A20;text-decoration:underline;">Visa klinik →</a>
        </div>`
      );

      marker.on("mouseover", () => onMarkerHover?.(clinic.slug));
      marker.on("mouseout", () => onMarkerHover?.(null));

      markersRef.current.set(clinic.slug, { marker, index });
    }

    if (bounds.length === 1) {
      map.setView(bounds[0], 14);
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [32, 32], maxZoom: 14 });
    }
  }, [isLoaded, clinics, service, citySlug]);

  // Update pin highlight color on hover without recreating markers
  useEffect(() => {
    const L = leafletRef.current;
    if (!isLoaded || !L) return;

    markersRef.current.forEach(({ marker, index }, slug) => {
      const highlighted = slug === hoveredSlug;
      marker.setIcon(
        L.divIcon({
          className: "nakima-map-pin",
          html: `<div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;font-family:Inter,sans-serif;border:1px solid #FBF9F4;background:${
            highlighted ? "#E46A2E" : "#172A20"
          };color:#FBF9F4;box-shadow:0 1px 4px rgba(0,0,0,0.25);">${index}</div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        })
      );
      marker.setZIndexOffset(highlighted ? 1000 : 0);
    });
  }, [hoveredSlug, isLoaded]);

  return (
    <div
      ref={containerRef}
      className={`relative border border-ink/12 bg-sage/40 w-full ${className}`}
    >
      {mappable.length === 0 ? (
        <div className="w-full h-full flex items-center justify-center p-6 text-center text-sm text-[#55635A]">
          Inga kliniker i urvalet har exakta kartkoordinater ännu.
        </div>
      ) : (
        <>
          <div ref={mapElRef} className="w-full h-full z-0" aria-label="Karta över kliniker" />
          {!isLoaded && (
            <div className="absolute inset-0 flex items-center justify-center bg-sage/40 text-xs uppercase tracking-widest text-[#55635A]">
              Laddar karta…
            </div>
          )}
        </>
      )}
    </div>
  );
}
