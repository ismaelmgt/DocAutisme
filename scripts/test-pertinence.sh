#!/bin/bash
# Chantier 6 — l'annuaire se classe selon les besoins de l'enfant.
API="http://localhost:4800/api"
PG="docker exec paps-postgres psql -U paps -d paps -t -A -c"
ok=0; ko=0
check() { if [ "$2" = "$3" ]; then printf "  ✅ %-58s %s\n" "$1" "$3"; ok=$((ok+1));
          else printf "  ❌ %-58s attendu=%s obtenu=%s\n" "$1" "$2" "$3"; ko=$((ko+1)); fi; }
jq() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)" 2>/dev/null || echo "ERR"; }
post() { local corps="$3"; [ -z "$corps" ] && corps='{}'; curl -s -o /tmp/paps-last.json -w "%{http_code}" -X POST "$2" -H "Authorization: Bearer $1" -H 'Content-Type: application/json' -d "$corps"; }
body() { cat /tmp/paps-last.json | jq "$1"; }
login() { curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$1\",\"password\":\"PapsDev2026!\"}" | jq "d['tokens']['accessToken']"; }

# Les enfants créés par cette suite ne doivent pas s'accumuler d'une
# exécution à l'autre : les puces « Chercher pour » de l'annuaire finissaient
# par afficher le même prénom des dizaines de fois.
docker exec paps-postgres psql -U paps -d paps -q -c "
  DELETE FROM children WHERE \"parentId\" IN (
    SELECT id FROM users WHERE email = 'marie.dupont@example.fr');
" >/dev/null 2>&1

PARENT=$(login marie.dupont@example.fr)
AUTRE=$(login camille.roux@example.fr)

# Trois enfants aux besoins nettement différents : c'est ce qui doit changer
# l'ordre de l'annuaire.
post "$PARENT" "$API/me/children" '{"healthConsent":true,"firstName":"Test-Com","birthDate":"2020-03-01","diagnosisStatus":"DIAGNOSED","needs":["COMMUNICATION"]}' >/dev/null
COM=$(body "d['id']")
post "$PARENT" "$API/me/children" '{"healthConsent":true,"firstName":"Test-Moteur","birthDate":"2019-06-01","diagnosisStatus":"DIAGNOSED","needs":["MOTOR_SKILLS","SENSORY_REGULATION"]}' >/dev/null
MOTEUR=$(body "d['id']")
post "$PARENT" "$API/me/children" '{"healthConsent":true,"firstName":"Test-Essaye","birthDate":"2018-09-01","diagnosisStatus":"DIAGNOSED","needs":["COMMUNICATION"],"approachesTried":["PECS","ABA","DENVER_ESDM"]}' >/dev/null
ESSAYE=$(body "d['id']")

echo "── 1. Les besoins changent l'ordre de l'annuaire ─────────────────────────"
C=$(curl -s "$API/specialists?childId=$COM&sortBy=RELEVANCE&perPage=20" -H "Authorization: Bearer $PARENT")
check "un score accompagne chaque fiche" "True" "$(echo "$C" | jq "all('match' in s for s in d['items'])")"
check "le premier est orthophoniste" "ORTHOPHONISTE" "$(echo "$C" | jq "d['items'][0]['specialization']")"
check "les scores décroissent" "True" "$(echo "$C" | jq "[s['match']['score'] for s in d['items']] == sorted([s['match']['score'] for s in d['items']], reverse=True)")"

M=$(curl -s "$API/specialists?childId=$MOTEUR&sortBy=RELEVANCE&perPage=20" -H "Authorization: Bearer $PARENT")
check "pour un besoin moteur, la tête change" "True" "$(echo "$M" | jq "d['items'][0]['specialization'] in ['PSYCHOMOTRICIEN','ERGOTHERAPEUTE']")"
check "et ce n'est pas le même praticien" "False" "$(python3 -c "
import json
a=json.loads('''$C''')['items'][0]['id']; b=json.loads('''$M''')['items'][0]['id']
print(a==b)" 2>/dev/null || echo ERR)"

echo
echo "── 2. Le classement s'explique ───────────────────────────────────────────"
check "la première fiche donne ses raisons" "True" "$(echo "$C" | jq "len(d['items'][0]['match']['reasons'])>0")"
check "la spécialité est citée" "True" "$(echo "$C" | jq "any('Orthophoniste' in r for r in d['items'][0]['match']['reasons'])")"
check "le besoin est nommé en clair" "True" "$(echo "$C" | jq "any('communication' in r.lower() for r in d['items'][0]['match']['reasons'])")"
check "les approches pertinentes sont citées" "True" "$(echo "$C" | jq "any('PECS' in r for r in d['items'][0]['match']['reasons'])")"
check "aucune raison n'est répétée" "True" "$(echo "$C" | jq "all(len(s['match']['reasons'])==len(set(s['match']['reasons'])) for s in d['items'])")"

echo
echo "── 3. Ce qui fait baisser un praticien ───────────────────────────────────"
check "celui qui n'accepte personne est pénalisé" "True" "$(echo "$C" | jq "all(any('accepte pas' in r for r in s['match']['reasons']) for s in d['items'] if not s['acceptingNewPatients'])")"

E=$(curl -s "$API/specialists?childId=$ESSAYE&sortBy=RELEVANCE&perPage=20" -H "Authorization: Bearer $PARENT")
check "les approches déjà suivies sont signalées" "True" "$(echo "$E" | jq "
any(any('déjà suivies' in r for r in s['match']['reasons']) for s in d['items'])")"
check "un praticien tout essayé passe derrière son équivalent" "True" "$(python3 -c "
import json
com=json.loads('''$C'''); ess=json.loads('''$E''')
# Le même praticien vaut moins pour l'enfant dont tout a déjà été essayé.
top=com['items'][0]['id']
s1=[s['match']['score'] for s in com['items'] if s['id']==top][0]
s2=[s['match']['score'] for s in ess['items'] if s['id']==top][0]
print(s2 < s1)" 2>/dev/null || echo ERR)"

echo
echo "── 4. Les garde-fous ─────────────────────────────────────────────────────"
check "sans enfant, aucun score n'est inventé" "True" "$(curl -s "$API/specialists?perPage=5" -H "Authorization: Bearer $PARENT" | jq "all('match' not in s for s in d['items'])")"
check "pertinence sans enfant : repli sur Premium" "True" "$(curl -s "$API/specialists?sortBy=RELEVANCE&perPage=5" -H "Authorization: Bearer $PARENT" | jq "d['items'][0]['isPremium'] and all('match' not in s for s in d['items'])")"
check "l'enfant d'un autre parent est ignoré" "True" "$(curl -s "$API/specialists?childId=$COM&sortBy=RELEVANCE&perPage=5" -H "Authorization: Bearer $AUTRE" | jq "all('match' not in s for s in d['items'])")"
check "sans compte non plus" "True" "$(curl -s "$API/specialists?childId=$COM&sortBy=RELEVANCE&perPage=5" | jq "all('match' not in s for s in d['items'])")"
check "identifiant d'enfant mal formé refusé (400)" "400" "$(curl -s -o /dev/null -w "%{http_code}" "$API/specialists?childId=pas-un-uuid&sortBy=RELEVANCE" -H "Authorization: Bearer $PARENT")"
check "le total reste celui de l'annuaire" "6" "$(echo "$C" | jq "d['total']")"

echo
echo "── 5. La pertinence se combine aux autres filtres ────────────────────────"
F=$(curl -s "$API/specialists?childId=$COM&sortBy=RELEVANCE&acceptingOnly=true&perPage=20" -H "Authorization: Bearer $PARENT")
check "filtrer sur ceux qui prennent des patients" "True" "$(echo "$F" | jq "all(s['acceptingNewPatients'] for s in d['items'])")"
check "et le classement tient toujours" "True" "$(echo "$F" | jq "[s['match']['score'] for s in d['items']] == sorted([s['match']['score'] for s in d['items']], reverse=True)")"
L=$(curl -s "$API/specialists?childId=$COM&sortBy=RELEVANCE&location=Paris&perPage=20" -H "Authorization: Bearer $PARENT")
check "restreindre à une ville" "True" "$(echo "$L" | jq "all(s['city']=='Paris' for s in d['items'])")"
check "les scores y sont encore" "True" "$(echo "$L" | jq "all('match' in s for s in d['items'])")"

echo
echo "── 6. Pagination d'un classement calculé ─────────────────────────────────"
P1=$(curl -s "$API/specialists?childId=$COM&sortBy=RELEVANCE&perPage=2&page=1" -H "Authorization: Bearer $PARENT")
P2=$(curl -s "$API/specialists?childId=$COM&sortBy=RELEVANCE&perPage=2&page=2" -H "Authorization: Bearer $PARENT")
check "deux fiches par page" "2" "$(echo "$P1" | jq "len(d['items'])")"
check "la page 2 ne répète pas la page 1" "True" "$(python3 -c "
import json
a={s['id'] for s in json.loads('''$P1''')['items']}
b={s['id'] for s in json.loads('''$P2''')['items']}
print(len(a & b)==0)" 2>/dev/null || echo ERR)"
check "et elle vient bien après" "True" "$(python3 -c "
import json
a=[s['match']['score'] for s in json.loads('''$P1''')['items']]
b=[s['match']['score'] for s in json.loads('''$P2''')['items']]
print(min(a) >= max(b))" 2>/dev/null || echo ERR)"

# Ménage : les enfants de test ne restent pas dans le jeu de données.
for c in "$COM" "$MOTEUR" "$ESSAYE"; do
  curl -s -o /dev/null -X DELETE "$API/me/children/$c" -H "Authorization: Bearer $PARENT"
done

echo
echo "═══════════════════════════════════════════════════════════════════════════"
echo "  $ok réussis, $ko échoués"
echo "═══════════════════════════════════════════════════════════════════════════"
[ "$ko" -eq 0 ]
