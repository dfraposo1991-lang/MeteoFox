#!/usr/bin/env bash
# Compatibility with the validated 1.0.3 build command.
set -euo pipefail
cd "$(dirname "$0")"
exec bash prepare.sh
