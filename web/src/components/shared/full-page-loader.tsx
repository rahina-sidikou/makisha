import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";

export default function FullPageLoader() {
  const t = useTranslations("common");

  return (
    <div className="flex min-h-screen items-center justify-center bg-white dark:bg-gray-900">
      <Spinner className="size-8 text-brand-500" aria-label={t("loading")} />
    </div>
  );
}
