#!/bin/bash
# Espace parent : fiche d'identité obligatoire, praticiens favoris, agenda.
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
  "DELETE FROM users WHERE email ~ '^lea\.[0-9]+@' OR email ~ '^pro\.[0-9]+@'" >/dev/null 2>&1
check() { if [ "$2" = "$3" ]; then printf "  ✅ %-56s %s\n" "$1" "$3"; ok=$((ok+1));
          else printf "  ❌ %-56s attendu=%s obtenu=%s\n" "$1" "$2" "$3"; ko=$((ko+1)); fi; }
jq() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)" 2>/dev/null || echo "ERR"; }
login() { curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$1\",\"password\":\"PapsDev2026!\"}" | jq "d['tokens']['accessToken']"; }

STAMP=$(date +%s)
PROFIL='{"firstName":"Léa","lastName":"Moreau","birthDate":"1990-06-15","relationship":"MOTHER","addressLine":"22 rue des Lilas","postalCode":"33000","city":"Bordeaux"}'

echo "── 1. La fiche est obligatoire à l'inscription d'un parent ───────────────"
SANS=$(curl -s -o /tmp/p1.json -w "%{http_code}" -X POST "$API/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"sans.$STAMP@example.fr\",\"password\":\"MotDePasseSolide2026\",\"displayName\":\"Sans Fiche\",\"acceptedTerms\":true}")
check "parent sans fiche refusé (400)" "400" "$SANS"
check "le champ fautif est désigné" "True" "$(cat /tmp/p1.json | jq "'profile' in str(d)")"

MINEUR=$(echo "$PROFIL" | python3 -c "import json,sys; d=json.load(sys.stdin); d['birthDate']='2014-06-15'; print(json.dumps(d))")
CODE=$(curl -s -o /tmp/p2.json -w "%{http_code}" -X POST "$API/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"mineur.$STAMP@example.fr\",\"password\":\"MotDePasseSolide2026\",\"displayName\":\"Mineur\",\"acceptedTerms\":true,\"profile\":$MINEUR}")
check "titulaire mineur refusé (400)" "400" "$CODE"
check "le motif est explicite" "True" "$(cat /tmp/p2.json | jq "'majeur' in str(d)")"

CPKO=$(echo "$PROFIL" | python3 -c "import json,sys; d=json.load(sys.stdin); d['postalCode']='3300'; print(json.dumps(d))")
check "code postal à 4 chiffres refusé (400)" "400" "$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/auth/register" \
  -H 'Content-Type: application/json' -d "{\"email\":\"cp.$STAMP@example.fr\",\"password\":\"MotDePasseSolide2026\",\"displayName\":\"CP\",\"acceptedTerms\":true,\"profile\":$CPKO}")"

echo
echo "── 2. Inscription complète ───────────────────────────────────────────────"
EMAIL="lea.$STAMP@example.fr"
REG=$(curl -s -X POST "$API/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"MotDePasseSolide2026\",\"displayName\":\"Léa Moreau\",\"acceptedTerms\":true,\"profile\":$PROFIL}")
TOK=$(echo "$REG" | jq "d['tokens']['accessToken']")

# Ce parent vient d'être créé : le bloc d'accès posé en tête de suite ne
# pouvait pas le connaître. On le débloque maintenant.
docker exec paps-postgres psql -U paps -d paps -q -c "
  INSERT INTO contact_unlocks (id, \"userId\", scope, \"expiresAt\", source)
  SELECT gen_random_uuid(), id, 'ALL', NULL, 'test' FROM users WHERE role = 'PARENT'
  AND id NOT IN (SELECT \"userId\" FROM contact_unlocks WHERE scope = 'ALL');
" >/dev/null 2>&1
check "compte créé" "PARENT" "$(echo "$REG" | jq "d['user']['role']")"
check "fiche signalée complète" "True" "$(echo "$REG" | jq "d['user']['profileComplete']")"
check "aucun SMS n'est exigé" "False" "$(echo "$REG" | jq "d['user']['phoneVerified']")"

P=$(curl -s "$API/me/profile" -H "Authorization: Bearer $TOK")
check "la fiche est relue telle quelle" "Léa Moreau" "$(echo "$P" | jq "d['firstName']+' '+d['lastName']")"
check "lien avec l'enfant conservé" "MOTHER" "$(echo "$P" | jq "d['relationship']")"
check "département déduit du code postal" "33" "$(echo "$P" | jq "d['department']")"
check "et nommé par le serveur" "Gironde" "$(echo "$P" | jq "d['departmentLabel']")"
check "la date reste une date" "1990-06-15" "$(echo "$P" | jq "d['birthDate']")"

echo
echo "── 3. Un praticien n'a pas de fiche parent ───────────────────────────────"
PRO=$(curl -s -X POST "$API/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"pro.$STAMP@example.fr\",\"password\":\"MotDePasseSolide2026\",\"displayName\":\"Dr Vasseur\",\"role\":\"PRO\",\"acceptedTerms\":true}")
check "inscription pro sans fiche acceptée" "PRO" "$(echo "$PRO" | jq "d['user']['role']")"
check "elle n'est jamais réclamée au pro" "True" "$(echo "$PRO" | jq "d['user']['profileComplete']")"
check "l'espace parent lui est fermé (403)" "403" "$(curl -s -o /dev/null -w "%{http_code}" "$API/me/profile" \
  -H "Authorization: Bearer $(echo "$PRO" | jq "d['tokens']['accessToken']")")"

echo
echo "── 4. Déménagement ───────────────────────────────────────────────────────"
MAJ=$(curl -s -X PUT "$API/me/profile" -H "Authorization: Bearer $TOK" -H 'Content-Type: application/json' \
  -d '{"addressLine":"3 quai Saint-Antoine","postalCode":"69002","city":"Lyon"}')
check "adresse mise à jour" "Lyon" "$(echo "$MAJ" | jq "d['city']")"
check "département recalculé, pas saisi" "69" "$(echo "$MAJ" | jq "d['department']")"
check "le reste de la fiche est intact" "Moreau" "$(echo "$MAJ" | jq "d['lastName']")"
check "corse gérée (20000 → 2A)" "2A" "$(curl -s -X PUT "$API/me/profile" -H "Authorization: Bearer $TOK" \
  -H 'Content-Type: application/json' -d '{"postalCode":"20000","city":"Ajaccio"}' | jq "d['department']")"
check "requête vide refusée (400)" "400" "$(curl -s -o /dev/null -w "%{http_code}" -X PUT "$API/me/profile" \
  -H "Authorization: Bearer $TOK" -H 'Content-Type: application/json' -d '{}')"

echo
echo "── 5. Praticiens favoris ─────────────────────────────────────────────────"
SPEC=$(curl -s "$API/specialists?perPage=2" | python3 -c "import json,sys; print(json.load(sys.stdin)['items'][0]['id'])")
SPEC2=$(curl -s "$API/specialists?perPage=2" | python3 -c "import json,sys; print(json.load(sys.stdin)['items'][1]['id'])")
check "liste vide au départ" "0" "$(curl -s "$API/me/favorites" -H "Authorization: Bearer $TOK" | jq "len(d)")"
curl -s -o /dev/null -X PUT "$API/me/favorites/$SPEC" -H "Authorization: Bearer $TOK"
curl -s -o /dev/null -X PUT "$API/me/favorites/$SPEC2" -H "Authorization: Bearer $TOK"
check "deux praticiens mis de côté" "2" "$(curl -s "$API/me/favorites" -H "Authorization: Bearer $TOK" | jq "len(d)")"
curl -s -o /dev/null -X PUT "$API/me/favorites/$SPEC" -H "Authorization: Bearer $TOK"
check "ajouter deux fois ne duplique pas" "2" "$(curl -s "$API/me/favorites" -H "Authorization: Bearer $TOK" | jq "len(d)")"
curl -s -o /dev/null -X DELETE "$API/me/favorites/$SPEC2" -H "Authorization: Bearer $TOK"
check "retrait effectif" "1" "$(curl -s "$API/me/favorites" -H "Authorization: Bearer $TOK" | jq "len(d)")"
check "la liste reste privée" "0" "$(curl -s "$API/me/favorites" -H "Authorization: Bearer $(login marie.dupont@example.fr)" | jq "len(d)")"

echo
echo "── 6. Agenda : rendez-vous à venir et passés ─────────────────────────────"
check "agenda vide pour un compte neuf" "0" "$(curl -s "$API/me/agenda" -H "Authorization: Bearer $TOK" | jq "len(d['upcoming'])+len(d['past'])")"

# Réserver ne coûte plus rien : n'importe quel parent inscrit peut le faire.
DEB=$(date +%F)
FIN_=$(python3 -c "import datetime;print((datetime.date.today()+datetime.timedelta(days=14)).isoformat())")
# Un praticien qui accepte des patients ET qui a des créneaux : sans ce
# filtre le test échouerait sur une fiche en liste d'attente.
SPID=$(curl -s "$API/specialists?perPage=20&acceptingOnly=true" | python3 -c "
import json,sys
print(json.load(sys.stdin)['items'][0]['id'])")
DISPO=$(curl -s "$API/specialists/$SPID/slots?from=$DEB&to=$FIN_")
CRENEAU=$(echo "$DISPO" | jq "d['days'][0]['slots'][0]['startsAt']")
MODE=$(echo "$DISPO" | jq "d['days'][0]['slots'][0]['consultationType']")
B="{\"startsAt\":\"$CRENEAU\",\"consultationType\":\"$MODE\",\"purpose\":\"FIRST_ASSESSMENT\",\"note\":\"Bilan de langage\"}"
RDV=$(curl -s -X POST "$API/specialists/$SPID/appointments" -H "Authorization: Bearer $TOK" \
  -H 'Content-Type: application/json' -d "$B")
RID=$(echo "$RDV" | jq "d['id']")
check "réservation enregistrée" "True" "$(echo "$RDV" | jq "len(d['id'])==36")"

AG=$(curl -s "$API/me/agenda" -H "Authorization: Bearer $TOK")
check "le rendez-vous apparaît dans « à venir »" "1" "$(echo "$AG" | jq "len([a for a in d['upcoming'] if a['id']=='$RID'])")"
check "il porte son créneau" "$CRENEAU" "$(echo "$AG" | jq "[a for a in d['upcoming'] if a['id']=='$RID'][0]['startsAt']")"
check "et sa durée" "True" "$(echo "$AG" | jq "[a for a in d['upcoming'] if a['id']=='$RID'][0]['durationMinutes']>0")"
check "le praticien est nommé" "True" "$(echo "$AG" | jq "len([a for a in d['upcoming'] if a['id']=='$RID'][0]['specialist']['displayName'])>3")"
check "le motif est repris" "FIRST_ASSESSMENT" "$(echo "$AG" | jq "[a for a in d['upcoming'] if a['id']=='$RID'][0]['purpose']")"
check "la note du parent est conservée" "Bilan de langage" "$(echo "$AG" | jq "[a for a in d['upcoming'] if a['id']=='$RID'][0]['parentNote']")"

curl -s -o /dev/null -X POST "$API/me/appointments/$RID/cancel" -H "Authorization: Bearer $TOK" \
  -H 'Content-Type: application/json' -d '{"reason":"Imprévu"}'
AG=$(curl -s "$API/me/agenda" -H "Authorization: Bearer $TOK")
check "annulé, il bascule dans l'historique" "1" "$(echo "$AG" | jq "len([a for a in d['past'] if a['id']=='$RID'])")"
check "et quitte les rendez-vous à venir" "0" "$(echo "$AG" | jq "len([a for a in d['upcoming'] if a['id']=='$RID'])")"
check "le motif d'annulation est conservé" "Imprévu" "$(echo "$AG" | jq "[a for a in d['past'] if a['id']=='$RID'][0]['cancelReason']")"

check "l'agenda d'un autre parent ne le montre pas" "0" "$(curl -s "$API/me/agenda" -H "Authorization: Bearer $(login marie.dupont@example.fr)" \
  | jq "len([a for a in d['upcoming']+d['past'] if a['id']=='$RID'])")"
check "agenda fermé sans authentification (401)" "401" "$(curl -s -o /dev/null -w "%{http_code}" "$API/me/agenda")"

echo
echo "═══════════════════════════════════════════════════════════════════════════"
echo "  $ok réussis, $ko échoués"
echo "═══════════════════════════════════════════════════════════════════════════"
[ "$ko" -eq 0 ]
