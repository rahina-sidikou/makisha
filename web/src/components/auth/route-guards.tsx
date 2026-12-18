import FullPageLoader from "@/components/shared/full-page-loader";
import { paths } from "@/config/paths";
import { useAuth, useCurrentUser } from "@/contexts";
import AccessDenied from "@/pages/main/pages/access-denied";
import { Navigate, Outlet, useLocation } from "react-router";

/** Pages du tableau de bord : il faut être connecté avec un compte du siège. */
export function RequireAuth() {
  const { status, user } = useAuth();
  const { pathname } = useLocation();

  if (status === "loading") return <FullPageLoader />;

  if (status === "signedOut") {
    return <Navigate to={paths.connexion} replace state={{ from: pathname }} />;
  }

  // Première connexion : le mot de passe remis par le siège doit être remplacé.
  if (user?.motDePasseProvisoire) {
    return <Navigate to={paths.nouveauMotDePasse} replace />;
  }

  return <Outlet />;
}

/** Pages d'administration : réservées à l'administrateur. */
export function RequireAdmin() {
  const { role } = useCurrentUser();

  return role === "administrateur" ? <Outlet /> : <AccessDenied />;
}

/** Pages de connexion : inutiles une fois connecté. */
export function GuestOnly() {
  const { status } = useAuth();
  const { state } = useLocation();

  if (status === "signedIn") {
    const from = (state as { from?: string } | null)?.from;
    return <Navigate to={from ?? paths.vueEnsemble} replace />;
  }

  return <Outlet />;
}
