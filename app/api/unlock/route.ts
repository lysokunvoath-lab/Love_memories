import { NextResponse } from "next/server";
import { createUnlockToken, unlockCookieName, unlockSessionSeconds } from "@/lib/unlock-session";

type DateRequest = { date: string };

function isDateRequest(value: unknown): value is DateRequest {
  return (
    typeof value === "object" &&
    value !== null &&
    "date" in value &&
    typeof value.date === "string"
  );
}

function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter a valid anniversary date." }, { status: 400 });
  }

  if (!isDateRequest(payload) || !isCalendarDate(payload.date)) {
    return NextResponse.json({ error: "Enter a valid anniversary date." }, { status: 400 });
  }

  const anniversaryDate = process.env.VITE_ANNIVERSARY_DATE;
  if (!anniversaryDate || !isCalendarDate(anniversaryDate)) {
    const response = NextResponse.json(
      { error: "Anniversary verification is not configured. Set VITE_ANNIVERSARY_DATE in your environment." },
      { status: 503 },
    );
    response.cookies.delete(unlockCookieName);
    return response;
  }

  if (payload.date !== anniversaryDate) {
    const response = NextResponse.json(
      { error: "That date doesn't match our anniversary. Try again." },
      { status: 401 },
    );
    response.cookies.delete(unlockCookieName);
    return response;
  }

  const response = NextResponse.json({ unlocked: true });
  response.cookies.set(unlockCookieName, createUnlockToken(anniversaryDate), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: unlockSessionSeconds,
  });
  return response;
}
