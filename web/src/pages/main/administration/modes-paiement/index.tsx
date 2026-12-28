import { LoadFailure } from "@/components/shared/load-failure";
import { OptionSelect } from "@/components/shared/option-select";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { tableClasses } from "@/components/shared/table-classes";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { ChevronDownIcon, ChevronUpIcon, OctagonAlertIcon, PencilIcon, PlusIcon } from "@/icons";
import {
  ajouterModePaiement,
  chargerModesPaiement,
  deplacerModePaiement,
  modifierModePaiement,
  TYPES_MODE,
  type Echec,
  type ModePaiement,
  type TypeMode,
} from "@/lib/administration";
import { cn } from "@/utils";
import { useState } from "react";

/** Modes de paiement (cahier, 4.14) : actifs ou non, référence obligatoire, ordre d'affichage. */
export default function ModesPaiementPage() {
  const t = useTranslations("administration.modes");
  const tTypes = useTranslations("administration.modes.types");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerModesPaiement, null);
  const [edition, setEdition] = useState<ModePaiement | "nouveau" | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const apres = (resultat: Echec | null) => {
    setErreur(resultat ? (resultat.cle === "regle" ? resultat.message : t("refuse")) : null);
    reload();
  };

  return (
    <>
      <PageMeta title={t("title")} description={tPages("modesPaiement")} />
      <PageBreadcrumb pageTitle={t("title")} />

      {loading ? (
        <div aria-busy="true">
          <Skeleton className="h-80 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed || !data ? (
        <LoadFailure onRetry={reload} />
      ) : (
        <Card className="gap-0 p-0 sm:p-0">
          <div className="flex flex-col gap-3 border-b border-gray-200 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-gray-800">
            <p className="text-sm text-gray-500 dark:text-gray-400">{t("aide")}</p>
            <Button type="button" onClick={() => setEdition("nouveau")}>
              <PlusIcon />
              {t("ajouter")}
            </Button>
          </div>
          {erreur && (
            <Alert variant="destructive" className="m-5 w-auto">
              <OctagonAlertIcon />
              <AlertDescription className="text-gray-700 dark:text-gray-300">{erreur}</AlertDescription>
            </Alert>
          )}
          <div className="relative max-w-full overflow-x-auto">
            <Table>
              <TableHeader className={tableClasses.head}>
                <TableRow>
                  {(["ordre", "mode", "type", "reference", "actif"] as const).map((c) => (
                    <TableCell key={c} isHeader className={tableClasses.headCell}>
                      {t(`colonnes.${c}`)}
                    </TableCell>
                  ))}
                  <TableCell isHeader className={tableClasses.headCell}>
                    <span className="sr-only">{t("colonnes.actions")}</span>
                  </TableCell>
                </TableRow>
              </TableHeader>
              <TableBody className={tableClasses.body}>
                {data.map((m, index) => (
                  <TableRow key={m.code} className={cn(!m.actif && "opacity-60")}>
                    <TableCell className={tableClasses.cell}>
                      <div className="inline-flex gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={index === 0}
                          aria-label={t("monter", { mode: m.libelle })}
                          onClick={() => void deplacerModePaiement(data, index, -1).then(apres)}
                        >
                          <ChevronUpIcon />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          disabled={index === data.length - 1}
                          aria-label={t("descendre", { mode: m.libelle })}
                          onClick={() => void deplacerModePaiement(data, index, 1).then(apres)}
                        >
                          <ChevronDownIcon />
                        </Button>
                      </div>
                    </TableCell>
                    <TableCell className={tableClasses.cell}>
                      <p className="font-medium text-gray-800 dark:text-white/90">{m.libelle}</p>
                      <p className={cn("text-xs", tableClasses.muted)}>{m.code}</p>
                    </TableCell>
                    <TableCell className={tableClasses.cell}>
                      <Badge size="sm" color="light">
                        {tTypes(m.type)}
                      </Badge>
                    </TableCell>
                    <TableCell className={tableClasses.cell}>
                      <Switch
                        checked={m.reference_obligatoire}
                        aria-label={t("referenceDe", { mode: m.libelle })}
                        onCheckedChange={(v) => void modifierModePaiement(m.code, { reference_obligatoire: v }).then(apres)}
                      />
                    </TableCell>
                    <TableCell className={tableClasses.cell}>
                      <Switch
                        checked={m.actif}
                        aria-label={t("actifDe", { mode: m.libelle })}
                        onCheckedChange={(v) => void modifierModePaiement(m.code, { actif: v }).then(apres)}
                      />
                    </TableCell>
                    <TableCell className={cn(tableClasses.cell, "text-end")}>
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={t("modifier", { mode: m.libelle })} onClick={() => setEdition(m)}>
                        <PencilIcon />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}

      <Dialog open={edition !== null} onOpenChange={(open) => !open && setEdition(null)}>
        <DialogContent className="sm:max-w-md">
          {edition !== null && data && (
            <Formulaire
              mode={edition === "nouveau" ? null : edition}
              ordreSuivant={(data.reduce((max, m) => Math.max(max, m.ordre), 0) || 0) + 10}
              onClose={() => setEdition(null)}
              onDone={reload}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Formulaire({
  mode,
  ordreSuivant,
  onClose,
  onDone,
}: {
  mode: ModePaiement | null;
  ordreSuivant: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("administration.modes");
  const tTypes = useTranslations("administration.modes.types");
  const tCommon = useTranslations("common");
  const [libelle, setLibelle] = useState(mode?.libelle ?? "");
  const [code, setCode] = useState(mode?.code ?? "");
  const [type, setType] = useState<TypeMode>(mode?.type ?? "mobile_money");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  // Code proposé à partir du nom : « Zamani Cash » → zamani_cash.
  const codePropose = libelle
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 30);

  const enregistrer = async () => {
    setEnCours(true);
    const resultat = mode
      ? await modifierModePaiement(mode.code, { libelle, type })
      : await ajouterModePaiement({ code: code || codePropose, libelle, type, reference_obligatoire: type !== "especes", ordre: ordreSuivant });
    setEnCours(false);
    if (resultat) {
      setErreur(resultat.cle === "regle" ? resultat.message : t("refuse"));
      return;
    }
    onDone();
    onClose();
  };

  return (
    <div className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{mode ? t("modifierTitre") : t("ajouter")}</DialogTitle>
        <DialogDescription>{t("formulaireAide")}</DialogDescription>
      </DialogHeader>
      <Field>
        <FieldLabel className="mb-1.5 block">{t("nom")}</FieldLabel>
        <Input value={libelle} onChange={(e) => setLibelle(e.target.value)} placeholder={t("nomExemple")} />
      </Field>
      {!mode && (
        <Field>
          <FieldLabel className="mb-1.5 block">{t("code")}</FieldLabel>
          <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder={codePropose || "zamani_cash"} />
          <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">{t("codeAide")}</p>
        </Field>
      )}
      <Field>
        <FieldLabel className="mb-1.5 block">{t("colonnes.type")}</FieldLabel>
        <OptionSelect value={type} onChange={(v) => setType(v as TypeMode)} options={TYPES_MODE.map((x) => ({ value: x, label: tTypes(x) }))} />
      </Field>
      {erreur && (
        <Alert variant="destructive">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">{erreur}</AlertDescription>
        </Alert>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={enCours}>
          {tCommon("cancel")}
        </Button>
        <Button type="button" onClick={() => void enregistrer()} disabled={enCours || libelle.trim() === ""}>
          {tCommon("saveChanges")}
        </Button>
      </DialogFooter>
    </div>
  );
}
