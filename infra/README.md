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
| `AUTH_SECRET` | Signs the sessions and creates the setup code. It has at least 32 characters. Keep it secret, and keep it the same, because a new one signs out all users. |
| `CLIENT_IP_HEADER` | The header in which your proxy sends the address of the client, for example `x-real-ip`. Without it, all users share one limit for sign-ins. |
| `MAX_TOKEN_DAYS` | The number of days after which every personal access token expires, from 1 to 9999. It also applies to the tokens that exist already. Without it, a token can work forever. It does not apply to assistants that sign in with OAuth. |

If a setting is missing or not valid, the container stops, and its log names the setting.

All data is in the volume `louver`. To back it up, stop the container and copy the volume. Run only one container for each volume.

## Cloudflare

> [!WARNING]
> The deployment uses a beta of [Alchemy](https://alchemy.run). Try an update on another stage before you deploy it to production.

You need a Cloudflare account. From the root of this repository, run:

```sh
vp install
vp build apps/worker
cd infra
DOMAIN=flags.example.com vp exec alchemy deploy --stage production
```

The domain must belong to your account. If you leave out `DOMAIN`, Louver gets an address on `workers.dev`, and the command prints it. To limit the lifetime of access tokens, also set `MAX_TOKEN_DAYS`, as for Docker. Set both on every deploy, because a deploy without `MAX_TOKEN_DAYS` removes the limit. Alchemy asks you to sign in to Cloudflare first. It also creates the secret for the sessions.

## Create the first user

The first user is an owner. To create it, you need the setup code. Louver logs this code on each start until the first user exists, so only a person who can read the log can become the owner.

1. Set `APP_URL` to the address of your server, and check that the server answers:

   ```sh
   APP_URL=http://localhost:8080
   curl --fail "$APP_URL/health" && echo "Louver is ready"
   ```

2. Find the setup code in the log.

   With Docker:

   ```sh
   docker logs louver 2>&1 | grep "setup code"
   ```

   On Cloudflare, in the folder `infra`:

   ```sh
   vp exec alchemy logs --stage production | grep "setup code"
   ```

3. Create the user. The dashboard does not exist yet, so send a request with `curl` and [`jq`](https://jqlang.org). Run this line, paste the setup code, and press Enter. The terminal does not show it:

   ```sh
   read -rs CODE
   ```

   Do the same with a password of 15 to 128 characters:

   ```sh
   read -rs PASSWORD
   ```

   Then send the request:

   ```sh
   jq --null-input --compact-output --arg code "$CODE" --arg password "$PASSWORD" \
     '{_tag: "Request", id: "1", headers: [], tag: "setup.run", payload: {email: "ada@example.com", name: "Ada", $code, $password}}' |
     curl "$APP_URL/louver/rpc" --header "Content-Type: application/ndjson" --data-binary @-
   ```

If the log no longer has the code, do step 3 with any text as the code. Louver answers `WrongSetupCode` and logs the correct code again, at most once a minute.

## Connect an assistant

An assistant, such as Claude, can create projects and flags. It signs in with an access token and can do what its user can do. When a user gets a new password, all their access tokens stop working.

1. Sign in:

   ```sh
   jq --null-input --arg password "$PASSWORD" '{email: "ada@example.com", $password}' |
     curl "$APP_URL/louver/auth/sign-in/email" --cookie-jar cookies.txt \
       --header "Content-Type: application/json" --header "Origin: $APP_URL" --data-binary @-
   ```

2. Create a token. This one expires after 90 days. For a token that never expires, set `expiresAt` to `null`. If your server has the setting `MAX_TOKEN_DAYS`, it refuses `null` and every time after that number of days. The answer is `ExpiryTooLate` with the latest possible time. Louver shows the `secret` only once.

   ```sh
   jq --null-input --compact-output \
     '{_tag: "Request", id: "1", headers: [], tag: "accessTokens.create", payload: {name: "Claude", expiresAt: (now + 90 * 86400 | todate)}}' |
     curl "$APP_URL/louver/rpc" --cookie cookies.txt \
       --header "Content-Type: application/ndjson" --header "Origin: $APP_URL" --data-binary @-
   ```

3. Add the server. For Claude Code:

   ```sh
   claude mcp add --transport http louver "$APP_URL/louver/mcp" \
     --header "Authorization: Bearer louver_token_…"
   ```

On Cloudflare, an assistant that uses an MCP version before `2026-07-28` loses its session after a short time without calls. Then it must connect again. Docker keeps the session until the container stops.

The [README of `@louver/mcp`](../packages/mcp/README.md#tools) lists what the assistant can do.
