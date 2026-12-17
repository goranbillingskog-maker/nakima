import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteHeader } from "@/components/SiteHeader";

export const Route = createFileRoute("/sa-granskar-vi")({
  component: SaGranskarViPage,
  head: () => ({
    meta: [
      { title: "Så granskar vi kliniker | Nakima" },
      {
        name: "description",
        content:
          "Så här kommer en klinik med i Nakimas katalog och så här kontrollerar och visar vi informationen.",
      },
      { property: "og:title", content: "Så granskar vi kliniker | Nakima" },
      {
        property: "og:description",
        content:
          "Så här kommer en klinik med i Nakimas katalog och så här kontrollerar och visar vi informationen.",
      },
      { property: "og:url", content: "https://nakima.se/sa-granskar-vi" },
    ],
    links: [{ rel: "canonical", href: "https://nakima.se/sa-granskar-vi" }],
  }),
});

function SaGranskarViPage() {
  return (
    <div className="min-h-screen bg-paper text-ink font-sans">
      <SiteHeader />

      {/* Breadcrumbs */}
      <nav
        aria-label="Brödsmulor"
        className="max-w-3xl mx-auto px-4 md:px-6 pt-6 pb-2 text-xs uppercase tracking-widest text-[#55635A]"
      >
        <Link to="/" className="hover:underline text-[#55635A]">
          Nakima
        </Link>
        <span className="mx-2" aria-hidden="true">
          /
        </span>
        <span className="text-ink">Så granskar vi kliniker</span>
      </nav>

      {/* Editorial content */}
      <article className="max-w-3xl mx-auto px-4 md:px-6 py-12 md:py-16">
        <span className="inline-block bg-sage text-ink px-3 py-1 text-[10px] font-bold uppercase tracking-widest mb-5">
          Metod & granskning
        </span>
        <h1 className="font-serif text-4xl md:text-5xl tracking-tight mb-6 text-ink">
          Så granskar vi kliniker
        </h1>

        <div className="space-y-6 text-base md:text-lg text-[#55635A] leading-relaxed">
          <p className="text-ink">
            Nakima är en oberoende guide. Så här kommer en klinik med i
            katalogen och så här visar vi informationen:
          </p>

          <ul className="space-y-4 list-disc pl-6">
            <li>
              <strong className="text-ink">Legitimation:</strong> Naprapat,
              kiropraktor och fysioterapeut är skyddade yrkestitlar som kräver
              legitimation från Socialstyrelsen. Du kan alltid själv kontrollera
              en behandlares legitimation i Socialstyrelsens register (HOSP).
              Massörer har ingen statlig legitimation i Sverige – för dem visar
              vi den utbildning eller certifiering som kliniken själv anger.
            </li>
            <li>
              <strong className="text-ink">Kontaktuppgifter:</strong> Adress,
              telefon och bokningslänk hämtas från klinikernas egna webbplatser,
              offentliga register och uppgifter från klinikerna själva, och
              uppdateras löpande.
            </li>
            <li>
              <strong className="text-ink">Betyg:</strong> Omdömen och betyg
              bygger på uppgifter som kliniken själv publicerat eller godkänt.
              Vi visar alltid antalet omdömen. Under 10 omdömen visar vi ingen
              stor siffra.
            </li>
            <li>
              <strong className="text-ink">Pris:</strong> Prisuppgifter och
              prisnivå bygger på klinikernas egna prislistor och uppgifter från
              kliniken. Kontakta alltid kliniken för aktuellt pris.
            </li>
            <li>
              <strong className="text-ink">Placering:</strong> Annonserade
              placeringar är tydligt märkta.
            </li>
            <li>
              <strong className="text-ink">Fel i en uppgift?</strong>{" "}
              <Link
                to="/kontakt"
                className="underline text-ink hover:opacity-80"
              >
                Kontakta oss
              </Link>{" "}
              så rättar vi.
            </li>
          </ul>

          <p className="pt-4 border-t border-ink/12 text-sm text-[#55635A]">
            Nakima drivs av Billingskog.
          </p>
        </div>
      </article>

      {/* Footer */}
      <footer className="bg-ink text-paper/80 px-4 md:px-6 py-14 mt-12">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between gap-8 text-sm">
          <div>
            <div className="font-serif text-2xl text-paper mb-2">
              Nakima<span className="text-orange">.</span>
            </div>
            <p className="text-paper/70 max-w-xs">
              Sveriges redaktionella guide till manuell medicin.
            </p>
          </div>
          <div className="flex flex-wrap gap-8">
            <Link to="/ai-info" className="hover:text-paper">
              Fakta om Nakima
            </Link>
            <Link to="/kontakt" className="hover:text-paper">
              Kontakta oss
            </Link>
            <Link to="/integritetspolicy" className="hover:text-paper">
              Integritetspolicy
            </Link>
            <Link to="/ansvarsfriskrivning" className="hover:text-paper">
              Ansvarsfriskrivning
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
