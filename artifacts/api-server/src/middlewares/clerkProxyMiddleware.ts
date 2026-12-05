/**
 * Clerk Frontend API Proxy Middleware (Workers-native, fetch-based).
 *
 * Proxies Clerk Frontend API requests through your domain, enabling Clerk
 * authentication on custom domains without requiring CNAME DNS configuration.
 *
 * Historique (5 déc. 2026) : l'ancienne version utilisait
 * http-proxy-middleware (sockets Node). Dans le Worker, ses requêtes
 * sortantes ne s'enregistraient jamais comme E/S en attente : le runtime
 * annulait la requête au bout de ~100 ms (« code had hung and would never
 * generate a response », erreur 1101, HTTP 500). Résultat : Clerk ne se
 * chargeait jamais et l'application restait figée sur « Chargement… ».
 * Cette version utilise le fetch() natif du Worker, suivi par le runtime,
 * avec un délai d'attente explicite : un amont lent donne une 502 rapide,
 * jamais un blocage.
 *
 * IMPORTANT:
 * - Only active in production (Clerk proxying doesn't work for dev instances)
 * - Must be mounted BEFORE express.json() middleware
 *
 * Usage in app.ts:
 *   import { CLERK_PROXY_PATH, clerkProxyMiddleware } from "./middlewares/clerkProxyMiddleware";
 *   app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
 */

import type { IncomingHttpHeaders } from 'http';
import type { RequestHandler } from 'express';
import { logger } from '../lib/logger';

const CLERK_FAPI = 'https://frontend-api.clerk.dev';
export const CLERK_PROXY_PATH = '/api/__clerk';

/** Délai maximal pour une réponse de l'API Clerk (au-delà : 502, jamais de blocage). */
const PROXY_TIMEOUT_MS = 15000;

/** En-têtes hop-by-hop (RFC 7230 §6.1) : jamais relayés. */
const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

/**
 * Returns the first effective public hostname for the given request,
 * preferring x-forwarded-host over the Host header so callers behind a
 * proxy see the original client-facing host.
 *
 * x-forwarded-host can take three shapes:
 *   - undefined (no proxy involved)
 *   - a single string (one proxy hop)
 *   - a comma-delimited string when an upstream appended rather than
 *     replaced the header (Node folds duplicate headers this way), or a
 *   string[] in some Express typings
 * In the multi-value case, the leftmost value is the original client-
 * facing host. Take that one in all forms. Exported so that app.ts
 * (clerkMiddleware callback) and this proxy middleware agree on which
 * hostname is canonical — otherwise multi-domain/custom-domain flows
 * break.
 */
export function getClerkProxyHost(req: {
  headers: IncomingHttpHeaders;
}): string | undefined {
  const forwarded = req.headers['x-forwarded-host'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const firstHop = raw?.split(',')[0]?.trim();
  return firstHop || req.headers.host?.trim() || undefined;
}

/** Lit le corps brut de la requête (le proxy est monté avant express.json()). */
async function readBody(req: Parameters<RequestHandler>[0]): Promise<Buffer | undefined> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
  }
  return chunks.length > 0 ? Buffer.concat(chunks) : undefined;
}

export function clerkProxyMiddleware(): RequestHandler {
  // Only run proxy in production — Clerk proxying doesn't work for dev instances
  if (process.env.NODE_ENV !== 'production') {
    return (_req, _res, next) => next();
  }

  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) {
    return (_req, _res, next) => next();
  }

  return (async (req, res, next) => {
    try {
      // req.originalUrl garde le préfixe monté et la query string ;
      // on retire seulement le préfixe du proxy.
      const stripped = (req.originalUrl || req.url).replace(
        new RegExp(`^${CLERK_PROXY_PATH}`),
        '',
      );
      const upstreamUrl = `${CLERK_FAPI}${stripped || '/'}`;

      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers)) {
        const lower = name.toLowerCase();
        if (
          lower === 'host' ||
          lower === 'content-length' ||
          lower === 'accept-encoding' ||
          HOP_BY_HOP.has(lower)
        ) {
          continue;
        }
        if (value === undefined) continue;
        headers.set(name, Array.isArray(value) ? value.join(', ') : value);
      }
      // Pas d'Accept-Encoding : l'amont répond sans compression, donc le
      // corps mis en tampon est l'octet exact renvoyé (pas d'ambiguïté sur
      // la décompression ni sur le Content-Length).
      headers.set('accept-encoding', 'identity');

      const host = getClerkProxyHost(req) || '';
      const proxyUrl = process.env.CLERK_PROXY_URL || `https://${host}${CLERK_PROXY_PATH}`;
      headers.set('Clerk-Proxy-Url', proxyUrl);
      headers.set('Clerk-Secret-Key', secretKey);

      const xff = req.headers['x-forwarded-for'];
      const clientIp =
        (Array.isArray(xff) ? xff[0] : xff)?.split(',')[0]?.trim() ||
        req.socket?.remoteAddress ||
        '';
      if (clientIp) {
        headers.set('X-Forwarded-For', clientIp);
      }

      const method = req.method;
      const hasBody = method !== 'GET' && method !== 'HEAD';
      const body = hasBody ? await readBody(req) : undefined;

      const upstream = await fetch(upstreamUrl, {
        method,
        headers,
        body: body && body.length > 0 ? body : undefined,
        redirect: 'manual',
        signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
      });

      // Relais de la réponse, mise en tampon pour pouvoir renvoyer un
      // Content-Length exact (l'ancien code faisait pareil pour les
      // réponses dynamiques sans longueur connue). Les réponses Clerk
      // sont petites (JSON, JWKS) ; le plus gros élément est le bundle
      // clerk-js (~1 Mo), sans risque pour la mémoire du Worker.
      const outHeaders: Record<string, string> = {};
      upstream.headers.forEach((value, name) => {
        const lower = name.toLowerCase();
        if (
          HOP_BY_HOP.has(lower) ||
          lower === 'content-length' ||
          lower === 'cache-control'
        ) {
          return;
        }
        outHeaders[name] = value;
      });
      // Cookies de session Clerk (plusieurs Set-Cookie possibles).
      const setCookies =
        typeof upstream.headers.getSetCookie === 'function'
          ? upstream.headers.getSetCookie()
          : (() => {
              const single = upstream.headers.get('set-cookie');
              return single ? [single] : [];
            })();

      const buffer = Buffer.from(await upstream.arrayBuffer());
      outHeaders['content-length'] = String(buffer.length);
      if (setCookies.length > 0) {
        res.setHeader('set-cookie', setCookies);
      }
      res.writeHead(upstream.status, outHeaders);
      res.end(buffer);
    } catch (err) {
      // Amont injoignable ou délai dépassé : 502 rapide, jamais de blocage.
      // (On ne journalise pas l'erreur brute : elle pourrait contenir des
      // en-têtes sensibles ; seul le message compte.)
      logger.error(
        { err: err instanceof Error ? err.message : 'unknown' },
        'Clerk proxy failed',
      );
      if (!res.headersSent) {
        res.writeHead(502, { 'content-length': '0', 'cache-control': 'no-store' });
      }
      res.end();
    }
  }) as RequestHandler;
}
