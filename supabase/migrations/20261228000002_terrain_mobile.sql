-- =====================================================================
-- Module 12.2 : journée et visites sur le téléphone (cahier, 3.11 et 5.2)
-- =====================================================================
-- Les règles des journées, positions et visites existent depuis le
-- module 3 ; le téléphone les envoie telles quelles, avec ses propres
-- identifiants (un envoi répété n'est créé qu'une fois). Il ne manquait
-- que l'accès aux photos de visite : la boutique, prise quand le passage
-- n'est pas confirmé.

-- Une preuve se lit et s'ajoute par le siège, ou par le commercial à qui
-- elle appartient : sa livraison, ou sa visite.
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
    )
  )
$$;
