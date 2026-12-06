import type { Express, Request } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertContactSchema } from "@shared/schema";
import { verifyTurnstile } from "./turnstile";

// Simple in memory limit so nobody can flood the contact form with junk leads. One process holds
// this; a restart clears it, which is fine for stopping a burst. Counts per address, with a smaller
// overall cap so a spread of addresses still cannot bury real enquiries.
const hits = new Map<string, number[]>();
function overLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.forEach((v, k) => { if (v.every((t) => now - t >= windowMs)) hits.delete(k); });
  return recent.length > max;
}

// The visitor's address. On DigitalOcean App Platform the edge sets do-connecting-ip itself, so a
// visitor cannot fake it to dodge the limit (the first X-Forwarded-For entry can be faked, so it is
// only a fallback for other hosts). Many phones on one mobile network share an address, so the per
// address limit is generous. Same order as falakhe's rateLimit.ts.
function clientIp(req: Request): string {
  const one = (h: string | string[] | undefined) => (Array.isArray(h) ? h[0] : h ?? "").split(",")[0].trim();
  return one(req.headers["do-connecting-ip"]) || one(req.headers["x-forwarded-for"]) || req.socket.remoteAddress || "unknown";
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  app.post("/api/contact", async (req, res) => {
    try {
      const ip = clientIp(req);
      if (overLimit(`contact:${ip}`, 10, 3600_000) || overLimit("contact:all", 200, 3600_000)) {
        return res.status(429).json({ error: "Too many messages just now. Please try again a little later." });
      }
      // "Are you a person" check. No-op until the Turnstile keys are set (see server/turnstile.ts).
      if (!(await verifyTurnstile((req.body ?? {}).turnstileToken, ip))) {
        return res.status(400).json({ error: "We could not check that you are a person. Please try again." });
      }
      const validatedData = insertContactSchema.parse(req.body);
      const contact = await storage.createContact(validatedData);
      res.status(201).json({ success: true, id: contact.id });
    } catch (error) {
      console.error("Contact form error:", error);
      res.status(400).json({ error: "Invalid form data" });
    }
  });

  // Note: there is deliberately no public endpoint to read back the contact
  // list. The form writes leads to the database; staff read them there (or
  // through an admin tool with its own sign in). An open GET here would hand
  // every lead's name, email, company and message to anyone on the internet.

  return httpServer;
}
