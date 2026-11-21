/**
 * Tests TVA côté données de la clinique : défaut 18 % à la création et
 * reprise des cliniques existantes (sans retoucher leurs factures).
 *
 * Lancer depuis la racine du dépôt (tsx, car les imports workspace sans
 * extension ne se résolvent pas avec `node --test` seul) :
 * `./scripts/node_modules/.bin/tsx --test artifacts/api-server/test/clinic-vat.test.ts`
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GetWorkspaceResponse } from "@workspace/api-zod";
import { ensureClinicShape, initialData } from "../src/lib/clinic-data.ts";
import { invoiceVat } from "../src/lib/vat.ts";

describe("TVA à la création de la clinique", () => {
  it("nouvelle clinique : taux 18 % par défaut", () => {
    const data = initialData(false, "user:test");
    assert.equal(data.settings.vatRate, 18);
  });
  it("clinique de démonstration : taux 18 % par défaut", () => {
    const data = initialData(true);
    assert.equal(data.settings.vatRate, 18);
  });
  it("factures de démonstration : antérieures à la TVA, historique intact (TVA 0)", () => {
    const data = initialData(true);
    assert.ok(data.invoices.length > 0);
    for (const inv of data.invoices) {
      const v = invoiceVat(inv);
      assert.equal(v.legacy, true);
      assert.equal(v.vatAmount, 0);
      assert.equal(v.subtotal, inv.total);
    }
    // Total des factures de démonstration, inchangé par l'ajout de la TVA.
    assert.equal(data.invoices.reduce((s, i) => s + i.total, 0), 105000);
  });
});

describe("compatibilité — parsing du workspace (anciennes cliniques)", () => {
  it("une clinique stockée avant la TVA (sans vatRate, factures sans ventilation) se parse et prend 18 %", () => {
    const data = initialData(false, "user:test");
    // @ts-expect-error simulation d'une clinique stockée avant la TVA
    delete data.settings.vatRate;
    ensureClinicShape(data, "user:test");
    const parsed = GetWorkspaceResponse.parse({ ...data, isDemo: false, role: "owner" });
    assert.equal(parsed.settings.vatRate, 18);
    assert.equal(parsed.invoices.length, 0);
  });
  it("la démo se parse avec ses factures antérieures intactes", () => {
    const data = initialData(true);
    const parsed = GetWorkspaceResponse.parse({ ...data, isDemo: true, role: "owner" });
    assert.equal(parsed.settings.vatRate, 18);
    assert.equal(parsed.invoices.length, 7);
  });
});

describe("ensureClinicShape — cliniques créées avant la TVA", () => {
  it("ajoute le défaut 18 % quand le taux est absent", () => {
    const data = initialData(false, "user:test");
    // @ts-expect-error simulation d'une clinique stockée avant la TVA
    delete data.settings.vatRate;
    ensureClinicShape(data, "user:test");
    assert.equal(data.settings.vatRate, 18);
  });
  it("conserve le taux 0 % d'une clinique exonérée", () => {
    const data = initialData(false, "user:test");
    data.settings.vatRate = 0;
    ensureClinicShape(data, "user:test");
    assert.equal(data.settings.vatRate, 0);
  });
  it("conserve un taux personnalisé (10 %)", () => {
    const data = initialData(false, "user:test");
    data.settings.vatRate = 10;
    ensureClinicShape(data, "user:test");
    assert.equal(data.settings.vatRate, 10);
  });
});
