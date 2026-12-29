#!/bin/bash
# Chantier 5 — l'annuaire est gratuit pour le parent, le praticien paie.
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

# Purge des comptes laissés par les exécutions précédentes.
# Cette suite crée un compte horodaté à chaque passage ; sans ce ménage,
# la base accumule des centaines de comptes fantômes qui faussent toute
# statistique. Au démarrage plutôt qu'à la fin : une exécution
# interrompue ne doit pas léguer ses résidus à la suivante.
docker exec paps-postgres psql -U paps -d paps -q -c \
  "DELETE FROM users WHERE email ~ '^neuf\.[0-9]+@'" >/dev/null 2>&1
check() { if [ "$2" = "$3" ]; then printf "  ✅ %-58s %s\n" "$1" "$3"; ok=$((ok+1));
          else printf "  ❌ %-58s attendu=%s obtenu=%s\n" "$1" "$2" "$3"; ko=$((ko+1)); fi; }
jq() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)" 2>/dev/null || echo "ERR"; }
post() { local corps="$3"; [ -z "$corps" ] && corps='{}'; curl -s -o /tmp/paps-last.json -w "%{http_code}" -X POST "$2" -H "Authorization: Bearer $1" -H 'Content-Type: application/json' -d "$corps"; }
put() { curl -s -o /tmp/paps-last.json -w "%{http_code}" -X PUT "$2" -H "Authorization: Bearer $1" -H 'Content-Type: application/json' -d "$3"; }
body() { cat /tmp/paps-last.json | jq "$1"; }
login() { curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$1\",\"password\":\"PapsDev2026!\"}" | jq "d['tokens']['accessToken']"; }

NEUF="neuf.$(date +%s)@example.fr"
PROFIL='{"firstName":"Sonia","lastName":"Aubert","birthDate":"1992-05-04","relationship":"MOTHER","addressLine":"9 rue du Port","postalCode":"44000","city":"Nantes"}'
PRO=$(login contact@dubois-psychomot.fr)
SPEC=$($PG "SELECT id FROM specialists WHERE \"displayName\"='Alexandre Dubois'" | tr -d ' \r')

echo "── 1. Un parent tout neuf, sans un centime ───────────────────────────────"
post "" "$API/auth/register" "{\"email\":\"$NEUF\",\"password\":\"MotDePasseSolide2026\",\"displayName\":\"Sonia Aubert\",\"acceptedTerms\":true,\"profile\":$PROFIL}" >/dev/null
T=$(body "d['tokens']['accessToken']")
check "compte créé" "PARENT" "$(body "d['user']['role']")"
check "aucun crédit ne lui est promis" "True" "$(body "'credits' not in d['user']")"
check "aucun abonnement non plus" "True" "$(body "'isSubscriber' not in d['user']")"

echo
echo "── 2. Sans déblocage : l'annuaire oui, les coordonnées non ───────────────"
F=$(curl -s "$API/specialists/$SPEC" -H "Authorization: Bearer $T")
check "la fiche s'ouvre malgré tout" "Alexandre Dubois" "$(echo "$F" | jq "d['displayName']")"
check "avec sa présentation" "True" "$(echo "$F" | jq "len(d['bio'])>20")"
check "et son tarif" "True" "$(echo "$F" | jq "d['hourlyRateCents']>0")"
check "mais aucune coordonnée" "True" "$(echo "$F" | jq "d['contact'] is None")"
check "et la fiche l'annonce" "True" "$(echo "$F" | jq "d['contactLocked']")"
check "l'ancienne route de déblocage a disparu (404)" "404" "$(post "$T" "$API/specialists/$SPEC/unlock")"
check "l'état des droits aussi (404)" "404" "$(curl -s -o /dev/null -w "%{http_code}" "$API/me/entitlements" -H "Authorization: Bearer $T")"

echo
echo "── 3. Les listes ne livrent toujours pas les coordonnées ─────────────────"
L=$(curl -s "$API/specialists?perPage=20" -H "Authorization: Bearer $T")
check "aucune coordonnée dans les résultats" "True" "$(echo "$L" | jq "all('contact' not in s and 'phone' not in s for s in d['items'])")"
check "mais la ville reste publique" "True" "$(echo "$L" | jq "all(len(s['city'])>0 for s in d['items'])")"

echo
echo "── 4. Écrire reste libre, réserver non ───────────────────────────────────"
TH=$(curl -s -X POST "$API/specialists/$SPEC/conversation" -H "Authorization: Bearer $T")
CONV=$(echo "$TH" | jq "d['conversation']['id']")
check "le fil s'ouvre du premier coup" "True" "$(echo "$TH" | jq "len(d['conversation']['id'])==36")"
check "et il peut y écrire" "True" "$(post "$T" "$API/me/conversations/$CONV/messages" '{"content":"Bonjour, quels sont vos delais ?"}' >/dev/null; body "d['isMine']")"
FROM=$(date +%F); TO=$(python3 -c "import datetime;print((datetime.date.today()+datetime.timedelta(days=14)).isoformat())")
D=$(curl -s "$API/specialists/$SPEC/slots?from=$FROM&to=$TO")
CR=$(echo "$D" | jq "d['days'][0]['slots'][0]['startsAt']")
MO=$(echo "$D" | jq "d['days'][0]['slots'][0]['consultationType']")
B="{\"startsAt\":\"$CR\",\"consultationType\":\"$MO\",\"purpose\":\"FIRST_ASSESSMENT\"}"
check "réserver demande un déblocage (403)" "403" "$(post "$T" "$API/specialists/$SPEC/appointments" "$B")"
check "avec un motif lisible" "CONTACT_LOCKED" "$(body "d['code']")"

# Une fois débloqué, le même parent réserve : la barrière n'est pas un mur.
UIDN=$($PG "SELECT id FROM users WHERE email='$NEUF'" | tr -d ' \r')
docker exec paps-postgres psql -U paps -d paps -q -c "
  INSERT INTO contact_unlocks (id, \"userId\", scope, \"expiresAt\", source)
  VALUES (gen_random_uuid(), '$UIDN', 'ALL', NULL, 'test');" >/dev/null 2>&1
check "débloqué, il réserve" "201" "$(post "$T" "$API/specialists/$SPEC/appointments" "$B")"
check "et voit enfin le téléphone" "True" "$(curl -s "$API/specialists/$SPEC" -H "Authorization: Bearer $T" | jq "d['contact']['phone'] is not None")"

echo
echo "── 5. C'est le praticien qui a un abonnement ─────────────────────────────"
S=$(curl -s "$API/me/practice/subscription" -H "Authorization: Bearer $PRO")
check "son plan lui est servi" "True" "$(echo "$S" | jq "d['plan'] in ['FREE','PREMIUM']")"
check "avec ce qu'il donne" "True" "$(echo "$S" | jq "len(d['features'])>=3")"
check "un parent n'a pas cette porte (403)" "403" "$(curl -s -o /dev/null -w "%{http_code}" "$API/me/practice/subscription" -H "Authorization: Bearer $T")"

put "$PRO" "$API/me/practice/subscription" '{"plan":"PREMIUM"}' >/dev/null
check "il passe au plan payant" "PREMIUM" "$(body "d['plan']")"
check "une échéance est posée" "True" "$(body "d['currentPeriodEnd'] is not None")"
check "la mise en avant suit le plan" "t" "$($PG "SELECT \"isPremium\" FROM specialists WHERE id='$SPEC'" | tr -d ' \r')"
check "la fiche porte le badge" "True" "$(curl -s "$API/specialists/$SPEC" -H "Authorization: Bearer $T" | jq "d['isPremium']")"
check "le tri Premium est servi" "200" "$(curl -s -o /dev/null -w "%{http_code}" "$API/specialists?sortBy=PREMIUM" -H "Authorization: Bearer $T")"
check "la fiche remonte dans le tri Premium" "True" "$(curl -s "$API/specialists?sortBy=PREMIUM&perPage=20" -H "Authorization: Bearer $T" | jq "[s['id'] for s in d['items'] if s['isPremium']].count('$SPEC')==1")"

put "$PRO" "$API/me/practice/subscription" '{"plan":"FREE"}' >/dev/null
check "revenir au gratuit retire la mise en avant" "f" "$($PG "SELECT \"isPremium\" FROM specialists WHERE id='$SPEC'" | tr -d ' \r')"
check "et l'échéance disparaît" "None" "$(body "d['currentPeriodEnd']")"
check "un plan inconnu est refusé (400)" "400" "$(put "$PRO" "$API/me/practice/subscription" '{"plan":"OR_MASSIF"}')"
check "un parent ne change pas de plan (403)" "403" "$(put "$T" "$API/me/practice/subscription" '{"plan":"PREMIUM"}')"

echo
echo "── 6. Il ne reste rien du paywall parent ─────────────────────────────────"
check "plus de table des droits" "0" "$($PG "SELECT count(*) FROM information_schema.tables WHERE table_name='entitlements'" | tr -d ' \r')"
check "plus de table d'abonnement parent" "0" "$($PG "SELECT count(*) FROM information_schema.tables WHERE table_name='subscriptions'" | tr -d ' \r')"
check "plus de colonne crédits" "0" "$($PG "SELECT count(*) FROM information_schema.columns WHERE table_name='users' AND column_name='credits'" | tr -d ' \r')"
check "la table d'abonnement praticien existe" "1" "$($PG "SELECT count(*) FROM information_schema.tables WHERE table_name='specialist_subscriptions'" | tr -d ' \r')"

# Le praticien témoin retrouve le plan du jeu de données : sans cela les autres
# suites compteraient un Premium de moins.
put "$PRO" "$API/me/practice/subscription" '{"plan":"PREMIUM"}' >/dev/null

echo
echo "═══════════════════════════════════════════════════════════════════════════"
echo "  $ok réussis, $ko échoués"
echo "═══════════════════════════════════════════════════════════════════════════"
[ "$ko" -eq 0 ]
