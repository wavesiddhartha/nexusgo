#!/usr/bin/env bash
# Create the Play upload key for NexusGo.
# The keystore and keystore.properties are gitignored. Never commit them.
# Lose this keystore and you cannot ship updates to the same Play listing.
set -euo pipefail
cd "$(dirname "$0")"

if [[ "${1:-}" == "--ci" ]]; then
  # Throwaway key so a release bundle can be built in CI. Do not upload it to Play.
  keytool -genkeypair -keystore nexus-upload.jks -storepass android -keypass android \
    -keyalg RSA -keysize 2048 -validity 10000 -alias nexus \
    -dname "CN=NexusGo CI, OU=CI, O=NexusGo, L=Local, ST=Local, C=US"
  cat > keystore.properties <<'EOF'
storeFile=nexus-upload.jks
storePassword=android
keyAlias=nexus
keyPassword=android
EOF
  echo "Wrote a throwaway CI keystore. Do not use it as the Play upload key."
  exit 0
fi

if [[ -f nexus-upload.jks ]]; then
  echo "nexus-upload.jks already exists. Refusing to overwrite it."
  exit 1
fi

read -r -s -p "Upload keystore password: " STORE_PASS
echo
read -r -s -p "Key password (can match): " KEY_PASS
echo
keytool -genkeypair -v \
  -keystore nexus-upload.jks \
  -storepass "$STORE_PASS" \
  -keypass "$KEY_PASS" \
  -keyalg RSA -keysize 2048 -validity 10000 -alias nexus \
  -dname "CN=NexusGo, OU=Android, O=NexusGo, C=US"
umask 077
cat > keystore.properties <<EOF
storeFile=nexus-upload.jks
storePassword=$STORE_PASS
keyAlias=nexus
keyPassword=$KEY_PASS
EOF
echo "Created nexus-upload.jks and keystore.properties. Keep both offline."
