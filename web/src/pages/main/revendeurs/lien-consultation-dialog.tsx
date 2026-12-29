import { LoadFailure } from "@/components/shared/load-failure";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { paths } from "@/config/paths";
import { useCurrentUser } from "@/contexts";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { CheckIcon, CopyIcon, InfoCircleIcon, LinkIcon, OctagonAlertIcon, WhatsappIcon } from "@/icons";
import {
  adresseReleve,
  chargerLienConsultation,
  creerLienConsultation,
  revoquerLienConsultation,
  type Echec,
} from "@/lib/integrations";
import { ouvrirRelance } from "@/lib/paiements";
import type { Revendeur } from "@/lib/revendeurs";
import { formatDate, formatDepuis } from "@/utils/format";
import { useState } from "react";
import { Link } from "react-router";

interface LienConsultationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  revendeur: Revendeur | null;
}

/**
 * Lien de consultation (module 14) : le revendeur voit ce qu'il doit et ses
 * derniers paiements, sans compte. Le lien n'est montré qu'à sa création.
 */
export function LienConsultationDialog({ open, onOpenChange, revendeur }: LienConsultationDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {revendeur && <Contenu key={revendeur.id} revendeur={revendeur} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function Contenu({ revendeur, onClose }: { revendeur: Revendeur; onClose: () => void }) {
  const t = useTranslations("revendeurs.consultation");
  const tCommon = useTranslations("common");
  const isAdmin = useCurrentUser().role === "administrateur";
  const { data, failed, loading, reload } = useRemoteData(chargerLienConsultation, revendeur.id);
  const [nouveau, setNouveau] = useState<{ adresse: string; expire_le: string } | null>(null);
  const [copie, setCopie] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const message = (echec: Echec) => (echec.cle === "regle" ? echec.message : t("refuse"));

  const creer = async () => {
    setEnCours(true);
    setErreur(null);
    const resultat = await creerLienConsultation(revendeur.id);
    setEnCours(false);
    if (resultat.echec) return setErreur(message(resultat.echec));
    setCopie(false);
    setNouveau({ adresse: adresseReleve(resultat.nouveau.jeton), expire_le: resultat.nouveau.expire_le });
    reload();
  };

  const revoquer = async () => {
    setEnCours(true);
    setErreur(null);
    const resultat = await revoquerLienConsultation(revendeur.id);
    setEnCours(false);
    if (resultat) return setErreur(message(resultat));
    setNouveau(null);
    reload();
  };

  const copier = async () => {
    if (!nouveau) return;
    try {
      await navigator.clipboard.writeText(nouveau.adresse);
      setCopie(true);
    } catch {
      setCopie(false);
    }
  };

  const envoyer = () => {
    if (!nouveau || !data) return;
    ouvrirRelance(
      "whatsapp",
      revendeur.telephone,
      t("messageWhatsapp", {
        revendeur: revendeur.nom,
        entreprise: data.entreprise,
        lien: nouveau.adresse,
        date: formatDate(nouveau.expire_le),
      }),
    );
  };

  return (
    <div className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{t("titre")}</DialogTitle>
        <DialogDescription>{t("description", { revendeur: revendeur.nom })}</DialogDescription>
      </DialogHeader>

      {loading ? (
        <div aria-busy="true">
          <Skeleton className="h-24 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed || !data ? (
        <LoadFailure onRetry={reload} />
      ) : !data.active ? (
        <Alert variant="info">
          <InfoCircleIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">
            <p>{t("eteint")}</p>
            {isAdmin && (
              <Link to={paths.reglages} className="font-medium text-brand-500 hover:text-brand-600">
                {t("allumer")}
              </Link>
            )}
          </AlertDescription>
        </Alert>
      ) : nouveau ? (
        <div className="grid gap-4 rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-800 dark:bg-white/3">
          <p className="font-mono text-sm break-all text-gray-800 dark:text-white/90">{nouveau.adresse}</p>
          <div className="flex flex-wrap gap-3">
            <Button type="button" onClick={envoyer}>
              <WhatsappIcon />
              {t("envoyer")}
            </Button>
            <Button type="button" variant="outline" onClick={() => void copier()}>
              {copie ? <CheckIcon /> : <CopyIcon />}
              {copie ? t("copie") : t("copier")}
            </Button>
          </div>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {t("uneFois", { date: formatDate(nouveau.expire_le) })}
          </p>
        </div>
      ) : data.lien ? (
        <dl className="grid gap-3 rounded-xl border border-gray-200 p-4 text-sm dark:border-gray-800">
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-gray-500 dark:text-gray-400">{t("actifJusquau")}</dt>
            <dd className="font-medium text-gray-800 dark:text-white/90">{formatDate(data.lien.expire_le)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-gray-500 dark:text-gray-400">{t("consultations")}</dt>
            <dd className="text-end font-medium text-gray-800 dark:text-white/90">
              {data.lien.derniere_consultation_le
                ? t("consulte", { count: data.lien.nb_consultations, depuis: formatDepuis(data.lien.derniere_consultation_le) })
                : t("jamaisConsulte")}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-gray-500 dark:text-gray-400">{t("cree")}</dt>
            <dd className="text-end font-medium text-gray-800 dark:text-white/90">
              {data.lien.cree_par_nom
                ? t("creePar", { date: formatDate(data.lien.created_at), nom: data.lien.cree_par_nom })
                : formatDate(data.lien.created_at)}
            </dd>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400">{t("perdu")}</p>
        </dl>
      ) : (
        <p className="text-sm text-gray-600 dark:text-gray-400">{t("aucun")}</p>
      )}

      {erreur && (
        <Alert variant="destructive">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">{erreur}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        {data?.lien && (
          <Button type="button" variant="outline" disabled={enCours} onClick={() => void revoquer()}>
            {t("revoquer")}
          </Button>
        )}
        {data?.active && !nouveau && (
          <Button type="button" disabled={enCours} onClick={() => void creer()}>
            <LinkIcon />
            {data.lien ? t("remplacer") : t("creer")}
          </Button>
        )}
        <Button type="button" variant={nouveau ? "default" : "outline"} onClick={onClose}>
          {tCommon("close")}
        </Button>
      </DialogFooter>
    </div>
  );
}
