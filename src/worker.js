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

    // Promise Room: save a room
    if (u.pathname === "/api/room" && request.method === "POST") {
      try {
        const body = await request.text();
        if (body.length > 10000) return new Response("Too long", { status: 413 });
        const input = JSON.parse(body);
        const room = {};
        for (const k of ["from", "to", "rel", "little", "never", "memory", "promise", "future"]) {
          room[k] = String(input[k] || "").trim().slice(0, 500);
        }
        if (!room.from || !room.to) return new Response("Names needed", { status: 400 });
        const chars = "abcdefghjkmnpqrstuvwxyz23456789";
        const id = Array.from(crypto.getRandomValues(new Uint8Array(7)), (n) => chars[n % chars.length]).join("");
        await env.WISHES.put("p:" + id, JSON.stringify(room));
        return Response.json({ short: u.origin + "/p/" + id });
      } catch (e) {
        return new Response("Could not save", { status: 400 });
      }
    }

    // Promise Room: load a room
    if (u.pathname === "/api/room" && request.method === "GET") {
      const room = await env.WISHES.get("p:" + u.searchParams.get("id"));
      if (!room) return new Response("Room not found", { status: 404 });
      return new Response(room, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
    }

    // Promise Room: short link shows the room page
    if (u.pathname.startsWith("/p/")) {
      return env.ASSETS.fetch(new URL("/promise-room/", u));
    }

    // Everything else: your normal website files
    return env.ASSETS.fetch(request);
  },
};
