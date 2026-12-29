#!/bin/bash
# Notifications et e-mails — chaque interaction prévient l'autre partie.
API="http://localhost:4800/api"
PG="docker exec paps-postgres psql -U paps -d paps -t -A -c"

# Accès aux coordonnées : depuis le 2026-09-21, un parent doit être débloqué
# pour voir un téléphone et pour réserver. La suite pose ce droit elle-même
# plutôt que de supposer l'état laissé par une autre.
docker exec paps-postgres psql -U paps -d paps -q -c "
  DELETE FROM contact_unlocks;
  INSERT INTO contact_unlocks (id, \"userId\", scope, \"expiresAt\", source)
  SELECT gen_random_uuid(), id, 'ALL', NULL, 'test' FROM users WHERE role = 'PARENT';
" >/dev/null 2>&1

ok=0; ko=0
check() { if [ "$2" = "$3" ]; then printf "  ✅ %-58s %s\n" "$1" "$3"; ok=$((ok+1));
          else printf "  ❌ %-58s attendu=%s obtenu=%s\n" "$1" "$2" "$3"; ko=$((ko+1)); fi; }
jq() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)" 2>/dev/null || echo "ERR"; }
post() { local corps="$3"; [ -z "$corps" ] && corps='{}'; curl -s -o /tmp/paps-last.json -w "%{http_code}" -X POST "$2" -H "Authorization: Bearer $1" -H 'Content-Type: application/json' -d "$corps"; }
body() { cat /tmp/paps-last.json | jq "$1"; }
get() { curl -s "$2" -H "Authorization: Bearer $1"; }
login() { curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$1\",\"password\":\"PapsDev2026!\"}" | jq "d['tokens']['accessToken']"; }

# État de départ franc : praticien actif en confirmation automatique, boîte vide.
docker exec paps-postgres psql -U paps -d paps -q -c "
  UPDATE specialists SET \"autoConfirmBookings\" = true, \"acceptingNewPatients\" = true,
    status = 'ACTIVE' WHERE \"displayName\" = 'Dr. Élodie Martin';
  UPDATE specialists SET \"autoConfirmBookings\" = false, \"acceptingNewPatients\" = true,
    status = 'ACTIVE' WHERE \"displayName\" = 'Alexandre Dubois';
  DELETE FROM notifications;
  DELETE FROM favorites;
  DELETE FROM messages; DELETE FROM appointments; DELETE FROM conversations;
" >/dev/null 2>&1

FROM=$(python3 -c "import datetime;print(datetime.date.today().isoformat())")
TO=$(python3 -c "import datetime;print((datetime.date.today()+datetime.timedelta(days=14)).isoformat())")

AUTO=$($PG "SELECT id FROM specialists WHERE \"displayName\"='Dr. Élodie Martin'" | tr -d ' \r')
MANUEL=$($PG "SELECT id FROM specialists WHERE \"displayName\"='Alexandre Dubois'" | tr -d ' \r')
PRO_AUTO=$(login elodie.martin@ortho-autisme.fr)
PRO_MANUEL=$(login contact@dubois-psychomot.fr)
PARENT=$(login marie.dupont@example.fr)
UID_PRO=$($PG "SELECT \"ownerId\" FROM specialists WHERE id='$AUTO'" | tr -d ' \r')
UID_PARENT=$($PG "SELECT id FROM users WHERE email='marie.dupont@example.fr'" | tr -d ' \r')

echo "── 1. La boîte de notifications existe et est privée ─────────────────────"
check "liste servie au porteur du jeton" "200" "$(curl -s -o /dev/null -w "%{http_code}" "$API/me/notifications" -H "Authorization: Bearer $PARENT")"
check "refusée sans jeton (401)" "401" "$(curl -s -o /dev/null -w "%{http_code}" "$API/me/notifications")"
check "compteur servi" "0" "$(get "$PARENT" "$API/me/notifications/unread-count" | jq "d['count']")"
check "boîte vide au départ" "0" "$(get "$PRO_AUTO" "$API/me/notifications" | jq "len(d)")"

echo "── 2. Réservation : le praticien est prévenu, pas le parent ──────────────"
CRENEAU=$(curl -s "$API/specialists/$AUTO/slots?from=$FROM&to=$TO" | jq "d['days'][0]['slots'][0]['startsAt']")
MODE=$(curl -s "$API/specialists/$AUTO/slots?from=$FROM&to=$TO" | jq "d['days'][0]['slots'][0]['consultationType']")
CORPS="{\"startsAt\":\"$CRENEAU\",\"consultationType\":\"$MODE\",\"purpose\":\"FIRST_ASSESSMENT\"}"
check "réservation acceptée" "201" "$(post "$PARENT" "$API/specialists/$AUTO/appointments" "$CORPS")"
RDV=$(body "d['id']")
check "confirmée sur-le-champ" "CONFIRMED" "$(body "d['status']")"
sleep 1
check "le praticien a une notification" "1" "$(get "$PRO_AUTO" "$API/me/notifications" | jq "len(d)")"
check "de la bonne nature" "APPOINTMENT_CONFIRMED" "$(get "$PRO_AUTO" "$API/me/notifications" | jq "d[0]['kind']")"
check "elle pointe vers le rendez-vous" "APPOINTMENT" "$(get "$PRO_AUTO" "$API/me/notifications" | jq "d[0]['targetType']")"
check "avec l'identifiant du rendez-vous" "$RDV" "$(get "$PRO_AUTO" "$API/me/notifications" | jq "d[0]['targetId']")"
check "le nom du parent y figure" "True" "$(get "$PRO_AUTO" "$API/me/notifications" | jq "'Marie' in d[0]['body']")"
check "non lue" "False" "$(get "$PRO_AUTO" "$API/me/notifications" | jq "d[0]['read']")"
check "l'auteur du geste n'est pas notifié" "0" "$(get "$PARENT" "$API/me/notifications" | jq "len(d)")"

echo "── 3. Un e-mail est tenté pour tout ce qui touche un rendez-vous ─────────"
check "l'envoi est tracé" "1" "$($PG "SELECT count(*) FROM notifications WHERE \"userId\"='$UID_PRO' AND (\"emailedAt\" IS NOT NULL OR \"emailError\" IS NOT NULL)" | tr -d ' \r')"
check "sans SMTP, l'échec est dit, pas masqué" "Aucun serveur SMTP configuré" "$($PG "SELECT \"emailError\" FROM notifications WHERE \"userId\"='$UID_PRO' LIMIT 1" | tr -d '\r')"

echo "── 4. Demande en attente : le praticien reçoit une demande, pas un fait ──"
CRENEAU2=$(curl -s "$API/specialists/$MANUEL/slots?from=$FROM&to=$TO" | jq "d['days'][0]['slots'][0]['startsAt']")
MODE2=$(curl -s "$API/specialists/$MANUEL/slots?from=$FROM&to=$TO" | jq "d['days'][0]['slots'][0]['consultationType']")
C2="{\"startsAt\":\"$CRENEAU2\",\"consultationType\":\"$MODE2\",\"purpose\":\"FIRST_ASSESSMENT\"}"
check "demande acceptée" "201" "$(post "$PARENT" "$API/specialists/$MANUEL/appointments" "$C2")"
RDV2=$(body "d['id']")
sleep 1
check "notification de demande" "APPOINTMENT_REQUESTED" "$(get "$PRO_MANUEL" "$API/me/notifications" | jq "d[0]['kind']")"

echo "── 5. Confirmation : c'est au tour du parent d'être prévenu ──────────────"
check "confirmation acceptée" "201" "$(post "$PRO_MANUEL" "$API/me/practice/appointments/$RDV2/confirm")"
sleep 1
check "le parent est prévenu" "APPOINTMENT_CONFIRMED" "$(get "$PARENT" "$API/me/notifications" | jq "d[0]['kind']")"
check "le nom du praticien y figure" "True" "$(get "$PARENT" "$API/me/notifications" | jq "'Dubois' in d[0]['body']")"

echo "── 6. Annulation par le praticien : motif transmis ───────────────────────"
check "annulation acceptée" "201" "$(post "$PRO_MANUEL" "$API/me/practice/appointments/$RDV2/decline" '{"reason":"Cabinet fermé"}')"
sleep 1
check "le parent est prévenu" "APPOINTMENT_CANCELLED" "$(get "$PARENT" "$API/me/notifications" | jq "d[0]['kind']")"
check "le motif est repris" "True" "$(get "$PARENT" "$API/me/notifications" | jq "'Cabinet fermé' in d[0]['body']")"

echo "── 7. Annulation par le parent : le praticien récupère son créneau ───────"
check "annulation acceptée" "201" "$(post "$PARENT" "$API/me/appointments/$RDV/cancel" '{"reason":"Empêchement"}')"
sleep 1
check "le praticien est prévenu" "APPOINTMENT_CANCELLED" "$(get "$PRO_AUTO" "$API/me/notifications" | jq "d[0]['kind']")"
check "le créneau est annoncé libre" "True" "$(get "$PRO_AUTO" "$API/me/notifications" | jq "'réservable' in d[0]['body']")"

echo "── 8. Message : le destinataire seul est prévenu ─────────────────────────"
CONV=$($PG "SELECT id FROM conversations WHERE \"parentId\"='$UID_PARENT' AND \"specialistId\"='$AUTO' LIMIT 1" | tr -d ' \r')
AVANT=$(get "$PRO_AUTO" "$API/me/notifications" | jq "len(d)")
check "message envoyé" "201" "$(post "$PARENT" "$API/me/conversations/$CONV/messages" '{"content":"Bonjour, une question sur le bilan."}')"
sleep 1
check "le praticien a une notification de plus" "$((AVANT+1))" "$(get "$PRO_AUTO" "$API/me/notifications" | jq "len(d)")"
check "de la bonne nature" "MESSAGE_RECEIVED" "$(get "$PRO_AUTO" "$API/me/notifications" | jq "d[0]['kind']")"
check "elle mène au fil" "CONVERSATION" "$(get "$PRO_AUTO" "$API/me/notifications" | jq "d[0]['targetType']")"
check "l'extrait est repris" "True" "$(get "$PRO_AUTO" "$API/me/notifications" | jq "'bilan' in d[0]['body']")"
check "un message n'envoie pas d'e-mail" "0" "$($PG "SELECT count(*) FROM notifications WHERE kind='MESSAGE_RECEIVED' AND \"emailError\" IS NOT NULL" | tr -d ' \r')"

echo "── 9. Favori : le praticien voit l'intérêt, sans identifier la famille ───"
AVANT=$(get "$PRO_AUTO" "$API/me/notifications" | jq "len(d)")
check "favori posé" "204" "$(curl -s -o /dev/null -w "%{http_code}" -X PUT "$API/me/favorites/$AUTO" -H "Authorization: Bearer $PARENT")"
sleep 1
check "notification reçue" "FAVORITE_ADDED" "$(get "$PRO_AUTO" "$API/me/notifications" | jq "d[0]['kind']")"
check "la famille n'est pas nommée" "False" "$(get "$PRO_AUTO" "$API/me/notifications" | jq "'Marie' in d[0]['body']")"

# Le favori posé ci-dessus ne doit pas survivre à la suite : il faussait
# l'assertion « la liste reste privée » de test-espace-parent.
curl -s -o /dev/null -X DELETE "$API/me/favorites/$AUTO" -H "Authorization: Bearer $PARENT"

echo "── 10. Marquer lu ────────────────────────────────────────────────────────"
TOTAL=$(get "$PRO_AUTO" "$API/me/notifications" | jq "len(d)")
check "toutes non lues" "$TOTAL" "$(get "$PRO_AUTO" "$API/me/notifications/unread-count" | jq "d['count']")"
UNE=$(get "$PRO_AUTO" "$API/me/notifications" | jq "d[0]['id']")
check "lecture ciblée" "201" "$(post "$PRO_AUTO" "$API/me/notifications/read" "{\"ids\":[\"$UNE\"]}")"
check "une de moins" "$((TOTAL-1))" "$(get "$PRO_AUTO" "$API/me/notifications/unread-count" | jq "d['count']")"
check "lecture globale" "201" "$(post "$PRO_AUTO" "$API/me/notifications/read")"
check "boîte à zéro" "0" "$(get "$PRO_AUTO" "$API/me/notifications/unread-count" | jq "d['count']")"
check "les notifications restent lisibles" "$TOTAL" "$(get "$PRO_AUTO" "$API/me/notifications" | jq "len(d)")"
check "relire ne casse rien" "0" "$(post "$PRO_AUTO" "$API/me/notifications/read" >/dev/null; body "d['read']")"

echo "── 11. Ouvrir une notification la retire du centre ───────────────────────"
RESTE=$(get "$PRO_AUTO" "$API/me/notifications" | jq "len(d)")
PREM=$(get "$PRO_AUTO" "$API/me/notifications" | jq "d[0]['id']")
check "elle est consommée" "1" "$(post "$PRO_AUTO" "$API/me/notifications/dismiss" "{\"ids\":[\"$PREM\"]}" >/dev/null; body "d['dismissed']")"
check "elle a quitté le centre" "$((RESTE-1))" "$(get "$PRO_AUTO" "$API/me/notifications" | jq "len(d)")"
check "la consommer deux fois ne fait rien" "0" "$(post "$PRO_AUTO" "$API/me/notifications/dismiss" "{\"ids\":[\"$PREM\"]}" >/dev/null; body "d['dismissed']")"
check "l'historique la garde en base" "1" "$($PG "SELECT count(*) FROM notifications WHERE id='$PREM' AND \"dismissedAt\" IS NOT NULL" | tr -d ' \r')"
check "tout effacer vide le centre" "$((RESTE-1))" "$(post "$PRO_AUTO" "$API/me/notifications/dismiss" >/dev/null; body "d['dismissed']")"
check "le centre est vide" "0" "$(get "$PRO_AUTO" "$API/me/notifications" | jq "len(d)")"
check "le compteur suit" "0" "$(get "$PRO_AUTO" "$API/me/notifications/unread-count" | jq "d['count']")"

echo "── 12. Cloisonnement ─────────────────────────────────────────────────────"
check "un tiers ne lit pas la boîte d'un autre" "0" "$(get "$(login camille.roux@example.fr)" "$API/me/notifications" | jq "len(d)")"
check "marquer lu ne touche que sa boîte" "0" "$(post "$(login camille.roux@example.fr)" "$API/me/notifications/read" >/dev/null; body "d['read']")"
check "effacer ne touche que sa boîte" "0" "$(post "$(login camille.roux@example.fr)" "$API/me/notifications/dismiss" >/dev/null; body "d['dismissed']")"

echo
echo "  $ok réussis, $ko échoués"
[ "$ko" -eq 0 ]
