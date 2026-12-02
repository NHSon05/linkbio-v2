import "server-only";
import { lookup } from "node:dns";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";

const MAX_BYTES = 512 * 1024;
const MAX_REDIRECTS = 5;
const redirectStatus = new Set([301, 302, 303, 307, 308]);
const jsonTypes = new Set([
  "application/json",
  "application/javascript",
  "text/javascript",
]);

type PageMime = "text/html" | "application/json";

const specialV4 = new BlockList();
for (const [network, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const)
  specialV4.addSubnet(network, bits);

const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
const specialV6 = new BlockList();
for (const [network, bits] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const)
  specialV6.addSubnet(network, bits, "ipv6");

export function isPublicAddress(address: string) {
  const family = isIP(address);
  return family === 4
    ? !specialV4.check(address)
    : family === 6 &&
        globalV6.check(address, "ipv6") &&
        !specialV6.check(address, "ipv6");
}

/** Metadata uses public storefront DNS names and standard web ports. */
export function publicHttpUrl(value: string, base?: URL): URL | null {
  if (!value.trim() || value.length > 4096) return null;
  const url = URL.parse(value, base);
  if (
    !url ||
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.port
  )
    return null;
  const host = url.hostname.replace(/\.$/, "");
  if (
    !host.includes(".") ||
    isIP(host) ||
    /(^|\.)(localhost|local|internal|home\.arpa)$/.test(host)
  )
    return null;
  return url;
}

function requestPage(url: URL, accept: string, signal: AbortSignal) {
  const request = url.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise<IncomingMessage>((resolve, reject) => {
    const outgoing = request(
      url,
      {
        agent: false,
        signal,
        headers: { Accept: accept, "Accept-Encoding": "identity" },
        // The socket connects to the exact address validated here while TLS verifies the original hostname.
        lookup(hostname, options, done) {
          lookup(hostname, { all: true }, (error, addresses) => {
            if (error) return done(error, "", 0);
            const target = addresses.filter(({ address }) =>
              isPublicAddress(address),
            );
            const ip = target.find(({ family }) => family === 4) ?? target[0];
            if (!ip) return done(new Error("No public address"), "", 0);
            if (options.all) done(null, [ip]);
            else done(null, ip.address, ip.family);
          });
        },
      },
      resolve,
    );
    outgoing.on("error", reject);
    outgoing.end();
  });
}

async function readBody(response: IncomingMessage, mime: PageMime) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response as AsyncIterable<Buffer>) {
    const remaining = MAX_BYTES - size;
    if (chunk.length > remaining) {
      if (mime !== "text/html") return undefined;
      chunks.push(chunk.subarray(0, remaining));
      break;
    }
    chunks.push(chunk);
    size += chunk.length;
    if (size === MAX_BYTES && mime === "text/html") break;
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Redirects are fetched individually so each connection must pass the same public-address check. */
export async function readPublicPage(
  start: URL,
  mime: PageMime,
  signal: AbortSignal,
) {
  let url = start;
  const urls = [url];
  if (!publicHttpUrl(url.href)) return { urls, url };
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await requestPage(url, mime, signal);
      const status = response.statusCode ?? 0;
      const type = response.headers["content-type"]
        ?.split(";")[0]
        .trim()
        .toLowerCase();
      const supportedType =
        type &&
        (mime === "application/json" ? jsonTypes.has(type) : type === mime);
      const encoding = response.headers["content-encoding"];
      if (
        status >= 200 &&
        status < 300 &&
        supportedType &&
        (!encoding || encoding === "identity")
      )
        return { urls, url, body: await readBody(response, mime) };

      response.destroy();
      const location = response.headers.location;
      if (hop === MAX_REDIRECTS || !location || !redirectStatus.has(status))
        break;
      const next = publicHttpUrl(location, url);
      if (!next) break;
      url = next;
      urls.push(url);
    }
  } catch {
    // Unreachable links, timeouts and denied destinations leave the product form editable.
  }
  return { urls, url };
}
