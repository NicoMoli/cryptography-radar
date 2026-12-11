import { createHmac, timingSafeEqual } from "node:crypto";

const cookieName = "radar_session";
const cookiePath = "/eve/v1/radar";
const lifetimeSeconds = 8 * 60 * 60;
const matches = (left: string, right: string) => {
  const a = Buffer.from(left), b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
};
const signature = (value: string, secret: string) => createHmac("sha256", secret).update(`radar-session:${value}`).digest("base64url");
export const configuredOperatorToken = () => {
  const token = process.env.RADAR_OPERATOR_TOKEN;
  return token && token.length >= 24 ? token : null;
};
export function sameOrigin(request: Request): boolean {
  return request.headers.get("origin") === new URL(request.url).origin;
}
export function authorized(request: Request, mutating = false): boolean {
  const secret = configuredOperatorToken();
  if (!secret) return false;
  const bearer = request.headers.get("authorization");
  if (bearer && matches(bearer, `Bearer ${secret}`)) return true;
  const cookie = request.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  if (!cookie) return false;
  const [expiry, signed, extra] = cookie.split(".");
  if (!expiry || !signed || extra || !/^\d+$/.test(expiry)) return false;
  const expiresAt = Number(expiry);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now || expiresAt > now + lifetimeSeconds || !matches(signed, signature(expiry, secret))) return false;
  return !mutating || sameOrigin(request);
}
export function operatorCookie(request: Request, clear = false): string {
  const token = configuredOperatorToken();
  if (!token && !clear) throw new Error("Operator access is not configured");
  const expiry = String(Math.floor(Date.now() / 1000) + lifetimeSeconds);
  const value = clear ? "" : `${expiry}.${signature(expiry, token ?? "")}`;
  const secure = new URL(request.url).protocol === "https:" || process.env.VERCEL === "1";
  return `${cookieName}=${value}; Path=${cookiePath}; HttpOnly; SameSite=Strict; Max-Age=${clear ? 0 : lifetimeSeconds}${secure ? "; Secure" : ""}`;
}
export function validOperatorToken(supplied: string): boolean {
  const token = configuredOperatorToken();
  return token !== null && matches(token, supplied);
}
export async function boundedJson(request: Request): Promise<unknown> {
  if (!request.body) throw new Error("Empty request");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 4096) { await reader.cancel(); throw new Error("Request too large"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
