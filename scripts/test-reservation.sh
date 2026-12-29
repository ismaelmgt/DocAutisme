#!/bin/bash
# Chantier 1 — disponibilités déclarées et réservation d'un créneau réel.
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
# `post` renvoie le code HTTP et laisse le corps de réponse dans /tmp/paps-last.json.
# Passer par une fonction évite les corps JSON coupés par une continuation de ligne.
post() { local corps="$3"; [ -z "$corps" ] && corps='{}'; curl -s -o /tmp/paps-last.json -w "%{http_code}" -X POST "$2" -H "Authorization: Bearer $1" -H 'Content-Type: application/json' -d "$corps"; }
body() { cat /tmp/paps-last.json | jq "$1"; }
login() { curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$1\",\"password\":\"PapsDev2026!\"}" | jq "d['tokens']['accessToken']"; }

# État de départ : la suite suppose ce praticien en confirmation automatique.
# Le poser ici plutôt que de compter sur le jeu de données rend le script
# rejouable quel que soit l'ordre des suites.
docker exec paps-postgres psql -U paps -d paps -q -c "
  UPDATE specialists SET \"autoConfirmBookings\" = true, \"acceptingNewPatients\" = true,
    status = 'ACTIVE' WHERE \"displayName\" = 'Dr. Élodie Martin';
" >/dev/null 2>&1

FROM=$(python3 -c "import datetime;print(datetime.date.today().isoformat())")
TO=$(python3 -c "import datetime;print((datetime.date.today()+datetime.timedelta(days=14)).isoformat())")

AUTO=$($PG "SELECT id FROM specialists WHERE \"displayName\"='Dr. Élodie Martin'" | tr -d ' \r')
MANUEL=$($PG "SELECT id FROM specialists WHERE \"displayName\"='Alexandre Dubois'" | tr -d ' \r')
PRO_AUTO=$(login elodie.martin@ortho-autisme.fr)
PRO_MANUEL=$(login contact@dubois-psychomot.fr)
PARENT=$(login marie.dupont@example.fr)
AUTRE=$(login camille.roux@example.fr)

echo "── 1. Les créneaux se calculent, ils ne se stockent pas ──────────────────"
S=$(curl -s "$API/specialists/$AUTO/slots?from=$FROM&to=$TO")
check "créneaux servis sans compte" "True" "$(echo "$S" | jq "len(d['days'])>0")"
check "le mode de confirmation est annoncé" "True" "$(echo "$S" | jq "d['autoConfirm']")"
check "le prochain créneau est mis en avant" "True" "$(echo "$S" | jq "d['nextSlotAt']==d['days'][0]['slots'][0]['startsAt']")"
check "chaque créneau porte sa durée" "2700" "$(echo "$S" | jq "int((__import__('datetime').datetime.fromisoformat(d['days'][0]['slots'][0]['endsAt'].replace('Z','+00:00'))-__import__('datetime').datetime.fromisoformat(d['days'][0]['slots'][0]['startsAt'].replace('Z','+00:00'))).total_seconds())")"
check "jamais de dimanche : aucune règle ce jour-là" "0" "$(echo "$S" | jq "len([x for x in d['days'] if 'dimanche' in x['label']])")"
check "rien de réservable dans les deux heures" "True" "$(echo "$S" | jq "(__import__('datetime').datetime.fromisoformat(d['days'][0]['slots'][0]['startsAt'].replace('Z','+00:00')) - __import__('datetime').datetime.now(__import__('datetime').timezone.utc)).total_seconds() > 119*60")"
check "fenêtre inversée refusée (400)" "400" "$(curl -s -o /dev/null -w "%{http_code}" "$API/specialists/$AUTO/slots?from=$TO&to=$FROM")"
check "fenêtre de plus de deux mois refusée (400)" "400" "$(curl -s -o /dev/null -w "%{http_code}" "$API/specialists/$AUTO/slots?from=$FROM&to=2027-12-31")"
check "filtre par mode de consultation" "True" "$(curl -s "$API/specialists/$AUTO/slots?from=$FROM&to=$TO&consultationType=VISIO" | jq "all(s['consultationType']=='VISIO' for x in d['days'] for s in x['slots'])")"

echo
echo "── 2. Le praticien tient sa grille ───────────────────────────────────────"
check "sa grille lui est servie" "7" "$(curl -s "$API/me/practice/availability" -H "Authorization: Bearer $PRO_AUTO" | jq "len(d)")"
check "les plages sont libellées" "True" "$(curl -s "$API/me/practice/availability" -H "Authorization: Bearer $PRO_AUTO" | jq "'–' in d[0]['rangeLabel']")"
check "le nombre de créneaux par plage est calculé" "True" "$(curl -s "$API/me/practice/availability" -H "Authorization: Bearer $PRO_AUTO" | jq "d[0]['slotsPerWeek']>0")"
post "$PRO_AUTO" "$API/me/practice/availability" '{"weekday":6,"startMinute":540,"endMinute":720,"consultationType":"CABINET","slotMinutes":45,"breakMinutes":15}' >/dev/null
check "nouvelle plage le samedi" "Samedi" "$(body "d['weekdayLabel']")"
RULE=$(body "d['id']")
check "chevauchement refusé (400)" "400" "$(post "$PRO_AUTO" "$API/me/practice/availability" '{"weekday":6,"startMinute":600,"endMinute":780,"consultationType":"CABINET","slotMinutes":45}')"
check "fin avant début refusée (400)" "400" "$(post "$PRO_AUTO" "$API/me/practice/availability" '{"weekday":7,"startMinute":720,"endMinute":540,"consultationType":"CABINET","slotMinutes":45}')"
check "plage plus courte qu'une consultation refusée (400)" "400" "$(post "$PRO_AUTO" "$API/me/practice/availability" '{"weekday":7,"startMinute":540,"endMinute":560,"consultationType":"CABINET","slotMinutes":45}')"
check "le samedi apparaît dans les créneaux" "True" "$(curl -s "$API/specialists/$AUTO/slots?from=$FROM&to=$TO" | jq "len([x for x in d['days'] if 'samedi' in x['label']])>0")"
check "un parent ne touche pas à la grille (403)" "403" "$(curl -s -o /dev/null -w "%{http_code}" "$API/me/practice/availability" -H "Authorization: Bearer $PARENT")"
curl -s -o /dev/null -X DELETE "$API/me/practice/availability/$RULE" -H "Authorization: Bearer $PRO_AUTO"
check "plage retirée" "7" "$(curl -s "$API/me/practice/availability" -H "Authorization: Bearer $PRO_AUTO" | jq "len(d)")"

echo
echo "── 3. Congés et ouvertures exceptionnelles ───────────────────────────────"
JOUR=$(curl -s "$API/specialists/$AUTO/slots?from=$FROM&to=$TO" | jq "d['days'][0]['date']")
AVANT=$(curl -s "$API/specialists/$AUTO/slots?from=$FROM&to=$TO" | jq "len(d['days'][0]['slots'])")
post "$PRO_AUTO" "$API/me/practice/exceptions" "{\"date\":\"$JOUR\",\"reason\":\"Formation\"}" >/dev/null
EXC=$(cat /tmp/paps-last.json)
check "fermeture enregistrée" "True" "$(body "d['label'].startswith('Fermeture')")"
check "le jour disparaît des créneaux" "0" "$(curl -s "$API/specialists/$AUTO/slots?from=$FROM&to=$TO" | jq "len([x for x in d['days'] if x['date']=='$JOUR'])")"
curl -s -o /dev/null -X DELETE "$API/me/practice/exceptions/$(echo "$EXC" | jq "d['id']")" -H "Authorization: Bearer $PRO_AUTO"
check "le jour revient une fois le congé retiré" "$AVANT" "$(curl -s "$API/specialists/$AUTO/slots?from=$FROM&to=$TO" | jq "len([x for x in d['days'] if x['date']=='$JOUR'][0]['slots'])")"

DIM=$(python3 -c "
import datetime
d=datetime.date.today()+datetime.timedelta(days=1)
while d.isoweekday()!=7: d+=datetime.timedelta(days=1)
print(d.isoformat())")
post "$PRO_AUTO" "$API/me/practice/exceptions" "{\"date\":\"$DIM\",\"isOpening\":true,\"startMinute\":600,\"endMinute\":720,\"consultationType\":\"VISIO\",\"slotMinutes\":30}" >/dev/null
OUV=$(cat /tmp/paps-last.json)
check "ouverture exceptionnelle un dimanche" "True" "$(body "d['isOpening']")"
check "elle produit des créneaux" "4" "$(curl -s "$API/specialists/$AUTO/slots?from=$FROM&to=$TO" | jq "len([x for x in d['days'] if x['date']=='$DIM'][0]['slots'])")"
check "au mode annoncé" "VISIO" "$(curl -s "$API/specialists/$AUTO/slots?from=$FROM&to=$TO" | jq "[x for x in d['days'] if x['date']=='$DIM'][0]['slots'][0]['consultationType']")"
check "ouverture sans horaires refusée (400)" "400" "$(post "$PRO_AUTO" "$API/me/practice/exceptions" "{\"date\":\"$DIM\",\"isOpening\":true}")"
curl -s -o /dev/null -X DELETE "$API/me/practice/exceptions/$(echo "$OUV" | jq "d['id']")" -H "Authorization: Bearer $PRO_AUTO"

echo
echo "── 3 bis. Fermetures sur plusieurs journées ──────────────────────────────"
# Une fermeture longue reste une ligne par jour en base — le calcul des créneaux
# ne connaît que des dates précises — mais se pose, s'affiche et se retire d'un
# seul geste grâce à son identifiant de lot.
D1=$(python3 -c "import datetime;print((datetime.date.today()+datetime.timedelta(days=40)).isoformat())")
D2=$(python3 -c "import datetime;print((datetime.date.today()+datetime.timedelta(days=46)).isoformat())")
D3=$(python3 -c "import datetime;print((datetime.date.today()+datetime.timedelta(days=96)).isoformat())")

CORPS="{\"date\":\"$D1\",\"until\":\"$D2\",\"reason\":\"Congés\"}"
check "une période est acceptée (201)" "201" "$(post "$PRO_AUTO" "$API/me/practice/exceptions" "$CORPS")"
LOT=$(body "d['groupId']")
check "elle couvre 7 journées" "7" "$(body "d['dayCount']")"
check "son intitulé dit l'étendue" "True" "$(body "'journées' in d['label']")"
check "et elle porte un lot" "True" "$(body "d['groupId'] is not None")"
check "7 lignes en base pour ce lot" "7" "$($PG "SELECT count(*) FROM availability_exceptions WHERE \"groupId\"='$LOT'" | tr -d ' \r')"
check "mais une seule entrée dans la liste" "1" "$(curl -s "$API/me/practice/exceptions" -H "Authorization: Bearer $PRO_AUTO" | jq "len([x for x in d if x['groupId']=='$LOT'])")"

CORPS="{\"date\":\"$D1\",\"until\":\"$D3\",\"weekdays\":[3],\"reason\":\"Mercredi non travaillé\"}"
check "une récurrence hebdomadaire est acceptée" "201" "$(post "$PRO_AUTO" "$API/me/practice/exceptions" "$CORPS")"
LOT2=$(body "d['groupId']")
check "elle ne retient que les mercredis" "0" "$($PG "SELECT count(*) FROM availability_exceptions WHERE \"groupId\"='$LOT2' AND extract(isodow FROM date) <> 3" | tr -d ' \r')"
check "et il y en a plusieurs" "True" "$($PG "SELECT count(*) > 3 FROM availability_exceptions WHERE \"groupId\"='$LOT2'" | tr -d ' \r' | sed 's/^t$/True/;s/^f$/False/')"

CORPS="{\"date\":\"$D1\",\"weekdays\":[3]}"
check "une récurrence sans fin est refusée (400)" "400" "$(post "$PRO_AUTO" "$API/me/practice/exceptions" "$CORPS")"
CORPS="{\"date\":\"$D2\",\"until\":\"$D1\"}"
check "un intervalle inversé est refusé (400)" "400" "$(post "$PRO_AUTO" "$API/me/practice/exceptions" "$CORPS")"

UNE=$(curl -s "$API/me/practice/exceptions" -H "Authorization: Bearer $PRO_AUTO" | jq "[x['id'] for x in d if x['groupId']=='$LOT'][0]")
curl -s -o /dev/null -X DELETE "$API/me/practice/exceptions/$UNE" -H "Authorization: Bearer $PRO_AUTO"
check "retirer une ligne retire tout le lot" "0" "$($PG "SELECT count(*) FROM availability_exceptions WHERE \"groupId\"='$LOT'" | tr -d ' \r')"
check "sans toucher à l'autre lot" "True" "$($PG "SELECT count(*) > 0 FROM availability_exceptions WHERE \"groupId\"='$LOT2'" | tr -d ' \r' | sed 's/^t$/True/;s/^f$/False/')"
$PG "DELETE FROM availability_exceptions WHERE \"groupId\"='$LOT2'" >/dev/null 2>&1

echo
echo "── 4. Réserver, sans payer quoi que ce soit ──────────────────────────────"
SLOT=$(curl -s "$API/specialists/$AUTO/slots?from=$FROM&to=$TO" | jq "d['days'][0]['slots'][0]['startsAt']")
MODE=$(curl -s "$API/specialists/$AUTO/slots?from=$FROM&to=$TO" | jq "d['days'][0]['slots'][0]['consultationType']")
post "$AUTRE" "$API/specialists/$AUTO/appointments" "{\"startsAt\":\"$SLOT\",\"consultationType\":\"$MODE\",\"purpose\":\"FIRST_ASSESSMENT\",\"note\":\"Bilan de langage\"}" >/dev/null
check "réservation acceptée sans crédit ni abonnement" "CONFIRMED" "$(body "d['status']")"
check "confirmation immédiate car le praticien l'a choisi" "False" "$(body "d['awaitingConfirmation']")"
check "le créneau réservé est celui demandé" "$SLOT" "$(body "d['startsAt']")"
check "la durée est portée par le rendez-vous" "45" "$(body "d['durationMinutes']")"
RID=$(body "d['id']")
check "le créneau disparaît des disponibilités" "0" "$(curl -s "$API/specialists/$AUTO/slots?from=$FROM&to=$TO" | jq "len([s for x in d['days'] for s in x['slots'] if s['startsAt']=='$SLOT'])")"
B="{\"startsAt\":\"$SLOT\",\"consultationType\":\"$MODE\",\"purpose\":\"FIRST_ASSESSMENT\"}"
check "un second parent ne peut pas le prendre (400)" "400" "$(post "$PARENT" "$API/specialists/$AUTO/appointments" "$B")"
check "et le motif est explicite" "True" "$(body "'créneau' in d['message'].lower()")"
B="{\"startsAt\":\"${SLOT:0:11}03:17:00.000Z\",\"consultationType\":\"$MODE\",\"purpose\":\"FIRST_ASSESSMENT\"}"
check "un horaire hors grille est refusé (400)" "400" "$(post "$PARENT" "$API/specialists/$AUTO/appointments" "$B")"
B="{\"startsAt\":\"2027-06-15T08:00:00.000Z\",\"consultationType\":\"$MODE\",\"purpose\":\"FIRST_ASSESSMENT\"}"
check "au-delà de l'horizon, refusé (400)" "400" "$(post "$PARENT" "$API/specialists/$AUTO/appointments" "$B")"
# Créneau encore libre : sans cela le refus viendrait de l'indisponibilité,
# pas du contrôle de l'enfant, et la vérification passerait pour rien.
DISPO=$(curl -s "$API/specialists/$AUTO/slots?from=$FROM&to=$TO")
LIBRE=$(echo "$DISPO" | jq "d['days'][0]['slots'][-1]['startsAt']")
# Le mode se lit sur CE créneau : une journée peut mêler cabinet et visio.
LIBRE_MODE=$(echo "$DISPO" | jq "d['days'][0]['slots'][-1]['consultationType']")
B="{\"startsAt\":\"$LIBRE\",\"consultationType\":\"$LIBRE_MODE\",\"purpose\":\"FIRST_ASSESSMENT\",\"childId\":\"00000000-0000-0000-0000-000000000000\"}"
check "l'enfant d'un autre parent est refusé (404)" "404" "$(post "$AUTRE" "$API/specialists/$AUTO/appointments" "$B")"
B="{\"startsAt\":\"$LIBRE\",\"consultationType\":\"$LIBRE_MODE\",\"purpose\":\"FIRST_ASSESSMENT\"}"
check "un praticien ne réserve pas (403)" "403" "$(post "$PRO_AUTO" "$API/specialists/$AUTO/appointments" "$B")"

echo
echo "── 5. Le fil garde la trace, il ne porte plus la négociation ─────────────"
CONV=$(curl -s "$API/me/conversations" -H "Authorization: Bearer $AUTRE" | jq "[c for c in d if c['specialistId']=='$AUTO'][0]['id']")
TH=$(curl -s "$API/me/conversations/$CONV" -H "Authorization: Bearer $AUTRE")
check "une carte de rendez-vous est déposée dans le fil" "APPOINTMENT" "$(echo "$TH" | jq "d['messages'][-1]['kind']")"
check "elle pointe le bon rendez-vous" "$RID" "$(echo "$TH" | jq "d['messages'][-1]['appointment']['id']")"
check "l'ancienne route de demande n'existe plus (404)" "404" "$(post "$AUTRE" "$API/specialists/$AUTO/appointment-requests" '{}')"
check "l'ancienne proposition de créneau non plus (404)" "404" "$(post "$PRO_AUTO" "$API/me/appointments/$RID/propose" '{}')"

echo
echo "── 6. Confirmation manuelle ──────────────────────────────────────────────"
SLOT2=$(curl -s "$API/specialists/$MANUEL/slots?from=$FROM&to=$TO" | jq "d['days'][0]['slots'][0]['startsAt']")
MODE2=$(curl -s "$API/specialists/$MANUEL/slots?from=$FROM&to=$TO" | jq "d['days'][0]['slots'][0]['consultationType']")
post "$PARENT" "$API/specialists/$MANUEL/appointments" "{\"startsAt\":\"$SLOT2\",\"consultationType\":\"$MODE2\",\"purpose\":\"REGULAR_FOLLOWUP\"}" >/dev/null
RID2=$(body "d['id']")
check "la demande attend le praticien" "PENDING" "$(body "d['status']")"
check "et le dit au parent" "True" "$(body "d['awaitingConfirmation']")"
check "le créneau est déjà retenu" "0" "$(curl -s "$API/specialists/$MANUEL/slots?from=$FROM&to=$TO" | jq "len([s for x in d['days'] for s in x['slots'] if s['startsAt']=='$SLOT2'])")"
check "un autre praticien ne la confirme pas (404)" "404" "$(post "$PRO_AUTO" "$API/me/practice/appointments/$RID2/confirm")"
check "le parent ne se confirme pas lui-même (403)" "403" "$(post "$PARENT" "$API/me/practice/appointments/$RID2/confirm")"
post "$PRO_MANUEL" "$API/me/practice/appointments/$RID2/confirm" >/dev/null
check "le praticien confirme" "CONFIRMED" "$(body "d['status']")"
check "confirmer deux fois est refusé (400)" "400" "$(post "$PRO_MANUEL" "$API/me/practice/appointments/$RID2/confirm")"

echo
echo "── 7. Annulation : le créneau se libère ──────────────────────────────────"
post "$PARENT" "$API/me/appointments/$RID2/cancel" '{"reason":"Imprévu familial"}' >/dev/null
check "annulé par le parent" "CANCELLED_BY_PARENT" "$(body "d['status']")"
check "le motif est conservé" "Imprévu familial" "$(body "d['cancelReason']")"
check "le créneau redevient disponible" "1" "$(curl -s "$API/specialists/$MANUEL/slots?from=$FROM&to=$TO" | jq "len([s for x in d['days'] for s in x['slots'] if s['startsAt']=='$SLOT2'])")"
check "annuler deux fois est refusé (400)" "400" "$(post "$PARENT" "$API/me/appointments/$RID2/cancel" '{}')"
check "le rendez-vous d'un autre parent est introuvable (404)" "404" "$(post "$PARENT" "$API/me/appointments/$RID/cancel" '{}')"
post "$PRO_AUTO" "$API/me/practice/appointments/$RID/decline" '{"reason":"Cabinet fermé ce jour"}' >/dev/null
check "le praticien annule un rendez-vous confirmé" "CANCELLED_BY_PRO" "$(body "d['status']")"

echo
echo "── 8. L'agenda du parent suit ────────────────────────────────────────────"
AG=$(curl -s "$API/me/agenda" -H "Authorization: Bearer $PARENT")
check "l'annulé est passé à l'historique" "1" "$(echo "$AG" | jq "len([a for a in d['past'] if a['id']=='$RID2'])")"
check "il porte son créneau, pas un vœu" "True" "$(echo "$AG" | jq "[a for a in d['past'] if a['id']=='$RID2'][0]['startsAt'] is not None")"
SLOT3=$(curl -s "$API/specialists/$MANUEL/slots?from=$FROM&to=$TO" | jq "d['days'][1]['slots'][0]['startsAt']")
M3=$(curl -s "$API/specialists/$MANUEL/slots?from=$FROM&to=$TO" | jq "d['days'][1]['slots'][0]['consultationType']")
post "$PARENT" "$API/specialists/$MANUEL/appointments" "{\"startsAt\":\"$SLOT3\",\"consultationType\":\"$M3\",\"purpose\":\"PARENT_GUIDANCE\"}" >/dev/null
RID3=$(body "d['id']")
AG=$(curl -s "$API/me/agenda" -H "Authorization: Bearer $PARENT")
check "le nouveau est à venir" "1" "$(echo "$AG" | jq "len([a for a in d['upcoming'] if a['id']=='$RID3'])")"
check "les rendez-vous à venir sont triés par date" "True" "$(echo "$AG" | jq "d['upcoming']==sorted(d['upcoming'], key=lambda a: a['startsAt'])")"
check "annulable tant qu'il reste du délai" "True" "$(echo "$AG" | jq "[a for a in d['upcoming'] if a['id']=='$RID3'][0]['cancellable']")"
check "l'agenda d'un autre parent l'ignore" "0" "$(curl -s "$API/me/agenda" -H "Authorization: Bearer $AUTRE" | jq "len([a for a in d['upcoming']+d['past'] if a['id']=='$RID3'])")"

echo
echo "═══════════════════════════════════════════════════════════════════════════"
echo "  $ok réussis, $ko échoués"
echo "═══════════════════════════════════════════════════════════════════════════"
[ "$ko" -eq 0 ]
