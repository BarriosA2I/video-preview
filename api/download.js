export default async function handler(req, res) {
  try {
    const u = req.query.u;
    const fn = req.query.fn || "commercial.mp4";

    if (!u) { res.status(400).send("Missing ?u="); return; }

    let url;
    try { url = new URL(u); } catch { res.status(400).send("Invalid URL"); return; }

    // Security: Only trusted hosts
    const ALLOWED = new Set(["files.catbox.moe", "litter.catbox.moe", "catbox.moe", "res.cloudinary.com"]);
    if (!ALLOWED.has(url.hostname)) { res.status(403).send("Host not allowed"); return; }

    // Fetch server-side (bypasses CORS)
    const upstream = await fetch(url.toString());
    if (!upstream.ok) { res.status(502).send("Upstream failed"); return; }

    const contentType = upstream.headers.get("content-type") || "video/mp4";
    const contentLength = upstream.headers.get("content-length");

    res.setHeader("Content-Type", contentType);
    if (contentLength) res.setHeader("Content-Length", contentLength);

    // CRITICAL: Force download
    res.setHeader("Content-Disposition", `attachment; filename="${fn}"`);
    res.setHeader("Cache-Control", "no-store");

    // Stream to client
    const reader = upstream.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(Buffer.from(value));
    }
    res.end();
  } catch (err) {
    res.status(500).send("Download error");
  }
}
