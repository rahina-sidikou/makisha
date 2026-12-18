import { LoadFailure } from "@/components/shared/load-failure";
import { OptionSelect } from "@/components/shared/option-select";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { tableClasses } from "@/components/shared/table-classes";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { paths } from "@/config/paths";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { ArrowLeftIcon, CheckCircleIcon, OctagonAlertIcon, PlusIcon, TrashBinIcon } from "@/icons";
import { chargerEmplacements, chargerInventaire, enregistrerInventaire } from "@/lib/stock";
import { cn } from "@/utils";
import { formatDate, formatQuantite } from "@/utils/format";
import { useState } from "react";
import { Link } from "react-router";

const SANS_LOT = "sans-lot";
const cleDe = (produitId: string, lotId: string | null) => `${produitId}|${lotId ?? ""}`;
const lireQuantite = (valeur: string) => {
  const nombre = Number(valeur.replace(",", "."));
  return valeur.trim() === "" || !Number.isFinite(nombre) || nombre < 0 ? null : nombre;
};

export default function InventairePage() {
  const t = useTranslations("stock.inventaire");
  const tCommon = useTranslations("common");
  const endroits = useRemoteData(chargerEmplacements, null);
  const [emplacementId, setEmplacementId] = useState("");
  const [version, setVersion] = useState(0);
  const [succes, setSucces] = useState<number | null>(null);

  const emplacement = endroits.data?.find((e) => e.id === emplacementId) ?? null;

  return (
    <>
      <PageMeta title={t("title")} description={t("description")} />
      <PageBreadcrumb pageTitle={t("title")} />
      <Link
        to={paths.stockMouvements}
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-brand-500 dark:text-gray-400"
      >
        <ArrowLeftIcon data-flip-rtl className="size-4" />
        {t("retour")}
      </Link>

      {endroits.failed ? (
        <LoadFailure onRetry={endroits.reload} />
      ) : (
        <div className="grid grid-cols-1 gap-6">
          <Card>
            <CardTitle className="mb-0">{t("ou")}</CardTitle>
            <p className="text-sm text-gray-500 dark:text-gray-400">{t("ouAide")}</p>
            <OptionSelect
              value={emplacementId || null}
              onChange={(value) => {
                setEmplacementId(value);
                setSucces(null);
              }}
              placeholder={t("choisir")}
              aria-label={t("ou")}
              className="w-full sm:max-w-md"
              disabled={endroits.loading}
              options={(endroits.data ?? [])
                .filter((e) => e.type === "agent" || e.actif)
                .map((e) => ({ value: e.id, label: e.type === "agent" ? t("commercial", { nom: e.nom }) : e.nom }))}
            />
          </Card>

          {succes !== null && (
            <Alert variant="success">
              <CheckCircleIcon />
              <AlertDescription className="text-gray-700 dark:text-gray-300">
                {t("succes", { nombre: succes })}{" "}
                <Link to={`${paths.stockMouvements}?ou=${emplacementId}`} className="font-medium text-brand-500 hover:text-brand-600">
                  {t("voirMouvements")}
                </Link>
              </AlertDescription>
            </Alert>
          )}

          {emplacement && (
            <Comptage
              key={`${emplacement.id}-${version}`}
              emplacementId={emplacement.id}
              onDone={(nombre) => {
                setSucces(nombre);
                setVersion((v) => v + 1);
              }}
            />
          )}
          {!emplacement && !endroits.loading && (
            <p className="text-center text-sm text-gray-500 dark:text-gray-400">{t("commencer")}</p>
          )}
          {endroits.loading && <span className="sr-only">{tCommon("loading")}</span>}
        </div>
      )}
    </>
  );
}

interface Ajout {
  cle: string;
  produitId: string;
  lotId: string;
}

function Comptage({ emplacementId, onDone }: { emplacementId: string; onDone: (nombre: number) => void }) {
  const t = useTranslations("stock.inventaire");
  const tStock = useTranslations("stock");
  const { data, failed, loading, reload } = useRemoteData(chargerInventaire, emplacementId);
  const [comptes, setComptes] = useState<Record<string, string>>({});
  const [ajouts, setAjouts] = useState<Ajout[]>([]);
  const [motif, setMotif] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  if (loading) return <Skeleton className="h-72 rounded-xl bg-gray-200 dark:bg-gray-800" />;
  if (failed || !data) return <LoadFailure onRetry={reload} />;

  const produits = new Map(data.produits.map((p) => [p.id, p]));
  const enStock = new Map(data.lignes.map((l) => [cleDe(l.produit_id, l.lot_id), l]));

  // Ce que l'application connaît, puis les produits trouvés en plus.
  const lignes = [
    ...data.lignes.map((l) => ({
      cle: cleDe(l.produit_id, l.lot_id),
      produitId: l.produit_id,
      lotId: l.lot_id,
      libelleLot: l.numero_lot
        ? t("lot", { numero: l.numero_lot, date: l.date_peremption ? formatDate(l.date_peremption) : "—" })
        : null,
      theorique: l.quantite,
      ajout: null as Ajout | null,
    })),
    ...ajouts.map((a) => {
      const lotId = a.lotId === SANS_LOT || a.lotId === "" ? null : a.lotId;
      return {
        cle: cleDe(a.produitId, lotId),
        produitId: a.produitId,
        lotId,
        libelleLot: null,
        theorique: enStock.get(cleDe(a.produitId, lotId))?.quantite ?? 0,
        ajout: a,
      };
    }),
  ];
  const doublon = (index: number) =>
    lignes[index].ajout !== null && lignes.findIndex((l) => l.cle === lignes[index].cle) !== index;

  const comptees = lignes.flatMap((l, index) => {
    const quantite = lireQuantite(comptes[l.ajout?.cle ?? l.cle] ?? "");
    return quantite === null || l.produitId === "" || doublon(index) ? [] : [{ ...l, quantite, ecart: quantite - l.theorique }];
  });
  const ecarts = comptees.filter((l) => l.ecart !== 0);

  const enregistrer = async () => {
    setEnCours(true);
    setErreur(null);
    const resultat = await enregistrerInventaire(
      emplacementId,
      comptees.map((l) => ({ produitId: l.produitId, lotId: l.lotId, quantite: l.quantite })),
      motif.trim(),
    );
    setEnCours(false);
    if (resultat.echec) {
      setErreur(resultat.echec.cle === "regle" ? resultat.echec.message : tStock(`echecs.${resultat.echec.cle}`));
      return;
    }
    onDone(resultat.nombre);
  };

  const modifierAjout = (cle: string, changement: Partial<Ajout>) =>
    setAjouts((actuels) => actuels.map((a) => (a.cle === cle ? { ...a, ...changement } : a)));

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <Card className="gap-0 p-0 sm:p-0">
        <div className="border-b border-gray-200 p-5 dark:border-gray-800">
          <CardTitle className="mb-0">{t("comptage")}</CardTitle>
          <p className="text-sm text-gray-500 dark:text-gray-400">{t("comptageAide")}</p>
        </div>
        <div className="relative max-w-full overflow-x-auto">
          <Table>
            <TableHeader className={tableClasses.head}>
              <TableRow>
                <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.produit")}</TableCell>
                <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("colonnes.theorique")}</TableCell>
                <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.compte")}</TableCell>
                <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("colonnes.ecart")}</TableCell>
              </TableRow>
            </TableHeader>
            <TableBody className={tableClasses.body}>
              {lignes.map((l, index) => {
                const produit = produits.get(l.produitId);
                const saisie = comptes[l.ajout?.cle ?? l.cle] ?? "";
                const quantite = lireQuantite(saisie);
                const ecart = quantite === null ? null : quantite - l.theorique;
                const unite = produit?.unite ?? "";
                return (
                  <TableRow key={l.ajout?.cle ?? l.cle}>
                    <TableCell className={tableClasses.cell}>
                      {l.ajout ? (
                        <div className="grid min-w-56 gap-2">
                          <OptionSelect
                            value={l.ajout.produitId || null}
                            onChange={(value) => modifierAjout(l.ajout?.cle ?? "", { produitId: value, lotId: SANS_LOT })}
                            placeholder={t("choisirProduit")}
                            aria-label={t("colonnes.produit")}
                            options={data.produits.map((p) => ({ value: p.id, label: p.nom }))}
                          />
                          {produit?.suivi_par_lot && (
                            <OptionSelect
                              value={l.ajout.lotId || SANS_LOT}
                              onChange={(value) => modifierAjout(l.ajout?.cle ?? "", { lotId: value })}
                              aria-label={t("lotLabel")}
                              options={[
                                { value: SANS_LOT, label: t("sansLot") },
                                ...data.lots.filter((lot) => lot.produit_id === l.produitId).map((lot) => ({ value: lot.id, label: lot.numero_lot })),
                              ]}
                            />
                          )}
                          {doublon(index) && <p className="text-xs text-red-600 dark:text-red-400">{t("doublon")}</p>}
                        </div>
                      ) : (
                        <>
                          <p className="text-gray-800 dark:text-white/90">{produit?.nom}</p>
                          <p className={cn("text-xs", tableClasses.muted)}>
                            {produit?.code}
                            {l.libelleLot && ` · ${l.libelleLot}`}
                          </p>
                        </>
                      )}
                    </TableCell>
                    <TableCell className={cn(tableClasses.cell, "text-end whitespace-nowrap tabular-nums")}>
                      {l.produitId ? formatQuantite(l.theorique, unite) : "—"}
                    </TableCell>
                    <TableCell className={tableClasses.cell}>
                      <div className="flex items-center gap-2">
                        <Input
                          inputMode="decimal"
                          value={saisie}
                          onChange={(event) => setComptes({ ...comptes, [l.ajout?.cle ?? l.cle]: event.target.value })}
                          aria-label={t("compteDe", { produit: produit?.nom ?? "" })}
                          className="w-28"
                        />
                        {l.ajout && (
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            aria-label={t("retirer")}
                            onClick={() => setAjouts((actuels) => actuels.filter((a) => a.cle !== l.ajout?.cle))}
                          >
                            <TrashBinIcon />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                    <TableCell
                      className={cn(
                        tableClasses.cell,
                        "text-end font-medium whitespace-nowrap tabular-nums",
                        ecart !== null && ecart > 0 && "text-green-600 dark:text-green-400",
                        ecart !== null && ecart < 0 && "text-red-600 dark:text-red-400",
                      )}
                    >
                      {ecart === null ? "—" : `${ecart > 0 ? "+" : ecart < 0 ? "−" : ""}${formatQuantite(Math.abs(ecart), unite)}`}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <div className="border-t border-gray-200 p-5 dark:border-gray-800">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setAjouts([...ajouts, { cle: `ajout-${ajouts.length}-${lignes.length}`, produitId: "", lotId: SANS_LOT }])}
          >
            <PlusIcon />
            {t("ajouter")}
          </Button>
        </div>
      </Card>

      <Card className="self-start xl:sticky xl:top-24">
        <CardTitle className="mb-0">{t("recap.title")}</CardTitle>
        <p className="text-sm text-gray-700 dark:text-gray-300">
          {t("recap.comptes", { comptes: comptees.length, total: lignes.length })}
        </p>
        {ecarts.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">{t("recap.aucunEcart")}</p>
        ) : (
          <ul className="grid gap-1 text-sm">
            {ecarts.map((l) => {
              const produit = produits.get(l.produitId);
              return (
                <li key={l.cle} className="flex justify-between gap-3">
                  <span className="text-gray-700 dark:text-gray-300">{produit?.nom}</span>
                  <span className={cn("font-medium tabular-nums", l.ecart > 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400")}>
                    {l.ecart > 0 ? "+" : "−"}
                    {formatQuantite(Math.abs(l.ecart), produit?.unite ?? "")}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <Field>
          <FieldLabel className="mb-1.5 block">{t("recap.motif")}</FieldLabel>
          <Textarea value={motif} onChange={(event) => setMotif(event.target.value)} rows={2} placeholder={t("recap.motifExemple")} />
        </Field>
        {erreur && (
          <Alert variant="destructive">
            <OctagonAlertIcon />
            <AlertDescription className="text-gray-700 dark:text-gray-300">{erreur}</AlertDescription>
          </Alert>
        )}
        <Button type="button" onClick={() => void enregistrer()} disabled={enCours || ecarts.length === 0 || motif.trim() === ""}>
          {t("recap.enregistrer", { nombre: ecarts.length })}
        </Button>
        <p className="text-xs text-gray-500 dark:text-gray-400">{t("recap.aide")}</p>
      </Card>
    </div>
  );
}
