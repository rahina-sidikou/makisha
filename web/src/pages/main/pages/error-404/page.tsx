import { PageMeta } from "@/components/shared/page-meta";
import { useTranslations } from "@/i18n";
import Error404 from "./index";

export default function Error404Page() {
  const t = useTranslations("notFound");

  return (
    <div>
      <PageMeta title={t("message")} />
      <Error404 />
    </div>
  );
}
