#!/usr/bin/env bash
# Väntar tills produktionen kör commiten $SHA. Används av efter-deploy.yml.
#
#   vanta_pa_version.sh backend|frontend
#
# backend:  versionen i $BACKEND/api/health.
# frontend: <meta name="si-version"> i $FRONTEND/. Sidan sparas i sida.html
#           så att nästa steg kan kontrollera den.
#
# Skriver kontrollera=true till $GITHUB_OUTPUT när $SHA kör, och
# kontrollera=false om en nyare commit redan hunnit ut (då gäller dess egen
# kontroll). Avslutar med fel om inget av det händer inom $MAX_SEKUNDER.
#
# Versionen kommer från produktionen och används i ett GitHub-anrop och i
# loggen, så bara en 40 tecken lång commit-hash godtas.
set -u

del="${1:-}"
ar_sha() { [[ "$1" =~ ^[0-9a-f]{40}$ ]]; }

hamta_version() {
  case "$del" in
    backend)
      curl -s --max-time 15 "$BACKEND/api/health" | jq -r '.version // empty' 2>/dev/null || true
      ;;
    frontend)
      # Bara en hel sida ersätter sida.html, så att nästa steg aldrig läser en avbruten.
      if curl -sf --max-time 15 -o sida.tmp "$FRONTEND/"; then mv sida.tmp sida.html; else rm -f sida.tmp sida.html; fi
      grep -o '<meta name="si-version" content="[^"]*"' sida.html 2>/dev/null | head -n1 | cut -d'"' -f4 || true
      ;;
  esac
}

if [ "$del" != backend ] && [ "$del" != frontend ]; then
  echo "::error::Ange backend eller frontend."
  exit 1
fi

if ! ar_sha "$SHA"; then
  echo "::error::Deployen saknar en giltig commit."
  exit 1
fi

senast=""
while [ "$SECONDS" -lt "$MAX_SEKUNDER" ]; do
  version=$(hamta_version)
  if ar_sha "$version"; then
    senast="$version"
    if [ "$version" = "$SHA" ]; then
      echo "Den nya versionen kör efter $SECONDS s."
      echo "kontrollera=true" >> "$GITHUB_OUTPUT"
      exit 0
    fi
    status=$(timeout 20 gh api "repos/$GITHUB_REPOSITORY/compare/$SHA...$version" --jq .status 2>/dev/null || true)
    if [ "$status" = "ahead" ]; then
      echo "::notice::En nyare version ($version) kör redan. Dess egen kontroll gäller."
      echo "kontrollera=false" >> "$GITHUB_OUTPUT"
      exit 0
    fi
  fi
  sleep 10
done

echo "::error::Produktionen kör inte commit $SHA efter $SECONDS s (senast sedd: ${senast:-ingen giltig version})."
exit 1
