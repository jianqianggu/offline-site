#!/bin/sh
set -eu
cd "$(dirname "$0")"
xcodegen generate
xcodebuild -project OfflineTravel.xcodeproj -scheme OfflineTravel \
  -configuration Debug -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath "$PWD/DerivedData" CODE_SIGNING_ALLOWED=NO build
