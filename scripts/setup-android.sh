#!/usr/bin/env bash
# Installe la chaîne Android complète et crée un émulateur prêt à l'emploi.
#
#   ./scripts/setup-android.sh
#
# ⚠️  Ce script accepte les licences du SDK Android en votre nom (Google exige
#     cette acceptation avant tout téléchargement). Lancez-le vous-même : il
#     n'est volontairement pas exécuté automatiquement.
#
# Environ 3 Go de téléchargement. Le JDK 21 et les command-line tools sont
# déjà installés.
set -euo pipefail

export JAVA_HOME="$HOME/.local/jdk/Contents/Home"
export ANDROID_HOME="$HOME/Library/Android/sdk"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"

SDKMANAGER="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
AVDMANAGER="$ANDROID_HOME/cmdline-tools/latest/bin/avdmanager"
AVD_NAME="Paps_Pixel_8"
API_LEVEL=36
IMAGE="system-images;android-${API_LEVEL};google_apis;arm64-v8a"

step() { printf "\n\033[1;36m▸ %s\033[0m\n" "$*"; }

[ -x "$SDKMANAGER" ] || {
  echo "sdkmanager introuvable. Relancez d'abord l'installation des command-line tools."
  exit 1
}

step "Acceptation des licences du SDK Android"
yes | "$SDKMANAGER" --licenses >/dev/null 2>&1 || true
echo "  licences acceptées"

step "Installation des composants (environ 3 Go)"
"$SDKMANAGER" \
  "platform-tools" \
  "platforms;android-${API_LEVEL}" \
  "build-tools;${API_LEVEL}.0.0" \
  "emulator" \
  "$IMAGE"

step "Création de l'émulateur « $AVD_NAME »"
if "$AVDMANAGER" list avd 2>/dev/null | grep -q "$AVD_NAME"; then
  echo "  émulateur déjà présent"
else
  echo "no" | "$AVDMANAGER" create avd \
    --name "$AVD_NAME" \
    --package "$IMAGE" \
    --device "pixel_8" \
    --force
  echo "  émulateur créé"
fi

step "Terminé"
cat <<EOF
  Démarrer l'émulateur :
    \$ANDROID_HOME/emulator/emulator -avd $AVD_NAME &

  Puis lancer l'app :
    make mobile-android

  Note : l'app joint l'API via http://10.0.2.2:4800 depuis l'émulateur
  (10.0.2.2 est l'alias de votre Mac vu depuis Android). C'est déjà configuré
  dans apps/mobile/src/api/client.ts.
EOF
