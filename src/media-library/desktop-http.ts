import type { HttpRequest } from "./playstation";

// A desktop-only TLS transport. Never follow redirects or forward auth headers.
function requestTo(allowedHosts: readonly string[], service: string): HttpRequest {
  return async (url, method, headers, body) => {
  const target = new URL(url);
  if (target.protocol !== "https:" || !allowedHosts.includes(target.hostname)) {
    throw new Error(`Unexpected ${service} endpoint.`);
  }
  const https = require("https") as typeof import("https");
  return new Promise((resolve, reject) => {
    const fail = () => reject(new Error(`Could not connect to ${service}. Check your network and try again.`));
    const request = https.request(target, {
      method,
      headers: { Accept: "application/json", ...headers, ...(body ? { "Content-Length": Buffer.byteLength(body) } : {}) }
    }, (response) => {
      let content = "";
      response.setEncoding("utf8");
      response.on("data", (chunk: string) => {
        content += chunk;
        if (content.length > 10_000_000) { response.destroy(); fail(); }
      });
      response.on("error", fail);
      response.on("aborted", fail);
      response.on("end", () => resolve({ status: response.statusCode ?? 0, location: response.headers.location, body: content }));
    });
    const timer = setTimeout(() => { request.destroy(); fail(); }, 30_000);
    request.on("close", () => clearTimeout(timer));
    request.on("error", fail);
    request.end(body);
  });
  };
}

export const desktopRequest = requestTo(["ca.account.sony.com", "m.np.playstation.com"], "PSN");
export const steamRequest = requestTo(["api.steampowered.com"], "Steam");
