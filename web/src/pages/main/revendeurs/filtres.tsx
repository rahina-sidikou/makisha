import { OptionSelect } from "@/components/shared/option-select";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useTranslations } from "@/i18n";
import { FilterIcon } from "@/icons";
import type { Zone } from "@/lib/comptes";
import { NIVEAUX, STATUTS, TYPES_PDV, type CommercialChoix } from "@/lib/revendeurs";
import { FILTRES_SECONDAIRES, FILTRES_VIDES, SANS_COMMANDE_JOURS, TOUS, type Filtres } from "./data";

interface FiltresRevendeursProps {
  zones: Zone[];
  commerciaux: CommercialChoix[];
  filtres: Filtres;
  onChange: (filtres: Filtres) => void;
}

/** La région en vue directe ; les autres filtres derrière un seul bouton. */
export function FiltresRevendeurs({ zones, commerciaux, filtres, onChange }: FiltresRevendeursProps) {
  const t = useTranslations("revendeurs.filtres");
  const tForm = useTranslations("revendeurs.form");

  const changer = (cle: keyof Filtres) => (valeur: string) =>
    onChange({
      ...filtres,
      [cle]: valeur,
      // Une autre région : le département choisi n'en fait plus partie.
      ...(cle === "region" ? { departement: TOUS } : {}),
    });

  const actifs = FILTRES_SECONDAIRES.filter((cle) => filtres[cle] !== TOUS).length;
  const liste = (valeurs: readonly string[], cleTexte: string, tous: string) => [
    { value: TOUS, label: t(tous) },
    ...valeurs.map((value) => ({ value, label: tForm(`${cleTexte}.${value}`) })),
  ];

  return (
    <>
      <OptionSelect
        value={filtres.region}
        onChange={changer("region")}
        aria-label={t("region")}
        className="w-full sm:w-52"
        options={[
          { value: TOUS, label: t("toutesRegions") },
          ...zones.filter((z) => z.niveau === "region").map((z) => ({ value: z.id, label: z.nom })),
        ]}
      />

      <Popover>
        <PopoverTrigger render={<Button type="button" variant="outline" />}>
          <FilterIcon />
          {t("plus")}
          {actifs > 0 && (
            <span className="flex size-5 items-center justify-center rounded-full bg-brand-500 text-[11px] font-semibold text-white">
              {actifs}
            </span>
          )}
        </PopoverTrigger>
        <PopoverContent align="start" className="grid w-80 gap-4 p-4">
          <OptionSelect
            value={filtres.departement}
            onChange={changer("departement")}
            aria-label={t("departement")}
            options={[
              { value: TOUS, label: t("tousDepartements") },
              ...zones
                .filter(
                  (z) => z.niveau === "departement" && (filtres.region === TOUS || z.regionId === filtres.region),
                )
                .map((z) => ({ value: z.id, label: z.nom })),
            ]}
          />
          <OptionSelect
            value={filtres.commercial}
            onChange={changer("commercial")}
            aria-label={t("commercial")}
            options={[
              { value: TOUS, label: t("tousCommerciaux") },
              ...commerciaux.map((c) => ({ value: c.id, label: c.nom_complet })),
            ]}
          />
          <OptionSelect
            value={filtres.type}
            onChange={changer("type")}
            aria-label={t("type")}
            options={liste(TYPES_PDV, "types", "tousTypes")}
          />
          <OptionSelect
            value={filtres.niveau}
            onChange={changer("niveau")}
            aria-label={t("niveau")}
            options={liste(NIVEAUX, "niveaux", "tousNiveaux")}
          />
          <OptionSelect
            value={filtres.statut}
            onChange={changer("statut")}
            aria-label={t("statut")}
            options={liste(STATUTS, "statuts", "tousStatuts")}
          />
          <OptionSelect
            value={filtres.sansCommande}
            onChange={changer("sansCommande")}
            aria-label={t("sansCommande")}
            options={[
              { value: TOUS, label: t("sansCommandeTous") },
              ...SANS_COMMANDE_JOURS.map((jours) => ({ value: jours, label: t("sansCommandeDepuis", { jours }) })),
            ]}
          />
          {actifs > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onChange({ ...FILTRES_VIDES, region: filtres.region })}
            >
              {t("effacer")}
            </Button>
          )}
        </PopoverContent>
      </Popover>
    </>
  );
}
