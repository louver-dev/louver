#!/usr/bin/env bash
set -euo pipefail
umask 077

if [ -O /data ]; then
  chmod 700 /data
fi

secret_file=/data/auth-secret

if [ -z "${AUTH_SECRET:-}" ]; then
  if [ ! -s "$secret_file" ]; then
    head --bytes 32 /dev/urandom | base64 > "$secret_file.new"
    mv "$secret_file.new" "$secret_file"
  fi

  AUTH_SECRET=$(< "$secret_file")
  export AUTH_SECRET
fi

exec varlock run -- workerd serve workerd.capnp
