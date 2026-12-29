import { GuestOnly, RequireAdmin, RequireAuth } from "@/components/auth/route-guards";
import AppLayout from "@/components/layout/app-layout";
import { commandeNouvellePath, paths, tourneeNouvellePath } from "@/config/paths";
import AlertesPage from "@/pages/main/alertes";
import CartePage from "@/pages/main/carte";
import CataloguePage from "@/pages/main/catalogue";
import CommandesPage from "@/pages/main/commandes";
import DocumentCommandePage from "@/pages/main/commandes/document";
import EntrepotsPage from "@/pages/main/stock/entrepots";
import EtatStocksPage from "@/pages/main/stock/etat";
import InventairePage from "@/pages/main/stock/inventaire";
import LotsPage from "@/pages/main/stock/lots";
import MouvementsPage from "@/pages/main/stock/mouvements";
import TourneesPage from "@/pages/main/tournees";
import TourneeFichePage from "@/pages/main/tournees/fiche";
import TourneeFormulairePage from "@/pages/main/tournees/formulaire";
import CommandeFichePage from "@/pages/main/commandes/fiche";
import CommandeFormulairePage from "@/pages/main/commandes/formulaire";
import ProduitFichePage from "@/pages/main/catalogue/fiche";
import CorbeillePage from "@/pages/main/administration/corbeille";
import JournalPage from "@/pages/main/administration/journal";
import ModesPaiementPage from "@/pages/main/administration/modes-paiement";
import ReglagesPage from "@/pages/main/administration/reglages";
import ZonesPage from "@/pages/main/administration/zones";
import CommerciauxPage from "@/pages/main/commerciaux";
import CreancesPage from "@/pages/main/creances";
import PaiementsPage from "@/pages/main/paiements";
import RecuPaiementPage from "@/pages/main/paiements/recu";
import RelancesPage from "@/pages/main/relances";
import RapportsPage from "@/pages/main/rapports";
import ImprimerRapportPage from "@/pages/main/rapports/imprimer";
import CommercialFichePage from "@/pages/main/commerciaux/fiche";
import HomePage from "@/pages/main/home/page";
import { Error404Page } from "@/pages/main/pages";
import ProfilePage from "@/pages/main/profile/page";
import RelevePage from "@/pages/others/releve";
import PromotionsPage from "@/pages/main/promotions";
import RevendeursPage from "@/pages/main/revendeurs";
import RevendeurFichePage from "@/pages/main/revendeurs/fiche";
import UtilisateursPage from "@/pages/main/utilisateurs";
import {
  AuthLayout,
  ResetPasswordPage,
  SignInPage,
  UpdatePasswordPage,
} from "@/pages/others/auth";
import "flatpickr/dist/flatpickr.css";
import { Route, Routes } from "react-router";

export default function App() {
  return (
    <Routes>
      {/* Tableau de bord : administrateur et superviseur */}
      <Route element={<RequireAuth />}>
        {/* Document imprimable : sans menu ni en-tête */}
        <Route
          path={`${paths.commandes}/:id/document/:type`}
          element={<DocumentCommandePage />}
        />
        <Route path={`${paths.paiements}/:id/recu`} element={<RecuPaiementPage />} />
        <Route path={`${paths.rapports}/imprimer`} element={<ImprimerRapportPage />} />
        <Route element={<AppLayout />}>
          <Route index element={<HomePage />} />
          <Route path={paths.profil} element={<ProfilePage />} />
          <Route path={paths.carte} element={<CartePage />} />
          <Route path={paths.alertes} element={<AlertesPage />} />
          <Route path={paths.revendeurs} element={<RevendeursPage />} />
          <Route path={paths.catalogue} element={<CataloguePage />} />
          <Route
            path={`${paths.catalogue}/:id`}
            element={<ProduitFichePage />}
          />
          <Route path={paths.promotions} element={<PromotionsPage />} />
          <Route path={paths.commandes} element={<CommandesPage />} />
          <Route path={commandeNouvellePath} element={<CommandeFormulairePage />} />
          <Route path={`${paths.commandes}/:id`} element={<CommandeFichePage />} />
          <Route
            path={`${paths.commandes}/:id/modifier`}
            element={<CommandeFormulairePage />}
          />
          <Route
            path={`${paths.revendeurs}/:id`}
            element={<RevendeurFichePage />}
          />
          <Route path={paths.tournees} element={<TourneesPage />} />
          <Route path={tourneeNouvellePath} element={<TourneeFormulairePage />} />
          <Route path={`${paths.tournees}/:id`} element={<TourneeFichePage />} />
          <Route path={`${paths.tournees}/:id/modifier`} element={<TourneeFormulairePage />} />
          <Route path={paths.stockEtat} element={<EtatStocksPage />} />
          <Route path={paths.stockMouvements} element={<MouvementsPage />} />
          <Route path={paths.stockInventaire} element={<InventairePage />} />
          <Route path={paths.stockLots} element={<LotsPage />} />
          <Route path={paths.entrepots} element={<EntrepotsPage />} />
          <Route path={paths.paiements} element={<PaiementsPage />} />
          <Route path={paths.creances} element={<CreancesPage />} />
          <Route path={paths.relances} element={<RelancesPage />} />
          <Route path={paths.rapports} element={<RapportsPage />} />
          <Route path={paths.commerciaux} element={<CommerciauxPage />} />
          <Route
            path={`${paths.commerciaux}/:id`}
            element={<CommercialFichePage />}
          />

          {/* Administration : administrateur seulement */}
          <Route element={<RequireAdmin />}>
            <Route
              path={paths.utilisateurs}
              element={<UtilisateursPage />}
            />
            <Route path={paths.zones} element={<ZonesPage />} />
            <Route path={paths.modesPaiement} element={<ModesPaiementPage />} />
            <Route path={paths.reglages} element={<ReglagesPage />} />
            <Route path={paths.journal} element={<JournalPage />} />
            <Route path={paths.corbeille} element={<CorbeillePage />} />
          </Route>
        </Route>
      </Route>

      {/* Relevé du revendeur : public, ouvert avec son lien secret */}
      <Route path={`${paths.releve}/:jeton`} element={<RelevePage />} />

      {/* Connexion */}
      <Route element={<AuthLayout />}>
        <Route element={<GuestOnly />}>
          <Route path={paths.connexion} element={<SignInPage />} />
          <Route
            path={paths.motDePasseOublie}
            element={<ResetPasswordPage />}
          />
        </Route>
        <Route
          path={paths.nouveauMotDePasse}
          element={<UpdatePasswordPage />}
        />
      </Route>

      <Route path="*" element={<Error404Page />} />
    </Routes>
  );
}
