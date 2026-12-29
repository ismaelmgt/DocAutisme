#!/bin/bash
# Chantier 4 — cycle de vie complet du rendez-vous : déplacement, constat de
# séance, absence, et rappels.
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
login() { curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$1\",\"password\":\"PapsDev2026!\"}" | jq "d['tokens']['accessToken']"; }

# État reproductible : la suite réserve et déplace, elle doit pouvoir rejouer.
docker exec paps-postgres psql -U paps -d paps -q -c "
  DELETE FROM messages WHERE \"appointmentId\" IN (
    SELECT a.id FROM appointments a JOIN specialists s ON s.id = a.\"specialistId\"
    WHERE s.\"displayName\" = 'Camille Vincent');
  DELETE FROM appointments WHERE \"specialistId\" IN (
    SELECT id FROM specialists WHERE \"displayName\" = 'Camille Vincent');
  UPDATE specialists SET \"autoConfirmBookings\" = true, \"acceptingNewPatients\" = true,
    status = 'ACTIVE' WHERE \"displayName\" = 'Camille Vincent';
" >/dev/null 2>&1

PARENT=$(login marie.dupont@example.fr)
AUTRE=$(login camille.roux@example.fr)
PRO=$(login camille.vincent.ergo@example.fr)
ADMIN=$(login admin@paps.fr)
SPEC=$($PG "SELECT id FROM specialists WHERE \"displayName\"='Camille Vincent'" | tr -d ' \r')
FROM=$(date +%F)
TO=$(python3 -c "import datetime;print((datetime.date.today()+datetime.timedelta(days=21)).isoformat())")

reserve() { # $1=token $2=index du jour ; laisse le rendez-vous dans /tmp/paps-last.json
  local D=$(curl -s "$API/specialists/$SPEC/slots?from=$FROM&to=$TO")
  CR=$(echo "$D" | jq "d['days'][$2]['slots'][0]['startsAt']")
  MO=$(echo "$D" | jq "d['days'][$2]['slots'][0]['consultationType']")
  local B="{\"startsAt\":\"$CR\",\"consultationType\":\"$MO\",\"purpose\":\"REGULAR_FOLLOWUP\"}"
  post "$1" "$API/specialists/$SPEC/appointments" "$B" >/dev/null
}

echo "── 1. Déplacer plutôt qu'annuler puis reprendre ──────────────────────────"
reserve "$PARENT" 1
RID=$(body "d['id']")
ANCIEN=$(body "d['startsAt']")
check "rendez-vous pris" "CONFIRMED" "$(body "d['status']")"

D=$(curl -s "$API/specialists/$SPEC/slots?from=$FROM&to=$TO")
NOUVEAU=$(echo "$D" | jq "d['days'][2]['slots'][0]['startsAt']")
NMODE=$(echo "$D" | jq "d['days'][2]['slots'][0]['consultationType']")
B="{\"startsAt\":\"$NOUVEAU\",\"consultationType\":\"$NMODE\",\"reason\":\"Empêchement professionnel\"}"
post "$PARENT" "$API/me/appointments/$RID/reschedule" "$B" >/dev/null
NID=$(body "d['id']")
check "déplacement accepté" "$NOUVEAU" "$(body "d['startsAt']")"
check "un nouveau rendez-vous, pas l'ancien modifié" "False" "$(python3 -c "print('$NID'=='$RID')")"
check "il garde le créneau d'origine en mémoire" "$ANCIEN" "$(body "d['rescheduledFrom']")"
check "et reste confirmé" "CONFIRMED" "$(body "d['status']")"
check "l'ancien est marqué déplacé" "RESCHEDULED" "$($PG "SELECT status FROM appointments WHERE id='$RID'" | tr -d ' \r')"
check "l'ancien créneau redevient libre" "1" "$(curl -s "$API/specialists/$SPEC/slots?from=$FROM&to=$TO" | jq "len([s for x in d['days'] for s in x['slots'] if s['startsAt']=='$ANCIEN'])")"
check "le nouveau ne l'est plus" "0" "$(curl -s "$API/specialists/$SPEC/slots?from=$FROM&to=$TO" | jq "len([s for x in d['days'] for s in x['slots'] if s['startsAt']=='$NOUVEAU'])")"
check "le fil garde la trace du déplacement" "True" "$(curl -s "$API/me/conversations" -H "Authorization: Bearer $PARENT" | jq "
any('déplacé' in (c['lastMessage'] or {}).get('content','') for c in d)")"
check "l'agenda ne montre que le nouveau" "1" "$(curl -s "$API/me/agenda" -H "Authorization: Bearer $PARENT" | jq "len([a for a in d['upcoming'] if a['id']=='$NID'])")"
check "l'ancien est passé à l'historique" "1" "$(curl -s "$API/me/agenda" -H "Authorization: Bearer $PARENT" | jq "len([a for a in d['past'] if a['id']=='$RID'])")"

echo
echo "── 2. Ce qu'un déplacement ne permet pas ─────────────────────────────────"
B="{\"startsAt\":\"$ANCIEN\",\"consultationType\":\"$NMODE\",\"reason\":\"retour\"}"
check "déplacer un rendez-vous déjà déplacé (400)" "400" "$(post "$PARENT" "$API/me/appointments/$RID/reschedule" "$B")"
check "le rendez-vous d'un autre parent (404)" "404" "$(post "$AUTRE" "$API/me/appointments/$NID/reschedule" "$B")"
LIBRE=$(curl -s "$API/specialists/$SPEC/slots?from=$FROM&to=$TO" | jq "d['days'][3]['slots'][0]['startsAt']")
LMODE=$(curl -s "$API/specialists/$SPEC/slots?from=$FROM&to=$TO" | jq "d['days'][3]['slots'][0]['consultationType']")
B="{\"startsAt\":\"${LIBRE:0:11}02:13:00.000Z\",\"consultationType\":\"$LMODE\"}"
check "vers un horaire hors grille (400)" "400" "$(post "$PARENT" "$API/me/appointments/$NID/reschedule" "$B")"
check "un praticien ne déplace pas par la porte du parent (403)" "403" "$(post "$PRO" "$API/me/appointments/$NID/reschedule" "$B")"

# Un rendez-vous dans moins de 24 h n'est plus déplaçable par le parent seul.
$PG "UPDATE appointments SET \"startsAt\" = now() + interval '3 hours', \"endsAt\" = now() + interval '4 hours' WHERE id='$NID'" >/dev/null
B="{\"startsAt\":\"$LIBRE\",\"consultationType\":\"$LMODE\"}"
check "à moins de 24 h, le parent ne déplace plus (400)" "400" "$(post "$PARENT" "$API/me/appointments/$NID/reschedule" "$B")"
check "et on lui dit pourquoi" "True" "$(body "'écrivez au praticien' in d['message']")"
check "l'agenda le signale comme non modifiable" "False" "$(curl -s "$API/me/agenda" -H "Authorization: Bearer $PARENT" | jq "[a for a in d['upcoming'] if a['id']=='$NID'][0]['cancellable']")"
check "le praticien, lui, peut encore déplacer" "CONFIRMED" "$(post "$PRO" "$API/me/practice/appointments/$NID/reschedule" "$B" >/dev/null; body "d['status']")"
PID=$(body "d['id']")

echo
echo "── 3. Après l'heure : séance faite, ou personne ──────────────────────────"
check "constater avant l'heure est refusé (400)" "400" "$(post "$PRO" "$API/me/practice/appointments/$PID/outcome" '{"outcome":"HONORED"}')"
check "le motif est clair" "True" "$(body "'pas encore eu lieu' in d['message']")"
$PG "UPDATE appointments SET \"startsAt\" = now() - interval '2 hours', \"endsAt\" = now() - interval '1 hour' WHERE id='$PID'" >/dev/null
AG=$(curl -s "$API/me/practice/agenda" -H "Authorization: Bearer $PRO")
check "la séance passée attend d'être qualifiée" "1" "$(echo "$AG" | jq "len([a for a in d['toQualify'] if a['id']=='$PID'])")"
check "elle est signalée comme telle" "True" "$(echo "$AG" | jq "[a for a in d['toQualify'] if a['id']=='$PID'][0]['awaitingOutcome']")"
check "valeur inconnue refusée (400)" "400" "$(post "$PRO" "$API/me/practice/appointments/$PID/outcome" '{"outcome":"PEUT_ETRE"}')"
check "un parent ne constate pas (403)" "403" "$(post "$PARENT" "$API/me/practice/appointments/$PID/outcome" '{"outcome":"HONORED"}')"
check "le praticien constate la séance" "HONORED" "$(post "$PRO" "$API/me/practice/appointments/$PID/outcome" '{"outcome":"HONORED"}' >/dev/null; body "d['status']")"
check "constater deux fois est refusé (400)" "400" "$(post "$PRO" "$API/me/practice/appointments/$PID/outcome" '{"outcome":"NO_SHOW"}')"
check "la file des séances à qualifier se vide" "0" "$(curl -s "$API/me/practice/agenda" -H "Authorization: Bearer $PRO" | jq "len([a for a in d['toQualify'] if a['id']=='$PID'])")"
check "la séance compte dans l'annuaire de patients" "True" "$(curl -s "$API/me/practice/patients" -H "Authorization: Bearer $PRO" | jq "
any(p['honoredCount']>=1 for p in d)")"

reserve "$PARENT" 4
AID=$(body "d['id']")
$PG "UPDATE appointments SET \"startsAt\" = now() - interval '3 hours', \"endsAt\" = now() - interval '2 hours' WHERE id='$AID'" >/dev/null
check "une absence se constate aussi" "NO_SHOW" "$(post "$PRO" "$API/me/practice/appointments/$AID/outcome" '{"outcome":"NO_SHOW"}' >/dev/null; body "d['status']")"
check "elle apparaît dans l'historique du parent" "1" "$(curl -s "$API/me/agenda" -H "Authorization: Bearer $PARENT" | jq "len([a for a in d['past'] if a['id']=='$AID'])")"

echo
echo "── 4. Rappels : deux jours avant, puis la veille ─────────────────────────"
reserve "$PARENT" 6
RAPPEL=$(body "d['id']")
check "aucun rappel tant que le rendez-vous est lointain" "0" "$(post "$ADMIN" "$API/admin/reminders/run" >/dev/null; curl -s "$API/me/reminders" -H "Authorization: Bearer $PARENT" | jq "len([r for r in d if r['appointment']['id']=='$RAPPEL'])")"

$PG "UPDATE appointments SET \"startsAt\" = now() + interval '40 hours', \"endsAt\" = now() + interval '41 hours' WHERE id='$RAPPEL'" >/dev/null
post "$ADMIN" "$API/admin/reminders/run" >/dev/null
R=$(curl -s "$API/me/reminders" -H "Authorization: Bearer $PARENT")
check "à 40 h, le rappel des deux jours est déposé" "TWO_DAYS" "$(echo "$R" | jq "[r for r in d if r['appointment']['id']=='$RAPPEL'][0]['kind']")"
check "il porte une phrase prête à lire" "True" "$(echo "$R" | jq "'Dans deux jours' in [r for r in d if r['appointment']['id']=='$RAPPEL'][0]['message']")"
check "et il est non lu" "False" "$(echo "$R" | jq "[r for r in d if r['appointment']['id']=='$RAPPEL'][0]['read']")"
post "$ADMIN" "$API/admin/reminders/run" >/dev/null
check "rejouer le contrôle ne le duplique pas" "1" "$(curl -s "$API/me/reminders" -H "Authorization: Bearer $PARENT" | jq "len([r for r in d if r['appointment']['id']=='$RAPPEL'])")"

$PG "UPDATE appointments SET \"startsAt\" = now() + interval '20 hours', \"endsAt\" = now() + interval '21 hours' WHERE id='$RAPPEL'" >/dev/null
post "$ADMIN" "$API/admin/reminders/run" >/dev/null
check "la veille, le second rappel s'ajoute" "2" "$(curl -s "$API/me/reminders" -H "Authorization: Bearer $PARENT" | jq "len([r for r in d if r['appointment']['id']=='$RAPPEL'])")"
RID2=$(curl -s "$API/me/reminders" -H "Authorization: Bearer $PARENT" | jq "[r for r in d if r['appointment']['id']=='$RAPPEL' and r['kind']=='ONE_DAY'][0]['id']")
check "il se marque comme lu" "204" "$(post "$PARENT" "$API/me/reminders/$RID2/read")"
check "et le reste" "True" "$(curl -s "$API/me/reminders" -H "Authorization: Bearer $PARENT" | jq "[r for r in d if r['id']=='$RID2'][0]['read']")"
check "le marquer deux fois est refusé (404)" "404" "$(post "$PARENT" "$API/me/reminders/$RID2/read")"
check "un autre parent ne voit pas ces rappels" "0" "$(curl -s "$API/me/reminders" -H "Authorization: Bearer $AUTRE" | jq "len([r for r in d if r['appointment']['id']=='$RAPPEL'])")"
check "un praticien n'a pas cette boîte (403)" "403" "$(curl -s -o /dev/null -w "%{http_code}" "$API/me/reminders" -H "Authorization: Bearer $PRO")"

# Un rendez-vous annulé ne doit plus rappeler quoi que ce soit.
post "$PARENT" "$API/me/appointments/$RAPPEL/cancel" '{"reason":"Test"}' >/dev/null
check "un rendez-vous annulé ne rappelle plus rien" "0" "$(curl -s "$API/me/reminders" -H "Authorization: Bearer $PARENT" | jq "len([r for r in d if r['appointment']['id']=='$RAPPEL'])")"
check "le contrôle n'en crée pas pour autant" "0" "$(post "$ADMIN" "$API/admin/reminders/run" >/dev/null; curl -s "$API/me/reminders" -H "Authorization: Bearer $PARENT" | jq "len([r for r in d if r['appointment']['id']=='$RAPPEL'])")"
check "le déclencheur est réservé à l'administrateur (403)" "403" "$(post "$PRO" "$API/admin/reminders/run")"

echo
echo "═══════════════════════════════════════════════════════════════════════════"
echo "  $ok réussis, $ko échoués"
echo "═══════════════════════════════════════════════════════════════════════════"
[ "$ko" -eq 0 ]
