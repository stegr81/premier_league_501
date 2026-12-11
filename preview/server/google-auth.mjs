const googleAuthPath = "/api/auth/google";
const googleFlowCookie = "__Host-pl501_google_flow";
const googleSessionCookie = "__Host-pl501_google_session";
const googleSessionLifetime = 30 * 24 * 60 * 60;
const activityUpdateInterval = 24 * 60 * 60 * 1000;
// Allow for the daily activity write interval before counting 365 full days of inactivity.
const inactiveAccountAge = 366 * activityUpdateInterval;
const googleCookiePart = "[A-Za-z0-9_-]{43}";
const googleEncoder = new TextEncoder();

function googleConfigured(env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

function googleCookie(request, name, pattern) {
  return new RegExp("(?:^|;\\s*)" + name + "=(" + pattern + ")(?:;|$)")
    .exec(request.headers.get("Cookie") ?? "")?.[1];
}

function setGoogleCookie(name, value, age) {
  return name + "=" + value + "; Max-Age=" + age + "; Path=/; Secure; HttpOnly; SameSite=Lax";
}

function base64Url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function googleRandom() {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

async function googleHash(value) {
  return base64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", googleEncoder.encode(value))));
}

function googleRedirect(location, ...cookies) {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
}

function googleCallbackUrl(url) {
  return new URL(googleAuthPath + "/callback", url).href;
}

async function beginGoogleSignIn(env, url) {
  if (!googleConfigured(env)) return googleRedirect("/?google=unavailable");
  const state = googleRandom();
  const nonce = googleRandom();
  const verifier = googleRandom();
  const authorize = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorize.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, redirect_uri: googleCallbackUrl(url), response_type: "code",
    scope: "openid", state, nonce, code_challenge: await googleHash(verifier), code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return googleRedirect(authorize.href, setGoogleCookie(googleFlowCookie, [state, nonce, verifier].join("."), 600));
}

function googleSubject(idToken, clientId, nonce) {
  if (typeof idToken !== "string") return null;
  const [, payload, signature, extra] = idToken.split(".");
  if (!payload || !signature || extra !== undefined || !/^[A-Za-z0-9_-]+$/.test(payload)) return null;
  let claims;
  try {
    const bytes = Uint8Array.from(atob(payload.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0));
    claims = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
  const now = Math.floor(Date.now() / 1000);
  if (!claims || !["https://accounts.google.com", "accounts.google.com"].includes(claims.iss) ||
      claims.aud !== clientId || (claims.azp !== undefined && claims.azp !== clientId) ||
      !Number.isFinite(claims.exp) || claims.exp <= now ||
      !Number.isFinite(claims.iat) || claims.iat > now + 60 || claims.nonce !== nonce ||
      typeof claims.sub !== "string" || !/^[!-~]{1,255}$/.test(claims.sub)) return null;
  return claims.sub;
}

async function finishGoogleSignIn(request, env, url) {
  const clear = setGoogleCookie(googleFlowCookie, "", 0);
  const flow = googleCookie(request, googleFlowCookie, [googleCookiePart, googleCookiePart, googleCookiePart].join("\\."));
  const [state, nonce, verifier] = flow?.split(".") ?? [];
  const code = url.searchParams.get("code");
  if (!state || state !== url.searchParams.get("state") || !googleConfigured(env)) {
    return googleRedirect("/?google=expired", clear);
  }
  if (!code || url.searchParams.has("error")) return googleRedirect("/?google=cancelled", clear);

  let subject;
  try {
    const token = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code, code_verifier: verifier, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
        grant_type: "authorization_code", redirect_uri: googleCallbackUrl(url),
      }),
      // Keep credentials on Google's token endpoint. Non-success responses are rejected below.
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
    });
    if (token.ok) {
      // Only accept ID tokens delivered directly by Google's HTTPS token endpoint.
      subject = googleSubject((await token.json()).id_token, env.GOOGLE_CLIENT_ID, nonce);
    }
    if (token.status === 401 || token.status >= 500) console.error("Google token exchange failed", token.status);
  } catch {
    console.error("Google token exchange unavailable");
    return googleRedirect("/?google=unavailable", clear);
  }
  if (!subject) return googleRedirect("/?google=failed", clear);

  const session = googleRandom();
  const old = googleCookie(request, googleSessionCookie, googleCookiePart);
  const now = Date.now();
  const userId = "google:" + subject;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM google_session WHERE expires_at <= ? OR token_hash = ?")
      .bind(now, old ? await googleHash(old) : ""),
    env.DB.prepare("INSERT INTO google_session (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
      .bind(await googleHash(session), userId, now + googleSessionLifetime * 1000),
    recordGoogleActivity(env.DB, userId, now),
  ]);
  return googleRedirect("/", clear, setGoogleCookie(googleSessionCookie, session, googleSessionLifetime));
}

async function googleAccount(request, env) {
  if (!googleConfigured(env)) return null;
  const session = googleCookie(request, googleSessionCookie, googleCookiePart);
  if (!session) return null;
  const now = Date.now();
  const row = await env.DB.prepare(
    "SELECT google_session.user_id, google_activity.last_active_at FROM google_session " +
    "LEFT JOIN google_activity ON google_activity.user_id = google_session.user_id " +
    "WHERE token_hash = ? AND expires_at > ?"
  ).bind(await googleHash(session), now).first();
  if (!row) return null;
  if (row.last_active_at === null || now - row.last_active_at >= activityUpdateInterval) {
    await recordGoogleActivity(env.DB, row.user_id, now).run();
  }
  return row.user_id;
}

function recordGoogleActivity(db, userId, now) {
  return db.prepare(
    "INSERT INTO google_activity (user_id, last_active_at) VALUES (?, ?) " +
    "ON CONFLICT (user_id) DO UPDATE SET last_active_at = MAX(last_active_at, excluded.last_active_at)"
  ).bind(userId, now);
}

async function deleteInactiveGoogleAccounts(db, now) {
  const cutoff = now - inactiveAccountAge;
  const expired = "SELECT user_id FROM google_activity WHERE last_active_at <= ? ORDER BY last_active_at, user_id LIMIT 100";
  await db.batch([
    db.prepare("DELETE FROM appearance_report WHERE leg_id IN (SELECT id FROM leg WHERE user_id IN (" + expired + "))").bind(cutoff),
    db.prepare("DELETE FROM leg WHERE user_id IN (" + expired + ")").bind(cutoff),
    db.prepare("DELETE FROM google_session WHERE expires_at <= ? OR user_id IN (" + expired + ")").bind(now, cutoff),
    db.prepare("DELETE FROM api_rate_window WHERE subject IN (SELECT 'player:' || user_id FROM (" + expired + "))").bind(cutoff),
    db.prepare("DELETE FROM google_activity WHERE user_id IN (" + expired + ")").bind(cutoff),
  ]);
}

async function googleSignOut(request, env, url) {
  if (request.headers.get("Origin") !== url.origin) return json({ error: "Invalid game origin." }, 403);
  const session = googleCookie(request, googleSessionCookie, googleCookiePart);
  if (session) {
    await env.DB.prepare("DELETE FROM google_session WHERE token_hash = ?").bind(await googleHash(session)).run();
  }
  return json({ signedOut: true }, 200, { "Set-Cookie": setGoogleCookie(googleSessionCookie, "", 0) });
}
