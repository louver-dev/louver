FROM debian:13-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979 AS base
RUN apt-get update \
  && apt-get install --yes --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*

FROM base AS amd64
ADD --checksum=sha256:dc141e1b0548178d7e4fdd01839d7b5114650033dc60646cabb14593b644521f \
  https://registry.npmjs.org/@cloudflare/workerd-linux-64/-/workerd-linux-64-1.20261217.1.tgz /workerd.tgz
ADD --checksum=sha256:8800bc47a14b7e4372295ff079b943ee73c5ff95da48be1b08afdcb9b6ceba03 \
  https://github.com/dmno-dev/varlock/releases/download/varlock@1.26.0/varlock-linux-x64.tar.gz /varlock.tgz

FROM base AS arm64
ADD --checksum=sha256:ff03718c3249ec41f46d8d1fc094100f101f51b638c98bbd4a2ec02609140a1d \
  https://registry.npmjs.org/@cloudflare/workerd-linux-arm64/-/workerd-linux-arm64-1.20261217.1.tgz /workerd.tgz
ADD --checksum=sha256:304f51828ba941c03d24efa77c4a4bcff0998237ba67a819f27996c32d5551cd \
  https://github.com/dmno-dev/varlock/releases/download/varlock@1.26.0/varlock-linux-arm64.tar.gz /varlock.tgz

FROM ${TARGETARCH} AS files
COPY apps/worker/.env.schema /app/.env.schema
RUN tar --extract --file /workerd.tgz --directory /usr/local/bin --strip-components 2 package/bin/workerd \
  && tar --extract --file /varlock.tgz --directory /usr/local/bin ./varlock \
  && chmod 755 /usr/local/bin/workerd /usr/local/bin/varlock \
  && sed --in-place '/^# @plugin\|^# @generateEffectConfig/d' /app/.env.schema
COPY apps/worker/dist/index.js infra/docker/start.sh infra/docker/workerd.capnp /app/

FROM base
COPY --from=files /usr/local/bin /usr/local/bin
COPY --from=files /app /app
RUN useradd --system --create-home louver && install --directory --owner louver /data
WORKDIR /app
USER louver
ENV APP_URL=http://localhost:8080 VARLOCK_TELEMETRY_DISABLED=true
# After SIGTERM, workerd waits until all connections end. Dashboards keep theirs open for minutes, and SDKs
# for as long as they run. So running requests get one second, and then Varlock ends workerd.
ENV _VARLOCK_FORCE_KILL_TIMEOUT_MS=1000
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --start-interval=1s \
  CMD ["bash", "-c", "exec 3<>/dev/tcp/127.0.0.1/8080 && printf 'GET /health HTTP/1.1\\r\\nHost: localhost\\r\\nConnection: close\\r\\n\\r\\n' >&3 && read -r _ status _ <&3 && [ \"$status\" = 200 ]"]
ENTRYPOINT ["bash", "start.sh"]
