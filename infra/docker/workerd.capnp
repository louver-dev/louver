using Workerd = import "/workerd/workerd.capnp";

const config :Workerd.Config = (
  services = [
    (name = "louver", worker = .louver),
    (name = "data", disk = (path = "/data", writable = true)),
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
