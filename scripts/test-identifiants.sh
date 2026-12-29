#!/bin/bash
# Changement d'identifiants : mot de passe et adresse email.
API="http://localhost:4800/api"
PG="docker exec paps-postgres psql -U paps -d paps -t -A -c"
ok=0; ko=0

# Purge des comptes laissés par les exécutions précédentes.
# Cette suite crée un compte horodaté à chaque passage ; sans ce ménage,
# la base accumule des centaines de comptes fantômes qui faussent toute
# statistique. Au démarrage plutôt qu'à la fin : une exécution
# interrompue ne doit pas léguer ses résidus à la suivante.
docker exec paps-postgres psql -U paps -d paps -q -c \
  "DELETE FROM users WHERE email ~ '^ident\.[0-9]+@' OR email ~ '^ident\.neuve\.[0-9]+@'" >/dev/null 2>&1
check() { if [ "$2" = "$3" ]; then printf "  ✅ %-58s %s\n" "$1" "$3"; ok=$((ok+1));
          else printf "  ❌ %-58s attendu=%s obtenu=%s\n" "$1" "$2" "$3"; ko=$((ko+1)); fi; }
jq() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)" 2>/dev/null || echo "ERR"; }
post() { local corps="$3"; [ -z "$corps" ] && corps='{}'; curl -s -o /tmp/paps-last.json -w "%{http_code}" -X POST "$2" -H "Authorization: Bearer $1" -H 'Content-Type: application/json' -d "$corps"; }
body() { cat /tmp/paps-last.json | jq "$1"; }

STAMP=$(date +%s)
MAIL="ident.$STAMP@example.fr"
MDP="MotDePasseSolide2026"
PROFIL='{"firstName":"Inès","lastName":"Rivière","birthDate":"1990-11-02","relationship":"MOTHER","addressLine":"12 rue Pasteur","postalCode":"69003","city":"Lyon"}'

post "" "$API/auth/register" "{\"email\":\"$MAIL\",\"password\":\"$MDP\",\"displayName\":\"Inès Rivière\",\"acceptedTerms\":true,\"profile\":$PROFIL}" >/dev/null
T=$(body "d['tokens']['accessToken']")
RT=$(body "d['tokens']['refreshToken']")
USER_ID=$($PG "SELECT id FROM users WHERE email='$MAIL'" | tr -d ' \r')

echo "── 1. Ce qui protège le changement de mot de passe ───────────────────────"
B="{\"currentPassword\":\"$MDP\",\"newPassword\":\"AutreMotDePasse2026\"}"
check "sans jeton (401)" "401" "$(post "" "$API/auth/password" "$B")"
B="{\"currentPassword\":\"pas-le-bon\",\"newPassword\":\"AutreMotDePasse2026\"}"
check "mot de passe actuel faux (400)" "400" "$(post "$T" "$API/auth/password" "$B")"
check "le motif désigne le champ" "True" "$(body "'currentPassword' in str(d.get('fields', {}))")"
B="{\"currentPassword\":\"$MDP\",\"newPassword\":\"court\"}"
check "nouveau mot de passe trop court (400)" "400" "$(post "$T" "$API/auth/password" "$B")"
B="{\"currentPassword\":\"$MDP\",\"newPassword\":\"$MDP\"}"
check "réutiliser le même est refusé (400)" "400" "$(post "$T" "$API/auth/password" "$B")"
check "et on dit pourquoi" "True" "$(body "'différent' in d['message']")"

echo
echo "── 2. Le changement, et ce qu'il emporte ─────────────────────────────────"
AVANT=$($PG "SELECT count(*) FROM refresh_tokens WHERE \"userId\"='$USER_ID' AND \"revokedAt\" IS NULL" | tr -d ' \r')
NOUVEAU="NouveauMotDePasse2026"
B="{\"currentPassword\":\"$MDP\",\"newPassword\":\"$NOUVEAU\"}"
check "changement accepté (200)" "200" "$(post "$T" "$API/auth/password" "$B")"
NT=$(body "d['tokens']['accessToken']")
NRT=$(body "d['tokens']['refreshToken']")
# Comparer les jetons d'accès serait instable : deux JWT émis pour le même
# compte dans la même seconde sont identiques octet pour octet (mêmes `sub`,
# `iat` et `exp`). Ce qui tourne vraiment, c'est le jeton de rafraîchissement,
# et l'ancien est révoqué deux lignes plus bas.
check "une session neuve est rendue" "True" "$(python3 -c "print(len('$NT')>100 and len('$NRT')>20 and '$NRT'!='$RT')")"
check "l'utilisateur est renvoyé avec" "$MAIL" "$(body "d['user']['email']")"
check "l'ancienne session est révoquée" "401" "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$API/auth/refresh" -H 'Content-Type: application/json' -d "{\"refreshToken\":\"$RT\"}")"
check "la nouvelle fonctionne" "200" "$(curl -s -o /dev/null -w '%{http_code}' "$API/auth/me" -H "Authorization: Bearer $NT")"
B="{\"email\":\"$MAIL\",\"password\":\"$MDP\"}"
check "l'ancien mot de passe ne connecte plus (401)" "401" "$(post "" "$API/auth/login" "$B")"
B="{\"email\":\"$MAIL\",\"password\":\"$NOUVEAU\"}"
check "le nouveau connecte" "200" "$(post "" "$API/auth/login" "$B")"
check "le mot de passe n'est jamais stocké en clair" "0" "$($PG "SELECT count(*) FROM users WHERE id='$USER_ID' AND \"passwordHash\" LIKE '%$NOUVEAU%'" | tr -d ' \r')"

echo
echo "── 3. Changer d'adresse email ────────────────────────────────────────────"
NMAIL="ident.neuve.$STAMP@example.fr"
B="{\"currentPassword\":\"$NOUVEAU\",\"email\":\"$NMAIL\"}"
check "sans jeton (401)" "401" "$(post "" "$API/auth/email" "$B")"
B="{\"currentPassword\":\"pas-le-bon\",\"email\":\"$NMAIL\"}"
check "mot de passe faux (400)" "400" "$(post "$NT" "$API/auth/email" "$B")"
B="{\"currentPassword\":\"$NOUVEAU\",\"email\":\"pas-une-adresse\"}"
check "adresse mal formée (400)" "400" "$(post "$NT" "$API/auth/email" "$B")"
B="{\"currentPassword\":\"$NOUVEAU\",\"email\":\"$MAIL\"}"
check "sa propre adresse est refusée (400)" "400" "$(post "$NT" "$API/auth/email" "$B")"
B="{\"currentPassword\":\"$NOUVEAU\",\"email\":\"marie.dupont@example.fr\"}"
check "une adresse déjà prise est refusée (409)" "409" "$(post "$NT" "$API/auth/email" "$B")"
B="{\"currentPassword\":\"$NOUVEAU\",\"email\":\"$NMAIL\"}"
check "changement accepté (200)" "200" "$(post "$NT" "$API/auth/email" "$B")"
check "la nouvelle adresse est rendue" "$NMAIL" "$(body "d['email']")"
check "elle redevient non vérifiée" "0" "$($PG "SELECT count(*) FROM users WHERE id='$USER_ID' AND \"emailVerifiedAt\" IS NOT NULL" | tr -d ' \r')"
check "la session reste ouverte" "200" "$(curl -s -o /dev/null -w '%{http_code}' "$API/auth/me" -H "Authorization: Bearer $NT")"
B="{\"email\":\"$MAIL\",\"password\":\"$NOUVEAU\"}"
check "l'ancienne adresse ne connecte plus (401)" "401" "$(post "" "$API/auth/login" "$B")"
B="{\"email\":\"$NMAIL\",\"password\":\"$NOUVEAU\"}"
check "la nouvelle connecte" "200" "$(post "" "$API/auth/login" "$B")"

echo
echo "── 4. Un praticien change aussi les siens ────────────────────────────────"
PRO=$(post "" "$API/auth/login" '{"email":"elodie.martin@ortho-autisme.fr","password":"PapsDev2026!"}' >/dev/null; body "d['tokens']['accessToken']")
check "mot de passe actuel exigé aussi de lui (400)" "400" "$(post "$PRO" "$API/auth/password" '{"currentPassword":"faux","newPassword":"AutreMotDePasse2026"}')"
check "et le changement lui est ouvert (200)" "200" "$(post "$PRO" "$API/auth/password" '{"currentPassword":"PapsDev2026!","newPassword":"PraticienTemporaire2026"}')"
# On lui rend son mot de passe de démonstration.
NPRO=$(body "d['tokens']['accessToken']")
post "$NPRO" "$API/auth/password" '{"currentPassword":"PraticienTemporaire2026","newPassword":"PapsDev2026!"}' >/dev/null
check "mot de passe de démonstration rétabli" "200" "$(post "" "$API/auth/login" '{"email":"elodie.martin@ortho-autisme.fr","password":"PapsDev2026!"}')"

echo

echo
echo "── Droit de rectification (RGPD art. 16) ─────────────────────────────────"
# Corriger son nom n'est pas un confort : toute donnée inexacte doit pouvoir
# être rectifiée par la personne concernée, sans passer par un support.
# Le compte a changé d'adresse ET de mot de passe au fil des blocs : on se
# reconnecte avec ses identifiants courants, pas ceux de l'inscription.
post "" "$API/auth/login" "{\"email\":\"$NMAIL\",\"password\":\"$NOUVEAU\"}" >/dev/null
T2=$(body "d['tokens']['accessToken']")
B='{"displayName":"Nom Rectifié"}'
check "le nom affiché se corrige (200)" "200" "$(curl -s -o /tmp/paps-last.json -w '%{http_code}' -X PATCH "$API/auth/me" -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' -d "$B")"
check "et la réponse porte le nouveau nom" "Nom Rectifié" "$(body "d['displayName']")"
check "il est bien en base" "Nom Rectifié" "$($PG "SELECT \"displayName\" FROM users WHERE id='$USER_ID'" | tr -d '\r')"
B='{"displayName":"N"}'
check "un nom trop court est refusé (400)" "400" "$(curl -s -o /tmp/paps-last.json -w '%{http_code}' -X PATCH "$API/auth/me" -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' -d "$B")"
B='{"displayName":"Nom Rectifié","phone":"0699001122"}'
check "changer de numéro passe (200)" "200" "$(curl -s -o /tmp/paps-last.json -w '%{http_code}' -X PATCH "$API/auth/me" -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' -d "$B")"
check "et le rend non vérifié" "False" "$(body "d['phoneVerified']")"
check "sans session, refusé (401)" "401" "$(curl -s -o /dev/null -w '%{http_code}' -X PATCH "$API/auth/me" -H 'Content-Type: application/json' -d '{"displayName":"Intrus"}')"

echo "═══════════════════════════════════════════════════════════════════════════"
echo "  $ok réussis, $ko échoués"
echo "═══════════════════════════════════════════════════════════════════════════"
[ "$ko" -eq 0 ]
