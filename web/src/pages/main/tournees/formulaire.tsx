import { LoadFailure } from "@/components/shared/load-failure";
import { OptionSelect } from "@/components/shared/option-select";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { SearchInput } from "@/components/shared/search-input";
import { CarteTournee } from "@/components/shared/tournees/carte-tournee";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { paths, tourneePath } from "@/config/paths";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { ArrowLeftIcon, ChevronDownIcon, OctagonAlertIcon, PlusIcon, XIcon } from "@/icons";
import { aujourdhuiNiamey } from "@/lib/terrain";
import {
  chargerFormulaireTournee,
  enregistrerTournee,
  OBJETS_ARRET,
  type ArretValues,
  type ObjetArret,
} from "@/lib/tournees";
import { formatDate, formatMontant } from "@/utils/format";
import { matchesSearch } from "@/utils/search";
import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";

interface Arret extends ArretValues {
  cle: string;
}

export default function TourneeFormulairePage() {
  const t = useTranslations("tournees.formulaire");
  const tCommon = useTranslations("common");
  const { id = "" } = useParams();
  const { data, failed, loading, reload } = useRemoteData(chargerFormulaireTournee, id);

  return (
    <>
      <PageMeta title={id ? t("titreModifier") : t("titreNouvelle")} />
      <PageBreadcrumb pageTitle={id ? t("titreModifier") : t("titreNouvelle")} />
      <Link
        to={id ? tourneePath(id) : paths.tournees}
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-brand-500 dark:text-gray-400"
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
      ) : id && (!data.fiche || data.fiche.tournee.statut !== "planifiee") ? (
        <Card className="items-center py-12 text-center">
          <p className="text-base text-gray-700 dark:text-gray-300">{t("nonModifiable")}</p>
        </Card>
      ) : (
        <Formulaire key={id || "nouvelle"} data={data} />
      )}
    </>
  );
}

function Formulaire({ data }: { data: Awaited<ReturnType<typeof chargerFormulaireTournee>> }) {
  const t = useTranslations("tournees.formulaire");
  const tRoot = useTranslations("tournees");
  const tObjets = useTranslations("terrain.objets");
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const fiche = data.fiche;
  const entrepotsActifs = data.entrepots.filter((e) => e.actif);

  const [jour, setJour] = useState(fiche?.tournee.jour ?? params.get("jour") ?? aujourdhuiNiamey());
  const [agentId, setAgentId] = useState(fiche?.tournee.agent_id ?? params.get("agent") ?? "");
  // Un seul entrepôt (celui de l'entreprise) : c'est le départ de toutes les tournées.
  const [entrepotId, setEntrepotId] = useState(() => fiche?.tournee.entrepot_id ?? entrepotsActifs[0]?.id ?? "");
  const [vehicule, setVehicule] = useState(fiche?.tournee.vehicule ?? "");
  const [nom, setNom] = useState(fiche?.tournee.nom ?? "");
  const [arrets, setArrets] = useState<Arret[]>(
    () =>
      fiche?.arrets.map((a) => ({ cle: a.id, revendeurId: a.revendeur_id, objet: a.objet, commandeId: a.commande_id })) ?? [],
  );
  const [ajoutes, setAjoutes] = useState(0);
  const [recherche, setRecherche] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const revendeurs = new Map(data.revendeurs.map((r) => [r.id, r]));
  const commandes = new Map(data.aLivrer.map((c) => [c.id, c]));
  const numeros = new Map(fiche?.arrets.flatMap((a) => (a.commande_id && a.commande_numero ? [[a.commande_id, a.commande_numero]] : [])) ?? []);
  const nomRevendeur = (id: string) =>
    revendeurs.get(id)?.nom ??
    data.aLivrer.find((c) => c.revendeur_id === id)?.revendeur_nom ??
    fiche?.arrets.find((a) => a.revendeur_id === id)?.revendeur_nom ??
    "—";

  const dejaPrises = new Set(arrets.flatMap((a) => (a.commandeId ? [a.commandeId] : [])));
  // Les commandes des revendeurs du commercial choisi d'abord.
  const aLivrer = data.aLivrer
    .filter((c) => !dejaPrises.has(c.id))
    .sort(
      (a, b) =>
        Number(revendeurs.get(b.revendeur_id)?.commercial_id === agentId) -
        Number(revendeurs.get(a.revendeur_id)?.commercial_id === agentId),
    );
  const trouves = recherche.trim()
    ? data.revendeurs.filter((r) => matchesSearch(recherche, [r.nom, r.code, r.zone_nom])).slice(0, 6)
    : [];

  const ajouter = (arret: ArretValues) => {
    setArrets([...arrets, { ...arret, cle: `n${ajoutes}` }]);
    setAjoutes(ajoutes + 1);
  };
  const deplacer = (index: number, sens: -1 | 1) => {
    const suivant = [...arrets];
    [suivant[index], suivant[index + sens]] = [suivant[index + sens], suivant[index]];
    setArrets(suivant);
  };

  const entrepot = data.entrepots.find((e) => e.id === entrepotId) ?? null;
  const points = arrets.flatMap((a, index) => {
    const r = revendeurs.get(a.revendeurId);
    const c = a.commandeId ? commandes.get(a.commandeId) : undefined;
    const latitude = r?.latitude ?? c?.latitude ?? null;
    const longitude = r?.longitude ?? c?.longitude ?? null;
    return latitude !== null && longitude !== null
      ? [{ numero: index + 1, statut: "prevu" as const, latitude, longitude, titre: `${index + 1}. ${nomRevendeur(a.revendeurId)}` }]
      : [];
  });
  const depart =
    entrepot && entrepot.latitude !== null && entrepot.longitude !== null
      ? { latitude: entrepot.latitude, longitude: entrepot.longitude, titre: entrepot.nom }
      : null;
  const livraisons = arrets.filter((a) => a.commandeId).length;
  const complet = jour !== "" && agentId !== "" && arrets.length > 0;

  const enregistrer = async () => {
    setEnCours(true);
    setErreur(null);
    const resultat = await enregistrerTournee(
      fiche?.tournee.id ?? null,
      { jour, agentId, entrepotId: entrepotId || null, vehicule, nom },
      arrets,
    );
    setEnCours(false);
    if (resultat.echec || !resultat.id) {
      setErreur(resultat.echec?.cle === "regle" ? resultat.echec.message : tRoot("echecs.refuse"));
      return;
    }
    void navigate(tourneePath(resultat.id));
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="grid content-start gap-6">
        <Card>
          <CardTitle className="mb-0">{t("tournee")}</CardTitle>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel className="mb-1.5 block">{t("jour")}</FieldLabel>
              <Input type="date" value={jour} onChange={(event) => setJour(event.target.value)} />
            </Field>
            <Field>
              <FieldLabel className="mb-1.5 block">{t("commercial")}</FieldLabel>
              <OptionSelect
                value={agentId || null}
                onChange={setAgentId}
                placeholder={t("choisir")}
                options={data.commerciaux.filter((c) => c.actif || c.id === agentId).map((c) => ({ value: c.id, label: c.nom_complet }))}
              />
            </Field>
            {entrepotsActifs.length > 1 && (
              <Field>
                <FieldLabel className="mb-1.5 block">{t("entrepot")}</FieldLabel>
                <OptionSelect value={entrepotId || null} onChange={setEntrepotId} options={entrepotsActifs.map((e) => ({ value: e.id, label: e.nom }))} />
              </Field>
            )}
            <Field>
              <FieldLabel className="mb-1.5 block">{t("vehicule")}</FieldLabel>
              <Input value={vehicule} onChange={(event) => setVehicule(event.target.value)} placeholder={t("vehiculeExemple")} />
            </Field>
            <Field className="sm:col-span-2">
              <FieldLabel className="mb-1.5 block">{t("nom")}</FieldLabel>
              <Input value={nom} onChange={(event) => setNom(event.target.value)} placeholder={t("nomExemple")} />
            </Field>
          </div>
        </Card>

        <Card>
          <div>
            <CardTitle className="mb-0">{t("arrets")}</CardTitle>
            <p className="text-sm text-gray-500 dark:text-gray-400">{t("arretsAide")}</p>
          </div>
          {arrets.length === 0 ? (
            <p className="rounded-xl border border-dashed border-gray-300 px-4 py-6 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
              {t("aucunArret")}
            </p>
          ) : (
            <ol className="grid gap-2">
              {arrets.map((a, index) => (
                <li key={a.cle} className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 px-3 py-2.5 dark:border-gray-800">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-500 text-xs font-semibold text-white">
                    {index + 1}
                  </span>
                  <div className="min-w-40 flex-1">
                    <p className="font-medium text-gray-800 dark:text-white/90">{nomRevendeur(a.revendeurId)}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {revendeurs.get(a.revendeurId)?.zone_nom ?? "—"}
                      {a.commandeId && ` · ${commandes.get(a.commandeId)?.numero ?? numeros.get(a.commandeId) ?? ""}`}
                    </p>
                  </div>
                  {a.commandeId ? (
                    <span className="rounded-md bg-brand-50 px-2 py-1 text-xs font-medium text-brand-600 dark:bg-brand-500/15 dark:text-brand-400">
                      {tObjets("livraison")}
                    </span>
                  ) : (
                    <OptionSelect
                      value={a.objet}
                      onChange={(value) => setArrets(arrets.map((x) => (x.cle === a.cle ? { ...x, objet: value as ObjetArret } : x)))}
                      aria-label={t("objet")}
                      size="sm"
                      className="w-44"
                      options={OBJETS_ARRET.filter((o) => o !== "livraison").map((o) => ({ value: o, label: tObjets(o) }))}
                    />
                  )}
                  <div className="flex items-center gap-1">
                    <Button type="button" size="icon-sm" variant="ghost" aria-label={t("monter")} disabled={index === 0} onClick={() => deplacer(index, -1)}>
                      <ChevronDownIcon className="rotate-180" />
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label={t("descendre")}
                      disabled={index === arrets.length - 1}
                      onClick={() => deplacer(index, 1)}
                    >
                      <ChevronDownIcon />
                    </Button>
                    <Button type="button" size="icon-sm" variant="ghost" aria-label={t("retirer")} onClick={() => setArrets(arrets.filter((x) => x.cle !== a.cle))}>
                      <XIcon />
                    </Button>
                  </div>
                </li>
              ))}
            </ol>
          )}

          <div className="grid gap-2">
            <SearchInput value={recherche} onChange={setRecherche} placeholder={t("rechercheRevendeur")} className="sm:w-80" />
            {trouves.length > 0 && (
              <ul className="grid gap-1">
                {trouves.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => {
                        ajouter({ revendeurId: r.id, objet: "suivi", commandeId: null });
                        setRecherche("");
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm hover:bg-gray-50 dark:hover:bg-white/[0.03]"
                    >
                      <PlusIcon className="size-4 text-brand-500" />
                      <span className="text-gray-800 dark:text-white/90">{r.nom}</span>
                      <span className="text-xs text-gray-500 dark:text-gray-400">{[r.code, r.zone_nom].filter(Boolean).join(" · ")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card className="gap-0 p-0 sm:p-0">
          <div className="border-b border-gray-200 p-5 dark:border-gray-800">
            <CardTitle className="mb-0">{t("aLivrer")}</CardTitle>
            <p className="text-sm text-gray-500 dark:text-gray-400">{t("aLivrerAide")}</p>
          </div>
          {aLivrer.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-gray-500 dark:text-gray-400">{t("rienALivrer")}</p>
          ) : (
            <ul className="divide-y divide-gray-200 dark:divide-gray-800">
              {aLivrer.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <div className="min-w-48 flex-1">
                    <p className="text-sm font-medium text-gray-800 dark:text-white/90">
                      {c.revendeur_nom} <span className="font-normal text-gray-500 dark:text-gray-400">· {c.zone_nom ?? "—"}</span>
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {c.numero} · {formatMontant(c.montant_total)}
                      {c.date_livraison_souhaitee && ` · ${t("souhaitee", { date: formatDate(c.date_livraison_souhaitee) })}`}
                      {c.derniere_livraison === "echouee" && ` · ${t("dejaEchouee")}`}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => ajouter({ revendeurId: c.revendeur_id, objet: "livraison", commandeId: c.id })}
                  >
                    <PlusIcon />
                    {t("ajouterLivraison")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid content-start gap-6 xl:sticky xl:top-24 xl:self-start">
        <Card className="gap-3 p-3 sm:p-3">
          {points.length === 0 && !depart ? (
            <p className="p-6 text-center text-sm text-gray-500 dark:text-gray-400">{t("carteVide")}</p>
          ) : (
            <CarteTournee arrets={points} depart={depart} className="h-72" />
          )}
          {points.length < arrets.length && (
            <p className="px-2 text-xs text-amber-700 dark:text-amber-400">{t("sansPosition", { nombre: arrets.length - points.length })}</p>
          )}
        </Card>
        <Card>
          <CardTitle className="mb-0">{t("recap")}</CardTitle>
          <p className="text-sm text-gray-700 dark:text-gray-300">{t("recapTexte", { arrets: arrets.length, livraisons })}</p>
          {erreur && (
            <Alert variant="destructive">
              <OctagonAlertIcon />
              <AlertDescription className="text-gray-700 dark:text-gray-300">{erreur}</AlertDescription>
            </Alert>
          )}
          <Button type="button" onClick={() => void enregistrer()} disabled={enCours || !complet}>
            {t("enregistrer")}
          </Button>
          {!complet && <p className="text-xs text-gray-500 dark:text-gray-400">{t("incomplet")}</p>}
        </Card>
      </div>
    </div>
  );
}
