import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { buildConnector } from "@effect/platform-node/Undici";
import { owner, password, setUpOwner } from "@louver/worker/test-app";
import { openAssistant } from "@louver/worker/test-assistant";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Record from "effect/Record";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";
import type { StartedTestContainer } from "testcontainers";
import { GenericContainer, Wait } from "testcontainers";

import { setupCodeIn } from "./first-user.ts";
import { Image, startContainer } from "./image.ts";
import { outputOf, repository } from "./repository.ts";

const nginxImage = "nginx:1.30.9-alpine";
const domain = "flags.example.com";
const httpsPort = 443;
const certificates = `/etc/letsencrypt/live/${domain}`;

/** The address of the server in the browser. */
export const address = `https://${domain}`;

const claimedAddress = "203.0.113.9";

/** After so many seconds without data, nginx ends a connection. */
export const longestSilence = 20;

/** A proxy in front of Louver. It runs in a container. */
export interface FrontServer {
  /** The file in the container with the certificate that a browser has to trust. */
  readonly authority: string;
  /** The files of the container. `example` is the configuration in the README, and `certificate` is one for the domain, with its key. */
  readonly files: (given: {
    readonly certificate: string;
    readonly example: string;
  }) => Readonly<Record<string, string>>;
  readonly image: string;
  /** The language of the example in the README. */
  readonly language: string;
  /** What the log says when the proxy accepts connections. */
  readonly ready: RegExp;
}

/** nginx with the configuration in the README. */
export const nginx: FrontServer = {
  authority: `${certificates}/fullchain.pem`,
  files: ({ certificate, example }) => ({
    "/etc/nginx/conf.d/default.conf": example,
    "/etc/nginx/conf.d/usual.conf": `
      gzip on;
      gzip_proxied any;
      gzip_types text/css text/javascript;
      proxy_read_timeout ${longestSilence}s;
    `,
    [`${certificates}/fullchain.pem`]: certificate,
    [`${certificates}/privkey.pem`]: certificate,
  }),
  image: nginxImage,
  language: "nginx",
  ready: /start worker process /u,
};

const usualLines = `
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;`;

/** `nginx` with the lines that most guides add. */
export const nginxOfGuides: FrontServer = {
  ...nginx,
  files: ({ certificate, example }) =>
    nginx.files({
      certificate,
      example: Str.replace(
        "location / {",
        `location / {${usualLines}`
      )(example),
    }),
};

/** Caddy with the configuration in the README. */
export const caddy: FrontServer = {
  authority: "/data/caddy/pki/authorities/local/root.crt",
  files: ({ example }) => ({
    "/etc/caddy/Caddyfile": `{\n  local_certs\n}\n\n${example}`,
  }),
  image: "caddy:2.11.9-alpine",
  language: "caddyfile",
  ready: /certificate obtained successfully/u,
};

const outputIn = (container: StartedTestContainer, command: string[]) =>
  Effect.promise(() => container.exec(command)).pipe(
    Effect.map(({ stdout }) => stdout)
  );

const createCertificate = (container: StartedTestContainer) =>
  outputIn(container, [
    "openssl",
    "req",
    "-x509",
    "-newkey=ec",
    "-pkeyopt=ec_paramgen_curve:P-256",
    "-nodes",
    `-subj=/CN=${domain}`,
    `-addext=subjectAltName=DNS:${domain}`,
    "-keyout=-",
    "-out=-",
  ]);

const withoutInternet = (config: string, redirectUri: string) =>
  `${Str.replace("network = .internet", "worker = .website")(config)}
const website :Workerd.Worker = (
  compatibilityDate = "2026-11-17",
  modules = [(name = "website.js", esModule = "export default { fetch: ({ url }) => Response.json({ client_id: url, client_name: 'The assistant', grant_types: ['authorization_code', 'refresh_token'], redirect_uris: ['${redirectUri}'], response_types: ['code'], token_endpoint_auth_method: 'none' }) }")],
);
`;

const contentsOf = (files: Readonly<Record<string, string>>) =>
  Arr.map(Record.toEntries(files), ([target, content]) => ({
    content,
    target,
  }));

const exampleIn = (readme: string, language: string) =>
  new RegExp(`(?<=^\`\`\`${language}\\n)[^\`]+`, "mu").exec(readme)?.[0] ?? "";

const browserClient = (port: number, authority: string) => {
  const connect = buildConnector({ ca: authority });

  return NodeHttpClient.layerUndiciOptions({
    connect: (options, onSocket) => {
      connect({ ...options, hostname: "localhost", port: `${port}` }, onSocket);
    },
  }).pipe(Layer.fresh);
};

const start = Effect.fnUntraced(function* (proxy: FrontServer) {
  const fs = yield* FileSystem.FileSystem;
  const name = `louver-proxy-${SecureRandom.uuidV4Unsafe()}`;
  const readme = yield* fs.readFileString(`${repository}/infra/README.md`);
  const { callback } = yield* openAssistant(address);

  const config = yield* fs.readFileString(
    `${repository}/infra/docker/workerd.capnp`
  );

  const louver = yield* startContainer(
    new GenericContainer(yield* Image)
      .withName(name)
      .withEnvironment({ APP_URL: address, CLIENT_IP_HEADER: "x-real-ip" })
      .withCopyContentToContainer([
        {
          content: withoutInternet(config, callback),
          target: "/app/workerd.capnp",
        },
      ])
      .withExposedPorts(httpsPort)
      .withWaitStrategy(Wait.forHealthCheck())
  );

  const inside = `container:${louver.getId()}`;

  const running = yield* startContainer(
    new GenericContainer(proxy.image)
      .withName(`${name}-front`)
      .withNetworkMode(inside)
      .withCopyContentToContainer(
        contentsOf(
          proxy.files({
            certificate: yield* createCertificate(louver),
            example: exampleIn(readme, proxy.language),
          })
        )
      )
      .withWaitStrategy(Wait.forLogMessage(proxy.ready))
  );

  const visitor = yield* startContainer(
    new GenericContainer(nginxImage)
      .withName(`${name}-visitor`)
      .withNetworkMode(inside)
      .withCommand(["sleep", "infinity"])
  );

  const log = yield* outputOf("docker", ["logs", louver.getId()]);

  return {
    authority: yield* outputIn(running, ["cat", proxy.authority]),
    port: louver.getMappedPort(httpsPort),
    setupCode: setupCodeIn(log) ?? "",
    visitor,
  };
});

const signInAt = (
  visitor: StartedTestContainer,
  from: string,
  secret: string
) =>
  outputIn(visitor, [
    "curl",
    "--silent",
    "--insecure",
    "--output=/dev/null",
    "--write-out=%{http_code}",
    `--interface=${from}`,
    `--resolve=${domain}:${httpsPort}:127.0.0.1`,
    `--header=x-forwarded-for: ${claimedAddress}`,
    `--header=x-real-ip: ${claimedAddress}`,
    "--header=content-type: application/json",
    `--data={"email":"${owner.email}","password":"${secret}"}`,
    `${address}/louver/auth/sign-in/email`,
  ]).pipe(Effect.map(Number));

/** Louver behind a proxy with HTTPS. Only the proxy is reachable, and `HttpClient` finds it at `address`. */
export class PublicServer extends Context.Service<
  PublicServer,
  {
    /** The first user, signed in. */
    readonly owner: Effect.Success<ReturnType<typeof setUpOwner>>;
    /** Somebody at the IP address `from` tries to sign in as the first user. In the headers, they claim another address. Returns the status. */
    readonly signInAt: (from: string, secret?: string) => Effect.Effect<number>;
  }
>()("@louver/infra/test/setup/public-server/PublicServer") {
  static readonly layer = (proxy: FrontServer) =>
    Effect.gen(function* () {
      const { authority, port, setupCode, visitor } = yield* start(proxy);
      const setupCodes = yield* Queue.unbounded<Redacted.Redacted>();

      yield* Queue.offer(setupCodes, Redacted.make(setupCode));

      return setUpOwner({
        href: `${address}/`,
        origin: address,
        setupCodes,
      }).pipe(
        Effect.map((firstUser) => ({
          owner: firstUser,
          signInAt: (from: string, secret = Redacted.value(password)) =>
            signInAt(visitor, from, secret),
        })),
        Layer.effect(PublicServer),
        Layer.provideMerge(browserClient(port, authority))
      );
    }).pipe(Layer.unwrap, Layer.provide(Image.layer));
}
