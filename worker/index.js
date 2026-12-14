const securityHeaders = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "default-src 'self'; script-src 'self' https://www.googletagmanager.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' https://*.supabase.co https://www.google-analytics.com https://region1.google-analytics.com https://analytics.google.com; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; upgrade-insecure-requests",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Strict-Transport-Security": "max-age=31536000",
};

function secureResponse(response, additionalHeaders = {}) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(securityHeaders)) headers.set(key, value);
  for (const [key, value] of Object.entries(additionalHeaders)) headers.set(key, value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request, env) {
    const requestUrl = new URL(request.url);
    if (requestUrl.hostname === "www.ourhonestdays.com") {
      requestUrl.hostname = "ourhonestdays.com";
      return secureResponse(Response.redirect(requestUrl, 301), { "Cache-Control": "no-store" });
    }

    const response = await env.ASSETS.fetch(request);
    const acceptsHtml = request.headers.get("accept")?.includes("text/html") || requestUrl.pathname === "/";

    if (response.status !== 404 || !acceptsHtml || !["GET", "HEAD"].includes(request.method)) {
      return secureResponse(response);
    }

    const shellUrl = new URL(request.url);
    // The fallback uses a non-HTML asset extension because Sites applies clean
    // URL redirects to .html files. Returning the asset body with an explicit
    // HTML content type preserves the reader's original deep-link URL.
    shellUrl.pathname = "/app-shell.asset";
    shellUrl.search = "";
    return secureResponse(
      await env.ASSETS.fetch(new Request(shellUrl, request)),
      {
        "Content-Type": "text/html; charset=UTF-8",
        "Cache-Control": "no-cache",
      },
    );
  },
};
