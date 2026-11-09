import { NextResponse } from "next/server";
import { COOKIE_NAME, currentToken, deleteToken } from "@/lib/auth";

export async function POST(req: Request) {
  const token = await currentToken();
  if (token) deleteToken(token);
  const res = NextResponse.redirect(new URL("/login-user", req.url), 303);
  res.cookies.set(COOKIE_NAME, "", { path: "/", maxAge: 0 });
  return res;
}
