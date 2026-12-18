-- =====================================================================
-- MAKISHA — module 5 : catalogue, prix et promotions
-- =====================================================================
-- Règles du cahier des charges (section 3.4) :
--   * le commercial ne saisit jamais un prix : la base calcule le prix
--     appliqué (prix de base, palier, promotion) — fonction tarif() ;
--   * palier : selon la quantité, le niveau du revendeur, ou les deux,
--     sur une période ; si plusieurs s'appliquent, le prix le plus bas ;
--   * promotion : sur un produit OU une catégorie, sur une période, avec
--     en option une quantité minimale, un niveau ou une zone ; une seule
--     promotion par ligne, la plus avantageuse pour le revendeur ;
--     - remise en pourcentage ;
--     - remise en montant, par unité ;
--     - prix spécial (prix unitaire imposé) ;
--     - gratuité : « 10 achetés, 1 offert » ;
--   * coût de revient avec date d'effet (déjà en place) : les marges
--     passées restent justes ;
--   * la corbeille (produits, catégories, promotions) est réservée à
--     l'administrateur.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Une promotion vise un produit ou une catégorie (pas les deux, pas aucun)
-- ---------------------------------------------------------------------
alter table public.promotions
  add constraint promotions_une_cible check (num_nonnulls(produit_id, categorie_id) = 1),
  -- « 10 achetés, 1 offert » : il faut savoir combien on offre.
  add constraint promotions_gratuite_complete check (type <> 'gratuite' or quantite_offerte > 0);

create index on public.promotions (produit_id);
create index on public.promotions (categorie_id);
create index on public.promotions (date_debut, date_fin);

-- ---------------------------------------------------------------------
-- 2. Corbeille : administrateur seulement
-- ---------------------------------------------------------------------
create or replace function public.fn_corbeille_admin() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.deleted_at is distinct from old.deleted_at and auth.uid() is not null and not public.est_admin() then
    raise exception 'Seul l''administrateur met à la corbeille ou en sort' using errcode = '42501';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  -- Une ligne de palier se supprime comme on corrige une grille de prix :
  -- elle n'est pas concernée.
  foreach t in array array['produits', 'categories_produit', 'promotions'] loop
    execute format('create trigger trg_corbeille_admin before update on public.%I for each row execute function public.fn_corbeille_admin()', t);
  end loop;
end $$;

-- Codes et noms sans espaces parasites.
create or replace function public.fn_preparer_produit() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.code := upper(btrim(new.code));
  new.nom := btrim(new.nom);
  new.unite := coalesce(nullif(btrim(new.unite), ''), 'unité');
  return new;
end $$;

create trigger trg_preparer_produit before insert or update on public.produits
  for each row execute function public.fn_preparer_produit();

-- ---------------------------------------------------------------------
-- 3. Le prix appliqué
-- ---------------------------------------------------------------------
-- Calcul pour un niveau et une zone : sert au simulateur du tableau de
-- bord et à tarif() ci-dessous. Une promotion d'une zone s'applique à
-- toutes les zones qu'elle contient (région → département → commune).
create or replace function public.tarif_calcule(
  p_produit uuid,
  p_niveau public.niveau_revendeur,
  p_zone uuid,
  p_quantite numeric,
  p_date date default public.aujourdhui()
) returns table (
  prix_base numeric,
  prix_unitaire numeric,
  palier_id uuid,
  promotion_id uuid,
  promotion_nom text,
  promotion_type public.type_promotion,
  remise numeric,
  quantite_gratuite numeric,
  montant numeric
)
language plpgsql stable set search_path = '' as $$
declare
  v_categorie uuid;
  v_palier record;
  v_promo record;
  v_avantage numeric;
  v_meilleur numeric := 0;
begin
  if p_quantite is null or p_quantite <= 0 then
    raise exception 'La quantité doit être supérieure à zéro' using errcode = '22023';
  end if;

  select p.prix_base, p.categorie_id into prix_base, v_categorie
  from public.produits p
  where p.id = p_produit and p.deleted_at is null;
  if not found then
    raise exception 'Produit introuvable' using errcode = 'P0002';
  end if;

  -- Palier : le prix le plus bas parmi ceux qui s'appliquent.
  select pp.id, pp.prix_unitaire into v_palier
  from public.prix_paliers pp
  where pp.produit_id = p_produit
    and pp.deleted_at is null
    and pp.quantite_min <= p_quantite
    and (pp.niveau is null or pp.niveau = p_niveau)
    and p_date >= pp.date_debut
    and (pp.date_fin is null or p_date <= pp.date_fin)
  order by pp.prix_unitaire, pp.quantite_min desc
  limit 1;

  palier_id := v_palier.id;
  prix_unitaire := coalesce(v_palier.prix_unitaire, prix_base);
  remise := 0;
  quantite_gratuite := 0;

  -- Promotion : une seule, la plus avantageuse pour le revendeur.
  for v_promo in
    select pr.id, pr.nom, pr.type, pr.valeur, pr.quantite_min, pr.quantite_offerte
    from public.promotions pr
    where pr.actif and pr.deleted_at is null
      and p_date between pr.date_debut and pr.date_fin
      and (pr.produit_id = p_produit or (pr.produit_id is null and pr.categorie_id = v_categorie))
      and (pr.niveau is null or pr.niveau = p_niveau)
      and pr.quantite_min <= p_quantite
      and (
        pr.zone_id is null
        or pr.zone_id in (
          with recursive ancetres as (
            select z.id, z.parent_id from public.zones z where z.id = p_zone
            union all
            select z.id, z.parent_id from public.zones z join ancetres a on z.id = a.parent_id
          )
          select a.id from ancetres a
        )
      )
  loop
    v_avantage := case v_promo.type
      when 'remise_pourcentage' then round(p_quantite * prix_unitaire * v_promo.valeur / 100)
      when 'remise_montant' then least(v_promo.valeur, prix_unitaire) * p_quantite
      when 'prix_special' then greatest(prix_unitaire - v_promo.valeur, 0) * p_quantite
      when 'gratuite' then floor(p_quantite / v_promo.quantite_min) * v_promo.quantite_offerte * prix_unitaire
    end;

    if v_avantage > v_meilleur then
      v_meilleur := v_avantage;
      promotion_id := v_promo.id;
      promotion_nom := v_promo.nom;
      promotion_type := v_promo.type;
      if v_promo.type = 'gratuite' then
        remise := 0;
        quantite_gratuite := floor(p_quantite / v_promo.quantite_min) * v_promo.quantite_offerte;
      else
        remise := v_avantage;
        quantite_gratuite := 0;
      end if;
    end if;
  end loop;

  montant := round(p_quantite * prix_unitaire - remise, 2);
  return next;
end $$;

-- Le prix pour un revendeur donné (son niveau et sa zone). C'est ce que
-- l'application appliquera à chaque ligne de commande (module 6).
create or replace function public.tarif(
  p_produit uuid,
  p_revendeur uuid,
  p_quantite numeric,
  p_date date default public.aujourdhui()
) returns table (
  prix_base numeric,
  prix_unitaire numeric,
  palier_id uuid,
  promotion_id uuid,
  promotion_nom text,
  promotion_type public.type_promotion,
  remise numeric,
  quantite_gratuite numeric,
  montant numeric
)
language sql stable set search_path = '' as $$
  select t.*
  from public.revendeurs r
  cross join lateral public.tarif_calcule(p_produit, r.niveau, r.zone_id, p_quantite, p_date) t
  where r.id = p_revendeur
$$;

-- ---------------------------------------------------------------------
-- 4. Vues du tableau de bord
-- ---------------------------------------------------------------------
-- Catalogue : chaque produit avec son coût actuel et sa marge (siège
-- seulement : un commercial ne lit pas les coûts, la marge reste vide).
create view public.produits_catalogue with (security_invoker = true) as
select
  p.id,
  p.code,
  p.nom,
  p.traductions,
  p.categorie_id,
  c.nom as categorie_nom,
  p.unite,
  p.conditionnement,
  p.prix_base,
  p.seuil_stock_bas,
  p.suivi_par_lot,
  p.image_url,
  p.actif,
  p.created_at,
  p.deleted_at,
  k.cout_unitaire as cout_actuel,
  k.date_debut as cout_depuis,
  case when k.cout_unitaire is not null then p.prix_base - k.cout_unitaire end as marge,
  case when k.cout_unitaire is not null and p.prix_base > 0
       then round((p.prix_base - k.cout_unitaire) / p.prix_base * 100, 1) end as marge_pct,
  (select count(*) from public.prix_paliers pp
   where pp.produit_id = p.id and pp.deleted_at is null
     and (pp.date_fin is null or pp.date_fin >= public.aujourdhui())) as nb_paliers,
  (select string_agg(pr.nom, ', ' order by pr.date_fin)
   from public.promotions pr
   where pr.actif and pr.deleted_at is null
     and public.aujourdhui() between pr.date_debut and pr.date_fin
     and (pr.produit_id = p.id or (pr.produit_id is null and pr.categorie_id = p.categorie_id))) as promotions_en_cours
from public.produits p
left join public.categories_produit c on c.id = p.categorie_id
left join lateral (
  select cp.cout_unitaire, cp.date_debut
  from public.couts_produits cp
  where cp.produit_id = p.id and cp.date_debut <= public.aujourdhui()
  order by cp.date_debut desc
  limit 1
) k on true;

-- Promotions avec leur cible et leur moment : en cours, à venir, terminée, arrêtée.
create view public.promotions_liste with (security_invoker = true) as
select
  pr.*,
  p.nom as produit_nom,
  p.unite as produit_unite,
  c.nom as categorie_nom,
  z.nom as zone_nom,
  case
    when not pr.actif then 'arretee'
    when public.aujourdhui() < pr.date_debut then 'a_venir'
    when public.aujourdhui() > pr.date_fin then 'terminee'
    else 'en_cours'
  end as moment
from public.promotions pr
left join public.produits p on p.id = pr.produit_id
left join public.categories_produit c on c.id = pr.categorie_id
left join public.zones z on z.id = pr.zone_id;

-- ---------------------------------------------------------------------
-- 5. Droits
-- ---------------------------------------------------------------------
revoke all on public.produits_catalogue, public.promotions_liste from public, anon, authenticated;
grant select on public.produits_catalogue, public.promotions_liste to authenticated;
grant all on public.produits_catalogue, public.promotions_liste to service_role;

revoke all on function public.fn_corbeille_admin() from public, anon, authenticated;
revoke all on function public.fn_preparer_produit() from public, anon, authenticated;
revoke all on function public.tarif_calcule(uuid, public.niveau_revendeur, uuid, numeric, date) from public, anon;
revoke all on function public.tarif(uuid, uuid, numeric, date) from public, anon;
grant execute on function public.fn_corbeille_admin(), public.fn_preparer_produit() to service_role;
grant execute on function
  public.tarif_calcule(uuid, public.niveau_revendeur, uuid, numeric, date),
  public.tarif(uuid, uuid, numeric, date)
to authenticated, service_role;
