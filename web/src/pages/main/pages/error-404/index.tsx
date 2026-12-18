import GridShape from "@/components/shared/grid-shape";
import { Button } from "@/components/ui/button";
import { APP_NAME } from "@/config/app";
import { paths } from "@/config/paths";
import { useTranslations } from "@/i18n";
import { cn } from "@/utils";
import { Link } from "react-router";
import type { Error404Props } from "./types";

const CURRENT_YEAR = new Date().getFullYear();

export default function Error404({ className }: Error404Props) {
  const t = useTranslations("notFound");

  return (
    <div
      className={cn(
        "relative z-1 flex min-h-screen flex-col items-center justify-center overflow-hidden p-6",
        className,
      )}
    >
      <GridShape />
      <div className="mx-auto w-full max-w-60.5 text-center sm:max-w-118">
        <h1 className="mb-8 text-2xl font-bold text-gray-800 xl:text-[64px] dark:text-white/90">
          {t("error")}
        </h1>

        <img
          src="/images/error/404.svg"
          alt="404"
          className="dark:hidden"
          width={472}
          height={152}
        />
        <img
          src="/images/error/404-dark.svg"
          alt="404"
          className="hidden dark:block"
          width={472}
          height={152}
        />

        <p className="mt-10 mb-6 text-base text-gray-700 sm:text-lg dark:text-gray-400">
          {t("message")}
        </p>

        <Button
          size="lg"
          variant="outline"
          className="h-12.5 bg-white"
          nativeButton={false}
          render={<Link to={paths.vueEnsemble} />}
        >
          {t("backHome")}
        </Button>
      </div>

      <p className="absolute inset-s-1/2 bottom-6 -translate-x-1/2 text-center text-sm text-gray-500 rtl:translate-x-1/2 dark:text-gray-400">
        &copy; {CURRENT_YEAR} - {APP_NAME}
      </p>
    </div>
  );
}
