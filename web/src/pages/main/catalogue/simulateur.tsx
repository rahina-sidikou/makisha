import { OptionSelect } from "@/components/shared/option-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon } from "@/icons";
import { simulerTarif, type Produit, type Tarif } from "@/lib/catalogue";
import type { Zone } from "@/lib/comptes";
import { NIVEAUX, type NiveauRevendeur } from "@/lib/revendeurs";
import { formatMontant, formatNombre, uniteAccordee } from "@/utils/format";
import { useState, type FormEvent } from "react";
import { AUCUN, lireNombre } from "./schema";

/**
 * « Quel prix l'application fera-t-elle ? » : le même calcul que pour une
 * commande (palier puis promotion), pour un niveau, une région et une quantité.
 */
export function Simulateur({ produit, zones }: { produit: Produit; zones: Zone[] }) {
  const t = useTranslations("catalogue.simulateur");
  const tNiveaux = useTranslations("revendeurs.form.niveaux");
  const [niveau, setNiveau] = useState<NiveauRevendeur>("nouveau");
  const [region, setRegion] = useState(AUCUN);
  const [quantite, setQuantite] = useState("1");
  const [tarif, setTarif] = useState<Tarif | null>(null);
  const [erreur, setErreur] = useState(false);

  const calculer = async (event: FormEvent) => {
    event.preventDefault();
    const q = lireNombre(quantite);
    if (!(q > 0)) {
      setErreur(true);
      return;
    }
    setErreur(false);
    try {
      setTarif(await simulerTarif(produit.id, niveau, region === AUCUN ? null : region, q));
    } catch {
      setErreur(true);
    }
  };

  return (
    <Card>
      <div>
        <CardTitle className="mb-0">{t("title")}</CardTitle>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t("description")}</p>
      </div>
      <form className="grid gap-4" onSubmit={(event) => void calculer(event)}>
        <div className="grid gap-4 sm:grid-cols-3 xl:grid-cols-1 2xl:grid-cols-3">
          <Field>
            <FieldLabel className="mb-1.5 block">{t("niveau")}</FieldLabel>
            <OptionSelect
              value={niveau}
              onChange={(value) => setNiveau(value as NiveauRevendeur)}
              options={NIVEAUX.map((value) => ({ value, label: tNiveaux(value) }))}
            />
          </Field>
          <Field>
            <FieldLabel className="mb-1.5 block">{t("region")}</FieldLabel>
            <OptionSelect
              value={region}
              onChange={setRegion}
              options={[
                { value: AUCUN, label: t("toutesRegions") },
                ...zones.filter((z) => z.niveau === "region").map((z) => ({ value: z.id, label: z.nom })),
              ]}
            />
          </Field>
          <Field>
            <FieldLabel className="mb-1.5 block">{t("quantite", { unite: produit.unite })}</FieldLabel>
            <Input value={quantite} onChange={(event) => setQuantite(event.target.value)} inputMode="decimal" />
          </Field>
        </div>
        <Button type="submit" variant="outline" className="justify-self-start">
          {t("calculer")}
        </Button>
      </form>

      {erreur && (
        <Alert variant="destructive">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">{t("erreur")}</AlertDescription>
        </Alert>
      )}

      {tarif && !erreur && (
        <dl className="grid gap-2 rounded-xl bg-gray-50 p-4 text-sm dark:bg-white/[0.03]">
          <div className="flex justify-between gap-3">
            <dt className="text-gray-500 dark:text-gray-400">{t("prixUnitaire")}</dt>
            <dd className="font-medium text-gray-800 tabular-nums dark:text-white/90">
              {formatMontant(tarif.prix_unitaire)}
              {tarif.palier_id && <span className="ms-1 text-xs text-gray-500">{t("parPalier")}</span>}
            </dd>
          </div>
          {tarif.promotion_nom && (
            <div className="flex justify-between gap-3">
              <dt className="text-gray-500 dark:text-gray-400">{t("promotion")}</dt>
              <dd className="text-end font-medium text-gray-800 dark:text-white/90">{tarif.promotion_nom}</dd>
            </div>
          )}
          {tarif.remise > 0 && (
            <div className="flex justify-between gap-3">
              <dt className="text-gray-500 dark:text-gray-400">{t("remise")}</dt>
              <dd className="font-medium text-green-600 tabular-nums dark:text-green-500">−{formatMontant(tarif.remise)}</dd>
            </div>
          )}
          {tarif.quantite_gratuite > 0 && (
            <div className="flex justify-between gap-3">
              <dt className="text-gray-500 dark:text-gray-400">{t("offerts")}</dt>
              <dd className="font-medium text-green-600 tabular-nums dark:text-green-500">
                {t("offertsValeur", {
                  quantite: formatNombre(tarif.quantite_gratuite),
                  unite: uniteAccordee(produit.unite, tarif.quantite_gratuite),
                })}
              </dd>
            </div>
          )}
          <div className="flex justify-between gap-3 border-t border-gray-200 pt-2 dark:border-gray-800">
            <dt className="font-medium text-gray-800 dark:text-white/90">{t("total")}</dt>
            <dd className="text-base font-semibold text-gray-800 tabular-nums dark:text-white/90">
              {formatMontant(tarif.montant)}
            </dd>
          </div>
        </dl>
      )}
    </Card>
  );
}
