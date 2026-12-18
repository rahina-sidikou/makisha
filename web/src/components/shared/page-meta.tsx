import { APP_NAME } from "@/config/app";
import { Helmet } from "react-helmet-async";

export function PageMeta({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <Helmet>
      <title>{`${title} | ${APP_NAME}`}</title>
      {description && <meta name="description" content={description} />}
    </Helmet>
  );
}
