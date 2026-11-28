'use strict';

/**
 * Remplacement allégé de mime-db pour le Worker Cloudflare uniquement
 * (alias wrangler dans wrangler.jsonc ; le build Node garde le vrai
 * mime-db). mime-db pèse ~228 Ko (toute la base des types MIME) et n'est
 * utilisée dans le Worker que par mime-types, lui-même appelé par
 * type-is (body-parser : détection application/json / urlencoded) et par
 * send (fichiers statiques — jamais utilisé : les statiques sont servis
 * par Workers Static Assets, pas par le Worker). Ce stub ne garde que les
 * types que l'API rencontre : JSON, formulaires, texte, HTML/CSS/JS et
 * les images et documents courants. Tout type absent se comporte comme
 * avant pour un type inconnu (lookup -> false, charset -> false sauf
 * text/* -> UTF-8, géré par mime-types lui-même).
 *
 * Format : même forme que mime-db (clé = type MIME, avec `source`,
 * `charset` et `extensions`), car mime-types itère les clés au chargement.
 */

module.exports = {
  'application/json': { source: 'iana', charset: 'UTF-8', compressible: true, extensions: ['json', 'map'] },
  'application/x-www-form-urlencoded': { source: 'iana', compressible: true, extensions: [] },
  'multipart/form-data': { source: 'iana', compressible: false, extensions: [] },
  'text/html': { source: 'iana', charset: 'UTF-8', compressible: true, extensions: ['html', 'htm', 'shtml'] },
  'text/css': { source: 'iana', charset: 'UTF-8', compressible: true, extensions: ['css'] },
  'text/plain': { source: 'iana', charset: 'UTF-8', compressible: true, extensions: ['txt', 'text', 'conf', 'log'] },
  'text/csv': { source: 'iana', charset: 'UTF-8', compressible: true, extensions: ['csv'] },
  'text/xml': { source: 'iana', charset: 'UTF-8', compressible: true, extensions: ['xml'] },
  'application/xml': { source: 'iana', charset: 'UTF-8', compressible: true, extensions: ['xml', 'xsl', 'xsd'] },
  'application/javascript': { source: 'iana', charset: 'UTF-8', compressible: true, extensions: ['js', 'mjs'] },
  'text/javascript': { source: 'iana', charset: 'UTF-8', compressible: true, extensions: ['js', 'mjs'] },
  'application/pdf': { source: 'iana', compressible: false, extensions: ['pdf'] },
  'application/zip': { source: 'iana', compressible: false, extensions: ['zip'] },
  'application/octet-stream': { source: 'iana', compressible: false, extensions: ['bin'] },
  'image/png': { source: 'iana', compressible: false, extensions: ['png'] },
  'image/jpeg': { source: 'iana', compressible: false, extensions: ['jpg', 'jpeg'] },
  'image/gif': { source: 'iana', compressible: false, extensions: ['gif'] },
  'image/svg+xml': { source: 'iana', compressible: true, extensions: ['svg'] },
  'image/webp': { source: 'iana', compressible: false, extensions: ['webp'] },
  'image/x-icon': { source: 'iana', compressible: false, extensions: ['ico'] },
  'font/woff': { source: 'iana', compressible: false, extensions: ['woff'] },
  'font/woff2': { source: 'iana', compressible: false, extensions: ['woff2'] },
  'audio/mpeg': { source: 'iana', compressible: false, extensions: ['mp3'] },
  'video/mp4': { source: 'iana', compressible: false, extensions: ['mp4'] },
};
