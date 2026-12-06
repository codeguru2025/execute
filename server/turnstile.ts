/**
 * Cloudflare Turnstile, the "are you a person" check on the contact form. The server checks every
 * token before saving a lead. It switches on by itself only when both keys are set: the public
 * site key (VITE_TURNSTILE_SITE_KEY, used by the browser widget) and the secret (TURNSTILE_SECRET_KEY,
 * used here). Without the keys the form still works and the rate limit still applies.
 *
 * Fail open on a Cloudflare outage: not being able to reach Cloudflare is not a sign of a robot, so
 * the request is let through (the rate limit is still there to stop a flood).
 */
const SECRET = process.env.TURNSTILE_SECRET_KEY || "";

export const turnstileOn = Boolean(process.env.VITE_TURNSTILE_SITE_KEY && SECRET);

export async function verifyTurnstile(token: unknown, ip?: string): Promise<boolean> {
  if (!turnstileOn) return true;
  if (typeof token !== "string" || !token) return false;
  const body = new URLSearchParams({ secret: SECRET, response: token });
  if (ip && ip !== "unknown") body.set("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      signal: AbortSignal.timeout(8000),
    });
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch (e) {
    console.error("[turnstile] check failed, letting the request through", e);
    return true;
  }
}
