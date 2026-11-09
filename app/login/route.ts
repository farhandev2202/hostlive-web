import { NextResponse } from "next/server";
import { authenticate, COOKIE_NAME, createToken } from "@/lib/auth";

export async function POST(req: Request) {
  const form = await req.formData();
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");
  const from = String(form.get("from") ?? "/login-user");
  const target = from === "/login-admin" ? "/login-admin" : "/login-user";

  const user = authenticate(email, password);
  if (!user) {
    const url = new URL(target, req.url);
    url.searchParams.set("err", "Email atau password salah.");
    return NextResponse.redirect(url, 303);
  }

  const token = createToken(user.id);
  const dest = user.role === "admin" ? "/dashboard" : "/host";
  const res = NextResponse.redirect(new URL(dest, req.url), 303);
  res.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 7 * 24 * 3600,
  });
  return res;
}
