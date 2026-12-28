# Contribute to Louver

You need [Vite+](https://viteplus.dev) and Docker.

```sh
vp install
vp run demo
```

`vp run demo` starts the server and its dashboard at <http://localhost:8930> with example data. Sign in as `owner@example.com` with the password `correct horse battery`.

| Command | What it does |
| --- | --- |
| `vp run dev` | Starts the same at <http://localhost:8931> and shows your changes to the dashboard immediately |
| `vp run test:changed` | Runs the tests for the files that you changed |
| `vp run ready` | Runs all checks and tests, except those in browsers |
| `vp run e2e` | Runs the tests in Chromium, Firefox, and WebKit |
| `vp run fuzz` | Uses the dashboard at random for about 25 minutes and looks for errors |

If the browsers for `vp run e2e` are missing, run `vp exec --filter @louver/e2e playwright install`.

Before you open a pull request, run `vp run ready`. The rules for code are in [`coding-standards`](coding-standards).
