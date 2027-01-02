import { once } from "node:events";
import { createServer } from "node:http";
import type { RequestListener, Server } from "node:http";
import { Socket } from "node:net";
import type { AddressInfo } from "node:net";

import { vi } from "vite-plus/test";

const isPort = (
  address: ReturnType<Server["address"]>
): address is AddressInfo => typeof address === "object" && address !== null;

const host = "127.0.0.1";

const ports = new Set<number | undefined>();

const connections = new Set<{
  readonly client: Socket;
  readonly server: Socket;
}>();

const recordWork = () => ({
  connect: vi.spyOn(Socket.prototype, "connect"),
  hash: vi.spyOn(crypto.subtle, "digest"),
});

const openSockets = () =>
  recordWork()
    .connect.mock.contexts.filter((context) => context instanceof Socket)
    .filter(({ destroyed }) => !destroyed);

/** Starts a server on a free port. */
export const listen = async (answer: RequestListener) => {
  recordWork();

  const server = createServer(answer);

  server.on("connection", (socket) => {
    const client = openSockets().find(
      ({ localPort }) => localPort === socket.remotePort
    );

    if (client) {
      connections.add({ client, server: socket });
    }
  });

  await once(server.listen(0, host), "listening");

  const address = server.address();

  if (!isPort(address)) {
    throw new Error("the server listens on no port");
  }

  const { port } = address;

  ports.add(port);

  return {
    stop: async () => {
      ports.delete(port);

      server.closeAllConnections();

      server.close();

      await once(server, "close");
    },
    url: `http://${host}:${port}`,
  };
};

/** Tells if a server of `listen` or its client in this process waits for something that the other one sent, or if a connection still opens or a hash is not ready. An open connection to another server does not count. */
export const isBusy = () => {
  const { hash } = recordWork();
  const accepted = new Set<Socket>();

  for (const connection of connections) {
    const { client, server } = connection;

    accepted.add(client);

    if (client.destroyed && server.destroyed) {
      connections.delete(connection);
    }
  }

  return (
    [...connections].some(
      ({ client, server }) =>
        client.destroyed !== server.destroyed ||
        client.bytesRead !== server.bytesWritten ||
        client.bytesWritten !== server.bytesRead
    ) ||
    openSockets().some(
      (socket) =>
        !accepted.has(socket) &&
        (socket.connecting || ports.has(socket.remotePort))
    ) ||
    hash.mock.settledResults.some(({ type }) => type === "incomplete")
  );
};
