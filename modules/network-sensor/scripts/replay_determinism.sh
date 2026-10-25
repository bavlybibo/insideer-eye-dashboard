#!/usr/bin/env bash
# Bonus B: replay determinism hash manifest.
#
# Replays a synthetic PCAP through the pinned Zeek container twice, adapts
# both runs to canonical records, and verifies the two runs are byte-for-byte
# identical. Writes artifacts/replay-<timestamp>.sha256 containing the
# SHA-256 of every canonical record produced plus the corpus digest.
#
# Usage: ./scripts/replay_determinism.sh [pcap-dir]
#   pcap-dir must contain capture.pcap (defaults to a generated synthetic one).

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SENSOR="$ROOT/sensor-source/crates/insideer-network-sensor/target/release/insideer-network-sensor"
IMAGE="zeek/zeek:6.0"
ARTIFACTS="$ROOT/artifacts"
WORK="$(mktemp -d /tmp/insideer-replay-XXXXXX)"
trap 'rm -rf "$WORK"' EXIT

if [ ! -x "$SENSOR" ]; then
  echo "sensor binary missing; build first: cargo build --release --locked" >&2
  exit 1
fi
command -v docker >/dev/null || { echo "docker required for pinned Zeek replay" >&2; exit 1; }

if [ "${1:-}" != "" ]; then
  PCAP_DIR="$(cd "$1" && pwd)"
else
  PCAP_DIR="$WORK/generated"
  mkdir -p "$PCAP_DIR"
  cat > "$WORK/scenario.yaml" <<'YAML'
start_epoch: 1768472430.0
flows:
  - source: 192.0.2.10
    destination: 198.51.100.20
    destination_port: 443
    count: 3
    interval_seconds: 30.0
    emit_ssl: true
  - source: 192.0.2.10
    destination: 198.51.100.77
    destination_port: 8443
    count: 4
    interval_seconds: 45.0
    emit_ssl: false
dns:
  - client: 192.0.2.10
    count: 2
    interval_seconds: 2.0
YAML
  "$SENSOR" --gen-pcap "$WORK/scenario.yaml" "$PCAP_DIR/capture.pcap" >/dev/null
fi

[ -f "$PCAP_DIR/capture.pcap" ] || { echo "capture.pcap not found in $PCAP_DIR" >&2; exit 1; }

run_once() {
  local dir="$1"
  mkdir -p "$dir"
  cp "$PCAP_DIR/capture.pcap" "$dir/capture.pcap"
  docker run --rm -v "$dir:/data" -w /data "$IMAGE" zeek -C -r /data/capture.pcap \
    -e "redef LogAscii::use_json=T;" >/dev/null 2>&1
  "$SENSOR" --replay "$dir" | sort > "$dir/canonical.jsonl"
}

echo "run 1: pcap -> zeek/$IMAGE -> canonical"
run_once "$WORK/run1"
echo "run 2: pcap -> zeek/$IMAGE -> canonical"
run_once "$WORK/run2"

if ! diff -q "$WORK/run1/canonical.jsonl" "$WORK/run2/canonical.jsonl" >/dev/null; then
  echo "FAIL: two clean replays produced different canonical records" >&2
  diff "$WORK/run1/canonical.jsonl" "$WORK/run2/canonical.jsonl" | head -20 >&2
  exit 1
fi

mkdir -p "$ARTIFACTS"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
MANIFEST="$ARTIFACTS/replay-$STAMP.sha256"

{
  echo "# INSIDEER network replay determinism manifest"
  echo "# zeek_image: $IMAGE"
  echo "# pcap_sha256: $(sha256sum "$PCAP_DIR/capture.pcap" | cut -d' ' -f1)"
  echo "# record_count: $(wc -l < "$WORK/run1/canonical.jsonl")"
  while IFS= read -r record; do
    printf '%s  %s\n' "$(printf '%s' "$record" | sha256sum | cut -d' ' -f1)" "record:$(printf '%s' "$record" | python3 -c 'import json,sys; print(json.load(sys.stdin)["observationId"])')"
  done < "$WORK/run1/canonical.jsonl"
  echo "$(sha256sum "$WORK/run1/canonical.jsonl" | cut -d' ' -f1)  corpus:canonical.jsonl"
} > "$MANIFEST"

echo "PASS: two clean runs byte-for-byte identical"
echo "manifest: $MANIFEST"
cat "$MANIFEST"
