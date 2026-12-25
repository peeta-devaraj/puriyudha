// Connects the handler to Node's web server, on this computer only.
import { createServer } from "node:http";
import type { Server } from "node:http";

const MAX_BYTES = 16_000; // the handler has its own, lower limit. This one stops the reading

export type Running = { server: Server; origin: string; close: () => Promise<void> };

export async function listen(makeHandler: (origin: string) => (request: Request) => Promise<Response>, port: number): Promise<Running> {
  let handler: ((request: Request) => Promise<Response>) | null = null;
  const server = createServer(async (incoming, outgoing) => {
    try {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of incoming) {
        size += chunk.length;
        if (size > MAX_BYTES) {
          outgoing.writeHead(413, { connection: "close" }).end();
          return;
        }
        chunks.push(chunk);
      }
      const headers = new Headers();
      for (const name of ["origin", "content-type"]) {
        const value = incoming.headers[name];
        if (typeof value === "string") headers.set(name, value);
      }
      const hasBody = incoming.method !== "GET" && incoming.method !== "HEAD";
      // The Host header is used as sent, so a page on another name cannot reach in.
      const request = new Request(new URL(incoming.url ?? "/", `http://${incoming.headers.host}`), {
        method: incoming.method,
        headers,
        body: hasBody ? Buffer.concat(chunks) : undefined,
      });
      const response = await handler!(request);
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(await response.text());
    } catch {
      if (!outgoing.headersSent) outgoing.writeHead(400);
      outgoing.end(); // never the error itself: it could quote a line
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  const address = server.address() as { port: number };
  const origin = `http://127.0.0.1:${address.port}`;
  handler = makeHandler(origin);
  return {
    server,
    origin,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
