import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { commercialPath, paths, revendeurPath } from "@/config/paths";
import { useTranslations } from "@/i18n";
import type { LigneStock, ProduitStock, StockRevendeur } from "@/lib/stock";
import { cn } from "@/utils";
import { formatDate, formatQuantite } from "@/utils/format";
import type { ReactNode } from "react";
import { Link } from "react-router";

interface ProduitPanneauProps {
  produit: ProduitStock | null;
  onClose: () => void;
  lignes: LigneStock[];
  revendeurs: StockRevendeur[];
}

/** « Où est ce produit ? » : chaque entrepôt, chaque commercial, chaque revendeur. */
export function ProduitPanneau({ produit, onClose, lignes, revendeurs }: ProduitPanneauProps) {
  return (
    <Sheet open={produit !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto">
        {produit && (
          <Contenu
            produit={produit}
            lignes={lignes.filter((l) => l.produit_id === produit.id)}
            revendeurs={revendeurs.filter((r) => r.produit_id === produit.id)}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Regroupe les lignes (une par lot) par endroit. */
function parEndroit(lignes: LigneStock[]) {
  const endroits = new Map<string, { id: string; nom: string; lignes: LigneStock[] }>();
  for (const ligne of lignes) {
    const endroit = endroits.get(ligne.emplacement_id) ?? { id: ligne.emplacement_id, nom: ligne.emplacement_nom, lignes: [] };
    endroit.lignes.push(ligne);
    endroits.set(ligne.emplacement_id, endroit);
  }
  return [...endroits.values()];
}

function Contenu({ produit, lignes, revendeurs }: { produit: ProduitStock; lignes: LigneStock[]; revendeurs: StockRevendeur[] }) {
  const t = useTranslations("stock.etat.panneau");
  const entrepots = parEndroit(lignes.filter((l) => l.type_emplacement === "entrepot"));
  const commerciaux = parEndroit(lignes.filter((l) => l.type_emplacement === "agent"));
  const total = (liste: LigneStock[]) => liste.reduce((somme, l) => somme + l.quantite, 0);

  return (
    <div className="grid gap-6">
      <SheetHeader className="p-0">
        <SheetTitle>{produit.nom}</SheetTitle>
        <SheetDescription>{t("description", { code: produit.code })}</SheetDescription>
      </SheetHeader>

      <Section titre={t("entrepots")} vide={t("aucunEntrepot")}>
        {entrepots.map((e) => (
          <li key={e.id} className="py-2.5">
            <Quantite nom={e.nom} quantite={total(e.lignes)} unite={produit.unite} />
            {produit.suivi_par_lot && (
              <ul className="mt-1 grid gap-0.5 text-xs text-gray-500 dark:text-gray-400">
                {e.lignes.map((l) => (
                  <li key={l.lot_id ?? "sans-lot"} className="flex justify-between gap-3">
                    <span>
                      {l.numero_lot
                        ? t("lot", { numero: l.numero_lot, date: l.date_peremption ? formatDate(l.date_peremption) : "—" })
                        : t("sansLot")}
                    </span>
                    <span className="tabular-nums">{formatQuantite(l.quantite, produit.unite)}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </Section>

{commerciaux.length > 0 && (
      <Section titre={t("commerciaux")} vide={t("aucunCommercial")}>
        {commerciaux.map((c) => (
          <li key={c.id} className="py-2.5">
            <Quantite nom={c.nom} lien={commercialPath(c.id)} quantite={total(c.lignes)} unite={produit.unite} />
          </li>
        ))}
      </Section>
      )}

      <Section titre={t("revendeurs")} vide={t("aucunRevendeur")} aide={t("revendeursAide")}>
        {revendeurs.map((r) => (
          <li key={r.revendeur_id} className="py-2.5">
            <Quantite nom={r.revendeur_nom} lien={revendeurPath(r.revendeur_id)} quantite={r.quantite_estimee} unite={produit.unite} />
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {r.dernier_releve_le ? t("releve", { date: formatDate(r.dernier_releve_le) }) : t("sansReleve")}
            </p>
          </li>
        ))}
      </Section>

      <Link
        to={`${paths.stockMouvements}?produit=${produit.id}`}
        className="text-sm font-medium text-brand-500 hover:text-brand-600 dark:text-brand-400"
      >
        {t("mouvements")}
      </Link>
    </div>
  );
}

function Section({ titre, vide, aide, children }: { titre: string; vide: string; aide?: string; children: ReactNode[] }) {
  return (
    <section>
      <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">{titre}</h3>
      {aide && <p className="text-xs text-gray-500 dark:text-gray-400">{aide}</p>}
      {children.length === 0 ? (
        <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">{vide}</p>
      ) : (
        <ul className="mt-1 divide-y divide-gray-100 dark:divide-gray-800">{children}</ul>
      )}
    </section>
  );
}

function Quantite({ nom, lien, quantite, unite }: { nom: string; lien?: string; quantite: number; unite: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      {lien ? (
        <Link to={lien} className="text-gray-700 hover:text-brand-500 dark:text-gray-300 dark:hover:text-brand-400">
          {nom}
        </Link>
      ) : (
        <span className="text-gray-700 dark:text-gray-300">{nom}</span>
      )}
      <span
        className={cn(
          "font-medium whitespace-nowrap tabular-nums",
          quantite < 0 ? "text-red-600 dark:text-red-400" : "text-gray-800 dark:text-white/90",
        )}
      >
        {formatQuantite(quantite, unite)}
      </span>
    </div>
  );
}
