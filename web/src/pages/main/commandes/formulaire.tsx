import { LoadFailure } from "@/components/shared/load-failure";
import { OptionSelect } from "@/components/shared/option-select";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { commandePath, paths } from "@/config/paths";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { ArrowLeftIcon, OctagonAlertIcon, PlusIcon, TrashBinIcon } from "@/icons";
import {
  chargerFormulaireCommande,
  enregistrerCommande,
  estimerLigne,
  type Echec,
  type Estimation,
  type ProduitChoix,
  type RevendeurChoix,
  type TypeCommande,
} from "@/lib/commandes";
import type { CommercialChoix } from "@/lib/revendeurs";
import { formatMontant, formatNombre, uniteAccordee } from "@/utils/format";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ChoixRevendeur } from "./choix-revendeur";

const AUCUN = "aucun";

interface Ligne {
  cle: string;
  produitId: string;
  quantite: string;
  estimation: Estimation | null;
}

const lireQuantite = (texte: string) => Number(texte.replace(/[\s ]/g, "").replace(",", "."));

/** Saisir une commande au bureau (reçue par téléphone), ou la modifier. */
export default function CommandeFormulairePage() {
  const t = useTranslations("commandes.formulaire");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const { id = "" } = useParams();
  const { data, failed, loading, reload } = useRemoteData(chargerFormulaireCommande, id);
  const titre = id ? t("titreModifier", { numero: data?.fiche?.commande?.numero ?? "" }) : t("titreNouvelle");

  return (
    <>
      <PageMeta title={titre} description={tPages("commandes")} />
      <PageBreadcrumb pageTitle={titre} />
      <Link
        to={id ? commandePath(id) : paths.commandes}
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-brand-500 dark:text-gray-400 dark:hover:text-brand-400"
      >
        <ArrowLeftIcon data-flip-rtl className="size-4" />
        {id ? t("retourFiche") : t("retourListe")}
      </Link>
      {loading ? (
        <div aria-busy="true">
          <Skeleton className="h-96 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed || !data ? (
        <LoadFailure onRetry={reload} />
      ) : id && !data.fiche?.commande ? (
        <Card className="items-center py-12 text-center">
          <p className="text-base text-gray-700 dark:text-gray-300">{t("introuvable")}</p>
        </Card>
      ) : (
        <Formulaire
          key={id || "nouvelle"}
          revendeurs={data.revendeurs}
          produits={data.produits}
          commerciaux={data.commerciaux}
          fiche={data.fiche}
        />
      )}
    </>
  );
}

function Formulaire({
  revendeurs,
  produits,
  commerciaux,
  fiche,
}: {
  revendeurs: RevendeurChoix[];
  produits: ProduitChoix[];
  commerciaux: CommercialChoix[];
  fiche: Awaited<ReturnType<typeof chargerFormulaireCommande>>["fiche"];
}) {
  const t = useTranslations("commandes.formulaire");
  const tRoot = useTranslations("commandes");
  const tCommon = useTranslations("common");
  const navigate = useNavigate();
  const commande = fiche?.commande ?? null;

  const [revendeurId, setRevendeurId] = useState(commande?.revendeur_id ?? "");
  const [agentId, setAgentId] = useState(commande?.agent_id ?? AUCUN);
  const [type, setType] = useState<TypeCommande>(commande?.type ?? "prevente");
  const [devis, setDevis] = useState(commande?.statut === "devis");
  const [dateLivraison, setDateLivraison] = useState(commande?.date_livraison_souhaitee ?? "");
  const [notes, setNotes] = useState(commande?.notes ?? "");
  const [lignes, setLignes] = useState<Ligne[]>(() =>
    fiche && fiche.lignes.length > 0
      ? fiche.lignes.map((l) => ({
          cle: l.id,
          produitId: l.produit_id,
          quantite: String(l.quantite),
          estimation: {
            prix_unitaire: l.prix_unitaire,
            remise: l.remise,
            quantite_gratuite: l.quantite_gratuite,
            montant: l.montant_ligne,
            promotion_nom: l.promotion_nom,
          },
        }))
      : [{ cle: "premiere", produitId: AUCUN, quantite: "1", estimation: null }],
  );
  const [echec, setEchec] = useState<Echec | null>(null);
  const [enCours, setEnCours] = useState(false);

  // En modification, ce que doit le revendeur ne compte pas cette commande.
  const trouve = revendeurs.find((r) => r.id === revendeurId) ?? null;
  const dejaCompte = commande && commande.statut !== "devis" && commande.statut !== "annulee" ? commande.reste_du : 0;
  const revendeur =
    trouve && dejaCompte > 0
      ? {
          ...trouve,
          encours: trouve.encours - dejaCompte,
          en_retard: commande?.en_retard ? Math.max(trouve.en_retard - dejaCompte, 0) : trouve.en_retard,
          credit_disponible: Math.max(trouve.plafond_credit - (trouve.encours - dejaCompte), 0),
        }
      : trouve;
  const total = lignes.reduce((somme, l) => somme + (l.estimation?.montant ?? 0), 0);
  const valides = lignes.filter((l) => l.produitId !== AUCUN && lireQuantite(l.quantite) > 0);
  const depassement = revendeur !== null && !devis && revendeur.encours + total > revendeur.plafond_credit;

  // Le prix d'une ligne, tel que la base le calculera.
  const estimer = async (ligne: Ligne, revendeurChoisi: string) => {
    const quantite = lireQuantite(ligne.quantite);
    const estimation =
      ligne.produitId !== AUCUN && revendeurChoisi && quantite > 0
        ? await estimerLigne(ligne.produitId, revendeurChoisi, quantite)
        : null;
    setLignes((actuelles) => actuelles.map((l) => (l.cle === ligne.cle ? { ...l, estimation } : l)));
  };

  const modifierLigne = (cle: string, changement: Partial<Ligne>) => {
    const ligne = lignes.find((l) => l.cle === cle);
    if (!ligne) return;
    const suivante = { ...ligne, ...changement };
    setLignes((actuelles) => actuelles.map((l) => (l.cle === cle ? suivante : l)));
    void estimer(suivante, revendeurId);
  };

  const choisirRevendeur = (choisi: RevendeurChoix | null) => {
    setRevendeurId(choisi?.id ?? "");
    if (choisi) {
      setAgentId(choisi.commercial_id ?? AUCUN);
      for (const ligne of lignes) void estimer(ligne, choisi.id);
    }
  };

  const enregistrer = async () => {
    if (!revendeur) return;
    setEnCours(true);
    setEchec(null);
    const resultat = await enregistrerCommande(
      commande?.id ?? null,
      {
        revendeurId: revendeur.id,
        agentId: agentId === AUCUN ? null : agentId,
        type,
        devis,
        dateLivraisonSouhaitee: dateLivraison || null,
        notes,
      },
      valides.map((l) => ({ produitId: l.produitId, quantite: lireQuantite(l.quantite) })),
    );
    setEnCours(false);
    if (resultat.echec || !resultat.id) {
      setEchec(resultat.echec);
      return;
    }
    void navigate(commandePath(resultat.id));
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="grid content-start gap-6">
        <Card>
          <CardTitle className="mb-0">{t("revendeur.title")}</CardTitle>
          <ChoixRevendeur
            revendeurs={revendeurs}
            choisi={revendeur}
            onChange={commande ? undefined : choisirRevendeur}
          />
        </Card>

        <Card>
          <div>
            <CardTitle className="mb-0">{t("produits.title")}</CardTitle>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t("produits.aide")}</p>
          </div>
          <ul className="grid gap-4">
            {lignes.map((ligne) => {
              const produit = produits.find((p) => p.id === ligne.produitId);
              const e = ligne.estimation;
              return (
                <li key={ligne.cle} className="grid gap-2 rounded-xl border border-gray-200 p-3 dark:border-gray-800">
                  <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_120px_auto] sm:items-center">
                    <OptionSelect
                      value={ligne.produitId}
                      onChange={(value) => modifierLigne(ligne.cle, { produitId: value })}
                      aria-label={t("produits.produit")}
                      options={[
                        { value: AUCUN, label: t("produits.choisir") },
                        ...produits.map((p) => ({ value: p.id, label: `${p.nom} · ${formatMontant(p.prix_base)}` })),
                      ]}
                    />
                    <Input
                      value={ligne.quantite}
                      onChange={(event) => modifierLigne(ligne.cle, { quantite: event.target.value })}
                      inputMode="decimal"
                      aria-label={t("produits.quantite")}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("produits.retirer")}
                      disabled={lignes.length === 1}
                      onClick={() => setLignes((actuelles) => actuelles.filter((l) => l.cle !== ligne.cle))}
                    >
                      <TrashBinIcon />
                    </Button>
                  </div>
                  {produit && e && (
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      {t("produits.calcul", {
                        quantite: formatNombre(lireQuantite(ligne.quantite)),
                        unite: uniteAccordee(produit.unite, lireQuantite(ligne.quantite)),
                        prix: formatMontant(e.prix_unitaire),
                        montant: formatMontant(e.montant),
                      })}
                      {e.remise > 0 && ` · ${t("produits.remise", { montant: formatMontant(e.remise) })}`}
                      {e.quantite_gratuite > 0 && ` · ${t("produits.offerts", { quantite: e.quantite_gratuite })}`}
                      {e.promotion_nom && ` · ${e.promotion_nom}`}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="justify-self-start"
            onClick={() =>
              setLignes((actuelles) => [
                ...actuelles,
                { cle: crypto.randomUUID(), produitId: AUCUN, quantite: "1", estimation: null },
              ])
            }
          >
            <PlusIcon />
            {t("produits.ajouter")}
          </Button>
        </Card>

        <Card>
          <CardTitle className="mb-0">{t("details.title")}</CardTitle>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field>
              <FieldLabel className="mb-1.5 block">{t("details.type")}</FieldLabel>
              <OptionSelect
                value={type}
                onChange={(value) => setType(value as TypeCommande)}
                options={[
                  { value: "prevente", label: tRoot("types.prevente") },
                  { value: "vente_directe", label: tRoot("types.vente_directe") },
                ]}
              />
            </Field>
            <Field>
              <FieldLabel className="mb-1.5 block">{t("details.commercial")}</FieldLabel>
              <OptionSelect
                value={agentId}
                onChange={setAgentId}
                options={[
                  { value: AUCUN, label: tRoot("bureau") },
                  ...commerciaux
                    .filter((c) => c.actif || c.id === agentId)
                    .map((c) => ({ value: c.id, label: c.nom_complet })),
                ]}
              />
            </Field>
            <Field>
              <FieldLabel className="mb-1.5 block">{t("details.livraison")}</FieldLabel>
              <Input type="date" value={dateLivraison} onChange={(event) => setDateLivraison(event.target.value)} />
            </Field>
            {(!commande || commande.statut === "devis") && (
              <label className="flex cursor-pointer items-start gap-3 self-end text-sm text-gray-700 dark:text-gray-300">
                <Checkbox checked={devis} onCheckedChange={(checked) => setDevis(checked)} aria-label={t("details.devis")} className="mt-0.5" />
                <span>
                  <span className="block font-medium text-gray-800 dark:text-white/90">{t("details.devis")}</span>
                  <span className="text-gray-500 dark:text-gray-400">{t("details.devisAide")}</span>
                </span>
              </label>
            )}
            <Field className="sm:col-span-2">
              <FieldLabel className="mb-1.5 block">{t("details.notes")}</FieldLabel>
              <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={2} />
            </Field>
          </div>
        </Card>
      </div>

      <Card className="self-start xl:sticky xl:top-24">
        <CardTitle className="mb-0">{t("recap.title")}</CardTitle>
        <dl className="grid gap-2 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-gray-500 dark:text-gray-400">{t("recap.produits")}</dt>
            <dd className="tabular-nums">{formatNombre(valides.length)}</dd>
          </div>
          <div className="flex justify-between gap-3 border-t border-gray-200 pt-2 text-base font-semibold text-gray-800 dark:border-gray-800 dark:text-white/90">
            <dt>{t("recap.total")}</dt>
            <dd className="tabular-nums">{formatMontant(total)}</dd>
          </div>
        </dl>

        {revendeur?.statut === "suspendu" && (
          <Alert variant="destructive">
            <OctagonAlertIcon />
            <AlertDescription className="text-gray-700 dark:text-gray-300">{t("alertes.suspendu")}</AlertDescription>
          </Alert>
        )}
        {revendeur && revendeur.statut !== "suspendu" && (revendeur.en_retard > 0 || depassement) && (
          <Alert variant="warning">
            <OctagonAlertIcon />
            <AlertDescription className="text-gray-700 dark:text-gray-300">
              {revendeur.en_retard > 0
                ? t("alertes.retard", { montant: formatMontant(revendeur.en_retard) })
                : t("alertes.plafond", { disponible: formatMontant(revendeur.credit_disponible) })}
            </AlertDescription>
          </Alert>
        )}
        {echec && (
          <Alert variant="destructive">
            <OctagonAlertIcon />
            <AlertDescription className="text-gray-700 dark:text-gray-300">
              {echec.cle === "regle" ? echec.message : tRoot(`echecs.${echec.cle}`)}
            </AlertDescription>
          </Alert>
        )}

        <Button
          type="button"
          onClick={() => void enregistrer()}
          disabled={enCours || !revendeur || revendeur.statut === "suspendu" || valides.length === 0}
        >
          {commande ? tCommon("saveChanges") : devis ? t("recap.enregistrerDevis") : t("recap.enregistrer")}
        </Button>
        {!revendeur && <p className="text-xs text-gray-500 dark:text-gray-400">{t("recap.choisirRevendeur")}</p>}
      </Card>
    </div>
  );
}
