const routes = {
  "/api/payment-store": require("../../api/payment-store"),
  "/api/nardopay-webhook": require("../../api/nardopay-webhook"),
  "/api/rounds": require("../../api/rounds"),
  "/api/time": require("../../api/time"),
  "/api/invoice-status": require("../../api/invoice-status"),
  "/api/create-invoice": require("../../api/create-invoice"),
  "/api/ipn": require("../../api/ipn"),
  "/api/footballMatches": require("../../api/footballMatches"),
  "/api/patalink-config": require("../../api/patalink-config"),
  "/api/patalink-status": require("../../api/patalink-status"),
  "/api/patalink-payout": require("../../api/patalink-payout"),
  "/api/patalink-payout-status": require("../../api/patalink-payout-status"),
};

function normalizeHeaders(headers = {}) {
  const result = {};
  Object.keys(headers).forEach((key) => {
    result[String(key).toLowerCase()] = headers[key];
  });
  return result;
}

function parseBody(event, pathname) {
  if (!event.body) return {};
  let raw = event.body;
  if (event.isBase64Encoded) raw = Buffer.from(raw, "base64").toString("utf8");
  if (pathname === "/api/nardopay-webhook") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function makeResponse() {
  const responseHeaders = {};
  const res = {
    statusCode: 200,
    body: "",
    setHeader(name, value) {
      responseHeaders[String(name).toLowerCase()] = value;
      return this;
    },
    status(code) {
      this.statusCode = Number(code) || 200;
      return this;
    },
    json(value) {
      responseHeaders["content-type"] = "application/json";
      this.body = JSON.stringify(value == null ? null : value);
      return this;
    },
    send(value) {
      if (value && typeof value === "object") {
        responseHeaders["content-type"] = responseHeaders["content-type"] || "application/json";
        this.body = JSON.stringify(value);
      } else {
        this.body = value == null ? "" : String(value);
      }
      return this;
    },
    end(value) {
      this.body = value == null ? "" : String(value);
      return this;
    },
  };
  return { res, responseHeaders };
}

exports.handler = async (event) => {
  const query = { ...(event.queryStringParameters || {}) };
  const forcedRoute = query.__route;
  delete query.__route;

  let pathname = forcedRoute;
  if (!pathname) {
    const rawUrl = event.rawUrl || event.path || "";
    try {
      pathname = new URL(rawUrl, "https://netlify.local").pathname;
    } catch {
      pathname = String(rawUrl).split("?")[0];
    }
  }
  pathname = String(pathname || "/").replace(/\/+$/, "") || "/";

  const handler = routes[pathname];
  if (!handler) {
    return {
      statusCode: 404,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ error: `No API route for ${pathname}` }),
    };
  }

  const requestHeaders = normalizeHeaders(event.headers);
  const req = {
    method: String(event.httpMethod || "GET").toUpperCase(),
    headers: requestHeaders,
    query,
    body: parseBody(event, pathname),
    url: `${pathname}${Object.keys(query).length ? `?${new URLSearchParams(query).toString()}` : ""}`,
  };

  const { res, responseHeaders } = makeResponse();
  try {
    await handler(req, res);
    return {
      statusCode: res.statusCode || 200,
      headers: responseHeaders,
      body: res.body || "",
    };
  } catch (error) {
    return {
      statusCode: 500,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ error: error?.message || "Internal server error" }),
    };
  }
};
