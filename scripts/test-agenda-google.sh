#!/bin/bash
# Synchronisation de l'agenda Google et partage de l'agenda d'un enfant.
#
# Deux liens distincts, et c'est tout l'objet de ces tests :
#  · l'identité de connexion (User.googleSubject), qu'on ne peut pas retirer
#    tant qu'aucun mot de passe n'existe — ce serait fermer la seule porte ;
#  · l'agenda (CalendarLink), qu'on retire quand on veut.
#
# Le partage d'agenda d'un enfant ne synchronise rien avant acceptation, et
# refuse de désigner l'enfant lui-même en dessous de l'âge du consentement.
API="http://localhost:4800/api"
PG="docker exec paps-postgres psql -U paps -d paps -t -A -c"
LOG=/tmp/paps-api.log
ok=0; ko=0
check() { if [ "$2" = "$3" ]; then printf "  ✅ %-58s %s\n" "$1" "$3"; ok=$((ok+1));
          else printf "  ❌ %-58s attendu=%s obtenu=%s\n" "$1" "$2" "$3"; ko=$((ko+1)); fi; }
jq() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)" 2>/dev/null || echo "ERR"; }
post() { local corps="$3"; [ -z "$corps" ] && corps='{}'; curl -s -o /tmp/paps-last.json -w "%{http_code}" -X POST "$2" -H "Authorization: Bearer $1" -H 'Content-Type: application/json' -d "$corps"; }
del()  { curl -s -o /tmp/paps-last.json -w "%{http_code}" -X DELETE "$2" -H "Authorization: Bearer $1"; }
body() { cat /tmp/paps-last.json | jq "$1"; }
get()  { curl -s "$2" -H "Authorization: Bearer $1"; }
login() { curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$1\",\"password\":\"PapsDev2026!\"}" | jq "d['tokens']['accessToken']"; }

# État de départ : aucun partage, aucun agenda relié.
docker exec paps-postgres psql -U paps -d paps -q -c "
  DELETE FROM child_calendar_shares;
  DELETE FROM calendar_links;
  DELETE FROM notifications WHERE kind IN ('CALENDAR_SHARE_ACCEPTED','CALENDAR_SHARE_DECLINED');
  UPDATE users SET \"googleSubject\"=NULL, \"googleEmail\"=NULL;
" >/dev/null 2>&1

PARENT=$(login marie.dupont@example.fr)
AUTRE=$(login camille.roux@example.fr)
PRO=$(login elodie.martin@ortho-autisme.fr)
UIDP=$($PG "SELECT id FROM users WHERE email='marie.dupont@example.fr'" | tr -d ' \r')

# La suite pose ses propres fiches enfants plutôt que d'espérer celles d'une
# autre : deux âges, de part et d'autre du seuil de consentement.
docker exec paps-postgres psql -U paps -d paps -q -c \
  "DELETE FROM children WHERE \"parentId\"='$UIDP'" >/dev/null 2>&1
NE_PETIT=$(python3 -c "import datetime;print((datetime.date.today()-datetime.timedelta(days=365*6+2)).isoformat())")
NE_GRAND=$(python3 -c "import datetime;print((datetime.date.today()-datetime.timedelta(days=365*16+4)).isoformat())")
CORPS="{\"healthConsent\":true,\"firstName\":\"Lucas\",\"birthDate\":\"$NE_PETIT\",\"diagnosisStatus\":\"DIAGNOSED\",\"needs\":[\"COMMUNICATION\"],\"approachesTried\":[]}"
post "$PARENT" "$API/me/children" "$CORPS" >/dev/null
ENFANT=$(body "d['id']")
CORPS="{\"healthConsent\":true,\"firstName\":\"Jade\",\"birthDate\":\"$NE_GRAND\",\"diagnosisStatus\":\"DIAGNOSED\",\"needs\":[\"COMMUNICATION\"],\"approachesTried\":[]}"
post "$PARENT" "$API/me/children" "$CORPS" >/dev/null
ADO=$(body "d['id']")
AGE=$($PG "SELECT date_part('year', age(\"birthDate\"))::int FROM children WHERE id='$ENFANT'" | tr -d ' \r')
AGE_ADO=$($PG "SELECT date_part('year', age(\"birthDate\"))::int FROM children WHERE id='$ADO'" | tr -d ' \r')

echo "── 1. Sans identifiants Google, l'API le dit au lieu d'échouer ───────────"
S=$(get "$PARENT" "$API/me/calendar")
check "l'état est servi (200)" "200" "$(curl -s -o /dev/null -w '%{http_code}' "$API/me/calendar" -H "Authorization: Bearer $PARENT")"
check "et annonce Google non configuré" "False" "$(echo "$S" | jq "d['configured']")"
check "aucun agenda relié" "False" "$(echo "$S" | jq "d['linked']")"
check "aucun rendez-vous synchronisé" "0" "$(echo "$S" | jq "d['syncedCount']")"
CORPS='{"redirectUri":"https://docautiste.fr/retour-google"}'
check "ouvrir le consentement est refusé" "400" "$(post "$PARENT" "$API/me/calendar/link" "$CORPS")"
check "dissocier un agenda absent ne casse rien" "200" "$(del "$PARENT" "$API/me/calendar")"
check "l'anonyme n'a pas d'agenda (401)" "401" "$(curl -s -o /dev/null -w '%{http_code}' "$API/me/calendar")"

echo "── 2. L'identité de connexion est un second lien, distinct ───────────────"
I=$(get "$PARENT" "$API/auth/identity")
check "le compte a un mot de passe" "True" "$(echo "$I" | jq "d['hasPassword']")"
check "aucun compte Google associé" "False" "$(echo "$I" | jq "d['googleLinked']")"
check "donc rien à dissocier" "False" "$(echo "$I" | jq "d['canUnlinkGoogle']")"
check "et le tenter est refusé" "400" "$(del "$PARENT" "$API/auth/google")"
check "un corps vide ne passe pas" "400" "$(post "" "$API/auth/google" '{}')"
CORPS='{"idToken":"pas.un.jeton"}'
check "un jeton fabriqué est rejeté" "401" "$(post "" "$API/auth/google" "$CORPS")"
CORPS='{"code":"abc"}'
check "un code sans adresse de retour aussi" "400" "$(post "" "$API/auth/google" "$CORPS")"

echo "── 3. Partager l'agenda d'un enfant : l'invitation ───────────────────────"
MARQUE=$(wc -l < "$LOG" | tr -d " ")
CORPS='{"email":"tante.claire@example.fr","name":"Claire"}'
check "le parent invite (201)" "201" "$(post "$PARENT" "$API/me/children/$ENFANT/calendar-shares" "$CORPS")"
PARTAGE=$(body "d['id']")
check "le partage est en attente" "PENDING" "$(body "d['status']")"
check "rien n'est encore synchronisé" "False" "$(body "d['recipientHasCalendar']")"
check "l'enfant est nommé" "True" "$(body "len(d['childFirstName'])>0")"
check "une seule ligne en base" "1" "$($PG "SELECT count(*) FROM child_calendar_shares WHERE \"childId\"='$ENFANT'" | tr -d ' \r')"
check "le jeton n'est pas stocké en clair" "64" "$($PG "SELECT length(\"tokenHash\") FROM child_calendar_shares WHERE id='$PARTAGE'" | tr -d ' \r')"
check "la liste le montre" "1" "$(get "$PARENT" "$API/me/children/$ENFANT/calendar-shares" | jq "len(d)")"
check "inviter deux fois est refusé" "400" "$(post "$PARENT" "$API/me/children/$ENFANT/calendar-shares" "$CORPS")"
CORPS='{"email":"marie.dupont@example.fr"}'
check "s'inviter soi-même est refusé" "400" "$(post "$PARENT" "$API/me/children/$ENFANT/calendar-shares" "$CORPS")"
CORPS='{"email":"pas-une-adresse"}'
check "une adresse invalide est refusée" "400" "$(post "$PARENT" "$API/me/children/$ENFANT/calendar-shares" "$CORPS")"

echo "── 4. La barrière d'âge (RGPD art. 8 — 15 ans en France) ─────────────────"
check "l'enfant de référence a moins de 15 ans" "True" "$([ "$AGE" -lt 15 ] && echo True || echo False)"
CORPS='{"email":"lucas.enfant@example.fr","isChildOwnAccount":true}'
check "le désigner lui-même est refusé" "400" "$(post "$PARENT" "$API/me/children/$ENFANT/calendar-shares" "$CORPS")"
check "avec un motif qui cite l'âge" "True" "$(body "'15' in d['message']")"
check "et aucune ligne n'est créée" "1" "$($PG "SELECT count(*) FROM child_calendar_shares WHERE \"childId\"='$ENFANT'" | tr -d ' \r')"
check "l'aîné a 15 ans ou plus" "True" "$([ "$AGE_ADO" -ge 15 ] && echo True || echo False)"
CORPS='{"email":"jade.ado@example.fr","isChildOwnAccount":true}'
check "au-dessus du seuil, c'est permis (201)" "201" "$(post "$PARENT" "$API/me/children/$ADO/calendar-shares" "$CORPS")"
check "et le partage est en attente" "PENDING" "$(body "d['status']")"

echo "── 5. Cloisonnement entre comptes ────────────────────────────────────────"
CORPS='{"email":"intrus@example.fr"}'
check "un autre parent ne partage pas mon enfant" "404" "$(post "$AUTRE" "$API/me/children/$ENFANT/calendar-shares" "$CORPS")"
check "ni n'en lit les partages" "404" "$(curl -s -o /dev/null -w '%{http_code}' "$API/me/children/$ENFANT/calendar-shares" -H "Authorization: Bearer $AUTRE")"
check "ni ne les révoque" "403" "$(del "$AUTRE" "$API/me/calendar-shares/$PARTAGE")"
check "le praticien non plus" "404" "$(post "$PRO" "$API/me/children/$ENFANT/calendar-shares" "$CORPS")"

echo "── 6. L'invitation part par courriel, avec un lien à usage unique ────────"
JETON=$(tail -n +"$MARQUE" "$LOG" | grep -o 'partage-agenda/[A-Za-z0-9_-]\{20,\}' | head -1 | cut -d/ -f2)
check "le courriel contient le lien" "True" "$([ ${#JETON} -gt 20 ] && echo True || echo False)"
check "le destinataire est le bon" "True" "$(tail -n +"$MARQUE" "$LOG" | grep -q 'tante.claire@example.fr' && echo True || echo False)"
check "le courriel dit que rien n'est partagé avant" "True" "$(tail -n +"$MARQUE" "$LOG" | grep -q "tant que vous n’avez pas accepté" && echo True || echo False)"
A=$(curl -s "$API/calendar-shares/$JETON")
check "l'aperçu est public, sans compte" "200" "$(curl -s -o /dev/null -w '%{http_code}' "$API/calendar-shares/$JETON")"
check "il nomme l'enfant" "True" "$(echo "$A" | jq "len(d['childFirstName'])>0")"
check "et l'invitant" "True" "$(echo "$A" | jq "len(d['inviterName'])>0")"
check "un jeton inventé ne donne rien" "404" "$(curl -s -o /dev/null -w '%{http_code}' "$API/calendar-shares/jeton-inexistant")"

echo "── 7. L'acceptation est un acte distinct ─────────────────────────────────"
check "l'invitant ne peut pas accepter à sa place" "400" "$(post "$PARENT" "$API/calendar-shares/$JETON/accept")"
check "l'accepter demande d'être connecté" "401" "$(post "" "$API/calendar-shares/$JETON/accept")"
check "le destinataire accepte (201)" "201" "$(post "$AUTRE" "$API/calendar-shares/$JETON/accept")"
check "le partage est actif" "ACCEPTED" "$(body "d['status']")"
check "l'acceptation est horodatée" "True" "$(body "d['acceptedAt'] is not None")"
check "mais il n'a pas d'agenda relié" "False" "$(body "d['recipientHasCalendar']")"
check "le parent en est averti" "1" "$($PG "SELECT count(*) FROM notifications WHERE \"userId\"='$UIDP' AND kind='CALENDAR_SHARE_ACCEPTED'" | tr -d ' \r')"
check "accepter deux fois est refusé" "400" "$(post "$AUTRE" "$API/calendar-shares/$JETON/accept")"
check "le destinataire voit ce qu'on lui partage" "1" "$(get "$AUTRE" "$API/me/calendar-shares" | jq "len(d)")"
check "le parent aussi, de son côté" "ACCEPTED" "$(get "$PARENT" "$API/me/children/$ENFANT/calendar-shares" | jq "d[0]['status']")"

echo "── 8. Révocation, des deux côtés ─────────────────────────────────────────"
check "le destinataire peut couper" "200" "$(del "$AUTRE" "$API/me/calendar-shares/$PARTAGE")"
check "la ligne est révoquée" "REVOKED" "$($PG "SELECT status FROM child_calendar_shares WHERE id='$PARTAGE'" | tr -d ' \r')"
check "il ne reçoit plus rien" "0" "$(get "$AUTRE" "$API/me/calendar-shares" | jq "len(d)")"
check "et le parent ne le liste plus" "0" "$(get "$PARENT" "$API/me/children/$ENFANT/calendar-shares" | jq "len(d)")"
check "le lien révoqué ne sert plus" "400" "$(post "$AUTRE" "$API/calendar-shares/$JETON/accept")"

echo "── 9. Le refus, sans avoir à créer de compte ─────────────────────────────"
MARQUE=$(wc -l < "$LOG" | tr -d " ")
CORPS='{"email":"oncle.paul@example.fr"}'
check "nouvelle invitation" "201" "$(post "$PARENT" "$API/me/children/$ENFANT/calendar-shares" "$CORPS")"
JETON2=$(tail -n +"$MARQUE" "$LOG" | grep -o 'partage-agenda/[A-Za-z0-9_-]\{20,\}' | head -1 | cut -d/ -f2)
check "refuser ne demande aucun compte" "201" "$(post "" "$API/calendar-shares/$JETON2/decline")"
check "la ligne est refusée" "DECLINED" "$($PG "SELECT status FROM child_calendar_shares WHERE \"invitedEmail\"='oncle.paul@example.fr'" | tr -d ' \r')"
check "le parent en est averti" "1" "$($PG "SELECT count(*) FROM notifications WHERE \"userId\"='$UIDP' AND kind='CALENDAR_SHARE_DECLINED'" | tr -d ' \r')"
check "et le lien ne sert plus" "400" "$(post "$AUTRE" "$API/calendar-shares/$JETON2/accept")"

echo "── 10. Désynchroniser un rendez-vous suppose un agenda relié ─────────────"
RDV=$($PG "SELECT id FROM appointments ORDER BY \"createdAt\" DESC LIMIT 1" | tr -d ' \r')
check "sans agenda, retirer un RDV répond 404" "404" "$(del "$PARENT" "$API/me/calendar/appointments/${RDV:-00000000-0000-0000-0000-000000000000}")"
check "le remettre aussi" "404" "$(post "$PARENT" "$API/me/calendar/appointments/${RDV:-00000000-0000-0000-0000-000000000000}")"
check "suspendre aussi" "404" "$(curl -s -o /dev/null -w '%{http_code}' -X PATCH "$API/me/calendar" -H "Authorization: Bearer $PARENT" -H 'Content-Type: application/json' -d '{"syncEnabled":false}')"
check "relancer la synchronisation ne fait rien" "0" "$(post "$PARENT" "$API/me/calendar/sync" >/dev/null; body "d['synced']")"
check "aucun événement fantôme en base" "0" "$($PG "SELECT count(*) FROM calendar_events" | tr -d ' \r')"

echo
echo "═══════════════════════════════════════════════════════════════════════════"
printf "  %d réussis, %d échoués\n" "$ok" "$ko"
echo "═══════════════════════════════════════════════════════════════════════════"
[ "$ko" -eq 0 ]
