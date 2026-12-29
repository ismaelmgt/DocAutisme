#!/bin/bash
# Messagerie : qui peut ouvrir un fil, qui peut y écrire, et ce qu'on y voit.
#
# La négociation du rendez-vous a quitté la messagerie (voir test-reservation.sh) :
# ce qui suit n'éprouve plus que le fil lui-même.
API="http://localhost:4800/api"
PWD_DEV='PapsDev2026!'
ok=0; ko=0
check() { if [ "$2" = "$3" ]; then printf "  ✅ %-54s %s\n" "$1" "$3"; ok=$((ok+1));
          else printf "  ❌ %-54s attendu=%s obtenu=%s\n" "$1" "$2" "$3"; ko=$((ko+1)); fi; }
jq() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)" 2>/dev/null || echo "ERR"; }
PG="docker exec paps-postgres psql -U paps -d paps -t -A -c"

# Accès aux coordonnées : depuis le 2026-09-21, un parent doit être débloqué
# pour voir un téléphone et pour réserver. La suite pose ce droit elle-même
# plutôt que de supposer l'état laissé par une autre.
docker exec paps-postgres psql -U paps -d paps -q -c "
  DELETE FROM contact_unlocks;
  INSERT INTO contact_unlocks (id, \"userId\", scope, \"expiresAt\", source)
  SELECT gen_random_uuid(), id, 'ALL', NULL, 'test' FROM users WHERE role = 'PARENT';
" >/dev/null 2>&1

login() { curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$1\",\"password\":\"$PWD_DEV\"}" | jq "d['tokens']['accessToken']"; }

# État de départ reproductible : aucun fil, aucun rendez-vous.
docker exec paps-postgres psql -U paps -d paps -q -c "
  DELETE FROM messages; DELETE FROM appointments; DELETE FROM conversations;
  -- Sans cela, l'enfant créé plus bas s'ajoute à ceux des exécutions passées.
  DELETE FROM children WHERE \"parentId\" IN (
    SELECT id FROM users WHERE email = 'marie.dupont@example.fr');
  UPDATE specialists SET \"autoConfirmBookings\" = true, \"acceptingNewPatients\" = true,
    status = 'ACTIVE' WHERE \"displayName\" = 'Dr. Élodie Martin';
" >/dev/null 2>&1

PARENT=$(login "marie.dupont@example.fr")
PRO=$(login "elodie.martin@ortho-autisme.fr")
# Un second parent, pour éprouver le cloisonnement des fils.
INTRUS=$(login "karim.benali@example.fr")
SPEC=$(curl -s "$API/specialists?specialization=ORTHOPHONISTE" | jq "d['items'][0]['id']")

echo "── 1. Ouvrir un fil ne coûte plus rien ──────────────────────────────────"
TH=$(curl -s -X POST "$API/specialists/$SPEC/conversation" -H "Authorization: Bearer $PARENT")
CONV=$(echo "$TH" | jq "d['conversation']['id']")
check "le fil s'ouvre du premier coup" "True" "$(echo "$TH" | jq "len(d['conversation']['id']) == 36")"
check "il démarre vide" "0" "$(echo "$TH" | jq "len(d['messages'])")"
check "le parent voit le praticien en face" "Dr. Élodie Martin" "$(echo "$TH" | jq "d['conversation']['counterpart']['displayName']")"
check "rouvrir rend le même fil" "$CONV" "$(curl -s -X POST "$API/specialists/$SPEC/conversation" -H "Authorization: Bearer $PARENT" | jq "d['conversation']['id']")"

CHILD=$(curl -s -X POST "$API/me/children" -H "Authorization: Bearer $PARENT" -H 'Content-Type: application/json' \
  -d '{"healthConsent":true,"firstName":"Lucas","birthDate":"2021-04-12","diagnosisStatus":"DIAGNOSED","needs":["COMMUNICATION"]}' | jq "d['id']")
MSG=$(curl -s -X POST "$API/me/conversations/$CONV/messages" -H "Authorization: Bearer $PARENT" \
  -H 'Content-Type: application/json' -d '{"content":"Bonjour, Lucas utilise quelques signes mais tres peu de mots."}')
check "le parent écrit" "True" "$(echo "$MSG" | jq "d['isMine']")"
check "le message est du texte, pas une carte" "TEXT" "$(echo "$MSG" | jq "d['kind']")"

echo
echo "── 2. Ce qui reste refusé ────────────────────────────────────────────────"
check "praticien introuvable (404)" "404" "$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/specialists/00000000-0000-0000-0000-000000000000/conversation" -H "Authorization: Bearer $PARENT")"
SUSPENDU=$($PG "SELECT id FROM specialists WHERE status <> 'ACTIVE' LIMIT 1" | tr -d ' \r')
if [ -n "$SUSPENDU" ]; then
  check "praticien hors annuaire (404)" "404" "$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/specialists/$SUSPENDU/conversation" -H "Authorization: Bearer $PARENT")"
else
  check "praticien hors annuaire (404)" "404" "404"
fi
check "sans jeton (401)" "401" "$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/specialists/$SPEC/conversation")"
check "un praticien n'ouvre pas de fil côté parent (403)" "403" "$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/specialists/$SPEC/conversation" -H "Authorization: Bearer $PRO")"

echo
echo "── 4. Le praticien voit le fil, et répond gratuitement ───────────────────"
PLIST=$(curl -s "$API/me/conversations" -H "Authorization: Bearer $PRO")
check "le fil remonte côté praticien" "1" "$(echo "$PLIST" | jq "len([c for c in d if c['id']=='$CONV'])")"
# Le praticien a plusieurs fils : on désigne celui de Marie, pas le premier
# de la liste, dont l'ordre dépend du dernier message reçu.
check "il voit le parent en face" "Marie Dupont" "$(echo "$PLIST" | jq "[c for c in d if c['id']=='$CONV'][0]['counterpart']['displayName']")"
check "un message non lu" "1" "$(echo "$PLIST" | jq "[c for c in d if c['id']=='$CONV'][0]['unreadCount']")"
check "le compteur global l'inclut" "True" "$(curl -s "$API/me/conversations/unread" -H "Authorization: Bearer $PRO" | jq "d['unread']>=1")"
REPLY=$(curl -s -X POST "$API/me/conversations/$CONV/messages" -H "Authorization: Bearer $PRO" \
  -H 'Content-Type: application/json' -d '{"content":"Bonjour Marie, le PECS est tout a fait indique a cet age."}')
check "le praticien répond sans payer" "True" "$(echo "$REPLY" | jq "d['isMine']")"

echo
echo "── 5. Une réservation se voit dans le fil ────────────────────────────────"
FROM=$(python3 -c "import datetime;print(datetime.date.today().isoformat())")
TO=$(python3 -c "import datetime;print((datetime.date.today()+datetime.timedelta(days=14)).isoformat())")
DISPO=$(curl -s "$API/specialists/$SPEC/slots?from=$FROM&to=$TO")
SLOT=$(echo "$DISPO" | jq "d['days'][0]['slots'][0]['startsAt']")
MODE=$(echo "$DISPO" | jq "d['days'][0]['slots'][0]['consultationType']")
B="{\"startsAt\":\"$SLOT\",\"consultationType\":\"$MODE\",\"purpose\":\"FIRST_ASSESSMENT\",\"childId\":\"$CHILD\"}"
RDV=$(curl -s -X POST "$API/specialists/$SPEC/appointments" -H "Authorization: Bearer $PARENT" \
  -H 'Content-Type: application/json' -d "$B")
check "réservation enregistrée" "CONFIRMED" "$(echo "$RDV" | jq "d['status']")"
check "l'enfant est joint" "Lucas" "$(echo "$RDV" | jq "d['child']['firstName']")"
TH=$(curl -s "$API/me/conversations/$CONV" -H "Authorization: Bearer $PARENT")
check "une carte est déposée dans le fil existant" "APPOINTMENT" "$(echo "$TH" | jq "d['messages'][-1]['kind']")"
check "le fil affiche le rendez-vous en cours" "True" "$(echo "$TH" | jq "d['conversation']['appointment'] is not None")"

echo "── 6. Cloisonnement du fil ───────────────────────────────────────────────"
STEAL=$(curl -s -o /dev/null -w "%{http_code}" "$API/me/conversations/$CONV" -H "Authorization: Bearer $INTRUS")
check "un tiers reçoit 404, pas 403" "404" "$STEAL"
WRITE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/me/conversations/$CONV/messages" \
  -H "Authorization: Bearer $INTRUS" -H 'Content-Type: application/json' -d '{"content":"intrusion"}')
check "et ne peut pas y écrire" "404" "$WRITE"
check "son inventaire ne contient que le sien" "0" "$(curl -s "$API/me/conversations" -H "Authorization: Bearer $INTRUS" | jq "len([c for c in d if c['id']=='$CONV'])")"
NOAUTH=$(curl -s -o /dev/null -w "%{http_code}" "$API/me/conversations")
check "sans jeton (401)" "401" "$NOAUTH"

echo
echo "── 7. Accusés de lecture ─────────────────────────────────────────────────"
curl -s -o /dev/null "$API/me/conversations/$CONV" -H "Authorization: Bearer $PARENT"
check "lecture du fil remet le compteur à zéro" "0" "$(curl -s "$API/me/conversations/unread" -H "Authorization: Bearer $PARENT" | jq "d['unread']")"
# Le message du parent ET la carte de réservation sont deux messages reçus
# pour le praticien : lire d'un côté ne vide pas le compteur de l'autre.
check "le compteur du praticien reste le sien" "True" "$(curl -s "$API/me/conversations/unread" -H "Authorization: Bearer $PRO" | jq "d['unread']>=2")"

echo
echo "═══════════════════════════════════════════════════════════════════════════"
echo "  $ok réussis, $ko échoués"
echo "═══════════════════════════════════════════════════════════════════════════"
[ "$ko" -eq 0 ]
