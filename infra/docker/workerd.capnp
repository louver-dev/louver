using Workerd = import "/workerd/workerd.capnp";

const config :Workerd.Config = (
  services = [
    (name = "louver", worker = .louver),
    (name = "data", disk = (path = "/data", writable = true)),
    (name = "internet", network = .internet),
    (name = "mail", network = .mail),
  ],
  sockets = [(name = "http", address = "*:8080", http = (), service = "louver")],
);

const louver :Workerd.Worker = (
  modules = [(name = "index.js", esModule = embed "index.js")],
  compatibilityDate = "2026-11-17",
  bindings = [
    (name = "LOUVER", durableObjectNamespace = "Louver"),
    (name = "APP_ENV", fromEnvironment = "APP_ENV"),
    (name = "APP_URL", fromEnvironment = "APP_URL"),
    (name = "AUTH_SECRET", fromEnvironment = "AUTH_SECRET"),
    (name = "CLIENT_IP_HEADER", fromEnvironment = "CLIENT_IP_HEADER"),
    (name = "MAIL_FROM", fromEnvironment = "MAIL_FROM"),
    (name = "MAIL_NETWORK", service = "mail"),
    (name = "MAX_TOKEN_DAYS", fromEnvironment = "MAX_TOKEN_DAYS"),
    (name = "SMTP_URL", fromEnvironment = "SMTP_URL"),
  ],
  durableObjectNamespaces = [
    (
      className = "Louver",
      # The key is part of the path of the database. A new key starts with an empty database.
      uniqueKey = "louver",
      enableSql = true,
      # MCP sessions are in memory. Without this, they end after 10 seconds without a request.
      preventEviction = true,
    ),
  ],
  durableObjectStorage = (localDisk = "data"),
);

# An assistant that signs in names an address, and Louver fetches its description from there.
# "public" does not refuse all addresses of RFC 6890, so the list has the rest.
const internet :Workerd.Network = (
  allow = ["public"],
  deny = [
    "0.0.0.0/8",
    "192.0.0.0/24",
    "192.0.2.0/24",
    "192.88.99.0/24",
    "198.18.0.0/15",
    "198.51.100.0/24",
    "203.0.113.0/24",
    "::/3",
    "4000::/2",
    "8000::/1",
    "2001::/32",
    "2001:2::/48",
    "2001:db8::/32",
    "2002::/16",
    "3fff::/20",
  ],
  tlsOptions = (trustBrowserCas = true),
);

# Only the settings name the mail server, so it can have a private address.
const mail :Workerd.Network = (
  allow = ["public", "private"],
  tlsOptions = (trustBrowserCas = true),
);
