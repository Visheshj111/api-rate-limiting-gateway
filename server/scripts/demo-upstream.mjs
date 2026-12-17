import http from "node:http";

http.createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  if (req.url === "/health") return res.end(JSON.stringify({ ok: true }));
  if (req.url === "/slow") await new Promise(resolve => setTimeout(resolve, 10000));
  if (req.url === "/fail") { res.statusCode = 503; return res.end(JSON.stringify({ error: "Demo service is temporarily unavailable." })); }
  const parts = [];
  for await (const part of req) parts.push(part);
  res.statusCode = req.method === "POST" ? 201 : 200;
  res.end(JSON.stringify({ service: "demo-upstream", method: req.method, path: req.url, body: Buffer.concat(parts).toString("utf8") || null, at: new Date().toISOString() }));
}).listen(5000, "0.0.0.0");
