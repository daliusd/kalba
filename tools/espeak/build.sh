#!/usr/bin/env bash
# Compile espeak-ng (GPL-3.0-or-later) to WebAssembly, from the commit Piper 1.9 pins and with the same
# options, so that phonemes are identical to piper-tts. Only the Lithuanian data goes in.
#
#   source /path/to/emsdk/emsdk_env.sh
#   tools/espeak/build.sh PIPER_ESPEAK_DATA_DIR     # .../piper_tts/espeak-ng-data
#
# Writes src/engine/espeak/espeak.mjs and espeak.wasm (the data is inside the .mjs).
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
data=$(cd "${1:?path to piper_tts/espeak-ng-data}" && pwd)
commit=724808c5a83f9ef95fdd0db886ba7ba537ff224a   # ESPEAKNG GIT_TAG in piper1-gpl/CMakeLists.txt
work=${ESPEAK_BUILD_DIR:-$root/.build/espeak}
mkdir -p "$work"
[ -d "$work/src" ] || git clone -q https://github.com/espeak-ng/espeak-ng.git "$work/src"
git -C "$work/src" checkout -q "$commit"

# -include: musl declares iswupper() and friends in wchar.h, which must come before espeak-ng renames them
flags="-D_FILE_OFFSET_BITS=64 -DN_PATH_HOME=4096 -include wchar.h -I$work/src/src/ucd-tools/src/include"
emcmake cmake -S "$work/src" -B "$work/build" -DCMAKE_BUILD_TYPE=Release \
  -DBUILD_SHARED_LIBS=OFF -DCOMPILE_INTONATIONS=OFF -DENABLE_TESTS=OFF \
  -DUSE_ASYNC=OFF -DUSE_MBROLA=OFF -DUSE_LIBSONIC=OFF -DUSE_LIBPCAUDIO=OFF -DUSE_KLATT=OFF -DUSE_SPEECHPLAYER=OFF \
  "-DCMAKE_C_FLAGS=$flags" "-DCMAKE_CXX_FLAGS=$flags" >/dev/null
cmake --build "$work/build" --target espeak-ng -j8 >/dev/null

rm -rf "$work/data" && mkdir -p "$work/data/lang/bat"
cp "$data"/{lt_dict,phondata,phonindex,phontab,intonations} "$work/data/"
cp "$data/lang/bat/lt" "$work/data/lang/bat/"

out=$root/src/engine/espeak
mkdir -p "$out"
emcc -O2 "$here/bridge.c" -I"$work/src/src/include" \
  "$work/build/src/libespeak-ng/libespeak-ng.a" "$work/build/src/ucd-tools/libucd.a" \
  --embed-file "$work/data@/espeak-ng-data" \
  -sMODULARIZE -sEXPORT_ES6 -sENVIRONMENT=web,worker,node -sALLOW_MEMORY_GROWTH -sSTACK_SIZE=1MB \
  -sEXPORTED_RUNTIME_METHODS=ccall -o "$out/espeak.mjs"
ls -la "$out"
