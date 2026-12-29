#!/bin/sh
set -eu
cd "$(dirname "$0")"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
xcrun swiftc -parse-as-library Sources/Core/*.swift Sources/Malaysia.swift Sources/TripLaunch.swift \
  Sources/PassportVault.swift MDACHelper/SafariWebExtensionHandler.swift Tests/CoreChecks.swift -o "$work/checks"
"$work/checks"
