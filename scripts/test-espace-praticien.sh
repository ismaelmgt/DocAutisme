#!/bin/bash
# Chantier 2 — espace praticien : agenda, demandes, patients, fiche.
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
put() { curl -s -o /tmp/paps-last.json -w "%{http_code}" -X PUT "$2" -H "Authorization: Bearer $1" -H 'Content-Type: application/json' -d "$3"; }
patch() { curl -s -o /tmp/paps-last.json -w "%{http_code}" -X PATCH "$2" -H "Authorization: Bearer $1" -H 'Content-Type: application/json' -d "$3"; }
body() { cat /tmp/paps-last.json | jq "$1"; }
login() { curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$1\",\"password\":\"PapsDev2026!\"}" | jq "d['tokens']['accessToken']"; }

# État de départ reproductible : la suite réserve des créneaux, elle doit
# pouvoir être rejouée sans les trouver déjà pris.
docker exec paps-postgres psql -U paps -d paps -q -c "
  DELETE FROM messages WHERE \"appointmentId\" IN (
    SELECT a.id FROM appointments a JOIN specialists s ON s.id = a.\"specialistId\"
    WHERE s.\"displayName\" = 'Alexandre Dubois');
  DELETE FROM appointments WHERE \"specialistId\" IN (
    SELECT id FROM specialists WHERE \"displayName\" = 'Alexandre Dubois');
  UPDATE specialists SET \"autoConfirmBookings\" = false, \"acceptingNewPatients\" = true,
    status = 'ACTIVE' WHERE \"displayName\" = 'Alexandre Dubois';
" >/dev/null 2>&1

PRO=$(login contact@dubois-psychomot.fr)       # confirmation manuelle
AUTRE_PRO=$(login elodie.martin@ortho-autisme.fr)
# Praticien témoin sans aucun rendez-vous avec Marie : le cloisonnement doit
# se vérifier sur quelqu'un qui n'a légitimement rien à voir avec elle.
ETRANGER_MAIL=$($PG "SELECT u.email FROM users u JOIN specialists s ON s.\"ownerId\" = u.id
  WHERE s.\"displayName\" <> 'Alexandre Dubois'
    AND NOT EXISTS (SELECT 1 FROM appointments a JOIN users p ON p.id = a.\"parentId\"
                    WHERE a.\"specialistId\" = s.id AND p.email = 'marie.dupont@example.fr')
  LIMIT 1" | tr -d ' \r')
ETRANGER=$(login "$ETRANGER_MAIL")
PARENT=$(login marie.dupont@example.fr)
SPEC=$($PG "SELECT id FROM specialists WHERE \"displayName\"='Alexandre Dubois'" | tr -d ' \r')
FROM=$(date +%F)
TO=$(python3 -c "import datetime;print((datetime.date.today()+datetime.timedelta(days=14)).isoformat())")

echo "── 1. L'espace praticien n'est ouvert qu'aux praticiens ──────────────────"
check "un parent n'y accède pas (403)" "403" "$(curl -s -o /dev/null -w "%{http_code}" "$API/me/practice/agenda" -H "Authorization: Bearer $PARENT")"
check "ni aux patients (403)" "403" "$(curl -s -o /dev/null -w "%{http_code}" "$API/me/practice/patients" -H "Authorization: Bearer $PARENT")"
check "sans jeton non plus (401)" "401" "$(curl -s -o /dev/null -w "%{http_code}" "$API/me/practice/agenda")"

echo
echo "── 2. Une demande arrive dans sa file ────────────────────────────────────"
DISPO=$(curl -s "$API/specialists/$SPEC/slots?from=$FROM&to=$TO")
CRENEAU=$(echo "$DISPO" | jq "d['days'][0]['slots'][0]['startsAt']")
MODE=$(echo "$DISPO" | jq "d['days'][0]['slots'][0]['consultationType']")
# L'enfant est créé ici : compter sur celui d'une exécution passée rendait le
# résultat dépendant de l'ordre des suites.
docker exec paps-postgres psql -U paps -d paps -q -c "
  DELETE FROM children WHERE \"parentId\" IN (
    SELECT id FROM users WHERE email = 'marie.dupont@example.fr');
" >/dev/null 2>&1
post "$PARENT" "$API/me/children" '{"healthConsent":true,"firstName":"Lucas","birthDate":"2020-05-14","diagnosisStatus":"DIAGNOSED","needs":["COMMUNICATION"]}' >/dev/null
CHILD=$(body "d['id']")
B="{\"startsAt\":\"$CRENEAU\",\"consultationType\":\"$MODE\",\"purpose\":\"FIRST_ASSESSMENT\",\"childId\":\"$CHILD\",\"note\":\"Lucas dit une dizaine de mots.\"}"
post "$PARENT" "$API/specialists/$SPEC/appointments" "$B" >/dev/null
RID=$(body "d['id']")
check "la réservation attend une confirmation" "PENDING" "$(body "d['status']")"

AG=$(curl -s "$API/me/practice/agenda?from=$FROM&to=$TO" -H "Authorization: Bearer $PRO")
check "elle est en tête de la file d'attente" "1" "$(echo "$AG" | jq "len([a for a in d['pending'] if a['id']=='$RID'])")"
check "le mode de confirmation est rappelé" "False" "$(echo "$AG" | jq "d['autoConfirm']")"
check "le parent est nommé" "Marie Dupont" "$(echo "$AG" | jq "[a for a in d['pending'] if a['id']=='$RID'][0]['parent']['displayName']")"
check "son téléphone est donné" "True" "$(echo "$AG" | jq "[a for a in d['pending'] if a['id']=='$RID'][0]['parent']['phone'] is not None")"
check "l'enfant est joint" "Lucas" "$(echo "$AG" | jq "[a for a in d['pending'] if a['id']=='$RID'][0]['child']['firstName']")"
check "avec son âge calculé" "True" "$(echo "$AG" | jq "'ans' in [a for a in d['pending'] if a['id']=='$RID'][0]['child']['ageLabel'] or 'mois' in [a for a in d['pending'] if a['id']=='$RID'][0]['child']['ageLabel']")"
check "et son statut de diagnostic en clair" "Diagnostic posé" "$(echo "$AG" | jq "[a for a in d['pending'] if a['id']=='$RID'][0]['child']['diagnosisLabel']")"
check "le mot du parent est transmis" "Lucas dit une dizaine de mots." "$(echo "$AG" | jq "[a for a in d['pending'] if a['id']=='$RID'][0]['parentNote']")"
check "l'agenda d'un autre praticien l'ignore" "0" "$(curl -s "$API/me/practice/agenda?from=$FROM&to=$TO" -H "Authorization: Bearer $AUTRE_PRO" | jq "len([a for a in d['pending'] if a['id']=='$RID'])")"

echo
echo "── 3. Il confirme, le rendez-vous rejoint sa journée ─────────────────────"
post "$PRO" "$API/me/practice/appointments/$RID/confirm" >/dev/null
AG=$(curl -s "$API/me/practice/agenda?from=$FROM&to=$TO" -H "Authorization: Bearer $PRO")
check "la file se vide" "0" "$(echo "$AG" | jq "len([a for a in d['pending'] if a['id']=='$RID'])")"
check "il apparaît dans la journée" "1" "$(echo "$AG" | jq "len([a for j in d['days'] for a in j['appointments'] if a['id']=='$RID'])")"
check "les journées sont datées et libellées" "True" "$(echo "$AG" | jq "len(d['days'][0]['label'])>8 and len(d['days'][0]['date'])==10")"
check "les rendez-vous d'une journée sont ordonnés" "True" "$(echo "$AG" | jq "all(j['appointments']==sorted(j['appointments'], key=lambda a: a['startsAt']) for j in d['days'])")"

echo
echo "── 4. L'interrupteur de confirmation ─────────────────────────────────────"
check "il passe en confirmation automatique" "True" "$(put "$PRO" "$API/me/practice/auto-confirm" '{"autoConfirm":true}' >/dev/null; body "d['autoConfirm']")"
CRENEAU2=$(curl -s "$API/specialists/$SPEC/slots?from=$FROM&to=$TO" | jq "d['days'][0]['slots'][0]['startsAt']")
M2=$(curl -s "$API/specialists/$SPEC/slots?from=$FROM&to=$TO" | jq "d['days'][0]['slots'][0]['consultationType']")
B="{\"startsAt\":\"$CRENEAU2\",\"consultationType\":\"$M2\",\"purpose\":\"REGULAR_FOLLOWUP\"}"
post "$PARENT" "$API/specialists/$SPEC/appointments" "$B" >/dev/null
RID2=$(body "d['id']")
check "la réservation suivante est confirmée d'emblée" "CONFIRMED" "$(body "d['status']")"
check "elle ne passe pas par la file" "0" "$(curl -s "$API/me/practice/agenda?from=$FROM&to=$TO" -H "Authorization: Bearer $PRO" | jq "len([a for a in d['pending'] if a['id']=='$RID2'])")"
check "un parent ne bascule pas l'interrupteur (403)" "403" "$(put "$PARENT" "$API/me/practice/auto-confirm" '{"autoConfirm":false}')"
check "valeur non booléenne refusée (400)" "400" "$(put "$PRO" "$API/me/practice/auto-confirm" '{"autoConfirm":"oui"}')"
put "$PRO" "$API/me/practice/auto-confirm" '{"autoConfirm":false}' >/dev/null

echo
echo "── 5. L'annuaire de ses patients ─────────────────────────────────────────"
PAT=$(curl -s "$API/me/practice/patients" -H "Authorization: Bearer $PRO")
check "Marie y figure" "1" "$(echo "$PAT" | jq "len([p for p in d if p['displayName']=='Marie Dupont'])")"
check "son identité civile est reprise" "Marie Dupont" "$(echo "$PAT" | jq "[p for p in d if p['displayName']=='Marie Dupont'][0]['fullName']")"
check "sa ville aussi" "Paris" "$(echo "$PAT" | jq "[p for p in d if p['displayName']=='Marie Dupont'][0]['city']")"
check "les enfants suivis sont listés" "Lucas" "$(echo "$PAT" | jq "[p for p in d if p['displayName']=='Marie Dupont'][0]['childrenNames'][0]")"
check "les rendez-vous sont comptés" "True" "$(echo "$PAT" | jq "[p for p in d if p['displayName']=='Marie Dupont'][0]['appointmentCount']>=2")"
check "le prochain rendez-vous est indiqué" "True" "$(echo "$PAT" | jq "[p for p in d if p['displayName']=='Marie Dupont'][0]['nextAppointmentAt'] is not None")"
check "ceux qui ont un rendez-vous à venir passent devant" "True" "$(echo "$PAT" | jq "
[p['nextAppointmentAt'] is not None for p in d] == sorted([p['nextAppointmentAt'] is not None for p in d], reverse=True)")"
MARIE_ID=$($PG "SELECT id FROM users WHERE email='marie.dupont@example.fr'" | tr -d ' \r')
check "l'annuaire d'un praticien étranger ne la contient pas" "0" "$(curl -s "$API/me/practice/patients" -H "Authorization: Bearer $ETRANGER" | jq "len([p for p in d if p['parentId']=='$MARIE_ID'])")"

echo
echo "── 6. La fiche d'un patient ──────────────────────────────────────────────"
PID=$(echo "$PAT" | jq "[p for p in d if p['displayName']=='Marie Dupont'][0]['parentId']")
FICHE=$(curl -s "$API/me/practice/patients/$PID" -H "Authorization: Bearer $PRO")
check "identité complète" "Marie Dupont" "$(echo "$FICHE" | jq "d['displayName']")"
check "email de contact" "marie.dupont@example.fr" "$(echo "$FICHE" | jq "d['email']")"
check "adresse issue de sa fiche parent" "Paris" "$(echo "$FICHE" | jq "d['profile']['city']")"
check "lien de parenté" "MOTHER" "$(echo "$FICHE" | jq "d['profile']['relationship']")"
check "les enfants avec leur profil complet" "True" "$(echo "$FICHE" | jq "len(d['children'])>0 and 'needs' in d['children'][0]")"
check "l'historique des rendez-vous" "True" "$(echo "$FICHE" | jq "len(d['appointments'])>=2")"
check "du plus récent au plus ancien" "True" "$(echo "$FICHE" | jq "d['appointments']==sorted(d['appointments'], key=lambda a: a['startsAt'], reverse=True)")"
check "le fil de discussion est rattaché" "True" "$(echo "$FICHE" | jq "d['conversationId'] is not None")"
check "un patient sans rendez-vous est introuvable (404)" "404" "$(curl -s -o /dev/null -w "%{http_code}" "$API/me/practice/patients/$($PG "SELECT id FROM users WHERE email='karim.benali@example.fr'" | tr -d ' \r')" -H "Authorization: Bearer $PRO")"
check "un praticien étranger ne lit pas cette fiche (404)" "404" "$(curl -s -o /dev/null -w "%{http_code}" "$API/me/practice/patients/$PID" -H "Authorization: Bearer $ETRANGER")"
check "un parent non plus (403)" "403" "$(curl -s -o /dev/null -w "%{http_code}" "$API/me/practice/patients/$PID" -H "Authorization: Bearer $PARENT")"

echo
echo "── 6 bis. Ce qu'un praticien n'a pas à voir ──────────────────────────────"
# Règle : pas de rendez-vous confirmé, pas de données personnelles. L'adresse
# postale ne sert qu'à se déplacer, donc elle ne s'ouvre que pour un rendez-vous
# à domicile. Et la date de naissance du parent n'entre pas dans le soin de
# l'enfant : elle ne sort jamais (RGPD art. 5.1.c).
check "la date de naissance du parent n'est pas transmise" "False" "$(echo "$FICHE" | jq "'birthDate' in d['profile']")"
check "celle de l'enfant l'est" "True" "$(echo "$FICHE" | jq "d['children'][0]['birthDate'] is not None")"
check "l'âge de l'enfant aussi" "True" "$(echo "$FICHE" | jq "len(d['children'][0]['ageLabel'])>0")"
check "le mode du rendez-vous est dit" "True" "$(echo "$FICHE" | jq "'homeVisit' in d")"

# Marie n'a que des rendez-vous au cabinet : son adresse doit rester fermée.
$PG "UPDATE appointments SET \"consultationType\"='CABINET' WHERE \"parentId\"='$PID' AND \"specialistId\"='$SPEC'" >/dev/null
F2=$(curl -s "$API/me/practice/patients/$PID" -H "Authorization: Bearer $PRO")
check "au cabinet, l'adresse reste fermée" "None" "$(echo "$F2" | jq "d['profile']['addressLine']")"
check "le code postal aussi" "None" "$(echo "$F2" | jq "d['profile']['postalCode']")"
check "la ville reste visible" "Paris" "$(echo "$F2" | jq "d['profile']['city']")"
check "et le drapeau le dit" "False" "$(echo "$F2" | jq "d['homeVisit']")"

# Un rendez-vous à domicile confirmé, et seulement lui, ouvre l'adresse.
$PG "UPDATE appointments SET \"consultationType\"='DOMICILE' WHERE id=(SELECT id FROM appointments WHERE \"parentId\"='$PID' AND \"specialistId\"='$SPEC' AND status IN ('CONFIRMED','HONORED','NO_SHOW') LIMIT 1)" >/dev/null
F3=$(curl -s "$API/me/practice/patients/$PID" -H "Authorization: Bearer $PRO")
check "à domicile, l'adresse s'ouvre" "True" "$(echo "$F3" | jq "d['profile']['addressLine'] is not None")"
check "avec son code postal" "True" "$(echo "$F3" | jq "d['profile']['postalCode'] is not None")"
check "et le drapeau le dit" "True" "$(echo "$F3" | jq "d['homeVisit']")"

# Une simple demande en attente ne crée aucun lien de soin.
ATT=$($PG "SELECT id FROM users WHERE email='karim.benali@example.fr'" | tr -d ' \r')
$PG "UPDATE appointments SET status='PENDING' WHERE \"parentId\"='$PID' AND \"specialistId\"='$SPEC'" >/dev/null
check "sans rendez-vous confirmé, la fiche disparaît (404)" "404" "$(curl -s -o /dev/null -w "%{http_code}" "$API/me/practice/patients/$PID" -H "Authorization: Bearer $PRO")"
check "et le patient sort de l'annuaire" "0" "$(curl -s "$API/me/practice/patients" -H "Authorization: Bearer $PRO" | jq "len([p for p in d if p['parentId']=='$PID'])")"
$PG "UPDATE appointments SET status='CONFIRMED' WHERE \"parentId\"='$PID' AND \"specialistId\"='$SPEC'" >/dev/null
check "une fois confirmé, elle revient (200)" "200" "$(curl -s -o /dev/null -w "%{http_code}" "$API/me/practice/patients/$PID" -H "Authorization: Bearer $PRO")"

echo
echo "── 7. Il tient sa fiche à jour ───────────────────────────────────────────"
MINE=$(curl -s "$API/specialists/mine" -H "Authorization: Bearer $PRO")
check "sa fiche lui est servie" "Alexandre Dubois" "$(echo "$MINE" | jq "d[0]['displayName']")"
check "modification acceptée" "200" "$(patch "$PRO" "$API/specialists/$SPEC" '{"bio":"Psychomotricien, approche sensorielle et integration. Bilans et suivis reguliers pour enfants TSA.","hourlyRateCents":7000}')"
check "la bio est à jour" "True" "$(body "'integration' in d['bio']")"
check "le tarif aussi" "7000" "$(body "d['hourlyRateCents']")"
# Conséquence à connaître : toucher au contenu éditorial renvoie la fiche en
# modération, donc hors annuaire, donc plus aucun créneau réservable.
check "modifier sa bio la renvoie en modération" "PENDING" "$($PG "SELECT status FROM specialists WHERE id='$SPEC'" | tr -d ' \r')"
check "et elle disparaît de l'annuaire (404 sur les créneaux)" "404" "$(curl -s -o /dev/null -w "%{http_code}" "$API/specialists/$SPEC/slots?from=$FROM&to=$TO")"
$PG "UPDATE specialists SET status='ACTIVE' WHERE id='$SPEC'" >/dev/null
check "il ferme les nouvelles demandes" "False" "$(patch "$PRO" "$API/specialists/$SPEC" '{"acceptingNewPatients":false}' >/dev/null; body "d['acceptingNewPatients']")"
D3=$(curl -s "$API/specialists/$SPEC/slots?from=$FROM&to=$TO")
CRENEAU3=$(echo "$D3" | jq "d['days'][0]['slots'][0]['startsAt']")
# Le mode se lit sur CE créneau : une journée peut mêler cabinet et domicile.
M3=$(echo "$D3" | jq "d['days'][0]['slots'][0]['consultationType']")
B="{\"startsAt\":\"$CRENEAU3\",\"consultationType\":\"$M3\",\"purpose\":\"REGULAR_FOLLOWUP\"}"
check "plus personne ne réserve (400)" "400" "$(post "$PARENT" "$API/specialists/$SPEC/appointments" "$B")"
check "le motif est explicite" "True" "$(body "'patients' in d['message']")"
patch "$PRO" "$API/specialists/$SPEC" '{"acceptingNewPatients":true}' >/dev/null
CONFRERE=$($PG "SELECT id FROM specialists WHERE \"displayName\"='Dr. Élodie Martin'" | tr -d ' \r')
check "la fiche d'un confrère lui est refusée (403)" "403" "$(patch "$PRO" "$API/specialists/$CONFRERE" '{"hourlyRateCents":9900}')"

echo
echo "═══════════════════════════════════════════════════════════════════════════"
echo "  $ok réussis, $ko échoués"
echo "═══════════════════════════════════════════════════════════════════════════"
[ "$ko" -eq 0 ]
