#!/usr/bin/env bash
# Builds all Unity assets + VRChat-ChewToy.unitypackage in a throwaway Unity project.
# Usage: bash build_unity.sh <build-project-dir> <dir-with-VRChat-packages>
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="$HERE/../VRChat-ChewToy"
PROJ="$1"; PKGS="$2"
UNITY="/c/Program Files/Unity/Hub/Editor/2022.3.22f1/Editor/Unity.exe"

mkdir -p "$PROJ/Assets/ChewToyBuild/Editor" "$PROJ/Packages"
if [ ! -d "$PROJ/ProjectSettings" ]; then
  cp -r "$PKGS/../ProjectSettings" "$PROJ/"
  cp "$PKGS/manifest.json" "$PROJ/Packages/"
  for p in com.vrchat.base com.vrchat.avatars com.vrcfury.vrcfury; do cp -r "$PKGS/$p" "$PROJ/Packages/"; done
fi
cp "$HERE/Unity/ChewToyBuilder.cs" "$PROJ/Assets/ChewToyBuild/Editor/"

# sync source (incl. .meta files from earlier builds, so GUIDs stay stable); skip the .blend
rm -rf "$PROJ/Assets/VRChat-ChewToy"
mkdir -p "$PROJ/Assets/VRChat-ChewToy"
( cd "$SRC" && tar --exclude='./Models/Source' --exclude='./Models/Source.meta' --exclude='*.unitypackage' -cf - . ) \
  | ( cd "$PROJ/Assets/VRChat-ChewToy" && tar -xf - )

LOG="$PROJ/build.log"
"$UNITY" -batchmode -nographics -quit -projectPath "$(cygpath -w "$PROJ")" \
  -executeMethod ChewToyBuilder.BuildAll -logFile "$(cygpath -w "$LOG")" || true
grep -E "\[ChewToy\]|error CS|Exception" "$LOG" | grep -v "^UnityEngine" | sed 's/^/  /' | head -80
grep -q "\[ChewToy\] BUILD OK" "$LOG" || { echo "BUILD FAILED (see $LOG)"; exit 1; }

# copy generated assets + metas back to the source folder
( cd "$PROJ/Assets/VRChat-ChewToy" && tar --exclude='*.unitypackage' -cf - . ) | ( cd "$SRC" && tar -xf - )
mv -f "$PROJ/Assets/VRChat-ChewToy/VRChat-ChewToy.unitypackage" "$SRC/" 2>/dev/null || true
echo "Synced back to $SRC"
