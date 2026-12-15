function applyEnv(env) {
  if (!globalThis.process) {
    globalThis.process = { env: {} };
  }
  if (!globalThis.process.env) {
    globalThis.process.env = {};
  }
  Object.entries(env || {}).forEach(([key, value]) => {
    if (typeof value === "string") {
      globalThis.process.env[key] = value;
    }
  });
}

function toHeaders(headers) {
  const result = {};
  headers.forEach((value, key) => {
    result[key] = value;
  });
  return result;
}

function toEvent(request) {
  const url = new URL(request.url);
  const query = {};
  url.searchParams.forEach((value, key) => {
    query[key] = value;
  });
  return {
    httpMethod: request.method,
    headers: toHeaders(request.headers),
    multiValueHeaders: {},
    queryStringParameters: query,
    body: "",
    isBase64Encoded: false,
    path: url.pathname,
    rawUrl: request.url,
  };
}

function toResponse(result) {
  const headers = new Headers();
  Object.entries(result?.headers || {}).forEach(([key, value]) => {
    if (value != null) headers.set(key, String(value));
  });
  if (!headers.has("content-type")) {
    headers.set("content-type", "text/plain; charset=utf-8");
  }
  return new Response(result?.body == null ? "" : String(result.body), {
    status: result?.statusCode || 200,
    headers,
  });
}

async function handleApi(request, env) {
  applyEnv(env);
  const api = require("../netlify/functions/api.cjs");
  const event = toEvent(request);
  if (!["GET", "HEAD"].includes(request.method)) {
    event.body = await request.text();
  }
  return toResponse(await api.handler(event));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      return handleApi(request, env);
    }
    const response = await env.ASSETS.fetch(request);
    if (response.status === 404 && !url.pathname.includes(".")) {
      return env.ASSETS.fetch(new URL("/index.html", request.url));
    }
    return response;
  },
};
