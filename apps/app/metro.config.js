// Metro config. expo-sqlite on web needs .wasm assets and cross-origin isolation
// (SharedArrayBuffer), which needs two headers on every response, including the
// HTML page. Production hosting sets the same headers (see vercel.json).
const http = require("node:http");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

if (!config.resolver.assetExts.includes("wasm")) {
  config.resolver.assetExts.push("wasm");
}

// The dev server answers the HTML page from middleware that runs before
// `server.enhanceMiddleware`, so headers set there never reach the page.
// Adding them at the response level covers every route. Dev server only.
const ISOLATION_HEADERS = {
  "Cross-Origin-Embedder-Policy": "credentialless",
  "Cross-Origin-Opener-Policy": "same-origin",
};
if (!http.ServerResponse.prototype.__lifeosIsolation) {
  const writeHead = http.ServerResponse.prototype.writeHead;
  http.ServerResponse.prototype.writeHead = function patchedWriteHead(...args) {
    if (!this.headersSent) {
      for (const [name, value] of Object.entries(ISOLATION_HEADERS)) {
        if (!this.hasHeader(name)) this.setHeader(name, value);
      }
    }
    return writeHead.apply(this, args);
  };
  http.ServerResponse.prototype.__lifeosIsolation = true;
}

module.exports = config;
