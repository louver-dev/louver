# The protocol for SDKs

This is how an app gets its flags from a Louver server, or from another app that serves its flags with `@louver/js` or `@louver/effect`. Read it if you write an SDK for another language. If you use [`@louver/js`](../../packages/js/README.md), [`@louver/react`](../../packages/react/README.md) or [`@louver/effect`](../../packages/effect/README.md), you do not need it.

## Addresses

An app can have a path before `/louver`, so let the developer pass a whole address, such as `https://example.com/api`, and add the rest to it.

| Request | For | Answer |
| --- | --- | --- |
| `GET /louver/sdk/v1/rulesets` | Your server | The rules of all flags. The SDK finds the value for each user itself |
| `POST /louver/sdk/v1/flags` | Browsers and mobile apps | The values for one user, only of flags that browsers can read |
| `POST /louver/sdk/v1/rulesets` | Your server | The same rules as with `GET`. The body tells Louver [which attributes the users have](#describe-the-users) |

An SDK for `/rulesets` also needs the steps from the rules to a value. This document does not describe them. Until it does, follow [the code that `@louver/js` and `@louver/effect` use](../../packages/core/src/evaluate), so that every app gives a user the same value.

`v1` is the version of this protocol. It has nothing to do with the version of a package, or with the `version` in the events.

> [!WARNING]
> Until the first stable release of Louver, the address stays `v1`, also if the format changes.

## Keys

Each SDK key belongs to one environment.

- A key of the kind `server` starts with `louver_server_`. It is secret, because the rules can have the keys of users in them. Send it in the header `Authorization: Bearer <key>`, and warn the developer if the address has no `https`, unless it is the own computer.
- A key of the kind `client` starts with `louver_client_`. It is public, and works only for `/flags`.

For `/rulesets`, send the key in the header. For `/flags`, send a key of any kind in the body.

```sh
curl --no-buffer https://louver.example.com/louver/sdk/v1/rulesets \
  --header "Authorization: Bearer $LOUVER_KEY"
```

```sh
curl --no-buffer https://louver.example.com/louver/sdk/v1/flags \
  --header "Content-Type: text/plain" \
  --data '{"sdkKey":"louver_client_…","context":{"user":{"key":"4711","plan":"pro"}}}'
```

The body is JSON, but its type is `text/plain`. So a browser does not have to ask first if it may send the request to another origin. [`flags-request.gen.json`](flags-request.gen.json) describes the body. A Louver server accepts up to 1 MiB, and an app that serves its flags 64 KiB.

## Events

Both answers have the status 200 and are [server-sent events](https://html.spec.whatwg.org/multipage/server-sent-events.html) in UTF-8. They stay open. The data of each event is JSON, here for `/rulesets`:

```
data: {"version":7,"flags":{"new-checkout":{…},"theme":{…}},"segments":{}}

: keepalive

data: {"version":8,"flags":{"theme":{…}},"segments":{},"removed":{"flags":["new-checkout"],"segments":[]}}
```

| Address     | Schema of the data                   |
| ----------- | ------------------------------------ |
| `/rulesets` | [`rules.gen.json`](rules.gen.json)   |
| `/flags`    | [`values.gen.json`](values.gen.json) |

- **With `removed`**, the event has only what changed. Delete what `removed` lists, and replace each flag and segment that the event has. For `/rulesets`, `removed` has one list for `flags` and one for `segments`. For `/flags`, it is one list of flags.
- **Without `removed`**, the event has everything. Forget what you had. The first event is always like this, and a later one can be too.
- **With `problem`**, the event has a text for the developer, in English. It has the `version` of the event before, and changes no flag and no segment. Only `/rulesets` sends it, and never as the first event.
- **Ignore properties that you do not know.** A newer server can send them.
- **Do not guess.** If a part of the rules has a `type` or an `operator` that you do not know, or a `type` where the schema has none, refuse the whole event, keep the last values, and connect again. Otherwise a user could get the wrong value. The next events would also be wrong, because they have only what changed after the event that you refused. A new connection starts with everything.

The schemas cannot say everything. Louver also makes sure of this before it saves rules:

- The weights of a rollout add up to 100,000, and each variant is in it only once.
- Each variant and each segment in a rule exists. An event with `removed` can name a segment that you already have, so check this after you put the two together.
- The IDs of the variants and of the rules of a flag are unique. The same key of the same kind is in only one target of a flag.
- A value has at most 32 levels of objects and arrays. No text has NUL characters or broken Unicode.

## Errors

The status says what to do. Some answers also have JSON with a `message` for a person.

| Status | Reason | What the SDK does |
| --- | --- | --- |
| 400 | The body for `/flags` is wrong, for example a kind without `key` | Stops, until the app passes another user |
| 401 | Louver does not know the key, or somebody deleted it | Stops |
| 403 | `/rulesets` needs a key of the kind `server` | Stops |
| 404 | Nothing answers here. The address is wrong, or the server has another version of the protocol | Tries again later |
| 413 | The body for `/flags` is too long | Stops, until the app passes another user |
| 415 | The type of the body is not `text/plain` | This is a mistake in the SDK |
| 408, 503 | An app that serves its flags did not get the whole body, or has no flags now | Tries again later |
| All others, and no answer | For example, the server restarts | Tries again later |

If somebody deletes the key, the answer ends. The next request gets the status 401.

An SDK never throws an error when the app reads a flag. It keeps the last values, or uses the default values if it never had others. If the app passes another user, and no values for this user arrive in 5 seconds, it uses the default values, and not the ones of the user before. It also uses the default value if a value has another type than the app expects. If the same error comes back at each attempt, it tells the developer only once, until the next event arrives.

## Describe the users

An SDK for servers can let the developer describe the attributes that the users have. It then asks for the rules with `POST` instead of `GET`, and sends the description as the body. Everything else stays the same. The flags work without a description, so an SDK does not need this.

```sh
curl --no-buffer https://louver.example.com/louver/sdk/v1/rulesets \
  --header "Authorization: Bearer $LOUVER_KEY" \
  --header "Content-Type: application/json" \
  --data '{"user":{"plan":["free","pro"],"seats":"number"},"team":{"isPaying":"boolean"}}'
```

The body has the attributes of each kind. An attribute is a `boolean`, a `number`, a `text`, or a list of all texts that it can have, at least one. [`contexts.gen.json`](contexts.gen.json) describes the body. It cannot say everything: the name of a kind has up to 128 letters, digits, dots, underscores and hyphens, and starts with a letter or a digit. Each other name and each text has up to 256 UTF-16 code units, so most emojis count as two, and no NUL characters or broken Unicode. It has names from the code of the app. Never send names, emails or keys of users.

Louver adds the descriptions of all apps of a project together, up to 2,000 attributes and texts. It stores a description when the app connects, and again once a day while the app stays connected. If no app sends an attribute or a text for about 30 days, Louver deletes it there. An app that serves its flags does not use the description.

**A wrong description never costs the app its flags.** The answer starts in any case. If Louver cannot read or store the description, an event after the first one has a `problem`. Tell the developer about the same `problem` only once. If the body has more than 1 MiB, do not send it: use `GET`, and tell the developer.

Something on the way can refuse the `POST`, for example a proxy that allows only `GET`, or an older Louver. If the status of the answer is 400 or above and below 500, ask again with `GET` at once. If that works, tell the developer once that Louver did not get the description, with the status of the `POST`. If it fails too, do what the table above says for the status of the `GET`, and wait longer after each failed attempt as always. When the flags arrived and the connection is lost later, start with `POST` again, because the refusal can be a short fault.

A redirect with the status 301, 302 or 303 turns the `POST` into a `GET` in most HTTP libraries. The flags arrive, but the description is lost, so use the address after the redirect. 307 and 308 keep it. Most libraries also leave out the key when a redirect leads to another origin, and then Louver answers with 401.

## Waiting times

| What | Time |
| --- | --- |
| The server sends a comment when nothing changes | Every 15 seconds at the latest |
| The SDK ends a silent connection and opens a new one | After 45 seconds |
| The SDK waits before it connects again | 0.5 seconds, then twice as long after each failed attempt, up to 30 seconds |
| Random part of this time | Make it shorter by up to half, or otherwise a little different each time, so that not all apps come back at the same moment |
| The app waits for the first flags | At most 5 seconds, then it gets the default values |

After an event that the SDK can read, it starts with 0.5 seconds again.

## Change the schemas

The JSON Schema files come from the schemas that the server uses. Do not change them by hand. After a change in the code, run `vpx packages/api/protocol.run.ts --write` and commit the files. The checks fail if they are out of date.
