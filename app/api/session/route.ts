import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isUnlockTokenValid, unlockCookieName } from "@/lib/unlock-session";

export async function GET(request: NextRequest) {
  const anniversaryDate = process.env.VITE_ANNIVERSARY_DATE;
  const unlocked = Boolean(
    anniversaryDate &&
    isUnlockTokenValid(request.cookies.get(unlockCookieName)?.value, anniversaryDate),
  );

  return NextResponse.json(
    unlocked ? { unlocked: true, anniversaryDate } : { unlocked: false },
    { headers: { "Cache-Control": "no-store" } },
  );
}
