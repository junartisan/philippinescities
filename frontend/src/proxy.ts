import { NextResponse, type NextRequest } from "next/server";

const APP_PREFIXES = new Set([
  "admin",
  "articles",
  "auth",
  "blog",
  "businesses",
  "categories",
  "cities",
  "contributor",
  "dashboard",
  "forgot-password",
  "login",
  "privacy-policy",
  "register",
  "resend-verification",
  "reset-password",
  "services",
  "verify-email",
]);

function shouldSkip(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === "/") return true;
  if (request.headers.get("next-router-prefetch")) return true;
  if (request.headers.get("purpose") === "prefetch") return true;
  const first = pathname.split("/")[1] ?? "";
  return APP_PREFIXES.has(first) || /\.[^/]+$/.test(pathname);
}

export async function proxy(request: NextRequest) {
  if (shouldSkip(request)) return NextResponse.next();

  const apiUrl =
    process.env.API_PROXY_TARGET ??
    (process.env.NODE_ENV === "production"
      ? "https://api.philippinescities.com"
      : process.env.NEXT_PUBLIC_API_URL ?? process.env.API_URL);
  if (!apiUrl) return NextResponse.next();

  try {
    const url = new URL("/api/redirects/resolve", apiUrl);
    url.searchParams.set("path", request.nextUrl.pathname);
    const response = await fetch(url, {
      headers: { accept: "application/json" },
      next: { revalidate: 60 },
    });
    if (!response.ok) return NextResponse.next();

    const data = (await response.json()) as { path?: string | null };
    if (!data.path) return NextResponse.next();

    const target = new URL(data.path, request.url);
    if (target.pathname === request.nextUrl.pathname) {
      return NextResponse.next();
    }
    return NextResponse.redirect(target, 301);
  } catch {
    return NextResponse.next();
  }
}

export const config = {
  matcher: ["/((?!_next|api|uploads|.*\\..*).*)"],
};
