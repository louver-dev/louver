import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { buildConnector } from "@effect/platform-node/Undici";
import { owner, password, setUpOwner } from "@louver/worker/test-app";
import { openAssistant } from "@louver/worker/test-assistant";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";
import type { StartedTestContainer } from "testcontainers";
import {
  DockerComposeEnvironment,
  GenericContainer,
  Wait,
} from "testcontainers";

import {
  Image,
  containerFrom,
  createCertificate,
  startContainer,
} from "./image.ts";
import { repository } from "./repository.ts";
import { setupCodesOf } from "./setup-codes.ts";

const nginxImage = "nginx:1.30.9-alpine";
const domain = "flags.localhost";
const httpsPort = 443;
const workerdConfig = "/app/workerd.capnp";
const certificates = `/etc/letsencrypt/live/${domain}`;

/** The address of the server in the browser. */
export const address = `https://${domain}`;

/** The IP address that a visitor of `signInAt` claims to have. */
export const claimedAddress = "203.0.113.9";

/** After so many seconds without data, nginx ends a connection. */
export const longestSilence = 20;

const outputIn = (container: StartedTestContainer, command: string[]) =>
  Effect.promise(() => container.exec(command)).pipe(
    Effect.map(({ stdout }) => stdout)
  );

const withoutInternet = (config: string, redirectUri: string) =>
  `${Str.replace("network = .internet", "worker = .website")(config)}
const website :Workerd.Worker = (
  compatibilityDate = "2026-11-17",
  modules = [(name = "website.js", esModule = "export default { fetch: ({ url }) => Response.json({ client_id: url, client_name: 'The assistant', grant_types: ['authorization_code', 'refresh_token'], redirect_uris: ['${redirectUri}'], response_types: ['code'], token_endpoint_auth_method: 'none' }) }")],
);
`;

const browserClient = (port: number, authority: string) => {
  const connect = buildConnector({ ca: authority });

  return NodeHttpClient.layerUndiciOptions({
    connect: (options, onSocket) => {
      connect({ ...options, hostname: "localhost", port: `${port}` }, onSocket);
    },
  }).pipe(Layer.fresh);
};

/** Louver and a proxy, both in containers. */
export interface Site {
  /** The certificate that a browser has to trust. */
  readonly authority: string;
  readonly louver: StartedTestContainer;
  /** The container that has the port of the proxy. */
  readonly reachable: StartedTestContainer;
}

const configOfWorkerd = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const { callback } = yield* openAssistant(address);

  return yield* fs
    .readFileString(`${repository}/infra/docker/workerd.capnp`)
    .pipe(Effect.map((config) => withoutInternet(config, callback)));
});

const nginxWith = Effect.fnUntraced(function* (moreLines: string) {
  const fs = yield* FileSystem.FileSystem;
  const readme = yield* fs.readFileString(`${repository}/infra/README.md`);
  const [example = ""] = /(?<=^```nginx\n)[^`]+/mu.exec(readme) ?? [];
  const image = yield* Image;

  const louver = yield* startContainer(
    new GenericContainer(image)
      .withEnvironment({ APP_URL: address, CLIENT_IP_HEADER: "x-real-ip" })
      .withCopyContentToContainer([
        { content: yield* configOfWorkerd, target: workerdConfig },
      ])
      .withExposedPorts(httpsPort)
      .withWaitStrategy(Wait.forHealthCheck())
  );

  const certificate = yield* createCertificate(louver, domain);

  const proxy = yield* containerFrom(nginxImage);

  yield* startContainer(
    proxy
      .withNetworkMode(`container:${louver.getId()}`)
      .withCopyContentToContainer([
        {
          content: Fn.pipe(
            example,
            Str.replaceAll("flags.example.com", domain),
            Str.replace("location / {", `location / {${moreLines}`)
          ),
          target: "/etc/nginx/conf.d/default.conf",
        },
        {
          content: `
            gzip on;
            gzip_proxied any;
            gzip_types text/css text/javascript;
            proxy_read_timeout ${longestSilence}s;
          `,
          target: "/etc/nginx/conf.d/usual.conf",
        },
        { content: certificate, target: `${certificates}/fullchain.pem` },
        { content: certificate, target: `${certificates}/privkey.pem` },
      ])
      .withWaitStrategy(Wait.forLogMessage(/start worker process /u))
  );

  return { louver, authority: certificate, reachable: louver };
});

/** Nginx with the configuration in the README. */
export const nginx = nginxWith("");

/** `nginx` with the lines that most guides add. */
export const nginxOfGuides = nginxWith(`
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;`);

/** Caddy and Louver as `infra/docker/compose.yaml` starts them, but on a free port. The `settings` are the ones of the file `.env`, without the domain. Caddy knows only the names of the containers, so no answer depends on the name server of this computer. */
export const composeWith = Effect.fnUntraced(function* (
  settings: Readonly<Record<string, string>>
) {
  const fs = yield* FileSystem.FileSystem;
  const folder = yield* fs.makeTempDirectoryScoped();
  const changes = `${folder}/changes.yaml`;
  const config = `${folder}/workerd.capnp`;

  const workerd = yield* configOfWorkerd;

  yield* fs.writeFileString(config, workerd);

  yield* fs.writeFileString(
    changes,
    `
services:
  louver:
    image: ${yield* Image}
    configs: [{ source: workerd, target: ${workerdConfig} }]
  caddy:
    dns: 127.0.0.1
    ports: !override ["127.0.0.1::${httpsPort}"]
configs:
  workerd:
    file: ${config}
`
  );

  const running = yield* Effect.acquireRelease(
    Effect.promise(() =>
      new DockerComposeEnvironment(`${repository}/infra/docker`, [
        "compose.yaml",
        changes,
      ])
        .withEnvironment({ ...settings, DOMAIN: domain })
        .withWaitStrategy(
          "caddy-1",
          Wait.forLogMessage(/certificate obtained successfully/u)
        )
        .up()
    ),
    (started) => Effect.promise(() => started.down())
  );

  const caddy = running.getContainer("caddy-1");

  return {
    authority: yield* outputIn(caddy, [
      "cat",
      "/data/caddy/pki/authorities/local/root.crt",
    ]),
    louver: running.getContainer("louver-1"),
    reachable: caddy,
  };
});

/** `composeWith` without more settings. */
export const compose = composeWith({});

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
    readonly site: Site;
  }
>()("@louver/infra/test/setup/public-server/PublicServer") {
  static readonly layer = <E, R>(start: Effect.Effect<Site, E, R>) =>
    Effect.gen(function* () {
      const site = yield* start;
      const { authority, louver, reachable } = site;

      const computer = yield* containerFrom(nginxImage);

      const visitor = yield* startContainer(
        computer
          .withNetworkMode(`container:${reachable.getId()}`)
          .withCommand(["sleep", "infinity"])
      );

      return setUpOwner({
        href: `${address}/`,
        origin: address,
        setupCodes: yield* setupCodesOf(louver),
      }).pipe(
        Effect.map((firstUser) => ({
          site,
          owner: firstUser,
          signInAt: (from: string, secret = Redacted.value(password)) =>
            signInAt(visitor, from, secret),
        })),
        Layer.effect(PublicServer),
        Layer.provideMerge(
          browserClient(reachable.getMappedPort(httpsPort), authority)
        )
      );
    }).pipe(Layer.unwrap, Layer.provide(Image.layer));
}
