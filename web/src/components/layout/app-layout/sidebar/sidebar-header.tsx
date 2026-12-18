import Logo from "@/components/shared/logo";
import { SidebarHeader } from "@/components/ui/sidebar";
import { APP_NAME } from "@/config/app";
import { paths } from "@/config/paths";
import { cn } from "@/utils";
import { Link } from "react-router";

interface AppSidebarHeaderProps {
  showContent: boolean;
}

export default function AppSidebarHeader({
  showContent,
}: AppSidebarHeaderProps) {
  return (
    <SidebarHeader className="px-5 pt-5 pb-8">
      <Link
        to={paths.vueEnsemble}
        aria-label={APP_NAME}
        className={cn(
          "flex h-10 items-center",
          !showContent ? "justify-center" : "justify-start",
        )}
      >
        <Logo iconOnly={!showContent} />
      </Link>
    </SidebarHeader>
  );
}
