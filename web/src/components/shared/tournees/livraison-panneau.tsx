import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { LoadFailure } from "@/components/shared/load-failure";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { commandePath, revendeurPath, tourneePath } from "@/config/paths";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { annulerLivraison, chargerLivraison } from "@/lib/tournees";
import { formatDate, formatDateHeure, formatJour, formatQuantite } from "@/utils/format";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { StatutLivraisonBadge } from "./badges";
import { PlanifierDialog } from "./planifier-dialog";
import { ValidationDialog } from "./validation-dialog";

// Aucune livraison choisie : rien à lire.
const chargerChoisie = (id: string) => (id ? chargerLivraison(id) : Promise.resolve(null));

interface LivraisonPanneauProps {
  livraisonId: string | null;
  onClose: () => void;
  /** Après une validation, une replanification ou une annulation. */
  onChanged: () => void;
}

/** Une livraison : ce qui est commandé, ce qui a été remis, la preuve, et quoi faire. */
export function LivraisonPanneau({ livraisonId, onClose, onChanged }: LivraisonPanneauProps) {
  return (
    <Sheet open={livraisonId !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto">
        {livraisonId && <Contenu livraisonId={livraisonId} onChanged={onChanged} />}
      </SheetContent>
    </Sheet>
  );
}

function Contenu({ livraisonId, onChanged }: { livraisonId: string; onChanged: () => void }) {
  const t = useTranslations("tournees.panneau");
  const { data, failed, loading, reload } = useRemoteData(chargerChoisie, livraisonId);
  const [action, setAction] = useState<"valider" | "planifier" | "reprendre" | "annuler" | null>(null);

  if (loading) return <Skeleton className="h-96 rounded-xl bg-gray-200 dark:bg-gray-800" />;
  if (failed) return <LoadFailure onRetry={reload} />;
  if (!data) return <p className="text-sm text-gray-500 dark:text-gray-400">{t("introuvable")}</p>;

  const { livraison: l, lignes, livrees, historique, preuve } = data;
  const ouverte = l.statut === "planifiee" || l.statut === "en_cours";
  const derniere = historique[historique.length - 1]?.id === l.id;
  const resteAuTotal = lignes.reduce((somme, ligne) => somme + ligne.reste_a_livrer, 0);
  const aReprendre = (l.statut === "echouee" || l.statut === "partielle") && derniere && resteAuTotal > 0;
  const apres = () => {
    reload();
    onChanged();
  };

  return (
    <div className="grid gap-6">
      <SheetHeader className="p-0">
        <SheetTitle className="flex flex-wrap items-center gap-2">
          {t("titre", { numero: l.commande_numero })}
          <StatutLivraisonBadge statut={l.statut} />
        </SheetTitle>
        <SheetDescription>
          <Link to={revendeurPath(l.revendeur_id)} className="hover:text-brand-500">
            {l.revendeur_nom}
          </Link>
          {l.zone_nom && ` · ${l.zone_nom}`}
        </SheetDescription>
      </SheetHeader>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <Info label={t("livreur")}>{l.livreur_nom ?? t("entrepot")}</Info>
        <Info label={t("prevue")}>{l.date_prevue ? formatJour(l.date_prevue) : "—"}</Info>
        <Info label={t("tournee")}>
          {l.tournee_id ? (
            <Link to={tourneePath(l.tournee_id)} className="text-brand-500 hover:text-brand-600">
              {l.tournee_nom ?? (l.tournee_jour ? formatJour(l.tournee_jour) : t("voir"))}
            </Link>
          ) : (
            t("horsTournee")
          )}
        </Info>
        <Info label={t("chargee")}>{l.chargee_le ? formatDateHeure(l.chargee_le) : t("pasChargee")}</Info>
        <Info label={t("commande")}>
          <Link to={commandePath(l.commande_id)} className="text-brand-500 hover:text-brand-600">
            {l.commande_numero}
          </Link>
        </Info>
      </dl>

      <section>
        <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">{t("produits")}</h3>
        <ul className="mt-1 divide-y divide-gray-100 text-sm dark:divide-gray-800">
          {lignes.map((ligne) => {
            const remis = livrees.filter((x) => x.commande_ligne_id === ligne.id).reduce((s, x) => s + x.quantite, 0);
            return (
              <li key={ligne.id} className="flex items-baseline justify-between gap-3 py-2">
                <span className="text-gray-700 dark:text-gray-300">{ligne.produit_nom}</span>
                <span className="text-end text-xs whitespace-nowrap text-gray-500 tabular-nums dark:text-gray-400">
                  {ouverte
                    ? t("resteSur", {
                        reste: formatQuantite(ligne.reste_a_livrer, ligne.unite),
                        commande: formatQuantite(ligne.quantite_commandee, ligne.unite),
                      })
                    : t("remisSur", {
                        remis: formatQuantite(remis, ligne.unite),
                        commande: formatQuantite(ligne.quantite_commandee, ligne.unite),
                      })}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {(l.statut === "livree" || l.statut === "partielle") && (
        <section className="grid gap-2">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">{t("preuve")}</h3>
          <p className="text-sm text-gray-700 dark:text-gray-300">
            {t("remiseLe", {
              date: l.livree_le ? formatDateHeure(l.livree_le) : "—",
              nom: l.nom_receptionnaire ?? t("inconnu"),
            })}
          </p>
          {preuve ? (
            <a href={preuve} target="_blank" rel="noreferrer">
              <img src={preuve} alt={t("preuveAlt")} className="max-h-72 w-full rounded-lg border border-gray-200 object-contain dark:border-gray-800" />
            </a>
          ) : (
            <p className="text-sm text-gray-500 dark:text-gray-400">{t("preuveIndisponible")}</p>
          )}
          {l.latitude !== null && l.longitude !== null && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {t("position", { latitude: l.latitude.toFixed(5), longitude: l.longitude.toFixed(5) })}
            </p>
          )}
        </section>
      )}

      {l.statut === "echouee" && (
        <section>
          <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">{t("echec")}</h3>
          <p className="mt-1 text-sm text-gray-700 dark:text-gray-300">{l.motif_echec}</p>
          {l.notes && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{l.notes}</p>}
        </section>
      )}

      {historique.length > 1 && (
        <section>
          <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">{t("historique")}</h3>
          <ul className="mt-1 grid gap-1 text-sm">
            {historique.map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-3">
                <span className={h.id === l.id ? "font-medium text-gray-800 dark:text-white/90" : "text-gray-600 dark:text-gray-400"}>
                  {h.livree_le ? formatDate(h.livree_le) : h.date_prevue ? formatDate(h.date_prevue) : "—"}
                  {h.livreur_nom && ` · ${h.livreur_nom}`}
                </span>
                <StatutLivraisonBadge statut={h.statut} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {(ouverte || aReprendre) && (
        <div className="flex flex-wrap gap-2 border-t border-gray-200 pt-4 dark:border-gray-800">
          {ouverte && (
            <Button type="button" size="sm" onClick={() => setAction("valider")}>
              {t("actions.valider")}
            </Button>
          )}
          {l.statut === "planifiee" && (
            <Button type="button" size="sm" variant="outline" onClick={() => setAction("planifier")}>
              {t("actions.deplacer")}
            </Button>
          )}
          {aReprendre && (
            <Button type="button" size="sm" onClick={() => setAction("reprendre")}>
              {t(l.statut === "echouee" ? "actions.replanifier" : "actions.livrerReste")}
            </Button>
          )}
          {ouverte && (
            <Button type="button" size="sm" variant="outline" onClick={() => setAction("annuler")}>
              {t("actions.annuler")}
            </Button>
          )}
        </div>
      )}

      <ValidationDialog
        open={action === "valider"}
        onOpenChange={(open) => !open && setAction(null)}
        livraison={l}
        lignes={lignes}
        onDone={apres}
      />
      <PlanifierDialog
        open={action === "planifier" || action === "reprendre"}
        onOpenChange={(open) => !open && setAction(null)}
        commande={{ id: l.commande_id, numero: l.commande_numero, revendeur_nom: l.revendeur_nom }}
        remplaceId={action === "reprendre" ? l.id : null}
        initial={
          action === "planifier"
            ? { date: l.date_prevue, livreurId: l.livreur_id, tourneeId: l.tournee_id }
            : undefined
        }
        onDone={apres}
      />
      <ConfirmDialog
        open={action === "annuler"}
        onOpenChange={(open) => !open && setAction(null)}
        title={t("annuler.titre", { numero: l.commande_numero })}
        description={t("annuler.description")}
        confirmLabel={t("annuler.confirmer")}
        destructive
        onConfirm={async () => {
          const echec = await annulerLivraison(l.id);
          if (echec) return echec.message;
          apres();
          return null;
        }}
      />
    </div>
  );
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-gray-500 dark:text-gray-400">{label}</dt>
      <dd className="mt-0.5 text-gray-800 dark:text-white/90">{children}</dd>
    </div>
  );
}
