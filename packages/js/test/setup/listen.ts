import { once } from "node:events";
import { createServer } from "node:http";
import type { RequestListener, Server } from "node:http";
import type { AddressInfo } from "node:net";

const isPort = (
  address: ReturnType<Server["address"]>
): address is AddressInfo => typeof address === "object" && address !== null;

/** Starts a server on a free port. */
export const listen = async (answer: RequestListener) => {
  const server = createServer(answer);

  await once(server.listen(0, "127.0.0.1"), "listening");

  const address = server.address();

  if (!isPort(address)) {
    throw new Error("the server listens on no port");
  }

  return {
    stop: async () => {
      server.closeAllConnections();

      server.close();

      await once(server, "close");
    },
    url: `http://127.0.0.1:${address.port}`,
  };
};
