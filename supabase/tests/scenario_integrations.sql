-- Scénario du module 14 (branchements externes), joué après scenario.sql dans
-- la même base : on reprend ses outils (test.v) et ses comptes (admin, sup, c1).
create table test.depart as select coalesce(max(n), 0) as n from test.resultats;
insert into test.ids (nom) values
  ('rvi1'), ('rvi2'), ('cmdi1'), ('cmdi2'), ('cmdi3'),
  ('reli1'), ('reli2'), ('reli3'), ('reli4'), ('reli5'), ('reli6'),
  ('paii1'), ('paii2'), ('paii3'), ('paii4'), ('paii5');

-- Comme test.v, avec en plus le rôle des fonctions Edge (service_role).
create function test.vs(p_libelle text, p_qui text, p_sql text, p_attendu text) returns void
language plpgsql as $$
declare
  v_sql text := p_sql;
  v text;
  r record;
begin
  if p_qui <> 'service_role' then
    perform test.v(p_libelle, p_qui, p_sql, p_attendu);
    return;
  end if;
  for r in select nom, id from test.ids order by length(nom) desc loop
    v_sql := replace(v_sql, ':' || r.nom, quote_literal(r.id));
  end loop;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('role', 'service_role', true);
  begin
    execute v_sql into v;
  exception when others then
    v := 'ERREUR ' || sqlstate;
    raise notice '% -> % %', p_libelle, sqlstate, sqlerrm;
  end;
  perform set_config('role', 'none', true);
  insert into test.resultats (ok, libelle, obtenu, attendu)
  values (v is not distinct from p_attendu, p_libelle, v, p_attendu);
end $$;

-- Les jetons des liens de consultation, créés par le siège (montrés une seule fois).
create table test.jetons (nom text primary key, jeton text not null);
create function test.lien(p_nom text, p_revendeur text) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', (select id::text from test.ids where nom = 'sup'), true);
  insert into test.jetons (nom, jeton)
  values (p_nom, public.creer_lien_consultation((select id from test.ids where nom = p_revendeur)) ->> 'jeton')
  on conflict (nom) do update set jeton = excluded.jeton;
  perform set_config('request.jwt.claim.sub', '', true);
end $$;
create function test.jeton(p_nom text) returns text
language sql as $$ select jeton from test.jetons where nom = p_nom $$;

-- ------------------------------------------------------------ réglages
select test.v('Branchements : tous éteints au départ', 'sup', $$
  select string_agg(cle || '=' || valeur::text, ',' order by cle) from public.parametres where cle like 'integration\_%'$$,
  'integration_consultation=false,integration_consultation_jours=90,integration_mobile_money=false,integration_sms=false,integration_whatsapp=false');
select test.v('Branchement : « oui » ou « non », pas un texte', 'admin',
  $$update public.parametres set valeur = '"oui"' where cle = 'integration_sms'$$, 'ERREUR 23514');
select test.v('Durée des liens : 1 à 365 jours', 'admin',
  $$update public.parametres set valeur = '400' where cle = 'integration_consultation_jours'$$, 'ERREUR 23514');
select test.v('Superviseur : n''allume pas un branchement', 'sup',
  $$with x as (update public.parametres set valeur = 'true' where cle = 'integration_sms' returning 1) select count(*) from x$$, '0');

-- ------------------------------------------------------- jeu d'essai
select test.v('Deux revendeurs du commercial', 'sup', $$
  with x as (insert into public.revendeurs (id, nom, telephone, commercial_id, plafond_credit, delai_paiement_jours, zone_id)
    values (:rvi1, 'Boutique Intégration', '97000001', :c1, 777000, 10, (select id from public.zones where nom = 'Niamey II')),
           (:rvi2, 'Dépôt Voisin', '97000002', :c1, 0, 0, (select id from public.zones where nom = 'Niamey II'))
    returning 1) select count(*) from x$$, '2');
select test.v('… une commande en retard chez chacun, une à venir chez le premier', 'sup', $$
  with a as (insert into public.commandes (id, revendeur_id, agent_id, date_echeance) values
      (:cmdi1, :rvi1, :c1, public.aujourdhui() - 5), (:cmdi2, :rvi2, :c1, public.aujourdhui() - 5),
      (:cmdi3, :rvi1, :c1, public.aujourdhui() + 20) returning id),
       b as (insert into public.commande_lignes (commande_id, produit_id, quantite, prix_unitaire) select id, :prod, 3, 0 from a returning 1)
  select count(*) from b$$, '3');

-- ------------------------------------------------------------ droits
select test.v('Commercial : ne prend pas les relances à envoyer', 'c1',
  $$select public.fn_relances_a_envoyer(array['whatsapp'])$$, 'ERREUR 42501');
select test.v('Commercial : ne note pas le résultat d''un envoi', 'c1',
  $$select public.fn_resultat_envoi_relance(gen_random_uuid(), true)$$, 'ERREUR 42501');
select test.v('Sans connexion : pas de notification d''opérateur', 'anon',
  $$select public.fn_recevoir_notification_mobile_money('{}')$$, 'ERREUR 42501');
select test.v('Commercial : pas de notification d''opérateur', 'c1',
  $$select public.fn_recevoir_notification_mobile_money('{}')$$, 'ERREUR 42501');
select test.v('Superviseur : ne rapproche pas à la place de l''opérateur', 'sup',
  $$select public.fn_rapprocher_notification_mobile_money(gen_random_uuid())$$, 'ERREUR 42501');
select test.v('… ni la reprise des notifications', 'sup',
  $$select public.fn_rapprocher_notifications_en_attente()$$, 'ERREUR 42501');
select test.v('Sans connexion : ne crée pas de lien', 'anon',
  $$select public.creer_lien_consultation(:rvi1)$$, 'ERREUR 42501');
select test.v('Commercial : ne crée pas de lien', 'c1',
  $$select public.creer_lien_consultation(:rvi1)$$, 'ERREUR 42501');
select test.v('Sans connexion : aucune des nouvelles tables', 'anon',
  $$select count(*) from public.notifications_mobile_money$$, 'ERREUR 42501');
select test.v('… ni les liens', 'anon', $$select count(*) from public.liens_consultation$$, 'ERREUR 42501');
select test.v('Superviseur : n''écrit pas de notification à la main', 'sup', $$
  insert into public.notifications_mobile_money (operateur, mode_code, reference_transaction, montant) values ('airtel', 'airtel_money', 'X', 1)$$,
  'ERREUR 42501');
select test.v('Superviseur : ne lit pas l''empreinte des jetons', 'sup',
  $$select count(jeton_hache) from public.liens_consultation$$, 'ERREUR 42501');

-- ----------------------------------------------- relances automatiques
select test.v('Relances : une WhatsApp, un SMS, un appel, une pour demain', 'sup', $$
  with x as (insert into public.relances (id, revendeur_id, commande_id, canal, destinataire, message, planifiee_le) values
    (:reli1, :rvi1, :cmdi1, 'whatsapp', '97000001', 'Bonjour, il reste à payer', now() - interval '1 hour'),
    (:reli2, :rvi1, :cmdi3, 'sms', '97000001', 'Rappel de l''échéance', now() - interval '1 hour'),
    (:reli3, :rvi1, :cmdi1, 'appel', '97000001', 'Appeler le gérant', now() - interval '1 hour'),
    (:reli4, :rvi1, :cmdi3, 'whatsapp', '97000001', 'Rappel de l''échéance', now() + interval '1 day'),
    (:reli5, :rvi2, :cmdi2, 'whatsapp', '97000002', 'Bonjour, il reste à payer', now() - interval '1 hour')
    returning 1) select count(*) from x$$, '5');
select test.vs('Envoi automatique éteint : rien n''est pris', 'service_role',
  $$select jsonb_array_length(public.fn_relances_a_envoyer(array['sms', 'whatsapp']))$$, '0');
select test.v('L''administrateur allume WhatsApp et SMS', 'admin', $$
  with x as (update public.parametres set valeur = 'true' where cle in ('integration_whatsapp', 'integration_sms') returning 1) select count(*) from x$$, '2');
select test.vs('Seul le canal branché par la fonction Edge est pris, avec ce qu''il faut pour un modèle WhatsApp', 'service_role', $$
  with r as (select e from jsonb_array_elements(public.fn_relances_a_envoyer(array['whatsapp'])) e)
  select (select bool_or(e ->> 'id' = :reli1::text) from r) || '/' || (select coalesce(bool_or(e ->> 'id' = :reli2::text), false) from r)
    || '/' || (select string_agg(k, ',' order by k) from r, jsonb_object_keys(r.e) k where r.e ->> 'id' = :reli5::text)$$,
  'true/false/avant_echeance,canal,commande_numero,date_echeance,destinataire,id,jours_retard,langue,message,reste_du,revendeur_nom');
select test.vs('Une relance prise ne l''est pas une deuxième fois', 'service_role', $$
  select coalesce(bool_or(e ->> 'id' in (:reli1::text, :reli5::text)), false)
  from jsonb_array_elements(public.fn_relances_a_envoyer(array['whatsapp'])) e$$, 'false');
select test.vs('Ni un appel, ni une relance de demain', 'service_role', $$
  select coalesce(bool_or(e ->> 'id' in (:reli3::text, :reli4::text)), false)
  from jsonb_array_elements(public.fn_relances_a_envoyer(array['appel', 'sms', 'whatsapp'])) e$$, 'false');
select test.vs('Accepté par le fournisseur : « envoyée »', 'service_role',
  $$select public.fn_resultat_envoi_relance(:reli1, true, 'wamid.123')$$, 'envoyee');
select test.vs('… avec sa référence et l''heure d''envoi', 'service_role',
  $$select statut || '/' || reference_fournisseur || '/' || (envoyee_le is not null) from public.relances where id = :reli1$$,
  'envoyee/wamid.123/true');
select test.vs('… le résultat noté deux fois ne change rien', 'service_role',
  $$select public.fn_resultat_envoi_relance(:reli1, false, null, 'Erreur')$$, 'envoyee');
select test.vs('… l''appel prévu le même jour pour cette commande est annulé (déjà relancé)', 'service_role',
  $$select statut || '/' || erreur from public.relances where id = :reli3$$, 'annulee/Déjà relancé');
select test.vs('Le SMS a été pris avec le reste', 'service_role',
  $$select statut || '/' || envoi_essais || '/' || (envoi_pris_le is not null) from public.relances where id = :reli2$$, 'planifiee/1/true');
select test.vs('Panne passagère du fournisseur : la relance reste à envoyer', 'service_role',
  $$select public.fn_resultat_envoi_relance(:reli2, false, null, 'Délai dépassé', false)$$, 'planifiee');
select test.vs('… le motif est noté', 'service_role',
  $$select statut || '/' || erreur from public.relances where id = :reli2$$, 'planifiee/Délai dépassé');
select test.v('… (15 minutes passent)', 'postgres', $$
  with x as (update public.relances set envoi_pris_le = now() - interval '20 minutes' where id = :reli2 returning 1) select count(*) from x$$, '1');
select test.vs('… elle est reprise', 'service_role', $$
  select coalesce(bool_or(e ->> 'id' = :reli2::text), false) from jsonb_array_elements(public.fn_relances_a_envoyer(array['sms'])) e$$, 'true');
select test.vs('… nouvelle panne passagère', 'service_role',
  $$select public.fn_resultat_envoi_relance(:reli2, false, null, 'Délai dépassé', false)$$, 'planifiee');
select test.v('… (15 minutes passent)', 'postgres', $$
  with x as (update public.relances set envoi_pris_le = now() - interval '20 minutes' where id = :reli2 returning 1) select count(*) from x$$, '1');
select test.vs('… reprise une troisième fois', 'service_role', $$
  select coalesce(bool_or(e ->> 'id' = :reli2::text), false) from jsonb_array_elements(public.fn_relances_a_envoyer(array['sms'])) e$$, 'true');
select test.vs('… au 3e essai manqué, elle échoue', 'service_role',
  $$select public.fn_resultat_envoi_relance(:reli2, false, null, 'Délai dépassé', false)$$, 'echouee');
select test.vs('… vérification', 'service_role',
  $$select statut || '/' || envoi_essais || '/' || (envoi_pris_le is null) from public.relances where id = :reli2$$, 'echouee/3/true');
select test.vs('Refus définitif (numéro invalide) : « échouée »', 'service_role',
  $$select public.fn_resultat_envoi_relance(:reli5, false, null, 'Numéro invalide')$$, 'echouee');
select test.vs('… avec le motif', 'service_role', $$select erreur from public.relances where id = :reli5$$, 'Numéro invalide');
select test.v('Relance prise, puis la commande est payée au bureau', 'sup', $$
  with x as (insert into public.relances (id, revendeur_id, commande_id, canal, destinataire, message, planifiee_le)
    values (:reli6, :rvi2, :cmdi2, 'sms', '97000002', 'Bonjour, il reste à payer', now() - interval '1 hour') returning 1)
  select count(*) from x$$, '1');
select test.vs('… (prise par l''envoi)', 'service_role', $$
  select bool_or(e ->> 'id' = :reli6::text) from jsonb_array_elements(public.fn_relances_a_envoyer(array['sms'])) e$$, 'true');
select test.v('… (paiement de toute la commande)', 'sup', $$
  select public.enregistrer_paiement(jsonb_build_object('revendeur_id', :rvi2, 'montant', (select montant_total from public.commandes where id = :cmdi2), 'mode_code', 'especes'),
    jsonb_build_array(jsonb_build_object('commande_id', :cmdi2, 'montant', (select montant_total from public.commandes where id = :cmdi2)))) is not null$$, 'true');
select test.vs('… la relance est annulée et le reste, même si le fournisseur l''a acceptée', 'service_role',
  $$select public.fn_resultat_envoi_relance(:reli6, true, 'SMS-9') || '/' || (select statut::text from public.relances where id = :reli6)$$,
  'annulee/annulee');

-- -------------------------------------------- vérification du Mobile Money
select test.v('Le commercial encaisse 4 transactions Mobile Money (en attente)', 'c1', $$
  with x as (insert into public.paiements (id, revendeur_id, montant, mode_code, reference_transaction, telephone_payeur, encaisse_par, recu_url) values
    (:paii1, :rvi1, 5000, 'airtel_money', 'MM14-001', '97000001', :c1, 'recus/mm14-1.jpg'),
    (:paii2, :rvi1, 7000, 'airtel_money', 'MM14-002', null, :c1, 'recus/mm14-2.jpg'),
    (:paii3, :rvi1, 8000, 'airtel_money', 'MM14-003', null, :c1, 'recus/mm14-3.jpg'),
    (:paii4, :rvi1, 2000, 'moov_money', 'MM14-005', '97000001', :c1, 'recus/mm14-5.jpg')
    returning 1) select count(*) from x$$, '4');
select test.vs('Vérification éteinte : notification gardée, non rapprochée', 'service_role', $$
  select public.fn_recevoir_notification_mobile_money(jsonb_build_object('operateur', 'airtel', 'identifiant_operateur', 'N-1',
    'mode_code', 'airtel_money', 'reference_transaction', 'mm14-001', 'montant', 5000, 'telephone', '+227 97 00 00 01',
    'contenu', jsonb_build_object('transaction', 'MM14-001'))) ->> 'statut'$$, 'non_rapprochee');
select test.vs('… l''encaissement reste en attente', 'service_role',
  $$select statut::text from public.paiements where id = :paii1$$, 'en_attente');
select test.v('L''administrateur allume la vérification automatique', 'admin', $$
  with x as (update public.parametres set valeur = 'true' where cle = 'integration_mobile_money' returning 1) select count(*) from x$$, '1');
select test.vs('Reprise des notifications de la semaine', 'service_role',
  $$select public.fn_rapprocher_notifications_en_attente()$$, '1');
select test.vs('… même montant, même référence (casse et espaces mis à part) : confirmé, sans « confirmé par »', 'service_role', $$
  select (select statut || '/' || (valide_par is null) || '/' || (valide_le is not null) from public.paiements where id = :paii1)
    || '/' || (select statut || '/' || (paiement_id = :paii1) from public.notifications_mobile_money where identifiant_operateur = 'N-1')$$,
  'confirme/true/true/rapprochee/true');
select test.vs('Notification à l''arrivée : rapprochée tout de suite', 'service_role', $$
  select public.fn_recevoir_notification_mobile_money(jsonb_build_object('operateur', 'airtel', 'identifiant_operateur', 'N-2',
    'mode_code', 'airtel_money', 'reference_transaction', 'MM14-002', 'montant', 7000)) ->> 'statut'$$, 'rapprochee');
select test.vs('… encaissement confirmé', 'service_role', $$select statut::text from public.paiements where id = :paii2$$, 'confirme');
select test.vs('Montant différent : jamais confirmé', 'service_role', $$
  select public.fn_recevoir_notification_mobile_money(jsonb_build_object('operateur', 'airtel', 'identifiant_operateur', 'N-3',
    'mode_code', 'airtel_money', 'reference_transaction', 'MM14-003', 'montant', 8500)) ->> 'statut'$$, 'non_rapprochee');
select test.vs('… l''encaissement reste en attente, le siège sait pourquoi', 'service_role', $$
  select (select statut::text from public.paiements where id = :paii3)
    || '/' || (select motif from public.notifications_mobile_money where identifiant_operateur = 'N-3')$$,
  'en_attente/Montant différent : 8 500 FCFA reçus par l''opérateur, 8 000 FCFA saisis');
select test.vs('… même à la reprise suivante', 'service_role', $$select public.fn_rapprocher_notifications_en_attente()$$, '0');
select test.vs('… vérification', 'service_role', $$select statut::text from public.paiements where id = :paii3$$, 'en_attente');
select test.vs('La même notification renvoyée : gardée une seule fois', 'service_role', $$
  select public.fn_recevoir_notification_mobile_money(jsonb_build_object('operateur', 'airtel', 'identifiant_operateur', 'N-2',
    'mode_code', 'airtel_money', 'reference_transaction', 'MM14-002', 'montant', 7000)) ->> 'renvoi'$$, 'true');
select test.vs('… vérification', 'service_role',
  $$select count(*) from public.notifications_mobile_money where identifiant_operateur = 'N-2'$$, '1');
select test.vs('La même transaction notifiée à nouveau : doublon', 'service_role', $$
  select public.fn_recevoir_notification_mobile_money(jsonb_build_object('operateur', 'airtel', 'identifiant_operateur', 'N-2bis',
    'mode_code', 'airtel_money', 'reference_transaction', 'MM14-002', 'montant', 7000)) ->> 'statut'$$, 'doublon');
select test.vs('… l''encaissement n''a été confirmé qu''une fois', 'service_role', $$
  select count(*) from public.journal_activite where table_nom = 'paiements' and enregistrement_id = :paii2::text$$, '1');
select test.vs('Une notification déjà rapprochée ne se rapproche pas deux fois', 'service_role', $$
  select public.fn_rapprocher_notification_mobile_money((select id from public.notifications_mobile_money where identifiant_operateur = 'N-2'))$$,
  'rapprochee');
select test.vs('… vérification', 'service_role', $$
  select count(*) from public.journal_activite where table_nom = 'paiements' and enregistrement_id = :paii2::text$$, '1');
select test.vs('Notification avant la saisie du commercial : en attente (heure illisible tolérée)', 'service_role', $$
  select public.fn_recevoir_notification_mobile_money(jsonb_build_object('operateur', 'airtel', 'identifiant_operateur', 'N-4',
    'mode_code', 'airtel_money', 'reference_transaction', 'MM14-004', 'montant', 3000, 'effectuee_le', 'hier')) ->> 'statut'$$,
  'non_rapprochee');
select test.v('… le commercial envoie sa saisie plus tard', 'c1', $$
  with x as (insert into public.paiements (id, revendeur_id, montant, mode_code, reference_transaction, encaisse_par, recu_url)
    values (:paii5, :rvi1, 3000, 'airtel_money', 'MM14-004', :c1, 'recus/mm14-4.jpg') returning statut) select statut::text from x$$, 'en_attente');
select test.vs('… reprise suivante', 'service_role', $$select public.fn_rapprocher_notifications_en_attente()$$, '1');
select test.vs('… confirmé', 'service_role', $$select statut::text from public.paiements where id = :paii5$$, 'confirme');
select test.vs('Téléphone du payeur différent : non rapprochée', 'service_role', $$
  select public.fn_recevoir_notification_mobile_money(jsonb_build_object('operateur', 'moov', 'identifiant_operateur', 'N-5',
    'mode_code', 'moov_money', 'reference_transaction', 'MM14-005', 'montant', 2000, 'telephone', '22796999999')) ->> 'statut'$$,
  'non_rapprochee');
select test.vs('… vérification', 'service_role', $$select statut::text from public.paiements where id = :paii4$$, 'en_attente');
select test.vs('Mode sans référence (espèces) : refusé', 'service_role', $$
  select public.fn_recevoir_notification_mobile_money(jsonb_build_object('operateur', 'airtel', 'mode_code', 'especes',
    'reference_transaction', 'MM14-X', 'montant', 1))$$, 'ERREUR 22023');
select test.vs('Montant en texte : refusé', 'service_role', $$
  select public.fn_recevoir_notification_mobile_money(jsonb_build_object('operateur', 'airtel', 'mode_code', 'airtel_money',
    'reference_transaction', 'MM14-X', 'montant', '1000'))$$, 'ERREUR 22023');
select test.v('Le siège voit les notifications non rapprochées', 'sup', $$
  select string_agg(reference_transaction, ',' order by reference_transaction) from public.notifications_mobile_money_liste
  where statut = 'non_rapprochee' and reference_transaction like 'MM14-%'$$, 'MM14-003,MM14-005');
select test.v('… avec l''encaissement concerné', 'sup', $$
  select paiement_numero is not null and paiement_montant = 8000 and revendeur_nom = 'Boutique Intégration'
  from public.notifications_mobile_money_liste where reference_transaction = 'MM14-003'$$, 'true');
select test.v('Le commercial ne les voit pas', 'c1', $$select count(*) from public.notifications_mobile_money_liste$$, '0');
select test.v('Commercial : ne classe pas une notification', 'c1', $$
  select public.classer_notification_mobile_money((select id from public.notifications_mobile_money where identifiant_operateur = 'N-3'))$$,
  'ERREUR 42501');
select test.v('Le siège classe une notification traitée', 'sup', $$
  select public.classer_notification_mobile_money((select id from public.notifications_mobile_money where identifiant_operateur = 'N-5'))::text || 'fait'$$,
  'fait');
select test.v('… vérification', 'sup', $$
  select statut || '/' || (classee_par = :sup) from public.notifications_mobile_money where identifiant_operateur = 'N-5'$$, 'classee/true');
select test.v('… pas deux fois', 'sup', $$
  select public.classer_notification_mobile_money((select id from public.notifications_mobile_money where identifiant_operateur = 'N-5'))$$,
  'ERREUR 23514');
select test.v('Encaissement rejeté par le siège', 'sup', $$
  with x as (update public.paiements set statut = 'rejete', motif_rejet = 'Montant faux' where id = :paii3 returning 1) select count(*) from x$$, '1');
select test.vs('… une nouvelle notification ne le confirme pas', 'service_role', $$
  select (public.fn_recevoir_notification_mobile_money(jsonb_build_object('operateur', 'airtel', 'identifiant_operateur', 'N-3bis',
    'mode_code', 'airtel_money', 'reference_transaction', 'MM14-003', 'montant', 8000)) ->> 'statut')
    || '/' || (select statut::text from public.paiements where id = :paii3)$$, 'non_rapprochee/rejete');

-- ------------------------------------------------- liens de consultation
select test.v('Liens éteints : le siège ne peut pas en créer', 'sup',
  $$select public.creer_lien_consultation(:rvi1)$$, 'ERREUR 23514');
select test.v('L''administrateur allume les liens de consultation', 'admin', $$
  with x as (update public.parametres set valeur = 'true' where cle = 'integration_consultation' returning 1) select count(*) from x$$, '1');
select test.v('Le siège crée un lien : jeton montré une fois, valable 90 jours', 'sup', $$
  select (l ->> 'jeton' ~ '^[A-Za-z0-9_-]{43}$') || '/' || ((l ->> 'expire_le')::timestamptz::date - current_date)
  from public.creer_lien_consultation(:rvi1) l$$, 'true/90');
select test.lien('j1', 'rvi1');
select test.v('Un nouveau lien remplace l''ancien', 'sup', $$
  select count(*) filter (where actif) || '/' || count(*) from public.liens_consultation_liste where revendeur_id = :rvi1$$, '1/2');
select test.v('Le jeton n''est gardé nulle part en clair', 'postgres', format($$
  select count(*) from public.liens_consultation where jeton_hache = %L or jeton_hache = encode(sha256(convert_to(%L, 'UTF8')), 'hex')$$,
  test.jeton('j1'), test.jeton('j1')), '1');
select test.v('Jeton valide : le relevé de ce revendeur', 'anon',
  format($$select public.releve_revendeur(%L) ->> 'revendeur'$$, test.jeton('j1')), 'Boutique Intégration');
select test.v('… rien d''autre que le nom, les commandes non soldées et les encaissements', 'anon', format($$
  select string_agg(k, ',' order by k) from jsonb_object_keys(public.releve_revendeur(%L)) k$$, test.jeton('j1')),
  'commandes,entreprise,entreprise_telephone,genere_le,paiements,revendeur,total_du,total_en_retard,valable_jusqu_au');
select test.v('… ses commandes seulement, avec le reste et le retard', 'anon', format($$
  select string_agg((c ->> 'numero' = %L) || ':' || (c ->> 'jours_retard'), ',' order by c ->> 'jours_retard' desc)
    || '/' || (select string_agg(k, ',' order by k) from jsonb_object_keys((public.releve_revendeur(%L) -> 'commandes') -> 0) k)
  from jsonb_array_elements(public.releve_revendeur(%L) -> 'commandes') c$$,
  (select numero from public.commandes where id = (select id from test.ids where nom = 'cmdi1')), test.jeton('j1'), test.jeton('j1')),
  'true:5,false:0/date_commande,date_echeance,jours_retard,montant_paye,montant_total,numero,reste_du');
select test.v('… ni plafond, ni commercial, ni identifiant, ni autre revendeur', 'anon', format($$
  select (r::text ~* ('plafond|777000|commercial|Dépôt Voisin|' || %L))::text
  from public.releve_revendeur(%L) r$$, (select id from test.ids where nom = 'rvi1')::text, test.jeton('j1')), 'false');
select test.v('… ses derniers encaissements, avec leur statut', 'anon', format($$
  select string_agg(p ->> 'statut', ',' order by p ->> 'statut')
  from jsonb_array_elements(public.releve_revendeur(%L) -> 'paiements') p$$, test.jeton('j1')),
  'confirme,confirme,confirme,en_attente,rejete');
select test.v('Le siège voit que le lien a été consulté', 'sup', $$
  select nb_consultations > 0 and derniere_consultation_le is not null from public.liens_consultation_liste where revendeur_id = :rvi1 and actif$$, 'true');
select test.v('Jeton inconnu : rien', 'anon',
  $$select public.releve_revendeur('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')$$, null);
select test.v('Jeton mal formé : rien', 'anon', $$select public.releve_revendeur('x'' or 1=1 --')$$, null);
select test.v('Commercial : ne révoque pas un lien', 'c1', $$select public.revoquer_lien_consultation(:rvi1)$$, 'ERREUR 42501');
select test.v('Le siège révoque le lien', 'sup', $$select public.revoquer_lien_consultation(:rvi1)$$, '1');
select test.v('Jeton révoqué : rien', 'anon', format($$select public.releve_revendeur(%L)$$, test.jeton('j1')), null);
select test.lien('j2', 'rvi1');
select test.v('… (le lien expire)', 'postgres', $$
  with x as (update public.liens_consultation set expire_le = now() - interval '1 minute' where revendeur_id = :rvi1 and revoque_le is null returning 1)
  select count(*) from x$$, '1');
select test.v('Jeton expiré : rien', 'anon', format($$select public.releve_revendeur(%L)$$, test.jeton('j2')), null);
select test.lien('j3', 'rvi2');
select test.v('Lien du second revendeur : son relevé à lui', 'anon',
  format($$select (public.releve_revendeur(%L) ->> 'revendeur') || '/' || jsonb_array_length(public.releve_revendeur(%L) -> 'commandes')$$, test.jeton('j3'), test.jeton('j3')),
  'Dépôt Voisin/0');
select test.v('Liens éteints par l''administrateur', 'admin', $$
  with x as (update public.parametres set valeur = 'false' where cle = 'integration_consultation' returning 1) select count(*) from x$$, '1');
select test.v('… même un bon jeton ne montre plus rien', 'anon', format($$select public.releve_revendeur(%L)$$, test.jeton('j3')), null);
select test.v('Revendeur connecté ou commercial : la page publique passe sans connexion', 'c1',
  format($$select public.releve_revendeur(%L)$$, test.jeton('j3')), 'ERREUR 42501');

-- ------------------------------------------------------ contrôles globaux
select test.v('Seule la fonction du relevé est ouverte sans connexion', 'postgres', $$
  select string_agg(distinct routine_name, ',') from information_schema.role_routine_grants
  where routine_schema = 'public' and grantee in ('anon', 'PUBLIC')$$, 'releve_revendeur');
select test.v('Aucune table ouverte sans connexion', 'postgres', $$
  select count(*) from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon', 'PUBLIC')$$, '0');
select test.v('Fonctions internes fermées aux utilisateurs', 'postgres', $$
  select count(*) from information_schema.role_routine_grants
  where routine_schema = 'public' and grantee = 'authenticated' and routine_name like 'fn\_%'$$, '0');
select test.v('Nouvelles tables : règles d''accès actives', 'postgres', $$
  select count(*) from pg_tables where schemaname = 'public' and tablename in ('notifications_mobile_money', 'liens_consultation') and rowsecurity$$, '2');
select test.v('Nouvelles vues en security_invoker', 'postgres', $$
  select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname in ('notifications_mobile_money_liste', 'liens_consultation_liste')
    and c.reloptions::text like '%security_invoker=true%'$$, '2');

\pset format unaligned
\pset tuples_only on
select case when ok then 'ok   ' else 'ECHEC' end || ' | ' || libelle || case when ok then '' else '  → obtenu « ' || coalesce(obtenu, 'null') || ' », attendu « ' || coalesce(attendu, 'null') || ' »' end
from test.resultats where n > (select n from test.depart) order by n;
select count(*) filter (where ok) || ' réussis, ' || count(*) filter (where not ok) || ' en échec'
from test.resultats where n > (select n from test.depart);
