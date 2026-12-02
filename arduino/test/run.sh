#!/usr/bin/env bash
# Laua koodi testid arvutis (ilma Arduinota).
#
#   ARDUINOJSON=<kaust, kus on ArduinoJson.h> ./run.sh            # loogika ja sketchi süntaks
#   ARDUINOJSON=... ./run.sh sim 127.0.0.1 3000 <BOARD_TOKEN> laud1  # simulaator päris serveriga
#
# ArduinoJson.h (üks fail): https://github.com/bblanchon/ArduinoJson/releases
set -euo pipefail
cd "$(dirname "$0")"
: "${ARDUINOJSON:?sea ARDUINOJSON kaustaks, kus on ArduinoJson.h}"
mkdir -p build/sketch
FLAGS=(-std=gnu++17 -Wall -Wextra -Werror -I../smart-checkers -I"$ARDUINOJSON")

if [[ "${1:-}" == "sim" ]]; then
  shift
  g++ "${FLAGS[@]}" sim.cpp -o build/sim
  exec ./build/sim "$@"
fi

g++ "${FLAGS[@]}" test_logic.cpp -o build/test_logic
./build/test_logic

# Sketch kompileerub (Arduino teegid asendatud tühjade kujudega kaustas stubs/).
cp ../smart-checkers/secrets.example.h build/sketch/secrets.h
g++ "${FLAGS[@]}" -fsyntax-only -include stubs/Arduino.h -Istubs -Ibuild/sketch -x c++ ../smart-checkers/smart-checkers.ino
echo "OK: sketch kompileerub"
