/**
 * Reset nocturne de la démo fixe Santé (Cap, 4 déc. 2026) : restaure la
 * colonne `data` de la clinique `demo:shared` depuis le seed 2026 complet
 * (initialData(true)). UPDATE uniquement : ne crée ni ne supprime aucune
 * ligne. Si la ligne n'existe pas, le script échoue sans rien modifier
 * (elle sera créée au prochain accès anonyme, avec le même seed).
 *
 * Usage (cron 03:00, depuis artifacts/api-server) :
 *   ./node_modules/.bin/esbuild scripts/reset-demo.ts --bundle --platform=node --format=esm --outfile=/tmp/reset-demo-sante.mjs --log-level=error
 *   DATABASE_URL=... node /tmp/reset-demo-sante.mjs
 * L'URL Neon se passe par variable d'environnement (jamais écrite dans un
 * fichier). Le pilote est `pg` direct : pas d'astuce de TLD nécessaire.
 * Sortie 0 = restaurée, 1 = ligne introuvable ou erreur base.
 */
import { eq } from "drizzle-orm";
import { db, clinicsTable } from "@workspace/db";
import { DEMO_OWNER, initialData } from "../src/lib/clinic-data";

const [row] = await db.select({ owner: clinicsTable.owner }).from(clinicsTable).where(eq(clinicsTable.owner, DEMO_OWNER));
if (!row) {
  console.error(`Démo fixe introuvable (owner=${DEMO_OWNER}) : rien n'a été modifié.`);
  process.exit(1);
}
await db.update(clinicsTable).set({ data: initialData(true), updatedAt: new Date() }).where(eq(clinicsTable.owner, DEMO_OWNER));
console.log(`Démo fixe restaurée (owner=${DEMO_OWNER}).`);
process.exit(0);
