# Louver server

One server for the flags of all your apps, with a dashboard, users and roles. It brings its own database. Run it with Docker or on Cloudflare.

You manage the flags in the dashboard or with an AI assistant, such as Claude.

## What the dashboard can do

- Create projects and flags, and change or delete them. A flag has at most 50 variants
- Turn a flag on or off in each environment, choose who gets which variant, and see what a user gets and why
- Pick the attributes of your users and their values from a list, such as the plan `pro`. Your apps [describe them in their code](../packages/js/README.md#describe-your-users), or a person enters them in the settings of the project
- Put groups of users into segments, and use a segment in the rules of many flags
- Add environments to a project, and limit the changes in one of them to admins
- Create and delete the SDK keys of your apps
- Invite users, also [by mail](#send-mails), and give them a role in each project
- Read who changed what and when, in the audit log and in the history of each flag and segment. For owners, the audit log also shows who signed in and who set a new password. It keeps the names of people after you remove them, until an owner takes a name out or Louver deletes the old entries
- Connect assistants, and create access tokens for scripts
- As an owner, delete the key of a user from all flags and segments, [also from older versions](#delete-the-key-of-a-user)

It works on a phone too, in English and German, with a light and a dark look.

The dashboard keeps a change to the rules of a flag or to a segment as a draft until you save it. A draft can have the keys of real users, so it exists only in the open tab. If you reload or close the tab, or sign out, the draft is gone. The dashboard asks you first.

## Start it on your computer

There is no published image yet, so build it from this repository. You need [Vite+](https://viteplus.dev) and Docker.

```sh
vp install
vp run docker
docker run --detach --name louver --publish 127.0.0.1:8080:8080 --volume louver:/data louver:local
```

Open <http://localhost:8080> and create your user. The page asks for a setup code, which proves that the server is yours. Find it in the log:

```sh
docker logs louver 2>&1 | grep "setup code"
```

Then the dashboard asks for your first project and its environments.

If port 8080 is in use, remove the container that did not start, and choose another port:

```sh
docker rm --force louver
docker run --detach --name louver --publish 127.0.0.1:9000:8080 --volume louver:/data \
  --env APP_URL=http://localhost:9000 louver:local
```

## Connect an assistant

For Claude Code, run these two commands. The second one opens Louver in your browser. There you allow the access and choose what Claude can do. For the next example, pick "Read and change".

```sh
claude mcp add --transport http louver http://localhost:8080/louver/mcp
claude mcp login louver
```

Then ask Claude: "Create a flag new-checkout and turn it on for 10 percent of the users."

The page "Assistants" of the dashboard shows these commands with the address of your server, and how to connect other assistants.

### What an assistant can do

An assistant uses these tools with the [rights of its user](#users-and-roles):

| Tool                 | What it does                              | Role     |
| -------------------- | ----------------------------------------- | -------- |
| `list_projects`      | Lists projects and their environments     | `viewer` |
| `list_flags`         | Finds flags by key, name, or tag          | `viewer` |
| `get_flag`           | Shows a flag in each environment          | `viewer` |
| `flag_history`       | Shows who configured a flag, and when     | `viewer` |
| `explain_flag`       | Shows what a user gets, and why           | `viewer` |
| `list_segments`      | Lists the segments of a project           | `viewer` |
| `get_segment`        | Shows who is in a segment                 | `viewer` |
| `segment_history`    | Shows who changed a segment, and when     | `viewer` |
| `audit_log`          | Lists who changed what in a project       | `viewer` |
| `list_members`       | Lists who can see a project, with roles   | `viewer` |
| `create_flag`        | Creates a flag, which is off everywhere   | `editor` |
| `update_flag`        | Changes the name, tags, or variants       | `editor` |
| `delete_flag`        | Deletes a flag in all environments        | `editor` |
| `turn_flag`          | Turns a flag on or off in one environment | `editor` |
| `save_flag_config`   | Saves targets, rules, and percentages     | `editor` |
| `create_segment`     | Creates a segment, which is empty         | `editor` |
| `update_segment`     | Changes the name or the description       | `editor` |
| `save_segment`       | Saves who is in a segment                 | `editor` |
| `delete_segment`     | Deletes a segment that no flag uses       | `editor` |
| `create_environment` | Creates an environment                    | `admin`  |
| `create_project`     | Creates a project with its environments   | owner    |

In an environment that only admins can change, `turn_flag`, `save_flag_config`, and `save_segment` need the role `admin`. In a project with such an environment, an `editor` also cannot delete flags and segments. For a flag, an `editor` cannot change the variants, the default variants, or whether browsers can read it.

If someone else saved a change after the assistant read it, `update_flag`, `save_flag_config`, and `save_segment` save nothing. The assistant then reads it again.

`audit_log` can select changes by flag, by user, by environment, and by what changed. It finds the changes of one flag only while the flag exists.

An assistant cannot change roles, and it cannot create or see SDK keys.

If your assistant uses an MCP version before `2026-07-28`, it must connect again after a restart of the server.

## Read the flags in your app

1. Create an SDK key for the environment of your app. In the dashboard, open "Settings" and then "SDK keys".
2. Pass the key and the address of the server to an SDK:

   | Your app | Kind of key | SDK |
   | --- | --- | --- |
   | A service with Effect | `server` | [`Flags.layer` with `url`](../packages/effect/README.md#read-the-flags-of-a-server) |
   | Another service | `server` | [`createLouver` with `url`](../packages/js/README.md#read-the-flags-of-a-server) |
   | React | `client` | [`@louver/react`](../packages/react/README.md) |
   | Other code in a browser | `client` | [`createClient`](../packages/js/README.md#read-flags-in-a-browser) |

## Put it on the internet

You need a server with Docker and Vite+, and a domain that points to it. The ports 80 and 443 must be open and free.

```sh
vp install
vp run docker
DOMAIN=flags.example.com docker compose --file infra/docker/compose.yaml up --detach
```

This starts Louver and [Caddy](https://caddyserver.com), which gets the certificate for your domain. Open `https://flags.example.com` and create your user. Find the setup code in the log:

```sh
docker compose --project-name louver logs louver | grep "setup code"
```

If you do not want to repeat `DOMAIN`, write it into the file `infra/docker/.env`. `MAIL_FROM`, `SMTP_URL`, `MAX_TOKEN_DAYS`, and `MAX_LOG_SIZE` work there too.

[Read the log](#read-the-log) says how to find an error, and how long the logs stay.

### Use your own proxy

If you already have a proxy with a certificate, start only Louver, and tell it the address that people use:

```sh
docker run --detach --name louver --restart unless-stopped \
  --log-driver local --log-opt max-size=100m --log-opt max-file=5 \
  --publish 127.0.0.1:8080:8080 --volume louver:/data \
  --env APP_URL=https://flags.example.com --env CLIENT_IP_HEADER=x-real-ip louver:local
```

For nginx on the same computer, this is enough:

```nginx
server {
  listen 443 ssl;
  http2 on;
  server_name flags.example.com;
  ssl_certificate /etc/letsencrypt/live/flags.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/flags.example.com/privkey.pem;

  location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header X-Real-IP $remote_addr;
  }
}
```

For an nginx before version 1.25.1, remove `http2 on;` and write `listen 443 ssl http2;`. Other proxies need HTTP/2 too: over HTTP/1.1, a browser opens only six connections to one address, and each visible page of the dashboard or of an app that reads flags keeps one open.

By default, nginx logs every request with the IP address and with what a person searched for. To change that, set [`access_log`](https://nginx.org/en/docs/http/ngx_http_log_module.html) and [`error_log`](https://nginx.org/en/docs/ngx_core_module.html#error_log).

## Settings

The compose file sets the first two for you.

| Setting | Default | Meaning |
| --- | --- | --- |
| `APP_URL` | `http://localhost:8080` | The address of the server in the browser, without a path. Sign-in works only there |
| `CLIENT_IP_HEADER` | None | The header in which your proxy sends the address of the client, and nothing else. Without it, all users share one limit for sign-ins, and one for "Forgot password" |
| `MAIL_FROM` | None | The address that Louver [sends mails](#send-mails) from. Without it, Louver sends none |
| `SMTP_URL` | None | The mail server, with the name and the password for it |
| `MAX_TOKEN_DAYS` | None | The number of days after which every access token expires, from 1 to 9999. It also applies to existing tokens, but not to OAuth |
| `AUTH_SECRET` | Created on the first start | Signs the sessions. It has at least 32 characters. A new secret signs out all users, and their [authenticator apps](#two-factor-authentication) stop working |

If a setting is not valid, Louver does not start, and its log names the setting.

## Send mails

With a mail server, Louver sends these mails:

- The link to a user whom you invite, and the link for a new password. Without mails, you pass on these links yourself.
- A link to a user who picks "Forgot password" on the sign-in page.
- The news that the password of a user changed.

Set these two:

```sh
MAIL_FROM=louver@example.com
SMTP_URL='smtps://name:password@smtp.example.com:465'
```

With `docker compose`, write them into the file `infra/docker/.env`. With `docker run`, add an `--env` for each.

| Address | Encryption | Port if you leave it out |
| --- | --- | --- |
| `smtps://…` | From the start | 465 |
| `smtp://…` | STARTTLS. Without it, Louver sends nothing | 587 |
| `smtp://…?tls=off` | None. Only for a server in your own network | 587 |

- In the name and the password, replace special characters as in a web address: `@` with `%40`, `/` with `%2F`, and `%` with `%25`.
- The certificate of the mail server must come from a public authority and be valid for the host in the address.
- If your server needs no name and password, leave both out: `smtp://mail.example.com`.

If a mail cannot leave, the log says why, and Louver tries again until the link in it expires, or for three days. After you correct a setting and restart Louver, it tries again at once. If the mail server refuses a mail for good, Louver tries it again only after you change `MAIL_FROM` or `SMTP_URL`. If the reason was the name or the logo in the mail, correct it and create a new link for the user. You can still pass on a link yourself.

To check the settings, open the page "Mails" of the dashboard as an owner and send yourself a test mail. If that does not work, the page shows what the mail server answered. On the same page, you give the mails another name and a logo, and a second logo for dark screens if the first one is hard to see there. Without it, every screen shows the first one. A logo is a part of each mail, so mail programs show it without loading anything from your server.

## Read the log

Louver writes a line of JSON for each request, except for health checks that succeed. A page of the dashboard has more than one line, because Louver also logs what it loads for the page. This command shows the log:

| You run Louver with | Command |
| --- | --- |
| `docker compose` | `docker compose --project-name louver logs louver` |
| `docker run` | `docker logs louver 2>&1` |
| Cloudflare | `vp exec alchemy logs --stage production`, in the folder `infra` |

### Find an error

Each answer of Louver has an ID in the header `x-request-id`. All lines about that request have the same ID. After an unexpected error on the server, the dashboard shows this ID, and a person can copy it and send it to you. Then go on with step 3. If a proxy in front of Louver answers with an error and sends an `x-request-id` of its own, the dashboard may show that ID. Then search the log of the proxy. In all other cases, for example after a refused save, find the ID yourself:

1. Open the developer tools of your browser, pick "Network", and repeat what failed.
2. Pick the request that failed, and copy `x-request-id` from its response headers. A save goes to `/louver/rpc`, and it has the status 200 even if Louver refused it.
3. Search the log for the ID:

   ```sh
   docker compose --project-name louver logs louver | grep 01a2d1c9-3cb4-770d-b81c-2524713784b0
   ```

   With `docker run`, it is `docker logs louver 2>&1 | grep …`. Without `2>&1`, you see all warnings and errors.

Here, Ada wanted to save a flag that somebody else changed in the meantime. Some fields are left out:

```json
{
  "level": "warn",
  "path": "/louver/rpc",
  "requestId": "01a2d1c9-3cb4-770d-b81c-2524713784b0",
  "user": { "id": "01a2d1c9-2f10-7c5e-9d0a-6f1b2c3d4e5f", "name": "Ada" },
  "rpcs": [
    {
      "name": "flags.saveConfig",
      "outcome": "failure",
      "failure": "RevisionConflict",
      "projectId": "01a2d1c9-3ca1-7b62-8d7e-0c1f2a3b4c5d",
      "environmentId": "01a2d1c9-3cb0-7e11-a2b3-c4d5e6f70819",
      "flagId": "01a2d1c9-3ca9-74d8-b1c2-d3e4f5061728"
    }
  ],
  "status": 200
}
```

Without an ID, show all warnings and errors:

```sh
docker compose --project-name louver logs louver | grep -E '"level":"(warn|error|fatal)"'
```

A page that does not exist is no warning, and neither is a request of the dashboard without a valid session. To find them, search for `"status":404` or `"failure":"Unauthorized"`.

| Field | Meaning |
| --- | --- |
| `level` | `warn` if Louver refused something, `error` if Louver itself failed, and `fatal` if it cannot start |
| `path` | `/louver/rpc` is the dashboard, `/louver/auth/…` a sign-in or an account, `/louver/mcp` an assistant, and `/louver/sdk/…` an app. `/*` is a page of the dashboard |
| `user` | Who did it in the dashboard, or whose assistant did it |
| `rpcs`, `tools` | What the dashboard or the assistant wanted to do, if it worked, and the IDs of the project, environment, and flag |
| `failure` | Why Louver refused it |
| `error` | What broke in Louver |
| `message`, `requestLogs` | More about it in words, and often what you can do |

If Louver does not answer at all, look into the log of Caddy: `docker compose --project-name louver logs caddy`. Caddy logs a request only if it fails, for example because Louver does not run. The line has the time, the status, the reason, and the method if Louver uses it, but nothing about the visitor: no IP address, no headers and no address of a page. A line without a reason means that Louver itself answered with an error, so look into the log of Louver. If a connection breaks in the middle of an answer, the line has no method and no status.

### What is never in the log

- The emails and the IP addresses of people
- The keys and the attributes of the users of your apps
- Passwords, links, access tokens, and SDK keys
- What somebody typed, for example into a search

The names of the people who use the dashboard are in the log. Until the first user exists, Louver also writes the setup code. Its line stays until Docker deletes it, but after the first user exists, the code does nothing.

This is for the logs of Louver, and of the Caddy in the compose file. [Your own proxy](#use-your-own-proxy) and Cloudflare keep logs of their own.

### How long logs stay

Docker keeps the last five log files of Louver and of Caddy, with up to 100 MB each. The age of a line does not matter: the more requests Louver gets, the sooner Docker deletes the old lines. The container from [Start it on your computer](#start-it-on-your-computer) has no limit.

To keep more or less:

1. An update and a new size start a new container, and that deletes the log. If you still need it, save it first:

   ```sh
   docker compose --project-name louver logs louver > louver.log
   ```

   With `docker run`, it is `docker logs louver > louver.log 2>&1`.

2. Set `MAX_LOG_SIZE` to the size of one file, always with a unit: `20m` or `1g`. With `docker run`, change `--log-opt`.
3. Start Louver again as in [Update and back up](#update-and-back-up).

[Run it on Cloudflare](#run-it-on-cloudflare) says how long Cloudflare keeps the log.

## What Louver stores

All of this is in the database of Louver:

- **The people who use the dashboard**: their names and emails, and what they need to sign in. Louver stores only a hash of a password. To slow down somebody who tries many passwords, it also counts the attempts of an IP address, and deletes old counts once a day.
- **Your flags**: projects, environments, flags and segments, with all older versions. A flag and a segment can have keys of the users of your apps, if somebody puts them there. An owner can [delete such a key everywhere](#delete-the-key-of-a-user).
- **Access**: hashes of the SDK keys and access tokens, and the connected assistants.
- **Mails**: the name and the logos that your mails show. Until a mail is delivered, also for which user it is and in which language, but not its text.
- **The audit log**: who signed in, and who changed what. It keeps the name of a person whom you remove. An owner can take the name out, either when they remove the person or later in the audit log of the installation. The entries stay, with the ID of the person but without the name. Nobody can undo this, but a backup from before still has the name. Louver deletes sign-ins after 90 days and keeps all other entries forever. An owner [can change both times](#how-long-the-audit-log-keeps-entries).
- **The attributes that your apps describe in their code**, such as `plan` with the texts `free` and `pro`, and the day when an app last sent them. Write no data of a user into such a description. Louver deletes what no app sent for about 30 days.
- **The attributes that somebody entered in the settings of a project.** They stay until somebody deletes them there. So enter no data of a user, such as an email.

Louver does not store who uses your apps. It gets the key and the attributes of a user to find the values of the flags, and keeps them only as long as the app is connected.

### How long the audit log keeps entries

Each entry of the audit log says who did something, what it was, and when. There are two times:

- **Sign-ins** stay for 90 days.
- **All other entries** stay forever, for example changes of flags, members, users and access tokens.

To change a time, an owner opens the audit log, picks "Everything", and presses "How long entries stay". The times count for the whole installation, so also for the audit logs of all projects. Before you save, the dialog shows how many entries are older right now. The audit log says who changed the times.

Once a day, Louver deletes the entries that are older. If you save a longer time before that, the entries stay that are young enough for it. What is deleted can still be in [the log of the server, your backups and the file of the database](#the-data-of-the-people-who-use-the-dashboard).

The history of a flag or a segment does not need the audit log. It keeps all versions, also if the entries are gone, and shows the name of the person who saved them as long as that person has an account. After you remove somebody, only the audit log in the database still has their name.

### Delete the key of a user

If a user of your app wants their data deleted, an owner opens the page "Delete a key" and searches for the ID or the email of this user. The page shows each flag and segment that loses it, in all projects. If rules about attributes such as `email` have it too, you pick which of these rules lose it. "Delete everywhere" takes it out of the versions in use, so your apps follow, and out of all older versions. The history still shows who changed something and when.

Some of it stays:

- **What you did not pick**: rules about other attributes, and keys with another kind or spelling, such as `Ada@example.com`. The page shows them after the deletion.
- **Attributes that somebody entered by hand.** If one of their values is the key, delete the attribute in the settings of the project.
- **Names, descriptions, tags and variants.** Louver does not change them. The page shows the flags and segments, and you change them by hand. Their older versions keep it.
- **Parts of a longer value.** If a rule has `user:4711`, a search for `4711` does not find it. Search for the whole value.
- **The file of the database.** No query finds the key any more, but the file can still have it in space that is free now. SQLite writes over it at some time. To clear it at once with Docker, run `VACUUM;` in [the database](#if-no-owner-can-sign-in).
- **Your backups.** On Cloudflare, you can also take the database back to any time of the past 30 days, so Cloudflare keeps the key that long.

### The data of the people who use the dashboard

This is everything that Louver stores about a person who has an account. The table names help you if you have to look something up in [the database](#if-no-owner-can-sign-in).

| What | Table | How long | After you remove the person |
| --- | --- | --- | --- |
| Name, email, if they are an owner, since when | `louver_users` | Until you remove them | Gone |
| Hash of the password | `louver_accounts` | Until you remove them | Gone |
| Sessions: start and end. No IP address and no browser | `louver_sessions` | Until they sign out, or 7 days after the sign-in or after the last renewal. Louver renews a session when the person opens the dashboard, at most once a day. A new password ends all other sessions | Gone |
| Secret of the authenticator app and the backup codes, encrypted, the number of wrong codes, and until when they lock it | `louver_two_factors` | From the start of the setup, also if they never finish it, until they or an owner turn it off | Gone |
| Links for a new password, sign-ins that wait for a code, browsers that need no code | `louver_verifications` | Between 10 minutes and 30 days | Gone |
| Access tokens: name, limits, last characters, and a hash | `louver_access_tokens` | Until they delete it or get a new password, or 30 days after its own end. `MAX_TOKEN_DAYS` can stop a token earlier, but it does not change when Louver deletes it | Gone |
| Connected assistants, hashes of their tokens, and for a renewal an encrypted copy | `louver_assistants`, `louver_oauth_…` | Until they disconnect it or get a new password, or 30 days after the assistant last renewed its access. An assistant that did not ask to renew its access stays for one hour | Gone |
| Mails that did not leave yet: the kind and the language, not the address | `louver_mails` | Until the mail is sent, for at most 3 days. If you turn mails off, a waiting mail can stay until you turn them on again | Gone |
| Roles in projects | `louver_members` | Until somebody takes the role away | Gone |
| Which flags they maintain | `louver_flags` | Until the flag has another maintainer | The ID stays |
| Which versions of a flag or a segment they saved | `louver_flag_revisions`, `louver_segment_revisions` | Until somebody deletes the flag, the segment or the environment | The ID stays |
| What they did, each sign-in with its time and method, and what others did to their account | `louver_audit_log` | Sign-ins for 90 days, all else forever, if no owner [changes these times](#how-long-the-audit-log-keeps-entries) | The same. The ID stays as long as the entry, and the name too, until an owner takes it out |

- **The ID** has no name and no email in it. It shows when somebody created the account, or it is `first-owner` for the first user. It also shows that the same person did several things. As long as the name is in the audit log, it says who that was. After you remove a person, their name goes with the last entry that has it.
- **Once a day**, Louver deletes what expired, such as links and codes for signing in, and the entries of the audit log that are too old. An expired link or code stops working at once, but a row can stay up to a day longer. If Louver does not run, it does this after the next start. After an assistant is disconnected, the consent of the person can stay for about a day. After you remove them, a code for an assistant can stay that long. Both have the ID and no name.
- **IP addresses** are only in `louver_rate_limits`. Louver counts the requests there that have to do with signing in, for example a sign-in, a new password or the connection of an assistant, each with the address and the path. Louver deletes a count once a day, if the last request is more than an hour old. Nothing there says who it was.
- **What somebody typed** stays where it is, for example "Laptop of Ada" as the name of an SDK key. Louver cannot know who is meant.

In the browser, Louver uses cookies, and only for what the page needs. Scripts cannot read them:

| Cookie | What | How long |
| --- | --- | --- |
| `louver.session_token` | Who is signed in | Until they sign out, or as long as the session |
| `louver.two_factor` | A sign-in that waits for the code | 10 minutes |
| `louver.trust_device` | This browser needs no code | 30 days after the last sign-in, also after they sign out |
| `louver.language`, `louver.time-zone`, `louver.theme` | How the page looks | 1 year |

Over HTTPS, the names of the first three start with `__Secure-`. If the address of Louver has a port, the names have it too, such as `louver-8080.language`.

Until the tab closes, the browser also keeps where the person scrolled and how high a list was, in its session storage. There are no names and no texts in it.

Some data of a removed person can still be in other places:

- **The log** has names. [How long logs stay](#how-long-logs-stay) depends on how you run Louver.
- **Your backups** have everything. On [Cloudflare](#run-it-on-cloudflare), you can also take the database back to any time of the past 30 days, so Cloudflare keeps the data that long.
- **The file of the database** can have it in space that is free now. SQLite writes over it at some time. To clear it at once with Docker, run `VACUUM;` in [the database](#if-no-owner-can-sign-in).

### Download the data of a person

Everybody who uses the dashboard can download what Louver stores about them: open the profile and press "Download my data". An owner can do this for every other user: open "Users", and pick "Download data" in the menu of the person. The audit log then says who asked for whose data. Do this before you remove a user, because it does not work after that.

The file is JSON. It has the name and the email, the roles, the flags that the person maintains, the sessions, the names and limits of the access tokens, the connected assistants, the number of wrong codes for two-factor authentication and until when they lock it, the mails that did not leave yet, and the entries that the audit log still has by this person or about them. Other people have no names and no IDs in it.

Some things are not in the file:

- **Passwords, codes and the tokens themselves**, because they let somebody sign in.
- **What people typed**, for example the name of this person in the description of a flag.
- **The counts for an IP address**, because they do not say who it was.
- **Entries of the audit log that Louver has deleted**, because they were [too old](#how-long-the-audit-log-keeps-entries).
- **The logs and your backups.**

## Update and back up

To update Louver, get the new version of this repository, and run `vp install` and `vp run docker` again. Then:

- With `docker compose`, run the same command again.
- With `docker run`, run `docker rm --force louver` first, and then the same command again.

All data is in a volume, so an update keeps it. The volume has the name `louver`, or `louver_louver` with `docker compose`. To back it up, stop the container and copy the volume. Never run two containers with the same volume.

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

Cloudflare keeps this log for [at most seven days](https://developers.cloudflare.com/workers/observability/logs/workers-logs/#limits). The deployment turns off the log entry that Cloudflare itself writes for each request, because it can contain the IP address of the visitor. For a domain in your account, Cloudflare also keeps its own [security statistics](https://developers.cloudflare.com/waf/analytics/security-analytics/) with IP addresses, and Louver cannot turn them off.

You can also set `MAX_TOKEN_DAYS` and `MAIL_FROM`. Set them and `DOMAIN` on every deploy, because a deploy without them removes them.

With `MAIL_FROM`, Louver sends mails with the [Email Service](https://developers.cloudflare.com/email-service/) of Cloudflare, so it needs no `SMTP_URL`. The service is a beta. Its domain must be set up for sending in your account, and to reach any recipient, you need the paid plan for Workers.

If your assistant uses an MCP version before `2026-07-28`, it loses its connection on Cloudflare after a short time without calls. Then connect it again.

## Users and roles

The first user is an owner. An owner can do everything in all projects. They invite other users on the page "Users" of the dashboard. Everybody else has a role in each project, which its admins give them on the page "Settings".

| Role     | Can                                                           |
| -------- | ------------------------------------------------------------- |
| `viewer` | See flags, segments, settings, and the audit log              |
| `editor` | Also change flags and segments                                |
| `admin`  | Also change the settings: environments, SDK keys, and members |

An assistant or an access token never has more rights than its user. The user can limit it further, and change the limits at any time on the page "Assistants":

- It can only read, or also change.
- It can use all projects of the user, or only some of them.

Nobody can connect an assistant without an account, and each connection needs the consent of its user in the browser. When a user gets a new password, all their access tokens stop working, and their assistants are disconnected. The [list of tools](#what-an-assistant-can-do) shows what an assistant can do.

### A new password

A user who forgot the password picks "Forgot password" on the sign-in page, and gets a link by [mail](#send-mails). The link works once, for one hour. A user gets at most one such mail in five minutes. Two-factor authentication stays on. Without mails, an owner opens the page "Users", picks "Link for a new password" for that user, and passes on the link.

Whoever reads the mails of a user can set a new password for them. Louver does not check whether an address belongs to the user, so look at it closely when you invite somebody.

### Two-factor authentication

Each user can turn on two-factor authentication on the page "Profile". A sign-in then needs the password and a code from an authenticator app. This includes the sign-in that connects an assistant. Access tokens and connected assistants do not ask for a code.

Each code works for one sign-in. A user who lost the phone signs in with a backup code. If the backup codes are lost too, an owner opens the page "Users" and picks "Turn off two-factor authentication" for that user.

### If no owner can sign in

- **The password is lost:** set up a [mail server](#send-mails), restart Louver, and pick "Forgot password" on the sign-in page.
- **The email of the owner is wrong too:** correct it in the database first. Write it in lower case. The first statement shows the wrong one.

  ```sql
  SELECT email FROM louver_users WHERE owner;
  UPDATE louver_users SET email = 'new@example.com' WHERE email = 'owner@example.com';
  ```

- **The phone and the backup codes are lost, or you changed `AUTH_SECRET`:** turn off two-factor authentication in the database.

  ```sql
  DELETE FROM louver_two_factors
    WHERE user_id = (SELECT id FROM louver_users WHERE email = 'owner@example.com');
  UPDATE louver_users SET two_factor_enabled = false WHERE email = 'owner@example.com';
  ```

With Docker, stop the container, change the database in its volume, and start the container again. Put your statements between the two `SQL`:

```sh
docker stop louver
docker run --rm --interactive --volume louver:/data debian:13-slim bash -c \
  'apt-get -qq update && apt-get -qq install sqlite3 >/dev/null 2>&1 && sqlite3 /data/louver/[0-9a-f]*.sqlite' <<'SQL'
UPDATE louver_users SET email = 'new@example.com' WHERE email = 'owner@example.com';
SQL
docker start louver
```

With `docker compose`, the container is `louver-louver-1` and the volume is `louver_louver`.

On Cloudflare, open "Durable Objects" in the dashboard of Cloudflare, pick the namespace of Louver, and open "Data Studio". Enter the name `louver`, and run the SQL statements there. Your account needs the role Editor for the Worker.
