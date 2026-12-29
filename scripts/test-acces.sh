#!/bin/bash
# Accès aux coordonnées et à la réservation.
#
# Règle du 2026-09-21 : un parent inscrit parcourt tout l'annuaire ; seules
# deux choses lui sont fermées tant qu'il n'a rien débloqué — lire des
# coordonnées, et prendre rendez-vous.
API="http://localhost:4800/api"
PG="docker exec paps-postgres psql -U paps -d paps -t -A -c"
ok=0; ko=0
check() { if [ "$2" = "$3" ]; then printf "  ✅ %-58s %s\n" "$1" "$3"; ok=$((ok+1));
          else printf "  ❌ %-58s attendu=%s obtenu=%s\n" "$1" "$2" "$3"; ko=$((ko+1)); fi; }
jq() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)" 2>/dev/null || echo "ERR"; }
post() { local corps="$3"; [ -z "$corps" ] && corps='{}'; curl -s -o /tmp/paps-last.json -w "%{http_code}" -X POST "$2" -H "Authorization: Bearer $1" -H 'Content-Type: application/json' -d "$corps"; }
body() { cat /tmp/paps-last.json | jq "$1"; }
get() { curl -s "$2" -H "Authorization: Bearer $1"; }
login() { curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$1\",\"password\":\"PapsDev2026!\"}" | jq "d['tokens']['accessToken']"; }

# État de départ : personne n'a rien débloqué.
docker exec paps-postgres psql -U paps -d paps -q -c "
  DELETE FROM contact_unlocks;
  DELETE FROM appointments;
" >/dev/null 2>&1

PARENT=$(login marie.dupont@example.fr)
AUTRE=$(login camille.roux@example.fr)
PRO=$(login elodie.martin@ortho-autisme.fr)
ADMIN=$(login admin@paps.fr)
UIDP=$($PG "SELECT id FROM users WHERE email='marie.dupont@example.fr'" | tr -d ' \r')
SPEC=$($PG "SELECT id FROM specialists WHERE \"displayName\"='Dr. Élodie Martin'" | tr -d ' \r')
SPEC2=$($PG "SELECT id FROM specialists WHERE \"displayName\"='Sarah Benali'" | tr -d ' \r')
FROM=$(python3 -c "import datetime;print(datetime.date.today().isoformat())")
TO=$(python3 -c "import datetime;print((datetime.date.today()+datetime.timedelta(days=14)).isoformat())")

echo "── 1. L'annuaire reste entièrement ouvert ────────────────────────────────"
F=$(get "$PARENT" "$API/specialists/$SPEC")
check "la fiche répond" "200" "$(curl -s -o /dev/null -w "%{http_code}" "$API/specialists/$SPEC" -H "Authorization: Bearer $PARENT")"
check "le nom est servi" "Dr. Élodie Martin" "$(echo "$F" | jq "d['displayName']")"
check "la présentation aussi" "True" "$(echo "$F" | jq "len(d['bio'])>40")"
check "les méthodes aussi" "True" "$(echo "$F" | jq "len(d['approaches'])>0")"
check "le tarif aussi" "True" "$(echo "$F" | jq "d['hourlyRateCents']>0")"
check "les avis aussi" "True" "$(echo "$F" | jq "isinstance(d['reviews'], list)")"
check "la recherche fonctionne" "True" "$(curl -s "$API/specialists?perPage=20" -H "Authorization: Bearer $PARENT" | jq "d['total']>0")"
check "les créneaux restent visibles" "True" "$(curl -s "$API/specialists/$SPEC/slots?from=$FROM&to=$TO" -H "Authorization: Bearer $PARENT" | jq "len(d['days'])>0")"

echo "── 2. Deux choses seulement sont fermées ─────────────────────────────────"
check "aucune coordonnée n'est servie" "True" "$(echo "$F" | jq "d['contact'] is None")"
check "et la fiche le dit" "True" "$(echo "$F" | jq "d['contactLocked']")"
CRENEAU=$(curl -s "$API/specialists/$SPEC/slots?from=$FROM&to=$TO" | jq "d['days'][0]['slots'][0]['startsAt']")
MODE=$(curl -s "$API/specialists/$SPEC/slots?from=$FROM&to=$TO" | jq "d['days'][0]['slots'][0]['consultationType']")
CORPS="{\"startsAt\":\"$CRENEAU\",\"consultationType\":\"$MODE\",\"purpose\":\"FIRST_ASSESSMENT\"}"
check "réserver est refusé (403)" "403" "$(post "$PARENT" "$API/specialists/$SPEC/appointments" "$CORPS")"
check "avec un motif lisible" "CONTACT_LOCKED" "$(body "d['code']")"
check "et aucun rendez-vous n'est créé" "0" "$($PG "SELECT count(*) FROM appointments WHERE \"parentId\"='$UIDP'" | tr -d ' \r')"
check "ni aucun fil de discussion" "0" "$($PG "SELECT count(*) FROM conversations c JOIN appointments a ON a.\"parentId\"=c.\"parentId\" WHERE c.\"parentId\"='$UIDP' AND a.id IS NOT NULL" | tr -d ' \r')"

echo "── 3. Le praticien est traité comme un visiteur, sauf chez lui ──────────"
# Règle du 2026-09-21 : un praticien n'est pas client de l'annuaire. Il voit ses
# propres coordonnées, jamais celles d'un confrère — comme un visiteur.
check "un praticien voit sa propre fiche ouverte" "False" "$(get "$PRO" "$API/specialists/$SPEC" | jq "d['contactLocked']")"
check "mais la fiche d'un confrère reste fermée" "True" "$(get "$PRO" "$API/specialists/$SPEC2" | jq "d['contactLocked']")"
check "et aucune coordonnée ne lui est servie" "True" "$(get "$PRO" "$API/specialists/$SPEC2" | jq "d['contact'] is None")"
check "réserver lui est refusé (403)" "403" "$(post "$PRO" "$API/specialists/$SPEC2/appointments" "$CORPS")"
check "un administrateur aussi" "False" "$(get "$ADMIN" "$API/specialists/$SPEC" | jq "d['contactLocked']")"
check "un visiteur sans compte, non" "True" "$(curl -s "$API/specialists/$SPEC" | jq "d['contactLocked']")"

echo "── 4. Le déblocage est réservé au staff ──────────────────────────────────"
# Les corps JSON se construisent ligne par ligne : écrits dans un $( ), ils
# arrivent tronqués à curl et l'API répond 400 avant d'avoir vu le rôle.
G_ALL="{\"userId\":\"$UIDP\",\"scope\":\"ALL\"}"
G_SANS_SPEC="{\"userId\":\"$UIDP\",\"scope\":\"SPECIALIST\"}"
check "un parent ne se débloque pas seul (403)" "403" "$(post "$PARENT" "$API/admin/access/grants" "$G_ALL")"
check "un praticien non plus (403)" "403" "$(post "$PRO" "$API/admin/access/grants" "$G_ALL")"
check "sans jeton non plus (401)" "401" "$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/admin/access/grants" -H 'Content-Type: application/json' -d '{}')"
check "portée à l'unité sans praticien refusée (400)" "400" "$(post "$ADMIN" "$API/admin/access/grants" "$G_SANS_SPEC")"

echo "── 5. Achat à l'unité : ce praticien, et lui seul ────────────────────────"
G_UN="{\"userId\":\"$UIDP\",\"scope\":\"SPECIALIST\",\"specialistId\":\"$SPEC\",\"source\":\"test\"}"
check "le staff débloque" "201" "$(post "$ADMIN" "$API/admin/access/grants" "$G_UN")"
check "les coordonnées sont servies" "False" "$(get "$PARENT" "$API/specialists/$SPEC" | jq "d['contactLocked']")"
check "le téléphone est là" "True" "$(get "$PARENT" "$API/specialists/$SPEC" | jq "d['contact']['phone'] is not None")"
check "l'autre praticien reste fermé" "True" "$(get "$PARENT" "$API/specialists/$SPEC2" | jq "d['contactLocked']")"
S2=$(curl -s "$API/specialists/$SPEC2/slots?from=$FROM&to=$TO")
CR2=$(echo "$S2" | jq "d['days'][0]['slots'][0]['startsAt']")
M2=$(echo "$S2" | jq "d['days'][0]['slots'][0]['consultationType']")
CORPS2="{\"startsAt\":\"$CR2\",\"consultationType\":\"$M2\",\"purpose\":\"FIRST_ASSESSMENT\"}"
check "et reste irréservable (403)" "403" "$(post "$PARENT" "$API/specialists/$SPEC2/appointments" "$CORPS2")"
post "$ADMIN" "$API/admin/access/grants" "$G_UN" >/dev/null
check "débloquer deux fois ne duplique pas" "1" "$($PG "SELECT count(*) FROM contact_unlocks WHERE \"userId\"='$UIDP' AND \"specialistId\"='$SPEC'" | tr -d ' \r')"
check "la réservation passe" "201" "$(post "$PARENT" "$API/specialists/$SPEC/appointments" "$CORPS")"

echo "── 6. Abonnement : tous les praticiens, jusqu'à une date ─────────────────"
docker exec paps-postgres psql -U paps -d paps -q -c "DELETE FROM contact_unlocks;" >/dev/null 2>&1
FIN=$(python3 -c "import datetime;print((datetime.datetime.now()+datetime.timedelta(days=30)).isoformat())")
G_ABO="{\"userId\":\"$UIDP\",\"scope\":\"ALL\",\"expiresAt\":\"$FIN\",\"source\":\"test\"}"
check "le staff abonne" "201" "$(post "$ADMIN" "$API/admin/access/grants" "$G_ABO")"
check "tous les praticiens s'ouvrent" "False" "$(get "$PARENT" "$API/specialists/$SPEC2" | jq "d['contactLocked']")"
check "l'état d'accès l'annonce" "True" "$(get "$PARENT" "$API/me/access" | jq "d['subscribed']")"
check "avec son échéance" "True" "$(get "$PARENT" "$API/me/access" | jq "d['subscriptionEndsAt'] is not None")"

echo "── 7. Un abonnement échu ne donne plus rien ──────────────────────────────"
docker exec paps-postgres psql -U paps -d paps -q -c "
  UPDATE contact_unlocks SET \"expiresAt\" = now() - interval '1 day' WHERE \"userId\"='$UIDP';" >/dev/null 2>&1
check "les coordonnées se referment" "True" "$(get "$PARENT" "$API/specialists/$SPEC2" | jq "d['contactLocked']")"
check "l'état d'accès le dit" "False" "$(get "$PARENT" "$API/me/access" | jq "d['subscribed']")"

echo "── 8. Cloisonnement ──────────────────────────────────────────────────────"
docker exec paps-postgres psql -U paps -d paps -q -c "DELETE FROM contact_unlocks;" >/dev/null 2>&1
post "$ADMIN" "$API/admin/access/grants" "$G_ALL" >/dev/null
check "le droit d'un parent ne profite pas à un autre" "True" "$(get "$AUTRE" "$API/specialists/$SPEC" | jq "d['contactLocked']")"
check "et son état d'accès reste vide" "False" "$(get "$AUTRE" "$API/me/access" | jq "d['subscribed']")"

echo
echo "  $ok réussis, $ko échoués"
[ "$ko" -eq 0 ]
