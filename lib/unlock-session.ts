import { createHmac, timingSafeEqual } from "node:crypto";

export const unlockCookieName = "our-memories-unlocked";
export const unlockSessionSeconds = 60 * 60 * 24;

function signature(expiresAt: number, secret: string) {
  return createHmac("sha256", secret).update(String(expiresAt)).digest("hex");
}

export function createUnlockToken(secret: string) {
  const expiresAt = Math.floor(Date.now() / 1000) + unlockSessionSeconds;
  return `${expiresAt}.${signature(expiresAt, secret)}`;
}

export function isUnlockTokenValid(token: string | undefined, secret: string) {
  if (!token) return false;
  const [expiresAtText, suppliedSignature, ...extra] = token.split(".");
  const expiresAt = Number(expiresAtText);
  if (
    extra.length > 0 ||
    !Number.isSafeInteger(expiresAt) ||
    expiresAt <= Math.floor(Date.now() / 1000) ||
    !suppliedSignature ||
    !/^[a-f0-9]{64}$/.test(suppliedSignature)
  ) {
    return false;
  }

  const expectedSignature = signature(expiresAt, secret);
  return timingSafeEqual(Buffer.from(suppliedSignature, "hex"), Buffer.from(expectedSignature, "hex"));
}
