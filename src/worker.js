
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Create a short link
    if (url.pathname === "/api/save" && request.method === "POST") {
      try {
        const body = await request.json();
        const target = new URL(body.url);

        if (target.hostname !== url.hostname) {
          return new Response("Invalid URL", { status: 400 });
        }

        const chars = "abcdefghjkmnpqrstuvwxyz23456789";
        let id = "";

        for (let i = 0; i < 6; i++) {
          id += chars[Math.floor(Math.random() * chars.length)];
        }

        await env.WISHES.put("w:" + id, target.href);

        return Response.json({
          short: url.origin + "/w/" + id
        });
      } catch {
        return new Response("Invalid request", { status: 400 });
      }
    }

    // Open a short link
    if (url.pathname.startsWith("/w/") && request.method === "GET") {
      const id = url.pathname.slice(3);

      if (!id || id.includes("/")) {
        return new Response("Wish not found", { status: 404 });
      }

      const target = await env.WISHES.get("w:" + id);

      if (!target) {
        return new Response("Wish not found", { status: 404 });
      }

      return Response.redirect(target, 302);
    }

    // Serve the normal website
    return env.ASSETS.fetch(request);
  }
};
