// Connects the handler to Node's web server, on this computer only.
import { createServer } from "node:http";
import type { Server } from "node:http";
import { CLIP_MAX_BYTES } from "../settings.ts";

// The handler has its own, lower limits. These stop the reading.
const maxBytes = (path = "") => (path === "/api/hear" ? CLIP_MAX_BYTES + 1_000 : 16_000);

export type Running = { server: Server; origin: string; close: () => Promise<void> };

type Handler = (request: Request, player: string) => Promise<Response>;

export async function listen(makeHandler: (origin: string) => Handler, port: number): Promise<Running> {
  let handler: Handler | null = null;
  const server = createServer(async (incoming, outgoing) => {
    try {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of incoming) {
        size += chunk.length;
        if (size > maxBytes(incoming.url)) {
          outgoing.writeHead(413, { connection: "close" }).end();
          return;
        }
        chunks.push(chunk);
      }
      const headers = new Headers();
      for (const name of ["origin", "content-type", "sec-fetch-site"]) {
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
      const response = await handler!(request, incoming.socket.remoteAddress ?? "unknown");
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(Buffer.from(await response.arrayBuffer())); // as bytes, or a recording would be ruined
    } catch {
      if (!outgoing.headersSent) outgoing.writeHead(400);
      outgoing.end(); // never the error itself: it could quote a line
    }
  });
  server.headersTimeout = 5_000;
  server.requestTimeout = 15_000; // for the whole question to arrive
  server.maxConnections = 50;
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
