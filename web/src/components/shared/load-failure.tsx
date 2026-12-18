import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon } from "@/icons";

interface LoadFailureProps {
  onRetry: () => void;
}

/** Les données n'ont pas pu être lues : on l'explique et on propose de réessayer. */
export function LoadFailure({ onRetry }: LoadFailureProps) {
  const t = useTranslations("common");

  return (
    <Alert variant="destructive">
      <OctagonAlertIcon />
      <AlertDescription className="text-gray-700 dark:text-gray-300">
        <p>{t("loadFailed")}</p>
        <Button type="button" variant="outline" size="xs" onClick={onRetry}>
          {t("retry")}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
