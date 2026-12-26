import { DurableObject } from "cloudflare:workers";

const BAD = /(https?:|www\.|\.(com|in|net|org|online|xyz)\b|@|[<>]|(\d[\s-]?){7,}|\b(fuck|shit|bitch|sex|porn|nude|kill|rape|randi|chutiya|madarchod|bhenchod|lanja|dengu)\w*)/i;

export class WishWall extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS w(id INTEGER PRIMARY KEY, wish TEXT UNIQUE, name TEXT, color INTEGER, ok INTEGER DEFAULT 0, hearts INTEGER DEFAULT 0, ip TEXT, t INTEGER)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS h(w INTEGER, ip TEXT, PRIMARY KEY(w, ip))");
  }
  rows(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  list() {
    return {
      total: this.rows("SELECT COUNT(*) n FROM w WHERE ok=1")[0].n,
      wishes: this.rows("SELECT id,wish,name,color,hearts FROM w WHERE ok=1 ORDER BY id DESC LIMIT 300"),
    };
  }
  one(id) { return this.rows("SELECT id,wish,name,color,hearts FROM w WHERE ok=1 AND id=?", id)[0] || null; }
  add(wish, name, color, ip) {
    if (this.rows("SELECT COUNT(*) n FROM w WHERE ip=? AND t>?", ip, Date.now() - 86400000)[0].n >= 15) return { error: "Too many wishes today. Try tomorrow." };
    if (this.rows("SELECT 1 FROM w WHERE wish=?", wish).length) return { error: "That exact wish is already there. Make it your own." };
    return { id: this.rows("INSERT INTO w(wish,name,color,ip,t) VALUES(?,?,?,?,?) RETURNING id", wish, name, color, ip, Date.now())[0].id };
  }
  heart(id, ip) {
    if (!this.one(id)) return false;
    if (!this.rows("SELECT 1 FROM h WHERE w=? AND ip=?", id, ip).length) {
      this.sql.exec("INSERT INTO h VALUES(?,?)", id, ip);
      this.sql.exec("UPDATE w SET hearts=hearts+1 WHERE id=?", id);
    }
    return true;
  }
  pending() { return this.rows("SELECT id,wish,name FROM w WHERE ok=0 ORDER BY id LIMIT 100"); }
  review(id, yes) { this.sql.exec(yes ? "UPDATE w SET ok=1 WHERE id=?" : "DELETE FROM w WHERE id=?", id); }
}

async function wishes(request, env, u) {
  const wall = env.WALL.get(env.WALL.idFromName("2027"));
  const json = (d, status = 200) => Response.json(d, { status, headers: { "Cache-Control": "no-store" } });
  const post = request.method === "POST";
  if (u.pathname === "/api/wishes" && !post) {
    const id = Number(u.searchParams.get("id"));
    return json(id ? { wish: await wall.one(id) } : await wall.list());
  }
  let b = {};
  if (post) {
    const text = await request.text();
    if (text.length > 2000) return json({ error: "Too long" }, 413);
    try { b = JSON.parse(text) || {}; } catch { return json({ error: "Bad request" }, 400); }
  }
  if (u.pathname === "/api/admin") {
    if (!env.ADMIN_KEY || request.headers.get("x-key") !== env.ADMIN_KEY) return json({ error: "Wrong password" }, 401);
    if (post) await wall.review(Number(b.id), !!b.yes);
    return json({ pending: await wall.pending() });
  }
  if (!post) return json({ error: "Not found" }, 404);
  const raw = new TextEncoder().encode((request.headers.get("cf-connecting-ip") || "") + "akhilrise");
  const ip = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", raw)))).slice(0, 16);
  if (u.pathname === "/api/heart") return json({ ok: await wall.heart(Number(b.id), ip) });
  if (u.pathname === "/api/wishes") {
    const wish = String(b.wish || "").replace(/\s+/g, " ").trim(), name = String(b.name || "").trim().slice(0, 20);
    if (wish.length < 4 || wish.length > 140) return json({ error: "Write 4 to 140 characters." }, 400);
    if (BAD.test(wish + " " + name)) return json({ error: "Please remove links, numbers or unkind words." }, 400);
    const r = await wall.add(wish, name, Math.abs(Number(b.color) || 0) % 6, ip);
    return json(r, r.error ? 429 : 200);
  }
  return json({ error: "Not found" }, 404);
}

export default {
  async fetch(request, env) {
    const u = new URL(request.url);

    if (["/api/wishes", "/api/heart", "/api/admin"].includes(u.pathname)) return wishes(request, env, u);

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
