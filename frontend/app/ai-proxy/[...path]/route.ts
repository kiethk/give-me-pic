import { NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const GEMINI_API_ORIGIN = "https://generativelanguage.googleapis.com";
const ALLOWED_PATH_PREFIXES = ["v1beta/", "v1/"];

async function handleProxy(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const expectedSecret = process.env.GEMINI_PROXY_SECRET?.trim();
  const providedSecret = request.headers.get("x-proxy-secret")?.trim();

  if (!expectedSecret || providedSecret !== expectedSecret) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { path } = await context.params;
  const targetPath = (path ?? []).join("/");
  if (!ALLOWED_PATH_PREFIXES.some((prefix) => targetPath.startsWith(prefix))) {
    return Response.json({ error: "Invalid Gemini API path" }, { status: 400 });
  }

  const upstreamUrl = new URL(`${GEMINI_API_ORIGIN}/${targetPath}`);
  request.nextUrl.searchParams.forEach((value, key) => {
    upstreamUrl.searchParams.set(key, value);
  });

  if (!upstreamUrl.searchParams.get("key") && process.env.GEMINI_API_KEY?.trim()) {
    upstreamUrl.searchParams.set("key", process.env.GEMINI_API_KEY.trim());
  }

  const upstreamHeaders = new Headers();
  const contentType = request.headers.get("content-type");
  if (contentType) {
    upstreamHeaders.set("content-type", contentType);
  }
  const accept = request.headers.get("accept");
  if (accept) {
    upstreamHeaders.set("accept", accept);
  }

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const body = hasBody ? await request.arrayBuffer() : undefined;

  const upstreamResponse = await fetch(upstreamUrl.toString(), {
    method: request.method,
    headers: upstreamHeaders,
    body,
    cache: "no-store",
  });

  const responseHeaders = new Headers();
  const upstreamContentType = upstreamResponse.headers.get("content-type");
  if (upstreamContentType) {
    responseHeaders.set("content-type", upstreamContentType);
  }
  if (upstreamContentType?.includes("text/event-stream")) {
    responseHeaders.set("cache-control", "no-cache, no-transform");
    responseHeaders.set("connection", "keep-alive");
  }
  const retryAfter = upstreamResponse.headers.get("retry-after");
  if (retryAfter) {
    responseHeaders.set("retry-after", retryAfter);
  }

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    headers: responseHeaders,
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(request, context);
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return handleProxy(request, context);
}
