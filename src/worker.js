export default {
  async fetch(request, env) {
    const u = new URL(request.url);

    // Save a wish and return a short link
    if (u.pathname === "/api/save" && request.method === "POST") {
      try {
        const { url } = await request.json();
        const target = new URL(url);
        if (target.host !== u.host) {
          return new Response("Bad link", { status: 400 });
        }
        const chars = "abcdefghjkmnpqrstuvwxyz23456789";
        let id = "";
        for (let i = 0; i < 6; i++) {
          id += chars[Math.floor(Math.random() * chars.length)];
        }
        await env.WISHES.put("w:" + id, url);
        return Response.json({ short: u.origin + "/w/" + id });
      } catch (e) {
        return new Response("Bad request", { status: 400 });
      }
    }

    // Open a short link
    if (u.pathname.startsWith("/w/")) {
      const id = u.pathname.slice(3);
      const url = await env.WISHES.get("w:" + id);
      if (!url) return new Response("Wish not found", { status: 404 });
      return Response.redirect(url, 302);
    }

    // Everything else: your normal website files
    return env.ASSETS.fetch(request);
  },
};
