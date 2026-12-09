/* Kyra's own hub is private: this Worker runs in front of every /kyra-aulani/ file and asks for a passcode.
   Accepts PASS_KYRA_AULANI (if set) or PASS_ADMIN. A signed cookie keeps you in for 30 days.
   Sign out: /kyra-aulani/?signout */
const COOKIE = "ka_hub";
const DAYS = 30;

const enc = new TextEncoder();
async function sign(secret, msg) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(msg));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/[+/=]/g, c => ({ "+": "-", "/": "_", "=": "" }[c]));
}
const same = (a, b) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
const secretOf = env => (env.PASS_KYRA_AULANI || "") + "|" + (env.PASS_ADMIN || "");

async function validCookie(request, env) {
  const m = (request.headers.get("Cookie") || "").match(new RegExp(`${COOKIE}=([^;]+)`));
  if (!m) return false;
  const [exp, sig] = decodeURIComponent(m[1]).split(".");
  if (!exp || !sig || Date.now() > Number(exp)) return false;
  return same(sig, await sign(secretOf(env), `kyra-aulani:${exp}`));
}

function page(error = "") {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Kyra Aulani · Brand Constellation</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:wght@400;700&family=Syncopate:wght@700&display=swap">
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#EEE8DE;color:#3A0F07;font:17px/1.5 "Atkinson Hyperlegible",system-ui,sans-serif;padding:24px}
form{width:100%;max-width:380px;display:grid;gap:18px;text-align:center}
h1{font:700 22px/1.3 Syncopate,sans-serif;letter-spacing:.08em;margin:0 0 6px;text-transform:uppercase}
p{margin:0}input{width:100%;padding:14px 16px;border:1px solid rgba(58,15,7,.3);border-radius:999px;background:transparent;color:inherit;font:inherit;text-align:center}
input:focus{outline:2px solid #D2541F;outline-offset:2px}
button{padding:14px 16px;border:0;border-radius:999px;background:#3A0F07;color:#EEE8DE;font:700 15px/1 "Atkinson Hyperlegible",sans-serif;letter-spacing:.04em;cursor:pointer}
.err{color:#D2541F}
@media (prefers-color-scheme:dark){body{background:#221C19;color:#EEE8DE}input{border-color:rgba(238,232,222,.35)}button{background:#EEE8DE;color:#3A0F07}}
</style></head><body>
<form method="post"><h1>Brand Constellation</h1><p>Enter your passcode to open your hub.</p>
<input type="password" name="code" autocomplete="current-password" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Passcode" autofocus required>
${error ? `<p class="err">${error}</p>` : ""}<button type="submit">Open</button></form></body></html>`;
}
const html = (body, status = 200, extra = {}) => new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", ...extra } });

export async function onRequest({ request, env, next }) {
  const url = new URL(request.url);
  if (url.searchParams.has("signout")) {
    return new Response(null, { status: 302, headers: { Location: "/kyra-aulani/", "Set-Cookie": `${COOKIE}=; Path=/kyra-aulani; Max-Age=0; HttpOnly; Secure; SameSite=Lax` } });
  }
  if (await validCookie(request, env)) {
    const res = await next();
    const out = new Response(res.body, res);
    out.headers.set("Cache-Control", "private, no-store");
    out.headers.set("X-Robots-Tag", "noindex");
    return out;
  }
  if (request.method === "POST") {
    const norm = v => String(v || "").normalize("NFC").trim();
    const code = norm((await request.formData()).get("code"));
    const passes = [env.PASS_KYRA_AULANI, env.PASS_ADMIN].map(norm).filter(Boolean);
    const ok = passes.some(p => same(code, p));
    if (!ok) { await new Promise(r => setTimeout(r, 800)); return html(page("That passcode didn't match. Try again."), 401); }
    const exp = Date.now() + DAYS * 864e5;
    const val = encodeURIComponent(`${exp}.${await sign(secretOf(env), `kyra-aulani:${exp}`)}`);
    return new Response(null, { status: 303, headers: { Location: url.pathname + url.search, "Set-Cookie": `${COOKIE}=${val}; Path=/kyra-aulani; Max-Age=${DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`, "Cache-Control": "no-store" } });
  }
  return html(page(), 401);
}
