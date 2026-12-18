import { Badge } from "@/components/ui/badge";
import { useTranslations } from "@/i18n";
import type { Visite } from "@/lib/terrain";
import { formatMontant } from "@/utils/format";

type ResultatProps = Pick<
  Visite,
  | "depart_le"
  | "nb_commandes"
  | "montant_commandes"
  | "montant_encaisse"
  | "modes_encaissement"
  | "nb_livraisons"
  | "releve_stock"
  | "nouveau_revendeur"
  | "motif_sans_resultat"
>;

/** Ce qui s'est passé pendant une visite, ou pourquoi rien ne s'est passé. */
export function ResultatVisite({ visite }: { visite: ResultatProps }) {
  const t = useTranslations("terrain.resultat");
  const tMotifs = useTranslations("terrain.motifs");

  const elements = [
    visite.nb_commandes > 0 &&
      t("commande", {
        count: visite.nb_commandes,
        montant: formatMontant(visite.montant_commandes),
      }),
    visite.montant_encaisse > 0 &&
      t("encaissement", {
        montant: formatMontant(visite.montant_encaisse),
        modes: visite.modes_encaissement ?? "",
      }),
    visite.nb_livraisons > 0 && t("livraison", { count: visite.nb_livraisons }),
    visite.releve_stock && t("releve"),
    visite.nouveau_revendeur && t("nouveauRevendeur"),
  ].filter((element): element is string => Boolean(element));

  if (elements.length > 0) {
    return (
      <div className="flex flex-wrap gap-1.5">
        {elements.map((element) => (
          <Badge key={element} size="sm" color="primary">
            {element}
          </Badge>
        ))}
      </div>
    );
  }

  if (visite.motif_sans_resultat) {
    return (
      <Badge size="sm" color="warning">
        {t("sansResultat", { motif: tMotifs(visite.motif_sans_resultat) })}
      </Badge>
    );
  }

  return (
    <Badge size="sm" color="info">
      {visite.depart_le ? t("aucun") : t("enCours")}
    </Badge>
  );
}
