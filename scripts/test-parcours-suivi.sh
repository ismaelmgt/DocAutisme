#!/bin/bash
# Chantier 3 — le parcours de suivi : un enfant, un praticien, une série de séances.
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

# État reproductible sur un praticien dédié à cette suite.
docker exec paps-postgres psql -U paps -d paps -q -c "
  DELETE FROM messages WHERE \"appointmentId\" IN (
    SELECT a.id FROM appointments a JOIN specialists s ON s.id = a.\"specialistId\"
    WHERE s.\"displayName\" = 'Dr. Clara Fontaine');
  DELETE FROM appointments WHERE \"specialistId\" IN (
    SELECT id FROM specialists WHERE \"displayName\" = 'Dr. Clara Fontaine');
  DELETE FROM care_pathways WHERE \"specialistId\" IN (
    SELECT id FROM specialists WHERE \"displayName\" = 'Dr. Clara Fontaine');
  UPDATE specialists SET \"autoConfirmBookings\" = true, \"acceptingNewPatients\" = true,
    status = 'ACTIVE' WHERE \"displayName\" = 'Dr. Clara Fontaine';
" >/dev/null 2>&1

PARENT=$(login marie.dupont@example.fr)
AUTRE=$(login camille.roux@example.fr)
PRO=$(login fontaine.neuropsychologie@example.fr)
AUTRE_PRO=$(login elodie.martin@ortho-autisme.fr)
SPEC=$($PG "SELECT id FROM specialists WHERE \"displayName\"='Dr. Clara Fontaine'" | tr -d ' \r')
FROM=$(date +%F)
TO=$(python3 -c "import datetime;print((datetime.date.today()+datetime.timedelta(days=21)).isoformat())")

# Deux enfants pour le même parent : le suivi doit les distinguer. Ils sont
# créés ici plutôt que repris d'une exécution antérieure, sans quoi la suite
# dépend de ce qu'une autre a laissé derrière elle.
docker exec paps-postgres psql -U paps -d paps -q -c "
  DELETE FROM children WHERE \"parentId\" IN (
    SELECT id FROM users WHERE email = 'marie.dupont@example.fr');
" >/dev/null 2>&1
post "$PARENT" "$API/me/children" '{"healthConsent":true,"firstName":"Lucas","birthDate":"2020-05-14","diagnosisStatus":"DIAGNOSED","needs":["COMMUNICATION"]}' >/dev/null
ENF1=$(body "d['id']")
post "$PARENT" "$API/me/children" '{"healthConsent":true,"firstName":"Nina","birthDate":"2019-02-08","diagnosisStatus":"ASSESSMENT_IN_PROGRESS","needs":["DAILY_AUTONOMY"]}' >/dev/null
ENF2=$(body "d['id']")

reserve() { # $1=token $2=index jour $3=childId (facultatif)
  local D=$(curl -s "$API/specialists/$SPEC/slots?from=$FROM&to=$TO")
  local CR=$(echo "$D" | jq "d['days'][$2]['slots'][0]['startsAt']")
  local MO=$(echo "$D" | jq "d['days'][$2]['slots'][0]['consultationType']")
  local B
  if [ -n "$3" ]; then
    B="{\"startsAt\":\"$CR\",\"consultationType\":\"$MO\",\"purpose\":\"REGULAR_FOLLOWUP\",\"childId\":\"$3\"}"
  else
    B="{\"startsAt\":\"$CR\",\"consultationType\":\"$MO\",\"purpose\":\"REGULAR_FOLLOWUP\"}"
  fi
  post "$1" "$API/specialists/$SPEC/appointments" "$B" >/dev/null
}

echo "── 1. Le suivi naît de la première séance ────────────────────────────────"
check "aucune prise en charge au départ" "0" "$(curl -s "$API/me/pathways" -H "Authorization: Bearer $PARENT" | jq "len([p for p in d if p['specialist']['id']=='$SPEC'])")"
reserve "$PARENT" 1 "$ENF1"
S1=$(body "d['id']")
check "la séance porte un suivi" "True" "$(body "d['carePathwayId'] is not None")"
P1=$(body "d['carePathwayId']")
PL=$(curl -s "$API/me/pathways" -H "Authorization: Bearer $PARENT")
check "la prise en charge apparaît" "1" "$(echo "$PL" | jq "len([p for p in d if p['id']=='$P1'])")"
check "elle est ouverte" "ACTIVE" "$(echo "$PL" | jq "[p for p in d if p['id']=='$P1'][0]['status']")"
check "elle nomme l'enfant" "Lucas" "$(echo "$PL" | jq "[p for p in d if p['id']=='$P1'][0]['child']['firstName']")"
check "avec son âge" "True" "$(echo "$PL" | jq "len([p for p in d if p['id']=='$P1'][0]['child']['ageLabel'])>3")"
check "et le praticien" "Dr. Clara Fontaine" "$(echo "$PL" | jq "[p for p in d if p['id']=='$P1'][0]['specialist']['displayName']")"
check "aucune séance faite pour l'instant" "0" "$(echo "$PL" | jq "[p for p in d if p['id']=='$P1'][0]['honoredCount']")"
check "le résumé le dit sans mentir" "True" "$(echo "$PL" | jq "'ouvert' in [p for p in d if p['id']=='$P1'][0]['summary']")"
check "la prochaine séance est annoncée" "True" "$(echo "$PL" | jq "[p for p in d if p['id']=='$P1'][0]['nextSessionAt'] is not None")"

echo
echo "── 2. Les séances suivantes rejoignent le même suivi ─────────────────────"
reserve "$PARENT" 2 "$ENF1"
S2=$(body "d['id']")
check "même prise en charge" "$P1" "$(body "d['carePathwayId']")"
check "pas de doublon" "1" "$(curl -s "$API/me/pathways" -H "Authorization: Bearer $PARENT" | jq "len([p for p in d if p['specialist']['id']=='$SPEC' and p['child']['firstName']=='Lucas'])")"
check "deux rendez-vous rattachés" "2" "$(curl -s "$API/me/pathways" -H "Authorization: Bearer $PARENT" | jq "[p for p in d if p['id']=='$P1'][0]['totalCount']")"

reserve "$PARENT" 3 "$ENF2"
check "un autre enfant ouvre son propre suivi" "False" "$(body "d['carePathwayId'] == '$P1'")"
P2=$(body "d['carePathwayId']")
check "le parent en a donc deux ici" "2" "$(curl -s "$API/me/pathways" -H "Authorization: Bearer $PARENT" | jq "len([p for p in d if p['specialist']['id']=='$SPEC'])")"

reserve "$PARENT" 4
check "sans fiche enfant, aucun suivi" "True" "$(body "d['carePathwayId'] is None")"
check "et rien de nouveau dans la liste" "2" "$(curl -s "$API/me/pathways" -H "Authorization: Bearer $PARENT" | jq "len([p for p in d if p['specialist']['id']=='$SPEC'])")"

echo
echo "── 3. Ce que les séances faites changent ─────────────────────────────────"
$PG "UPDATE appointments SET \"startsAt\" = now() - interval '2 hours', \"endsAt\" = now() - interval '1 hour' WHERE id='$S1'" >/dev/null
post "$PRO" "$API/me/practice/appointments/$S1/outcome" '{"outcome":"HONORED"}' >/dev/null
PL=$(curl -s "$API/me/pathways" -H "Authorization: Bearer $PARENT")
check "la séance faite est comptée" "1" "$(echo "$PL" | jq "[p for p in d if p['id']=='$P1'][0]['honoredCount']")"
check "le résumé se met à jour" "True" "$(echo "$PL" | jq "'1 séance depuis' in [p for p in d if p['id']=='$P1'][0]['summary']")"
check "la dernière séance est datée" "True" "$(echo "$PL" | jq "[p for p in d if p['id']=='$P1'][0]['lastSessionAt'] is not None")"

$PG "UPDATE appointments SET \"startsAt\" = now() - interval '4 hours', \"endsAt\" = now() - interval '3 hours' WHERE id='$S2'" >/dev/null
post "$PRO" "$API/me/practice/appointments/$S2/outcome" '{"outcome":"NO_SHOW"}' >/dev/null
PL=$(curl -s "$API/me/pathways" -H "Authorization: Bearer $PARENT")
check "une absence ne compte pas comme une séance" "1" "$(echo "$PL" | jq "[p for p in d if p['id']=='$P1'][0]['honoredCount']")"
check "mais elle est comptée à part" "1" "$(echo "$PL" | jq "[p for p in d if p['id']=='$P1'][0]['noShowCount']")"

echo
echo "── 4. Le détail d'un suivi ───────────────────────────────────────────────"
DET=$(curl -s "$API/me/pathways/$P1" -H "Authorization: Bearer $PARENT")
check "toutes les séances y sont" "2" "$(echo "$DET" | jq "len(d['sessions'])")"
check "de la plus récente à la plus ancienne" "True" "$(echo "$DET" | jq "d['sessions']==sorted(d['sessions'], key=lambda s: s['startsAt'], reverse=True)")"
check "les deux issues constatées y figurent" "True" "$(echo "$DET" | jq "all(x in [s['status'] for s in d['sessions']] for x in ['HONORED','NO_SHOW'])")"
check "le suivi d'un autre parent est introuvable (404)" "404" "$(curl -s -o /dev/null -w "%{http_code}" "$API/me/pathways/$P1" -H "Authorization: Bearer $AUTRE")"
check "un praticien n'a pas cette porte (403)" "403" "$(curl -s -o /dev/null -w "%{http_code}" "$API/me/pathways" -H "Authorization: Bearer $PRO")"

echo
echo "── 5. Un déplacement reste dans le suivi ─────────────────────────────────"
reserve "$PARENT" 5 "$ENF1"
S3=$(body "d['id']")
check "rattachée au suivi de Lucas" "$P1" "$(body "d['carePathwayId']")"
D=$(curl -s "$API/specialists/$SPEC/slots?from=$FROM&to=$TO")
CIBLE=$(echo "$D" | jq "d['days'][6]['slots'][0]['startsAt']")
CMODE=$(echo "$D" | jq "d['days'][6]['slots'][0]['consultationType']")
B="{\"startsAt\":\"$CIBLE\",\"consultationType\":\"$CMODE\"}"
post "$PARENT" "$API/me/appointments/$S3/reschedule" "$B" >/dev/null
check "déplacée, elle reste dans le même suivi" "$P1" "$(body "d['carePathwayId']")"

echo
echo "── 6. Le praticien voit les mêmes suivis ─────────────────────────────────"
PP=$(curl -s "$API/me/practice/pathways" -H "Authorization: Bearer $PRO")
check "ses prises en charge lui sont servies" "2" "$(echo "$PP" | jq "len([p for p in d if p['specialist']['id']=='$SPEC'])")"
check "avec le même décompte" "1" "$(echo "$PP" | jq "[p for p in d if p['id']=='$P1'][0]['honoredCount']")"
PID=$($PG "SELECT id FROM users WHERE email='marie.dupont@example.fr'" | tr -d ' \r')
check "filtrées par famille" "2" "$(curl -s "$API/me/practice/pathways?parentId=$PID" -H "Authorization: Bearer $PRO" | jq "len(d)")"
check "la fiche patient les reprend" "2" "$(curl -s "$API/me/practice/patients/$PID" -H "Authorization: Bearer $PRO" | jq "len(d['pathways'])")"
check "un confrère ne voit pas ces suivis" "0" "$(curl -s "$API/me/practice/pathways" -H "Authorization: Bearer $AUTRE_PRO" | jq "len([p for p in d if p['id']=='$P1'])")"
check "un parent ne lit pas cette liste (403)" "403" "$(curl -s -o /dev/null -w "%{http_code}" "$API/me/practice/pathways" -H "Authorization: Bearer $PARENT")"

echo
echo "── 7. Clore une prise en charge ──────────────────────────────────────────"
check "le parent ne clôt pas lui-même (403)" "403" "$(post "$PARENT" "$API/me/practice/pathways/$P1/close" '{"status":"COMPLETED"}')"
check "un confrère non plus (404)" "404" "$(post "$AUTRE_PRO" "$API/me/practice/pathways/$P1/close" '{"status":"COMPLETED"}')"
check "un état interdit est refusé (400)" "400" "$(post "$PRO" "$API/me/practice/pathways/$P1/close" '{"status":"ACTIVE"}')"
post "$PRO" "$API/me/practice/pathways/$P1/close" '{"status":"COMPLETED","reason":"Objectifs atteints"}' >/dev/null
check "le praticien clôt" "COMPLETED" "$(body "d['status']")"
check "le motif est conservé" "Objectifs atteints" "$(body "d['endReason']")"
check "la date de fin est posée" "True" "$(body "d['endedAt'] is not None")"
check "clore deux fois est refusé (400)" "400" "$(post "$PRO" "$API/me/practice/pathways/$P1/close" '{"status":"INTERRUPTED"}')"
check "le parent le voit clos" "COMPLETED" "$(curl -s "$API/me/pathways" -H "Authorization: Bearer $PARENT" | jq "[p for p in d if p['id']=='$P1'][0]['status']")"
check "avec un libellé lisible" "Suivi terminé" "$(curl -s "$API/me/pathways" -H "Authorization: Bearer $PARENT" | jq "[p for p in d if p['id']=='$P1'][0]['statusLabel']")"

reserve "$PARENT" 7 "$ENF1"
check "une nouvelle séance rouvre un suivi neuf" "False" "$(body "d['carePathwayId'] == '$P1'")"
check "et il est bien ouvert" "1" "$(curl -s "$API/me/pathways" -H "Authorization: Bearer $PARENT" | jq "len([p for p in d if p['specialist']['id']=='$SPEC' and p['child']['firstName']=='Lucas' and p['status']=='ACTIVE'])")"

echo
echo "═══════════════════════════════════════════════════════════════════════════"
echo "  $ok réussis, $ko échoués"
echo "═══════════════════════════════════════════════════════════════════════════"
[ "$ko" -eq 0 ]
