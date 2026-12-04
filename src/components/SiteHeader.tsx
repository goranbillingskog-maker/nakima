import { Link, useNavigate } from "@tanstack/react-router";
import { Menu, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ServiceSlug } from "@/lib/clinics-data";

interface SiteHeaderProps {
  activeService?: ServiceSlug;
  activeNav?: "magasin" | "kontakt";
  onMobileSearchClick?: () => void;
}

const SERVICE_NAV_ITEMS: Array<{ slug: ServiceSlug; label: string }> = [
  { slug: "naprapat", label: "Naprapat" },
  { slug: "kiropraktor", label: "Kiropraktor" },
  { slug: "massage", label: "Massage" },
  { slug: "fysioterapeut", label: "Fysioterapeut" },
];

export function SiteHeader({
  activeService,
  activeNav,
  onMobileSearchClick,
}: SiteHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!menuOpen) return;
    closeButtonRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [menuOpen]);

  const closeMenu = () => {
    setMenuOpen(false);
    menuButtonRef.current?.focus();
  };

  const handleMobileSearch = () => {
    if (onMobileSearchClick) {
      onMobileSearchClick();
      return;
    }
    navigate({
      to: "/$service/$city",
      params: { service: activeService || "naprapat", city: "stockholm" },
    });
  };

  return (
    <header className="border-b border-ink/12 bg-paper">
      <nav
        aria-label="Huvudmeny"
        className="max-w-7xl mx-auto flex items-center justify-between px-4 md:px-6 h-16 md:h-20"
      >
        <Link
          to="/"
          className="font-serif text-2xl font-bold tracking-tight text-ink min-h-[44px] inline-flex items-center"
        >
          Nakima<span className="text-orange">.</span>
        </Link>

        {/* Desktop navigation */}
        <div className="hidden lg:flex items-center gap-8 text-sm font-medium text-ink">
          {SERVICE_NAV_ITEMS.map((item) => {
            const isActive = activeService === item.slug;
            return (
              <Link
                key={item.slug}
                to="/$service/$city"
                params={{ service: item.slug, city: "stockholm" }}
                aria-current={isActive ? "page" : undefined}
                className={
                  isActive
                    ? "underline decoration-2 underline-offset-8 text-ink font-semibold"
                    : "text-ink/85 hover:text-ink hover:underline hover:underline-offset-8 transition-colors"
                }
              >
                {item.label}
              </Link>
            );
          })}
          <Link
            to="/magasin"
            aria-current={activeNav === "magasin" ? "page" : undefined}
            className={
              activeNav === "magasin"
                ? "underline decoration-2 underline-offset-8 text-ink font-semibold"
                : "text-ink/85 hover:text-ink hover:underline hover:underline-offset-8 transition-colors"
            }
          >
            Magasin
          </Link>
        </div>

        {/* Desktop CTA */}
        <div className="hidden lg:flex items-center">
          <Link
            to="/kontakt"
            search={{ amne: "klinik" }}
            className="border border-ink text-ink px-5 py-2.5 text-xs font-bold uppercase tracking-widest hover:bg-ink hover:text-paper transition-colors"
          >
            För kliniker
          </Link>
        </div>

        {/* Mobile icon buttons */}
        <div className="flex lg:hidden items-center gap-1">
          <button
            type="button"
            onClick={handleMobileSearch}
            aria-label="Sök klinik"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-ink hover:bg-sage transition-colors"
          >
            <Search className="w-5 h-5" aria-hidden="true" />
          </button>
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Öppna meny"
            aria-expanded={menuOpen}
            aria-controls="mobile-nav-panel"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-ink hover:bg-sage transition-colors"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </nav>

      {/* Mobile slide-over menu panel */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigeringsmeny"
          id="mobile-nav-panel"
        >
          <div
            className="fixed inset-0 bg-ink/40"
            onClick={closeMenu}
            aria-hidden="true"
          />
          <div className="fixed inset-y-0 right-0 w-full max-w-xs bg-paper border-l border-ink/12 flex flex-col">
            <div className="flex items-center justify-between px-4 h-16 border-b border-ink/12">
              <span className="font-serif text-xl font-bold text-ink">
                Nakima<span className="text-orange">.</span>
              </span>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={closeMenu}
                aria-label="Stäng meny"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-ink hover:bg-sage transition-colors"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-6 flex flex-col gap-1">
              {SERVICE_NAV_ITEMS.map((item) => {
                const isActive = activeService === item.slug;
                return (
                  <Link
                    key={item.slug}
                    to="/$service/$city"
                    params={{ service: item.slug, city: "stockholm" }}
                    onClick={() => setMenuOpen(false)}
                    aria-current={isActive ? "page" : undefined}
                    className={`min-h-[44px] px-3 flex items-center text-base font-medium border-b border-ink/8 ${
                      isActive
                        ? "underline decoration-2 underline-offset-4 font-semibold text-ink"
                        : "text-ink hover:bg-sage/60"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}

              <Link
                to="/magasin"
                onClick={() => setMenuOpen(false)}
                aria-current={activeNav === "magasin" ? "page" : undefined}
                className={`min-h-[44px] px-3 flex items-center text-base font-medium border-b border-ink/8 ${
                  activeNav === "magasin"
                    ? "underline decoration-2 underline-offset-4 font-semibold text-ink"
                    : "text-ink hover:bg-sage/60"
                }`}
              >
                Magasin
              </Link>

              <Link
                to="/kontakt"
                search={{ amne: "klinik" }}
                onClick={() => setMenuOpen(false)}
                className="min-h-[44px] px-3 flex items-center text-base font-medium border-b border-ink/8 text-ink hover:bg-sage/60"
              >
                För kliniker
              </Link>

              <Link
                to="/kontakt"
                onClick={() => setMenuOpen(false)}
                className="min-h-[44px] px-3 flex items-center text-base font-medium text-ink hover:bg-sage/60"
              >
                Kontakta oss
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
