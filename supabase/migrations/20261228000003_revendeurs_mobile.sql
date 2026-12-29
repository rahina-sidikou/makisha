-- =====================================================================
-- Module 12.3 : revendeurs sur le téléphone (cahier, 3.2 et 5.2)
-- =====================================================================
-- Le commercial crée ses revendeurs sur place (niveau « nouveau », crédit
-- à 0, rattachés à lui : règles déjà posées au module 4). Il manquait
-- l'accès à la photo du point de vente, prise à la création.

create or replace function public.preuve_accessible(p_chemin text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.est_siege() or (
    public.est_commercial()
    and (
      (p_chemin ~ '^livraisons/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
        and exists (
          select 1 from public.livraisons l
          where l.id = substring(p_chemin from 12 for 36)::uuid and l.livreur_id = auth.uid()
        ))
      or (p_chemin ~ '^visites/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
        and exists (
          select 1 from public.visites v
          where v.id = substring(p_chemin from 9 for 36)::uuid and v.agent_id = auth.uid()
        ))
      -- Photo d'un point de vente de son portefeuille.
      or (p_chemin ~ '^revendeurs/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
        and exists (
          select 1 from public.revendeurs r
          where r.id = substring(p_chemin from 12 for 36)::uuid and r.commercial_id = auth.uid()
        ))
    )
  )
$$;
