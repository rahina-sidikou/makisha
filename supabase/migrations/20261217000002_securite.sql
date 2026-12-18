-- =====================================================================
-- MAKISHA — 2/3 : sécurité (qui voit quoi, qui modifie quoi)
-- =====================================================================
--   administrateur : tout, y compris les comptes, les coûts de revient,
--                    les paramètres et le journal d'activité.
--   superviseur    : tout le quotidien (revendeurs, produits, prix, stock,
--                    tournées, validation des paiements).
--   commercial     : ses revendeurs, ses visites, ses commandes, ses
--                    encaissements, son stock embarqué.
--   revendeur      : le rôle existe, mais n'ouvre aucun accès pour l'instant
--                    (pas encore d'écran pour lui).
-- Sans connexion, ou avec un compte non activé, on ne voit rien.
-- On ne supprime pas, on archive (deleted_at) : seule l'administration
-- peut supprimer définitivement.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Droits de base
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

-- Toute table ou fonction ajoutée plus tard reste fermée au public.
alter default privileges in schema public revoke all on tables from public, anon;
alter default privileges in schema public revoke all on functions from public, anon;

-- Lecture des tables et des vues : les règles ci-dessous filtrent les lignes.
grant select on all tables in schema public to authenticated;

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Tables en ajout seul (historique non modifiable) ou tenues par la base.
revoke update, delete on public.mouvements_stock, public.positions_gps from authenticated;
revoke insert, update, delete on public.journal_activite, public.emplacements from authenticated;
revoke insert, delete on public.alertes from authenticated;

grant execute on function
  public.aujourdhui(),
  public.mon_role(),
  public.est_admin(),
  public.est_siege(),
  public.est_commercial(),
  public.est_equipe(),
  public.est_mon_revendeur(uuid),
  public.est_ma_commande(uuid),
  public.est_sur_ma_route(uuid),
  public.est_a_livrer_par_moi(uuid),
  public.commande_modifiable(uuid),
  public.emplacement_est(uuid, public.type_emplacement)
to authenticated;

grant all on all tables in schema public to service_role;
grant all on all functions in schema public to service_role;

-- ---------------------------------------------------------------------
-- 2. Listes de référence
-- ---------------------------------------------------------------------
-- Lecture : toute l'équipe. Modification : le siège.
do $$
declare t text;
begin
  foreach t in array array['zones', 'categories_produit', 'produits', 'prix_paliers', 'promotions', 'lots', 'entrepots'] loop
    execute format('create policy %I on public.%I for select to authenticated using ((select public.est_equipe()))', t || '_lecture', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select public.est_siege()))', t || '_ajout', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select public.est_siege())) with check ((select public.est_siege()))', t || '_modification', t);
  end loop;

  -- Lecture : toute l'équipe. Modification : l'administrateur.
  foreach t in array array['modes_paiement', 'parametres'] loop
    execute format('create policy %I on public.%I for select to authenticated using ((select public.est_equipe()))', t || '_lecture', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select public.est_admin()))', t || '_ajout', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select public.est_admin())) with check ((select public.est_admin()))', t || '_modification', t);
  end loop;
end $$;

-- Coûts de revient (marges) : jamais visibles des commerciaux.
create policy couts_produits_lecture on public.couts_produits for select to authenticated
  using ((select public.est_siege()));
create policy couts_produits_ajout on public.couts_produits for insert to authenticated
  with check ((select public.est_admin()));
create policy couts_produits_modification on public.couts_produits for update to authenticated
  using ((select public.est_admin())) with check ((select public.est_admin()));

-- ---------------------------------------------------------------------
-- 3. Comptes
-- ---------------------------------------------------------------------
create policy profiles_lecture on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.est_siege()));
create policy profiles_ajout on public.profiles for insert to authenticated
  with check ((select public.est_admin()));
-- Chacun modifie sa fiche (nom, téléphone, langue) ; le rôle et le
-- rattachement sont verrouillés par le déclencheur trg_proteger_profil.
create policy profiles_modification on public.profiles for update to authenticated
  using (id = (select auth.uid()) or (select public.est_admin()))
  with check (id = (select auth.uid()) or (select public.est_admin()));

-- ---------------------------------------------------------------------
-- 4. Revendeurs
-- ---------------------------------------------------------------------
-- Un commercial voit son portefeuille, plus les revendeurs de ses tournées
-- et de ses livraisons.
create policy revendeurs_lecture on public.revendeurs for select to authenticated
  using (
    (select public.est_siege())
    or ((select public.est_commercial()) and (commercial_id = (select auth.uid()) or public.est_sur_ma_route(id)))
  );
-- Un commercial crée ses propres prospects (niveau et crédit fixés par le siège).
create policy revendeurs_ajout on public.revendeurs for insert to authenticated
  with check (
    (select public.est_siege())
    or ((select public.est_commercial()) and commercial_id = (select auth.uid()))
  );
create policy revendeurs_modification on public.revendeurs for update to authenticated
  using (
    (select public.est_siege())
    or ((select public.est_commercial()) and commercial_id = (select auth.uid()))
  )
  with check (
    (select public.est_siege())
    or ((select public.est_commercial()) and commercial_id = (select auth.uid()))
  );

-- ---------------------------------------------------------------------
-- 5. Terrain
-- ---------------------------------------------------------------------
create policy journees_agent_lecture on public.journees_agent for select to authenticated
  using ((select public.est_siege()) or agent_id = (select auth.uid()));
create policy journees_agent_ajout on public.journees_agent for insert to authenticated
  with check ((select public.est_equipe()) and agent_id = (select auth.uid()));
create policy journees_agent_modification on public.journees_agent for update to authenticated
  using ((select public.est_siege()) or ((select public.est_commercial()) and agent_id = (select auth.uid())))
  with check ((select public.est_siege()) or ((select public.est_commercial()) and agent_id = (select auth.uid())));

-- Un commercial voit ses visites et tout l'historique de ses revendeurs.
create policy visites_lecture on public.visites for select to authenticated
  using (
    (select public.est_siege())
    or ((select public.est_commercial()) and (agent_id = (select auth.uid()) or public.est_mon_revendeur(revendeur_id)))
  );
create policy visites_ajout on public.visites for insert to authenticated
  with check ((select public.est_equipe()) and agent_id = (select auth.uid()));
create policy visites_modification on public.visites for update to authenticated
  using ((select public.est_siege()) or ((select public.est_commercial()) and agent_id = (select auth.uid())))
  with check ((select public.est_siege()) or ((select public.est_commercial()) and agent_id = (select auth.uid())));

-- Positions GPS : chacun envoie les siennes ; jamais modifiées.
create policy positions_gps_lecture on public.positions_gps for select to authenticated
  using ((select public.est_siege()) or agent_id = (select auth.uid()));
create policy positions_gps_ajout on public.positions_gps for insert to authenticated
  with check ((select public.est_equipe()) and agent_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 6. Commandes
-- ---------------------------------------------------------------------
-- Un commercial voit ses commandes, celles de ses revendeurs et celles
-- qu'il doit livrer.
create policy commandes_lecture on public.commandes for select to authenticated
  using (
    (select public.est_siege())
    or ((select public.est_commercial()) and (
      agent_id = (select auth.uid())
      or public.est_mon_revendeur(revendeur_id)
      or public.est_a_livrer_par_moi(id)
    ))
  );
-- Sur le terrain, une commande ne devient « livrée » que par une livraison
-- validée avec sa preuve (signature ou photo), jamais à la main.
create policy commandes_ajout on public.commandes for insert to authenticated
  with check (
    (select public.est_siege())
    or ((select public.est_commercial()) and agent_id = (select auth.uid()) and statut <> 'livree')
  );
-- Une commande livrée ou annulée ne se corrige plus sur le terrain.
create policy commandes_modification on public.commandes for update to authenticated
  using (
    (select public.est_siege())
    or ((select public.est_commercial()) and agent_id = (select auth.uid()) and statut not in ('livree', 'annulee'))
  )
  with check (
    (select public.est_siege())
    or ((select public.est_commercial()) and agent_id = (select auth.uid()) and statut <> 'livree')
  );

-- Lignes : visibles si la commande l'est.
create policy commande_lignes_lecture on public.commande_lignes for select to authenticated
  using (exists (select 1 from public.commandes c where c.id = commande_id));
create policy commande_lignes_ajout on public.commande_lignes for insert to authenticated
  with check (public.commande_modifiable(commande_id));
create policy commande_lignes_modification on public.commande_lignes for update to authenticated
  using (public.commande_modifiable(commande_id))
  with check (public.commande_modifiable(commande_id));

create policy echeances_lecture on public.echeances for select to authenticated
  using (exists (select 1 from public.commandes c where c.id = commande_id));
create policy echeances_ajout on public.echeances for insert to authenticated
  with check ((select public.est_siege()));
create policy echeances_modification on public.echeances for update to authenticated
  using ((select public.est_siege())) with check ((select public.est_siege()));

create policy documents_lecture on public.documents for select to authenticated
  using (
    (select public.est_siege())
    or exists (select 1 from public.commandes c where c.id = commande_id)
    or exists (select 1 from public.paiements p where p.id = paiement_id)
  );
create policy documents_ajout on public.documents for insert to authenticated
  with check ((select public.est_equipe()) and genere_par = (select auth.uid()));
create policy documents_modification on public.documents for update to authenticated
  using ((select public.est_siege())) with check ((select public.est_siege()));

-- ---------------------------------------------------------------------
-- 7. Tournées et livraisons
-- ---------------------------------------------------------------------
-- Le siège planifie ; le commercial fait avancer sa tournée.
create policy tournees_lecture on public.tournees for select to authenticated
  using ((select public.est_siege()) or ((select public.est_commercial()) and agent_id = (select auth.uid())));
create policy tournees_ajout on public.tournees for insert to authenticated
  with check ((select public.est_siege()));
create policy tournees_modification on public.tournees for update to authenticated
  using ((select public.est_siege()) or ((select public.est_commercial()) and agent_id = (select auth.uid())))
  with check ((select public.est_siege()) or ((select public.est_commercial()) and agent_id = (select auth.uid())));

create policy tournee_arrets_lecture on public.tournee_arrets for select to authenticated
  using (exists (select 1 from public.tournees t where t.id = tournee_id));
create policy tournee_arrets_ajout on public.tournee_arrets for insert to authenticated
  with check ((select public.est_siege()));
create policy tournee_arrets_modification on public.tournee_arrets for update to authenticated
  using (
    (select public.est_siege())
    or ((select public.est_commercial()) and exists (
      select 1 from public.tournees t where t.id = tournee_id and t.agent_id = (select auth.uid())
    ))
  )
  with check (
    (select public.est_siege())
    or ((select public.est_commercial()) and exists (
      select 1 from public.tournees t where t.id = tournee_id and t.agent_id = (select auth.uid())
    ))
  );

create policy livraisons_lecture on public.livraisons for select to authenticated
  using (
    (select public.est_siege())
    or ((select public.est_commercial()) and (
      livreur_id = (select auth.uid())
      or public.est_mon_revendeur(revendeur_id)
      or public.est_ma_commande(commande_id)
    ))
  );
-- Un commercial ne livre que les commandes qu'il voit.
create policy livraisons_ajout on public.livraisons for insert to authenticated
  with check (
    (select public.est_siege())
    or (
      (select public.est_commercial())
      and livreur_id = (select auth.uid())
      and exists (select 1 from public.commandes c where c.id = commande_id)
    )
  );
-- Une livraison validée (avec sa preuve) ne se modifie plus sur le terrain.
create policy livraisons_modification on public.livraisons for update to authenticated
  using (
    (select public.est_siege())
    or ((select public.est_commercial()) and livreur_id = (select auth.uid()) and statut not in ('livree', 'annulee'))
  )
  with check (
    (select public.est_siege())
    or ((select public.est_commercial()) and livreur_id = (select auth.uid()))
  );

create policy livraison_lignes_lecture on public.livraison_lignes for select to authenticated
  using (exists (select 1 from public.livraisons l where l.id = livraison_id));
create policy livraison_lignes_ajout on public.livraison_lignes for insert to authenticated
  with check (
    (select public.est_siege())
    or ((select public.est_commercial()) and exists (
      select 1 from public.livraisons l where l.id = livraison_id and l.livreur_id = (select auth.uid())
    ))
  );
create policy livraison_lignes_modification on public.livraison_lignes for update to authenticated
  using (
    (select public.est_siege())
    or ((select public.est_commercial()) and exists (
      select 1 from public.livraisons l
      where l.id = livraison_id and l.livreur_id = (select auth.uid()) and l.statut not in ('livree', 'annulee')
    ))
  )
  with check (
    (select public.est_siege())
    or ((select public.est_commercial()) and exists (
      select 1 from public.livraisons l where l.id = livraison_id and l.livreur_id = (select auth.uid())
    ))
  );

-- ---------------------------------------------------------------------
-- 8. Stock
-- ---------------------------------------------------------------------
create policy emplacements_lecture on public.emplacements for select to authenticated
  using (
    (select public.est_siege())
    or ((select public.est_commercial()) and (
      id = (select auth.uid()) or type = 'entrepot' or public.est_mon_revendeur(id)
    ))
  );

create policy mouvements_stock_lecture on public.mouvements_stock for select to authenticated
  using (
    (select public.est_siege())
    or ((select public.est_commercial()) and (
      source_id = (select auth.uid())
      or destination_id = (select auth.uid())
      or public.est_mon_revendeur(source_id)
      or public.est_mon_revendeur(destination_id)
    ))
  );
-- Le siège enregistre tous les mouvements (réception, chargement d'un
-- commercial, retour à l'entrepôt, ajustement…).
create policy mouvements_stock_ajout_siege on public.mouvements_stock for insert to authenticated
  with check ((select public.est_siege()) and effectue_par = (select auth.uid()));
-- Le commercial ne touche qu'à son stock embarqué : il livre un revendeur,
-- reprend un retour ou déclare une perte.
create policy mouvements_stock_ajout_commercial on public.mouvements_stock for insert to authenticated
  with check (
    (select public.est_commercial())
    and effectue_par = (select auth.uid())
    and (
      (type = 'livraison' and source_id = (select auth.uid()) and public.emplacement_est(destination_id, 'revendeur'))
      or (type = 'retour' and destination_id = (select auth.uid()) and public.emplacement_est(source_id, 'revendeur'))
      or (type = 'perte' and source_id = (select auth.uid()) and destination_id is null)
    )
  );

create policy releves_stock_lecture on public.releves_stock for select to authenticated
  using (
    (select public.est_siege())
    or ((select public.est_commercial()) and (agent_id = (select auth.uid()) or public.est_mon_revendeur(revendeur_id)))
  );
create policy releves_stock_ajout on public.releves_stock for insert to authenticated
  with check ((select public.est_equipe()) and agent_id = (select auth.uid()));
create policy releves_stock_modification on public.releves_stock for update to authenticated
  using ((select public.est_siege()) or ((select public.est_commercial()) and agent_id = (select auth.uid())))
  with check ((select public.est_siege()) or ((select public.est_commercial()) and agent_id = (select auth.uid())));

create policy releve_stock_lignes_lecture on public.releve_stock_lignes for select to authenticated
  using (exists (select 1 from public.releves_stock r where r.id = releve_id));
create policy releve_stock_lignes_ajout on public.releve_stock_lignes for insert to authenticated
  with check (
    (select public.est_equipe())
    and exists (select 1 from public.releves_stock r where r.id = releve_id and r.agent_id = (select auth.uid()))
  );
create policy releve_stock_lignes_modification on public.releve_stock_lignes for update to authenticated
  using (
    (select public.est_siege())
    or ((select public.est_commercial()) and exists (
      select 1 from public.releves_stock r where r.id = releve_id and r.agent_id = (select auth.uid())
    ))
  )
  with check (
    (select public.est_siege())
    or ((select public.est_commercial()) and exists (
      select 1 from public.releves_stock r where r.id = releve_id and r.agent_id = (select auth.uid())
    ))
  );

-- ---------------------------------------------------------------------
-- 9. Paiements et crédit
-- ---------------------------------------------------------------------
create policy paiements_lecture on public.paiements for select to authenticated
  using (
    (select public.est_siege())
    or ((select public.est_commercial()) and (encaisse_par = (select auth.uid()) or public.est_mon_revendeur(revendeur_id)))
  );
-- Un commercial enregistre un encaissement « en attente » ; c'est le siège
-- qui le confirme ou le rejette. Une fois validé, il ne le modifie plus.
create policy paiements_ajout on public.paiements for insert to authenticated
  with check (
    (select public.est_siege())
    or (
      (select public.est_commercial())
      and encaisse_par = (select auth.uid())
      and statut = 'en_attente'
      and valide_par is null
    )
  );
create policy paiements_modification on public.paiements for update to authenticated
  using (
    (select public.est_siege())
    or ((select public.est_commercial()) and encaisse_par = (select auth.uid()) and statut = 'en_attente')
  )
  with check (
    (select public.est_siege())
    or (
      (select public.est_commercial())
      and encaisse_par = (select auth.uid())
      and statut = 'en_attente'
      and valide_par is null
    )
  );

create policy paiement_affectations_lecture on public.paiement_affectations for select to authenticated
  using (exists (select 1 from public.paiements p where p.id = paiement_id));
create policy paiement_affectations_ajout on public.paiement_affectations for insert to authenticated
  with check (
    (select public.est_siege())
    or ((select public.est_commercial()) and exists (
      select 1 from public.paiements p
      where p.id = paiement_id and p.encaisse_par = (select auth.uid()) and p.statut = 'en_attente'
    ))
  );
create policy paiement_affectations_modification on public.paiement_affectations for update to authenticated
  using (
    (select public.est_siege())
    or ((select public.est_commercial()) and exists (
      select 1 from public.paiements p
      where p.id = paiement_id and p.encaisse_par = (select auth.uid()) and p.statut = 'en_attente'
    ))
  )
  with check (
    (select public.est_siege())
    or ((select public.est_commercial()) and exists (
      select 1 from public.paiements p
      where p.id = paiement_id and p.encaisse_par = (select auth.uid()) and p.statut = 'en_attente'
    ))
  );

create policy relances_lecture on public.relances for select to authenticated
  using ((select public.est_siege()) or public.est_mon_revendeur(revendeur_id));
create policy relances_ajout on public.relances for insert to authenticated
  with check ((select public.est_siege()));
create policy relances_modification on public.relances for update to authenticated
  using ((select public.est_siege())) with check ((select public.est_siege()));

-- ---------------------------------------------------------------------
-- 10. Alertes et journal
-- ---------------------------------------------------------------------
-- Les alertes sont créées par la base ; le siège les traite.
create policy alertes_lecture on public.alertes for select to authenticated
  using (
    (select public.est_siege())
    or ((select public.est_commercial()) and (agent_id = (select auth.uid()) or public.est_mon_revendeur(revendeur_id)))
  );
create policy alertes_modification on public.alertes for update to authenticated
  using ((select public.est_siege())) with check ((select public.est_siege()));

create policy journal_activite_lecture on public.journal_activite for select to authenticated
  using ((select public.est_admin()));

-- ---------------------------------------------------------------------
-- 11. Suppression définitive : administrateur uniquement
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  for t in
    select tablename from pg_tables
    where schemaname = 'public'
      and tablename not in ('profiles', 'emplacements', 'mouvements_stock', 'positions_gps', 'journal_activite', 'alertes')
  loop
    execute format('create policy %I on public.%I for delete to authenticated using ((select public.est_admin()))', t || '_suppression', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 12. Temps réel (carte et tableau de bord)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.positions_gps, public.journees_agent, public.visites, public.commandes,
      public.livraisons, public.paiements, public.alertes;
  end if;
end $$;
