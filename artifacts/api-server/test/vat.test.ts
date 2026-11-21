/**
 * Tests TVA — décision de Cap (21 nov. 2026) : taux de la clinique 0 % / 18 %
 * / personnalisé, défaut 18 % ; lignes HT, TTC = HT + TVA.
 *
 * Lancer depuis la racine du dépôt : `node --test artifacts/api-server/test/vat.test.ts`
 * (Node 24, type-stripping natif — aucune suite de tests n'existait avant).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_VAT_RATE,
  computeInvoiceTotals,
  expenseVatAmount,
  invoiceVat,
  normalizeVatRate,
} from "../src/lib/vat.ts";

describe("normalizeVatRate — défaut 18 %", () => {
  it("conserve un taux valide", () => {
    assert.equal(normalizeVatRate(18), 18);
    assert.equal(normalizeVatRate(0), 0);
    assert.equal(normalizeVatRate(10), 10);
    assert.equal(normalizeVatRate(5.5), 5.5);
  });
  it("retombe sur 18 % si absent ou invalide", () => {
    assert.equal(normalizeVatRate(undefined), DEFAULT_VAT_RATE);
    assert.equal(normalizeVatRate(null), DEFAULT_VAT_RATE);
    assert.equal(normalizeVatRate(Number.NaN), DEFAULT_VAT_RATE);
    assert.equal(normalizeVatRate(-5), DEFAULT_VAT_RATE);
    assert.equal(normalizeVatRate(150), DEFAULT_VAT_RATE);
    assert.equal(DEFAULT_VAT_RATE, 18);
  });
});

describe("computeInvoiceTotals — HT / TVA / TTC", () => {
  const lines = [
    { quantity: 2, unitPrice: 5000 },
    { quantity: 1, unitPrice: 7500 },
  ]; // HT = 17 500

  it("clinique à 18 % (défaut) : TVA 3 150, TTC 20 650", () => {
    assert.deepEqual(computeInvoiceTotals(lines, 18), {
      subtotal: 17500, vatRate: 18, vatAmount: 3150, total: 20650,
    });
  });
  it("clinique à 0 % : facture sans TVA, TTC = HT", () => {
    assert.deepEqual(computeInvoiceTotals(lines, 0), {
      subtotal: 17500, vatRate: 0, vatAmount: 0, total: 17500,
    });
  });
  it("clinique à taux personnalisé 10 % : TVA 1 750, TTC 19 250", () => {
    assert.deepEqual(computeInvoiceTotals(lines, 10), {
      subtotal: 17500, vatRate: 10, vatAmount: 1750, total: 19250,
    });
  });
  it("taux absent : défaut 18 %", () => {
    assert.equal(computeInvoiceTotals(lines, undefined).vatRate, 18);
    assert.equal(computeInvoiceTotals(lines, undefined).total, 20650);
  });
  it("arrondit la TVA au franc près (999 HT à 18 % → 180)", () => {
    assert.deepEqual(computeInvoiceTotals([{ quantity: 1, unitPrice: 999 }], 18), {
      subtotal: 999, vatRate: 18, vatAmount: 180, total: 1179,
    });
  });
});

describe("invoiceVat — factures antérieures à la TVA", () => {
  it("facture ventilée : reprend HT / taux / TVA stockés", () => {
    assert.deepEqual(
      invoiceVat({ total: 20650, subtotal: 17500, vatRate: 18, vatAmount: 3150 }),
      { subtotal: 17500, vatRate: 18, vatAmount: 3150, legacy: false },
    );
  });
  it("facture antérieure (sans ventilation) : total = HT = TTC, TVA 0 — historique intact", () => {
    assert.deepEqual(
      invoiceVat({ total: 15000 }),
      { subtotal: 15000, vatRate: null, vatAmount: 0, legacy: true },
    );
  });
});

describe("expenseVatAmount — TVA déductible", () => {
  it("reprend le montant renseigné, 0 sinon", () => {
    assert.equal(expenseVatAmount({ vatAmount: 1200 }), 1200);
    assert.equal(expenseVatAmount({}), 0);
    assert.equal(expenseVatAmount({ vatAmount: 0 }), 0);
  });
});
