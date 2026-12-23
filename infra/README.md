# Run your own Louver server

One installation holds the flags of all your apps. It includes its database, so you need no other service.

## Docker

There is no published image yet. Build it from the root of this repository:

```sh
vp install
vp build apps/worker
docker build --file infra/docker/Dockerfile --tag louver .
```

Create the file `louver.env` with your settings:

```sh
echo "APP_URL=http://localhost:8080" > louver.env
echo "AUTH_SECRET=$(openssl rand -base64 32)" >> louver.env
```

Then start Louver:

```sh
docker run --detach --name louver \
  --publish 127.0.0.1:8080:8080 \
  --volume louver:/data \
  --env-file louver.env \
  louver
```

To update Louver, build a new image, remove the container with `docker rm --force louver`, and run the last command again.

| Setting | Value |
| --- | --- |
| `APP_URL` | The address of Louver in the browser. Use `https://` for every address except `localhost`. |
| `AUTH_SECRET` | Signs the sessions. It has at least 32 characters. Keep it secret, and keep it the same, because a new one signs out all users. |
| `CLIENT_IP_HEADER` | The header in which your proxy sends the address of the client, for example `x-real-ip`. Without it, all users share one limit for sign-ins. |

If a setting is missing or not valid, the container stops, and its log names the setting.

All data is in the volume `louver`. To back it up, stop the container and copy the volume. Run only one container for each volume.

## Cloudflare

You need a Cloudflare account. From the root of this repository, run:

```sh
vp install
vp build apps/worker
cd infra
DOMAIN=flags.example.com vp exec alchemy deploy --stage production
```

The domain must belong to your account. If you leave out `DOMAIN`, Louver gets an address on `workers.dev`, and the command prints it. [Alchemy](https://alchemy.run) asks you to sign in to Cloudflare first. It also creates the secret for the sessions.

## Create the first user

The first user is an owner. **Create it right after the start, because until then anyone who can reach the server can become the owner.**

The dashboard does not exist yet, so send a request with `curl` and [`jq`](https://jqlang.org). `APP_URL` is the address of your server. The password has 15 to 128 characters. Type it after `read`, which does not show it.

```sh
APP_URL=http://localhost:8080
read -rs PASSWORD
jq --null-input --compact-output --arg password "$PASSWORD" \
  '{_tag: "Request", id: "1", headers: [], tag: "setup.run", payload: {email: "ada@example.com", name: "Ada", $password}}' |
  curl "$APP_URL/louver/rpc" --header "Content-Type: application/ndjson" --data-binary @-
```

## Connect an assistant

An assistant, such as Claude, can create projects and flags. It signs in with an access token and can do what its user can do.

1. Sign in:

   ```sh
   jq --null-input --arg password "$PASSWORD" '{email: "ada@example.com", $password}' |
     curl "$APP_URL/louver/auth/sign-in/email" --cookie-jar cookies.txt \
       --header "Content-Type: application/json" --header "Origin: $APP_URL" --data-binary @-
   ```

2. Create a token. Louver shows its `secret` only once.

   ```sh
   curl "$APP_URL/louver/rpc" --cookie cookies.txt \
     --header "Content-Type: application/ndjson" --header "Origin: $APP_URL" --data '
   {"_tag":"Request","id":"1","headers":[],"tag":"accessTokens.create","payload":{"name":"Claude"}}
   '
   ```

3. Add the server. For Claude Code:

   ```sh
   claude mcp add --transport http louver "$APP_URL/louver/mcp" \
     --header "Authorization: Bearer louver_token_…"
   ```

On Cloudflare, an assistant that uses an MCP version before `2026-07-28` loses its session after a short time without calls. Then it must connect again. Docker keeps the session until the container stops.

The [README of `@louver/mcp`](../packages/mcp/README.md#tools) lists what the assistant can do.
