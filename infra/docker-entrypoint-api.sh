#!/bin/sh
set -eu

# Bind mounts can be created as root on a fresh VM. Give the unprivileged API
# user access to the SQLite file and its journal before starting the server.
mkdir -p /app/data
chown -R kflow:kflow /app/data
exec gosu kflow "$@"
