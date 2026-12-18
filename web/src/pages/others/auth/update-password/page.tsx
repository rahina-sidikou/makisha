import { PageMeta } from "@/components/shared/page-meta";
import { useTranslations } from "@/i18n";
import UpdatePassword from "./index";

export default function UpdatePasswordPage() {
  const t = useTranslations("auth.updatePassword");

  return (
    <>
      <PageMeta title={t("title")} />
      <UpdatePassword />
    </>
  );
}
