# Louver server

One server for the flags of all your apps, with a dashboard, users and roles. It brings its own database. Run it with Docker or on Cloudflare.

You manage the flags in the dashboard or with an AI assistant, such as Claude.

## What the dashboard can do

- Create projects and flags, and change or delete a flag
- Turn a flag on or off in each environment, and choose who gets which variant
- See what a user gets and why, and who changed the rules of a flag
- Connect and disconnect assistants
- Change your name, your password, the language, and the light or dark look

These pages are missing:

| Page | What you can do now |
| --- | --- |
| Settings of a project | Create an environment with an assistant, and an SDK key with `vp run sdk-key`. You cannot rename or delete a project or an environment, limit an environment to admins, or delete an SDK key. |
| Segments | Use an assistant. The rules of a flag in the dashboard can use the segments that exist. |
| Audit log | Ask an assistant who changed what in a project. The page of a flag shows who changed its rules. |
| Users | You cannot add other users or give them a role yet. |

A new project has no environments, and a flag needs at least one. Create them with an assistant first.

## Start it with Docker

There is no published image yet, so build it from this repository. You need [Vite+](https://viteplus.dev) and Docker.

```sh
vp install
vp run docker
docker run --detach --name louver --publish 127.0.0.1:8080:8080 --volume louver:/data louver
```

Then open <http://localhost:8080> and create your user. The page asks for a setup code. This code proves that the server is yours. Find it in the log:

```sh
docker logs louver 2>&1 | grep "setup code"
```

To connect your assistant, run this command and sign in as your user:

```sh
vp run setup
```

At the end, the command prints the line that adds Louver to Claude Code. Run that line, and ask Claude: "Create a project shop with the environment production and a flag new-checkout."

To create another access token later, run `vp run setup` again and sign in. If port 8080 is in use, remove the container that did not start. Then choose another port and pass it to both commands:

```sh
docker rm --force louver
docker run --detach --name louver --publish 127.0.0.1:9000:8080 --volume louver:/data \
  --env APP_URL=http://localhost:9000 louver
vp run setup http://localhost:9000
```

## Read the flags in your app

1. Create an SDK key, and select the project and the environment of your app:

   ```sh
   vp run sdk-key
   ```

2. Pass the key and the address of the server to an SDK:

   | Your app | Kind of key | SDK |
   | --- | --- | --- |
   | An Effect service | `server` | [`Flags.layerRemote`](../packages/effect/README.md#read-flags-in-another-service) |
   | React | `client` | [`@louver/react`](../packages/react/README.md) |
   | Other TypeScript code | `client` | [`@louver/client`](../packages/client/README.md) |

## Put it on the internet

Set the address that people use. It must start with `https://`, so put a proxy with a certificate in front of the container. If you already have a container with the name `louver`, first run `docker rm --force louver`. The volume keeps your data.

```sh
docker run --detach --name louver --publish 127.0.0.1:8080:8080 --volume louver:/data \
  --env APP_URL=https://flags.example.com \
  --env CLIENT_IP_HEADER=x-real-ip \
  louver
vp run setup https://flags.example.com
```

If your proxy runs on the same computer, this is enough for nginx, with your own certificate:

```nginx
server {
  listen 443 ssl;
  server_name flags.example.com;
  ssl_certificate /etc/letsencrypt/live/flags.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/flags.example.com/privkey.pem;

  location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header X-Real-IP $remote_addr;
  }
}
```

And for Caddy, which gets a certificate by itself:

```caddyfile
flags.example.com {
  reverse_proxy 127.0.0.1:8080 {
    header_up X-Real-IP {remote_host}
  }
}
```

| Setting | Default | Meaning |
| --- | --- | --- |
| `APP_URL` | `http://localhost:8080` | The address of the server in the browser, without a path. Sign-in works only there |
| `CLIENT_IP_HEADER` | None | The header in which your proxy sends the address of the client, and nothing else. Without it, all users share one limit for sign-ins |
| `MAX_TOKEN_DAYS` | None | The number of days after which every access token expires, from 1 to 9999. It also applies to existing tokens, but not to OAuth |
| `AUTH_SECRET` | Created on the first start | Signs the sessions. It has at least 32 characters. A new secret signs out all users |

If a setting is not valid, the container stops, and its log names the setting.

## Update and back up

All data is in the volume `louver`. To back it up, stop the container and copy the volume. Never run two containers with the same volume.

To update Louver, build the new image, and run `docker rm --force louver`. Then start the container again with the same `docker run` command. The volume keeps your data.

## Run it on Cloudflare

> [!WARNING]
> The deployment uses a beta of [Alchemy](https://alchemy.run). Try an update with another `--stage` before you use it in production.

```sh
vp install
vp build apps/worker
cd infra
DOMAIN=flags.example.com vp exec alchemy deploy --stage production
cd ..
```

Alchemy asks you to sign in to Cloudflare. The domain must belong to your account. Without `DOMAIN`, the server gets an address on `workers.dev`, and the command prints it.

Then open `https://flags.example.com` and create your user. To find the setup code, run this in the folder `infra`:

```sh
vp exec alchemy logs --stage production | grep "setup code"
```

To connect your assistant, run `vp run setup https://flags.example.com`.

You can also set `MAX_TOKEN_DAYS`. Set it and `DOMAIN` on every deploy, because a deploy without them removes them.

If your assistant uses an MCP version before `2026-07-28`, it loses its connection on Cloudflare after a short time without calls. Then connect it again.

## Users and roles

The first user is an owner. An owner can do everything in all projects. They invite other users on the page "Users" of the dashboard. Everybody else has a role in each project, which its admins give them on the page "Settings".

| Role     | Can                                             |
| -------- | ----------------------------------------------- |
| `viewer` | See flags and segments                          |
| `editor` | Also change flags and segments                  |
| `admin`  | Also manage environments, SDK keys, and members |

An assistant has the rights of its user. When a user gets a new password, all their access tokens stop working. The [list of tools](../packages/mcp/README.md#tools) shows what an assistant can do.
