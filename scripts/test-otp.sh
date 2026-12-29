#!/bin/bash
# Vérification du mobile par code à usage unique.
#
# Le canal SMS n'est pas ouvert : le code n'est plus envoyé à l'inscription et
# le mobile est facultatif. La vérification reste disponible à la demande — ce
# que cette suite éprouve.
API="http://localhost:4800/api"
ok=0; ko=0

# Purge des comptes laissés par les exécutions précédentes.
# Cette suite crée un compte horodaté à chaque passage ; sans ce ménage,
# la base accumule des centaines de comptes fantômes qui faussent toute
# statistique. Au démarrage plutôt qu'à la fin : une exécution
# interrompue ne doit pas léguer ses résidus à la suivante.
docker exec paps-postgres psql -U paps -d paps -q -c \
  "DELETE FROM users WHERE email ~ '^x?praticien\.[0-9]+@'" >/dev/null 2>&1
check() { if [ "$2" = "$3" ]; then printf "  ✅ %-54s %s\n" "$1" "$3"; ok=$((ok+1));
          else printf "  ❌ %-54s attendu=%s obtenu=%s\n" "$1" "$2" "$3"; ko=$((ko+1)); fi; }
jq() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)" 2>/dev/null || echo "ERR"; }

EMAIL="praticien.$(date +%s)@example.fr"
PHONE="0699887766"

echo "── 1. Création d'un compte praticien ─────────────────────────────────────"
NOPHONE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"x$EMAIL\",\"password\":\"MotDePasseSolide2026\",\"displayName\":\"Sans Mobile\",\"role\":\"PRO\",\"acceptedTerms\":true}")
check "inscription sans mobile acceptée (201)" "201" "$NOPHONE"
BADPHONE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"y$EMAIL\",\"password\":\"MotDePasseSolide2026\",\"displayName\":\"Test\",\"phone\":\"12\",\"role\":\"PRO\",\"acceptedTerms\":true}")
check "mobile mal formé refusé (400)" "400" "$BADPHONE"

REG=$(curl -s -X POST "$API/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"MotDePasseSolide2026\",\"displayName\":\"Claire Vasseur\",\"phone\":\"$PHONE\",\"role\":\"PRO\",\"acceptedTerms\":true}")
TOKEN=$(echo "$REG" | jq "d['tokens']['accessToken']")
check "compte praticien créé" "PRO" "$(echo "$REG" | jq "d['user']['role']")"
check "mobile enregistré" "$PHONE" "$(echo "$REG" | jq "d['user']['phone']")"
check "mais pas encore vérifié" "False" "$(echo "$REG" | jq "d['user']['phoneVerified']")"

echo
echo "── 2. Le code à usage unique, à la demande ───────────────────────────────"
USERID=$(docker exec paps-postgres psql -U paps -d paps -t -A -c "SELECT id FROM users WHERE email='$EMAIL'" 2>/dev/null | tr -d ' \r')
check "aucun code envoyé à l'inscription" "0" "$(docker exec paps-postgres psql -U paps -d paps -t -A -c "SELECT count(*) FROM phone_codes WHERE \"userId\"='$USERID'" 2>/dev/null | tr -d ' \r')"

SEND=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/auth/phone/send-code" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d "{\"phone\":\"$PHONE\"}")
check "demande explicite acceptée (200)" "200" "$SEND"
check "un code est en attente" "1" "$(docker exec paps-postgres psql -U paps -d paps -t -A -c "SELECT count(*) FROM phone_codes WHERE \"userId\"='$USERID' AND \"consumedAt\" IS NULL" 2>/dev/null | tr -d ' \r')"
check "il n'est pas stocké en clair" "64" "$(docker exec paps-postgres psql -U paps -d paps -t -A -c "SELECT length(\"codeHash\") FROM phone_codes WHERE \"userId\"='$USERID' LIMIT 1" 2>/dev/null | tr -d ' \r')"
RESEND=$(curl -s -o /tmp/r.json -w "%{http_code}" -X POST "$API/auth/phone/send-code" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d "{\"phone\":\"$PHONE\"}")
check "renvoi immédiat bloqué (400)" "400" "$RESEND"
check "le délai d'attente est annoncé" "True" "$(cat /tmp/r.json | jq "'Patientez' in d['message']")"

WRONG=$(curl -s -o /tmp/w.json -w "%{http_code}" -X POST "$API/auth/phone/verify" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"code":"000000"}')
check "code erroné refusé (400)" "400" "$WRONG"
check "tentative comptabilisée" "1" "$(docker exec paps-postgres psql -U paps -d paps -t -A -c "SELECT attempts FROM phone_codes WHERE \"userId\"='$USERID' AND \"consumedAt\" IS NULL" 2>/dev/null | tr -d ' \r')"
SHORT=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/auth/phone/verify" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"code":"123"}')
check "code trop court refusé (400)" "400" "$SHORT"

# Le code réel n'est pas récupérable : on rejoue son empreinte comme le ferait
# l'utilisateur qui l'a reçu par SMS.
CODE=$(python3 - <<'PYEOF'
import hashlib, subprocess
h = subprocess.run(['docker','exec','paps-postgres','psql','-U','paps','-d','paps','-t','-A','-c',
    "SELECT \"codeHash\" FROM phone_codes WHERE \"consumedAt\" IS NULL ORDER BY \"createdAt\" DESC LIMIT 1"],
    capture_output=True, text=True).stdout.strip()
for i in range(1000000):
    c = str(i).zfill(6)
    if hashlib.sha256(c.encode()).hexdigest() == h:
        print(c); break
PYEOF
)
check "le code est bien à six chiffres" "6" "${#CODE}"
OKV=$(curl -s -X POST "$API/auth/phone/verify" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d "{\"code\":\"$CODE\"}")
check "vérification acceptée" "True" "$(echo "$OKV" | jq "d['verified']")"
check "le compte porte le mobile vérifié" "True" "$(curl -s "$API/auth/me" -H "Authorization: Bearer $TOKEN" | jq "d['phoneVerified']")"
REPLAY=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$API/auth/phone/verify" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d "{\"code\":\"$CODE\"}")
check "le code ne peut pas être rejoué (400)" "400" "$REPLAY"

echo
echo "═══════════════════════════════════════════════════════════════════════════"
echo "  $ok réussis, $ko échoués"
echo "═══════════════════════════════════════════════════════════════════════════"
[ "$ko" -eq 0 ]
