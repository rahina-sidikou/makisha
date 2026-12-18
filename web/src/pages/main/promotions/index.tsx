import { textePeriode, texteAvantage, texteConditions } from "@/components/shared/catalogue/promotion-texte";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { LoadFailure } from "@/components/shared/load-failure";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { SearchInput } from "@/components/shared/search-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/contexts";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import {
  CheckCircleIcon,
  LockIcon,
  PencilIcon,
  PlusIcon,
  RegenerateIcon,
  TrashBinIcon,
  VerticalDotsIcon,
} from "@/icons";
import {
  chargerPagePromotions,
  changerActifPromotion,
  corbeillePromotion,
  type Echec,
  type Promotion,
} from "@/lib/catalogue";
import { aujourdhuiNiamey } from "@/lib/terrain";
import { cn } from "@/utils";
import { matchesSearch } from "@/utils/search";
import { useState } from "react";
import { PromotionFormDialog } from "./promotion-form-dialog";

type Onglet = "en_cours" | "a_venir" | "passees" | "corbeille";
type Confirmation = "arreter" | "reactiver" | "corbeille" | "restaurer";

const couleursMoment = { en_cours: "success", a_venir: "info", terminee: "light", arretee: "dark" } as const;

const dansOnglet = (promotion: Promotion, onglet: Onglet) =>
  onglet === "corbeille"
    ? promotion.deleted_at !== null
    : promotion.deleted_at === null &&
      (onglet === "passees"
        ? promotion.moment === "terminee" || promotion.moment === "arretee"
        : promotion.moment === onglet);

export default function PromotionsPage() {
  const t = useTranslations("promotions");
  const tTextes = useTranslations("promotions.textes");
  const tMoments = useTranslations("promotions.moments");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const user = useCurrentUser();
  const isAdmin = user.role === "administrateur";
  const { data, failed, loading, reload } = useRemoteData(chargerPagePromotions, null);

  const [onglet, setOnglet] = useState<Onglet>("en_cours");
  const [search, setSearch] = useState("");
  const [enEdition, setEnEdition] = useState<Promotion | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<{ type: Confirmation; promotion: Promotion } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [aujourdhui] = useState(aujourdhuiNiamey);

  const promotions = data?.promotions ?? [];
  const onglets: Onglet[] = isAdmin ? ["en_cours", "a_venir", "passees", "corbeille"] : ["en_cours", "a_venir", "passees"];
  const liste = promotions.filter(
    (p) => dansOnglet(p, onglet) && matchesSearch(search, [p.nom, p.produit_nom, p.categorie_nom, p.description]),
  );

  const ouvrir = (promotion: Promotion | null) => {
    setEnEdition(promotion);
    setFormOpen(true);
  };
  const confirmer = (type: Confirmation, promotion: Promotion) => {
    setConfirmation({ type, promotion });
    setConfirmOpen(true);
  };
  const message = (echec: Echec | null) => {
    if (!echec) {
      reload();
      return null;
    }
    return echec.cle === "regle" ? echec.message : t(`echecs.${echec.cle}`);
  };
  const executer = async () => {
    if (!confirmation) return null;
    const { type, promotion } = confirmation;
    if (type === "arreter" || type === "reactiver") {
      return message(await changerActifPromotion(promotion.id, type === "reactiver"));
    }
    return message(await corbeillePromotion(promotion.id, type === "corbeille"));
  };

  return (
    <>
      <PageMeta title={t("title")} description={tPages("promotions")} />
      <PageBreadcrumb pageTitle={t("title")} />

      {loading ? (
        <div aria-busy="true">
          <Skeleton className="h-96 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed || !data ? (
        <LoadFailure onRetry={reload} />
      ) : (
        <Card className="gap-0 p-0 sm:p-0">
          <div className="flex flex-col gap-3 border-b border-gray-200 p-5 lg:flex-row lg:items-center lg:justify-between dark:border-gray-800">
            <div className="flex flex-wrap gap-2" role="group" aria-label={t("onglets.label")}>
              {onglets.map((cle) => {
                const nombre = promotions.filter((p) => dansOnglet(p, cle)).length;
                return (
                  <button
                    key={cle}
                    type="button"
                    aria-pressed={onglet === cle}
                    onClick={() => setOnglet(cle)}
                    className={cn(
                      "rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                      onglet === cle
                        ? "bg-brand-500 text-white"
                        : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-white/[0.05] dark:text-gray-300 dark:hover:bg-white/[0.08]",
                    )}
                  >
                    {t(`onglets.${cle}`)} <span className="tabular-nums opacity-80">{nombre}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <SearchInput value={search} onChange={setSearch} placeholder={t("recherche")} className="sm:w-60" />
              <Button type="button" onClick={() => ouvrir(null)}>
                <PlusIcon />
                {t("ajouter")}
              </Button>
            </div>
          </div>

          {liste.length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">{t(`vide.${onglet}`)}</p>
          ) : (
            <ul className="divide-y divide-gray-200 dark:divide-gray-800">
              {liste.map((promotion) => (
                <li key={promotion.id} className="flex flex-wrap items-start gap-4 px-5 py-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-gray-800 dark:text-white/90">{promotion.nom}</p>
                      <Badge size="sm" color={couleursMoment[promotion.moment]}>
                        {tMoments(promotion.moment)}
                      </Badge>
                    </div>
                    <p className="mt-1 text-base font-semibold text-brand-600 dark:text-brand-400">
                      {texteAvantage(promotion, tTextes)}
                    </p>
                    <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                      {texteConditions(promotion, tTextes)}
                    </p>
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                      {textePeriode(promotion, tTextes)}
                      {promotion.description && ` · ${promotion.description}`}
                    </p>
                  </div>

                  {(promotion.deleted_at === null || isAdmin) && (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={<Button variant="ghost" size="icon-sm" aria-label={t("actions.menu", { nom: promotion.nom })} />}
                      >
                        <VerticalDotsIcon />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {promotion.deleted_at ? (
                          <DropdownMenuItem onClick={() => confirmer("restaurer", promotion)}>
                            <RegenerateIcon />
                            {t("actions.restaurer")}
                          </DropdownMenuItem>
                        ) : (
                          <>
                            <DropdownMenuItem onClick={() => ouvrir(promotion)}>
                              <PencilIcon />
                              {t("actions.modifier")}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            {promotion.actif ? (
                              <DropdownMenuItem onClick={() => confirmer("arreter", promotion)}>
                                <LockIcon />
                                {t("actions.arreter")}
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem onClick={() => confirmer("reactiver", promotion)}>
                                <CheckCircleIcon />
                                {t("actions.reactiver")}
                              </DropdownMenuItem>
                            )}
                            {isAdmin && (
                              <DropdownMenuItem variant="destructive" onClick={() => confirmer("corbeille", promotion)}>
                                <TrashBinIcon />
                                {t("actions.corbeille")}
                              </DropdownMenuItem>
                            )}
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </li>
              ))}
            </ul>
          )}

          <PromotionFormDialog
            open={formOpen}
            onOpenChange={setFormOpen}
            promotion={enEdition}
            produits={data.produits}
            categories={data.categories}
            zones={data.zones}
            aujourdhui={aujourdhui}
            onSaved={reload}
          />
          <ConfirmDialog
            open={confirmOpen}
            onOpenChange={setConfirmOpen}
            title={confirmation ? t(`confirmations.${confirmation.type}.title`, { nom: confirmation.promotion.nom }) : ""}
            description={confirmation ? t(`confirmations.${confirmation.type}.description`) : ""}
            confirmLabel={confirmation ? t(`confirmations.${confirmation.type}.confirm`) : ""}
            destructive={confirmation?.type === "arreter" || confirmation?.type === "corbeille"}
            onConfirm={executer}
          />
        </Card>
      )}
    </>
  );
}
