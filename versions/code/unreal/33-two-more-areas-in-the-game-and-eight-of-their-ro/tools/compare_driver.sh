#!/bin/sh
# Does the C++ driver decide the same as the JavaScript one, on four recorded trips? Needs node and g++.
cd "$(dirname "$0")" && T=$(mktemp -d) && g++ -std=c++17 -O2 -Wall -Wextra compare_driver.cpp -o "$T/compare" || exit 1
for trip in 0 1 2 3; do node record_driver.mjs $trip > "$T/$trip.txt" & done; wait
cat "$T/0.txt" "$T/1.txt" "$T/2.txt" "$T/3.txt" | "$T/compare"
