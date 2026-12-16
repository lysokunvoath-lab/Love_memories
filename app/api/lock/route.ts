import { NextResponse } from "next/server";
import { unlockCookieName } from "@/lib/unlock-session";

export async function POST() {
  const response = NextResponse.json({ locked: true });
  response.cookies.delete(unlockCookieName);
  return response;
}
