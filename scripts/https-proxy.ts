import { readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { createServer } from "node:https";

const key = readFileSync(".tools/certs/localhost-key.pem");
const cert = readFileSync(".tools/certs/localhost.pem");
const targetPort = Number(process.env.APP_PORT ?? "3000");
const listenPort = Number(process.env.HTTPS_PORT ?? "8443");

const server = createServer({ key, cert }, (req, res) => {
  const headers = { ...req.headers, host: `127.0.0.1:${targetPort}` };
  const proxy = httpRequest(
    {
      hostname: "127.0.0.1",
      port: targetPort,
      path: req.url,
      method: req.method,
      headers,
    },
    (upstream) => {
      res.writeHead(upstream.statusCode ?? 502, upstream.headers);
      upstream.pipe(res);
    },
  );
  proxy.on("error", () => {
    if (!res.headersSent) {
      res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
    }
    res.end("Bad gateway");
  });
  req.pipe(proxy);
});

server.listen(listenPort, "127.0.0.1", () => {
  process.stdout.write(
    `${JSON.stringify({ https: listenPort, target: targetPort })}\n`,
  );
});
