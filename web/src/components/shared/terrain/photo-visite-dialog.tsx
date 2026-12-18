import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTranslations } from "@/i18n";
import { adressePhoto, type Visite } from "@/lib/terrain";
import { formatDateHeure, formatDistance } from "@/utils/format";
import { PassageBadge } from "./passage-badge";

interface PhotoVisiteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  visite: Visite | null;
}

/** Preuve d'un passage non confirmé : photo de la boutique et motif du commercial. */
export function PhotoVisiteDialog({ open, onOpenChange, visite }: PhotoVisiteDialogProps) {
  const t = useTranslations("terrain.photo");
  const tCommon = useTranslations("common");
  const photo = adressePhoto(visite?.photo_url ?? null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        {visite && (
          <>
            <DialogHeader>
              <DialogTitle>{visite.revendeur_nom}</DialogTitle>
              <DialogDescription>
                {t("description", {
                  agent: visite.agent_nom ?? "",
                  date: formatDateHeure(visite.arrivee_le),
                })}
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <PassageBadge
                  confirme={visite.passage_confirme}
                  raison={visite.raison_non_confirme}
                />
                {visite.distance_pdv_m !== null && (
                  <span className="text-sm text-gray-500 dark:text-gray-400">
                    {t("distance", {
                      distance: formatDistance(visite.distance_pdv_m),
                    })}
                  </span>
                )}
              </div>

              {photo ? (
                <img
                  src={photo}
                  alt={t("alt")}
                  className="w-full rounded-xl border border-gray-200 dark:border-gray-800"
                />
              ) : (
                <p className="rounded-xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
                  {visite.photo_url ? t("indisponible") : t("aucune")}
                </p>
              )}

              <div>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {t("justification")}
                </p>
                <p className="mt-1 text-sm text-gray-800 dark:text-white/90">
                  {visite.justification ?? t("aucuneJustification")}
                </p>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {tCommon("close")}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
