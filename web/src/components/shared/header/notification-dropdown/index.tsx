import { GraviteBadge } from "@/components/shared/alertes/badges";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown";
import { paths } from "@/config/paths";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { BellIcon, XIcon } from "@/icons";
import { chargerCloche, lienAlerte, marquerAlertes, type Alerte } from "@/lib/alertes";
import { cn } from "@/utils";
import { formatDepuis } from "@/utils/format";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";

const RAFRAICHISSEMENT_MS = 60_000;

/** La cloche : nombre d'alertes nouvelles, et les plus importantes à traiter. */
export default function NotificationDropdown() {
  const t = useTranslations("header.notifications");
  const tTypes = useTranslations("alertes.types");
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const { data, reload } = useRemoteData(chargerCloche, null);

  // Relue chaque minute (le temps réel viendra avec le serveur).
  useEffect(() => {
    const minuterie = window.setInterval(reload, RAFRAICHISSEMENT_MS);
    return () => window.clearInterval(minuterie);
  }, [reload]);

  const nouvelles = data?.nouvelles ?? 0;
  const ouvrir = async (alerte: Alerte) => {
    setIsOpen(false);
    if (alerte.statut === "ouverte") await marquerAlertes([alerte.id], "vue");
    reload();
    void navigate(lienAlerte(alerte) ?? paths.alertes);
  };

  return (
    <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="icon-lg"
            className="relative"
            aria-label={nouvelles > 0 ? t("openCount", { count: nouvelles }) : t("open")}
          >
            <BellIcon className="size-auto!" />
            {nouvelles > 0 && (
              <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-semibold text-white">
                {nouvelles > 99 ? "99+" : nouvelles}
              </span>
            )}
          </Button>
        }
      />

      <DropdownMenuContent
        align="end"
        sideOffset={12}
        className="w-87.5 overflow-hidden p-3 sm:w-90.25 dark:bg-[#1E2635]"
      >
        <div className="flex items-center justify-between pb-3">
          <h5 className="text-title-sm font-semibold text-gray-800 dark:text-gray-200">
            {t("title")}
          </h5>
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={() => setIsOpen(false)}
            aria-label={t("close")}
          >
            <XIcon className="size-5" />
          </Button>
        </div>

        <DropdownMenuSeparator className="my-0" />

        {!data || data.dernieres.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-3 py-10 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-gray-100 text-gray-500 dark:bg-white/5 dark:text-gray-400">
              <BellIcon className="size-6" />
            </span>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {t("empty")}
            </p>
          </div>
        ) : (
          <ul className="max-h-96 divide-y divide-gray-100 overflow-y-auto dark:divide-gray-800">
            {data.dernieres.map((alerte) => (
              <li key={alerte.id}>
                <button
                  type="button"
                  onClick={() => void ouvrir(alerte)}
                  className="flex w-full gap-3 px-2 py-3 text-start hover:bg-gray-50 dark:hover:bg-white/5"
                >
                  <span
                    aria-hidden
                    className={cn(
                      "mt-1.5 size-2 shrink-0 rounded-full",
                      alerte.statut === "ouverte" ? "bg-brand-500" : "bg-transparent",
                    )}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs text-gray-500 dark:text-gray-400">
                        {tTypes(alerte.type)} · {formatDepuis(alerte.created_at)}
                      </span>
                      <GraviteBadge gravite={alerte.gravite} />
                    </span>
                    <span className="mt-0.5 block text-sm font-medium text-gray-800 dark:text-white/90">
                      {alerte.titre}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <Button
          variant="outline"
          size="default"
          nativeButton={false}
          render={<Link to={paths.alertes} />}
          className="mt-2 w-full"
          onClick={() => setIsOpen(false)}
        >
          {data && data.aTraiter > data.dernieres.length
            ? t("viewAllCount", { count: data.aTraiter })
            : t("viewAll")}
        </Button>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
