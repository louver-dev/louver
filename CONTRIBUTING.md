# Contribute to Louver

You need [Vite+](https://viteplus.dev) and Docker.

```sh
vp install
vp exec --filter @louver/e2e playwright install # the browsers for the tests
vp run demo
```

`vp run demo` starts the server and its dashboard at <http://localhost:8930> with example data. Sign in as `owner@example.com` with the password `correct horse battery`.

| Command | What it does |
| --- | --- |
| `vp run dev` | Starts the same at <http://localhost:8931> and shows your changes to the dashboard immediately |
| `vp run test:changed` | Runs the tests for the files that you changed |
| `vp run ready` | Runs all checks and tests, except those of the whole system |
| `vp run e2e` | Runs the tests of the whole system in Chromium, Firefox, and WebKit |
| `vp run fuzz` | Uses the dashboard at random for about 25 minutes and looks for errors |

Before you open a pull request, run `vp run ready`. The rules for code are in [`coding-standards`](coding-standards).
