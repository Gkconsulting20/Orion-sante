'use strict';

/**
 * Remplacement allégé d'iconv-lite pour le Worker Cloudflare uniquement
 * (alias wrangler dans wrangler.jsonc ; le build Node garde le vrai
 * iconv-lite). iconv-lite pèse ~540 Ko dans le Worker, pour une seule
 * utilisation : décoder les corps de requête JSON (body-parser / raw-body),
 * toujours en UTF-8 côté frontend (fetch JSON). Ce stub ne supporte que
 * les encodages UTF-8 / ASCII / Latin-1 / UCS-2 : tout autre charset
 * retourne 415 « unsupported », comme avant pour un encodage inconnu
 * d'iconv-lite — les corps non UTF-8 ne sont pas acceptés par l'API.
 *
 * API couverte (seules fonctions appelées par raw-body et body-parser) :
 * - encodingExists(encoding)
 * - decode(buffer, encoding)
 * - getDecoder(encoding) -> { write(chunk), end(chunk?) }
 */

const { StringDecoder } = require('node:string_decoder');

function normalize(encoding) {
  const enc = String(encoding || '').toLowerCase().replace(/_/g, '-');
  switch (enc) {
    case 'utf-8':
    case 'utf8':
      return 'utf8';
    case 'ascii':
      return 'ascii';
    case 'latin1':
    case 'binary':
    case 'iso-8859-1':
      return 'latin1';
    case 'ucs-2':
    case 'ucs2':
      return 'ucs2';
    case 'utf-16le':
      return 'utf16le';
    default:
      return null;
  }
}

function encodingExists(encoding) {
  return normalize(encoding) !== null;
}

function decode(buffer, encoding) {
  const nodeEncoding = normalize(encoding);
  if (!nodeEncoding) throw new Error('Encoding not recognized: ' + encoding);
  return Buffer.from(buffer).toString(nodeEncoding);
}

function getDecoder(encoding) {
  const nodeEncoding = normalize(encoding);
  if (!nodeEncoding) throw new Error('Encoding not recognized: ' + encoding);
  return new StringDecoder(nodeEncoding);
}

module.exports = { encodingExists, decode, getDecoder };
