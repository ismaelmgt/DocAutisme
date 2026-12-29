#!/bin/bash
# Suppression de compte : délai de rétractation, effacement réel, retour des
# droits payés. Ce que la loi impose (RGPD art. 17) et ce que l'on promet.
# Bash développe les accolades : un corps JSON écrit en ligne, `{"a":1,"b":2}`,
# est éclaté en deux mots sur la virgule et curl ne reçoit qu'un fragment. Les
# autres suites contournent en passant par une variable ; on désactive ici la
# règle une fois pour toutes.
set +B

API="http://localhost:4800/api"
PG="docker exec paps-postgres psql -U paps -d paps -t -A -c"
ok=0; ko=0

# Purge des comptes laissés par les exécutions précédentes.
docker exec paps-postgres psql -U paps -d paps -q -c \
  "DELETE FROM users WHERE email ~ '^suppr\.[0-9]+' OR email ~ '^suppr-'" >/dev/null 2>&1
docker exec paps-postgres psql -U paps -d paps -q -c \
  "DELETE FROM users WHERE email LIKE 'supprime-%@compte-efface.invalid' AND \"displayName\"='Compte supprimé' AND \"createdAt\" > now() - interval '1 day'" >/dev/null 2>&1

check() { if [ "$2" = "$3" ]; then printf "  ✅ %-58s %s\n" "$1" "$3"; ok=$((ok+1));
          else printf "  ❌ %-58s attendu=%s obtenu=%s\n" "$1" "$2" "$3"; ko=$((ko+1)); fi; }
jq() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)" 2>/dev/null || echo "ERR"; }
body() { cat /tmp/paps-suppr.json | jq "$1"; }
# Les guillemets à l'intérieur d'une expansion `${4:+...}` sont pris au pied de
# la lettre : curl recevait alors un corps entouré de guillemets littéraux, donc
# un JSON invalide. On distingue donc les deux cas au lieu de les condenser.
appel() {
  if [ -n "$4" ]; then
    curl -s -o /tmp/paps-suppr.json -w "%{http_code}" -X "$1" "$3" \
      -H "Authorization: Bearer $2" -H 'Content-Type: application/json' -d "$4"
  else
    curl -s -o /tmp/paps-suppr.json -w "%{http_code}" -X "$1" "$3" \
      -H "Authorization: Bearer $2" -H 'Content-Type: application/json'
  fi
}

STAMP=$(date +%s)
MAIL="suppr.$STAMP@example.fr"
MDP="MotDePasseSolide2026"
PROFIL='{"firstName":"Awa","lastName":"Diallo","birthDate":"1988-04-12","relationship":"MOTHER","addressLine":"5 rue des Lilas","postalCode":"75011","city":"Paris"}'

appel POST "" "$API/auth/register" "{\"email\":\"$MAIL\",\"password\":\"$MDP\",\"displayName\":\"Awa Diallo\",\"acceptedTerms\":true,\"profile\":$PROFIL}" >/dev/null
T=$(body "d['tokens']['accessToken']")
UID_=$($PG "SELECT id FROM users WHERE email='$MAIL'" | tr -d ' \r')

appel POST "$T" "$API/me/children" '{"healthConsent":true,"firstName":"Sami","birthDate":"2019-03-08","diagnosisStatus":"DIAGNOSED","needs":["COMMUNICATION"],"approachesTried":[]}' >/dev/null

# Un achat sans échéance, celui que le recouvrement doit rendre.
$PG "INSERT INTO contact_unlocks (id, \"userId\", scope, \"expiresAt\", source, \"createdAt\") VALUES (gen_random_uuid(), '$UID_', 'ALL', NULL, 'test', now())" >/dev/null

echo "── 1. Ce que la suppression annonce avant d'être faite ───────────────────"
check "sans session, l'avis est refusé (401)" "401" "$(appel GET "" "$API/auth/account/deletion-notice")"
check "l'avis se charge (200)" "200" "$(appel GET "$T" "$API/auth/account/deletion-notice")"
check "il annonce le délai de grâce" "30" "$(body "d['joursDeGrace']")"
check "il annonce la durée de réclamation" "3" "$(body "d['anneesDeReclamation']")"
check "il nomme l'adresse qui rouvre les droits" "$MAIL" "$(body "d['adresseDeReclamation']")"
check "il exige le mot de passe" "True" "$(body "d['motDePasseRequis']")"
check "il liste le droit payé à rendre" "1" "$(body "len(d['restitue'])")"
check "il annonce la fiche enfant supprimée" "True" "$(body "any('enfant' in i['libelle'].lower() for i in d['supprime'])")"

echo
echo "── 2. Ce qui protège la suppression ──────────────────────────────────────"
check "une autre adresse est refusée (400)" "400" "$(appel DELETE "$T" "$API/auth/account" "{\"confirmEmail\":\"autre@example.fr\",\"password\":\"$MDP\"}")"
check "sans mot de passe, refusé (400)" "400" "$(appel DELETE "$T" "$API/auth/account" "{\"confirmEmail\":\"$MAIL\"}")"
check "mot de passe faux, refusé (400)" "400" "$(appel DELETE "$T" "$API/auth/account" "{\"confirmEmail\":\"$MAIL\",\"password\":\"pas-le-bon\"}")"
check "le compte est toujours vivant" "0" "$($PG "SELECT count(*) FROM users WHERE id='$UID_' AND \"deletedAt\" IS NOT NULL" | tr -d ' \r')"

echo
echo "── 3. La suppression, et ce qu'elle emporte ──────────────────────────────"
check "adresse et mot de passe justes (200)" "200" "$(appel DELETE "$T" "$API/auth/account" "{\"confirmEmail\":\"$MAIL\",\"password\":\"$MDP\"}")"
check "le compte est fermé" "1" "$($PG "SELECT count(*) FROM users WHERE id='$UID_' AND \"deletedAt\" IS NOT NULL" | tr -d ' \r')"
check "l'échéance d'effacement est posée" "1" "$($PG "SELECT count(*) FROM users WHERE id='$UID_' AND \"purgeAfter\" > now() + interval '29 days'" | tr -d ' \r')"
check "les sessions sont révoquées" "0" "$($PG "SELECT count(*) FROM refresh_tokens WHERE \"userId\"='$UID_' AND \"revokedAt\" IS NULL" | tr -d ' \r')"
check "la connexion est refusée (401)" "401" "$(appel POST "" "$API/auth/login" "{\"email\":\"$MAIL\",\"password\":\"$MDP\"}")"
check "rien n'est encore détruit" "1" "$($PG "SELECT count(*) FROM children WHERE \"parentId\"='$UID_'" | tr -d ' \r')"
check "le droit payé est mis de côté" "1" "$($PG "SELECT count(*) FROM entitlement_claims WHERE \"claimedAt\" IS NULL" | tr -d ' \r')"
check "l'adresse n'est pas stockée en clair" "0" "$($PG "SELECT count(*) FROM entitlement_claims WHERE encode(\"emailHash\",'escape') LIKE '%$STAMP%'" | tr -d ' \r')"
check "le jeton du compte supprimé ne vaut plus rien (401)" "401" "$(appel DELETE "$T" "$API/auth/account" "{\"confirmEmail\":\"$MAIL\",\"password\":\"$MDP\"}")"

echo
echo "── 4. Revenir avant l'échéance ───────────────────────────────────────────"
check "mot de passe faux, refusé (401)" "401" "$(appel POST "" "$API/auth/account/restore" "{\"email\":\"$MAIL\",\"password\":\"pas-le-bon\"}")"
check "une adresse inconnue répond pareil (401)" "401" "$(appel POST "" "$API/auth/account/restore" '{"email":"jamais-vu@example.fr","password":"MotDePasseSolide2026"}')"
check "le retour est accepté (200)" "200" "$(appel POST "" "$API/auth/account/restore" "{\"email\":\"$MAIL\",\"password\":\"$MDP\"}")"
check "le compte est rouvert" "0" "$($PG "SELECT count(*) FROM users WHERE id='$UID_' AND \"deletedAt\" IS NOT NULL" | tr -d ' \r')"
check "la connexion remarche (200)" "200" "$(appel POST "" "$API/auth/login" "{\"email\":\"$MAIL\",\"password\":\"$MDP\"}")"
check "la fiche enfant est intacte" "1" "$($PG "SELECT count(*) FROM children WHERE \"parentId\"='$UID_' AND \"firstName\"='Sami'" | tr -d ' \r')"
check "la réclamation est retirée" "0" "$($PG "SELECT count(*) FROM entitlement_claims WHERE \"claimedAt\" IS NULL" | tr -d ' \r')"

echo
echo "── 5. L'effacement réel, une fois le délai passé ─────────────────────────"
T=$(body "d['tokens']['accessToken']")
appel DELETE "$T" "$API/auth/account" "{\"confirmEmail\":\"$MAIL\",\"password\":\"$MDP\"}" >/dev/null
# On avance l'échéance pour observer ce que fera la purge quotidienne.
$PG "UPDATE users SET \"purgeAfter\" = now() - interval '1 day' WHERE id='$UID_'" >/dev/null

ADMIN=$(curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d '{"email":"admin@paps.fr","password":"PapsDev2026!"}' \
  | python3 -c "import json,sys; print(json.load(sys.stdin)['tokens']['accessToken'])" 2>/dev/null)
# Le compte de la suite est supprimé à ce stade : sa session est refusée avant
# même le contrôle de rôle. On interroge donc avec un parent bien vivant.
appel POST "" "$API/auth/login" "{\"email\":\"marie.dupont@example.fr\",\"password\":\"PapsDev2026!\"}" >/dev/null
PARENT=$(body "d['tokens']['accessToken']")
check "un parent ne peut pas déclencher la purge (403)" "403" "$(appel POST "$PARENT" "$API/auth/account/purge-due" "{}")"
check "l'administration le peut (200)" "200" "$(appel POST "$ADMIN" "$API/auth/account/purge-due" "{}")"

check "la fiche enfant est détruite" "0" "$($PG "SELECT count(*) FROM children WHERE \"parentId\"='$UID_'" | tr -d ' \r')"
check "l'identité civile est détruite" "0" "$($PG "SELECT count(*) FROM parent_profiles WHERE \"userId\"='$UID_'" | tr -d ' \r')"
check "le nom est effacé" "Compte supprimé" "$($PG "SELECT \"displayName\" FROM users WHERE id='$UID_'" | tr -d '\r')"
check "le téléphone est effacé" "0" "$($PG "SELECT count(*) FROM users WHERE id='$UID_' AND phone IS NOT NULL" | tr -d ' \r')"
check "le mot de passe est effacé" "0" "$($PG "SELECT count(*) FROM users WHERE id='$UID_' AND \"passwordHash\" IS NOT NULL" | tr -d ' \r')"
check "l'adresse est libérée" "0" "$($PG "SELECT count(*) FROM users WHERE email='$MAIL'" | tr -d ' \r')"
check "la réclamation survit à l'effacement" "1" "$($PG "SELECT count(*) FROM entitlement_claims WHERE \"claimedAt\" IS NULL" | tr -d ' \r')"

echo
echo "── 6. Le retour des droits payés ─────────────────────────────────────────"
appel POST "" "$API/auth/register" "{\"email\":\"$MAIL\",\"password\":\"$MDP\",\"displayName\":\"Awa Diallo\",\"acceptedTerms\":true,\"profile\":$PROFIL}" >/dev/null
NEW_ID=$($PG "SELECT id FROM users WHERE email='$MAIL'" | tr -d ' \r')
check "l'adresse se réinscrit" "True" "$([ -n "$NEW_ID" ] && echo True || echo False)"
check "c'est bien un compte neuf" "False" "$([ "$NEW_ID" = "$UID_" ] && echo True || echo False)"
check "l'achat sans échéance est rendu" "1" "$($PG "SELECT count(*) FROM contact_unlocks WHERE \"userId\"='$NEW_ID' AND scope='ALL' AND \"expiresAt\" IS NULL" | tr -d ' \r')"
check "la réclamation est consommée" "1" "$($PG "SELECT count(*) FROM entitlement_claims WHERE \"claimedAt\" IS NOT NULL" | tr -d ' \r')"
check "rien n'est rendu deux fois" "1" "$($PG "SELECT count(*) FROM contact_unlocks WHERE \"userId\"='$NEW_ID'" | tr -d ' \r')"
check "l'ancienne fiche enfant n'est pas revenue" "0" "$($PG "SELECT count(*) FROM children WHERE \"parentId\"='$NEW_ID'" | tr -d ' \r')"

# Ménage : le compte neuf et la réclamation consommée.
$PG "DELETE FROM entitlement_claims" >/dev/null
$PG "DELETE FROM users WHERE id='$NEW_ID' OR id='$UID_'" >/dev/null

echo "═══════════════════════════════════════════════════════════════════════════"
echo "  $ok réussis, $ko échoués"
echo "═══════════════════════════════════════════════════════════════════════════"
[ "$ko" -eq 0 ]
