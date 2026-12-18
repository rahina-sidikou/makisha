import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n";
import { CheckIcon, CopyIcon } from "@/icons";
import { useState } from "react";

interface IdentifiantsPanelProps {
  identifiant: string;
  motDePasse: string;
}

/** Identifiant et mot de passe provisoire à remettre à la personne. */
export function IdentifiantsPanel({
  identifiant,
  motDePasse,
}: IdentifiantsPanelProps) {
  const t = useTranslations("comptes.credentials");
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        `${t("login")} : ${identifiant}\n${t("password")} : ${motDePasse}`,
      );
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-4 rounded-xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-800 dark:bg-white/3">
      <dl className="grid gap-4 sm:grid-cols-2">
        <div>
          <dt className="text-xs text-gray-500 dark:text-gray-400">
            {t("login")}
          </dt>
          <dd className="mt-1 text-sm font-medium break-all text-gray-800 dark:text-white/90">
            {identifiant}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-gray-500 dark:text-gray-400">
            {t("password")}
          </dt>
          <dd className="mt-1 font-mono text-base font-semibold tracking-wide break-all text-gray-800 dark:text-white/90">
            {motDePasse}
          </dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" size="sm" onClick={copy}>
          {copied ? <CheckIcon /> : <CopyIcon />}
          {copied ? t("copied") : t("copy")}
        </Button>
        <p className="text-sm text-gray-500 dark:text-gray-400">{t("hint")}</p>
      </div>
    </div>
  );
}
