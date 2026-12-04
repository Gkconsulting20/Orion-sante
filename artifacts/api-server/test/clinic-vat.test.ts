/**
 * Tests TVA côté données de la clinique : défaut 18 % à la création et
 * reprise des cliniques existantes (sans retoucher leurs factures).
 * + Exercice de démonstration 2025 (Cap, 3 déc. 2026) : année complète
 * janvier–décembre 2025, dates fixes.
 *
 * Lancer depuis la racine du dépôt (tsx, car les imports workspace sans
 * extension ne se résolvent pas avec `node --test` seul) :
 * `./scripts/node_modules/.bin/tsx --test artifacts/api-server/test/clinic-vat.test.ts`
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GetWorkspaceResponse } from "@workspace/api-zod";
import { cashBalance, dashboard, displayMonth, ensureClinicShape, initialData, lastDayOfMonth } from "../src/lib/clinic-data.ts";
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
  it("factures de démonstration 2025 : TVA 18 % ventilée (HT / TVA / TTC)", () => {
    const data = initialData(true);
    assert.equal(data.invoices.length, 228);
    for (const inv of data.invoices) {
      const v = invoiceVat(inv);
      assert.equal(v.legacy, false);
      assert.equal(v.vatRate, 18);
      assert.equal(inv.total, (inv.subtotal ?? 0) + (inv.vatAmount ?? 0));
      assert.equal(v.vatAmount, Math.round((v.subtotal * 18) / 100));
    }
    // Totaux de l'exercice de démonstration 2025.
    assert.equal(data.invoices.reduce((s, i) => s + i.total, 0), 2210730);
    assert.equal(data.invoices.reduce((s, i) => s + (i.subtotal ?? 0), 0), 1873500);
    assert.equal(data.invoices.reduce((s, i) => s + (i.vatAmount ?? 0), 0), 337230);
  });
});

describe("exercice de démonstration 2025", () => {
  it("couvre janvier à décembre 2025, tous les mois", () => {
    const data = initialData(true);
    assert.equal(data.patients.length, 15);
    assert.equal(data.visits.length, 240);
    const months = new Set(data.visits.map((v) => v.scheduledAt.slice(0, 7)));
    assert.equal(months.size, 12);
    assert.equal(data.invoices.filter((i) => i.createdAt.startsWith("2025-01")).length, 19);
    assert.equal(data.invoices.filter((i) => i.createdAt.startsWith("2025-12")).length, 18);
  });
  it("patients : consentements écrit, oral et absent", () => {
    const data = initialData(true);
    const methods = new Set(data.patients.filter((p) => p.consentGiven).map((p) => p.consentMethod));
    assert.ok(methods.has("écrit"));
    assert.ok(methods.has("oral"));
    assert.ok(data.patients.some((p) => !p.consentGiven));
  });
  it("visites : terminées, annulées, en attente et planifiée", () => {
    const data = initialData(true);
    const statuses = new Set(data.visits.map((v) => v.status));
    for (const s of ["completed", "cancelled", "waiting", "scheduled"]) assert.ok(statuses.has(s));
  });
  it("factures : 2 partielles, 2 impayées, le reste soldé", () => {
    const data = initialData(true);
    assert.equal(data.invoices.filter((i) => i.status === "partial").length, 2);
    assert.equal(data.invoices.filter((i) => i.status === "unpaid").length, 2);
    assert.equal(data.invoices.filter((i) => i.status === "paid").length, 224);
    assert.ok(data.invoices.reduce((s, i) => s + i.total - i.paid, 0) > 0);
  });
  it("règlements : les 4 modes, chaque règlement correspond à sa facture", () => {
    const data = initialData(true);
    const methods = new Set(data.payments.map((p) => p.method));
    for (const m of ["cash", "tmoney", "flooz", "bank"]) assert.ok(methods.has(m));
    for (const inv of data.invoices) {
      const sum = data.payments.filter((p) => p.invoiceId === inv.id).reduce((s, p) => s + p.amount, 0);
      assert.equal(sum, inv.paid);
    }
    assert.equal(data.payments.reduce((s, p) => s + p.amount, 0), 2173266);
  });
  it("dépenses : tous les mois, TVA déductible renseignée, jamais plus que le montant", () => {
    const data = initialData(true);
    const months = new Set(data.expenses.map((e) => e.createdAt.slice(0, 7)));
    assert.equal(months.size, 12);
    assert.equal(data.expenses.reduce((s, e) => s + (e.vatAmount ?? 0), 0), 99900);
    for (const e of data.expenses) assert.ok((e.vatAmount ?? 0) <= e.amount);
  });
  it("caisse de décembre : ouverte, fond de caisse positif, circuit bouclé", () => {
    const data = initialData(true);
    assert.equal(data.cashSession.isOpen, true);
    assert.equal(data.cashSession.openedAt, "2025-12-01T06:00:00.000Z");
    assert.equal(data.cashSession.openingBalance, 440120);
    assert.ok(cashBalance(data) >= 0);
    assert.equal(cashBalance(data), 487350);
  });
  it("équipe : les 4 rôles sont présents", () => {
    const data = initialData(true);
    const roles = new Set(data.members.map((m) => m.role));
    for (const r of ["owner", "doctor", "secretary", "accountant"]) assert.ok(roles.has(r));
  });
  it("tableau de bord : patients et reste à recouvrer visibles", () => {
    const data = initialData(true);
    const d = dashboard(data);
    assert.equal(d.patientsTotal, 15);
    assert.equal(d.unpaidTotal, 37464);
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
  it("la démo 2025 se parse", () => {
    const data = initialData(true);
    const parsed = GetWorkspaceResponse.parse({ ...data, isDemo: true, role: "owner" });
    assert.equal(parsed.settings.vatRate, 18);
    assert.equal(parsed.invoices.length, 228);
    assert.equal(parsed.patients.length, 15);
    assert.equal(parsed.visits.length, 240);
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

describe("retombée tableau de bord — dernier mois avec des données (Cap, 3 déc. 2026)", () => {
  it("démo 2025 : le tableau de bord retombe sur déc. 2025 (pas 0)", () => {
    const data = initialData(true);
    const d = dashboard(data);
    assert.equal(d.month, "2025-12");
    assert.equal(d.monthIsFallback, true);
    assert.equal(d.receiptsMonth, 208565);
    assert.equal(d.expensesMonth, 105000);
  });
  it("démo 2025 : le graphique couvre les 7 derniers jours de déc. 2025", () => {
    const data = initialData(true);
    const d = dashboard(data);
    assert.deepEqual(d.revenue.map((r) => r.date), ["2025-12-25", "2025-12-26", "2025-12-27", "2025-12-28", "2025-12-29", "2025-12-30", "2025-12-31"]);
    assert.equal(d.revenue.reduce((s, r) => s + r.receipts, 0), 11800);
    assert.equal(d.revenue.reduce((s, r) => s + r.expenses, 0), 60000);
    assert.equal(d.services.reduce((s, x) => s + x.amount, 0), 208565);
    assert.equal(d.services.reduce((s, x) => s + x.count, 0), 18);
  });
  it("démo 2025 : le mois de retombée survit au parsing du workspace", () => {
    const data = initialData(true);
    const parsed = GetWorkspaceResponse.parse({ ...data, isDemo: true, role: "owner", dashboard: dashboard(data) });
    assert.equal(parsed.dashboard?.month, "2025-12");
    assert.equal(parsed.dashboard?.monthIsFallback, true);
    assert.equal(parsed.dashboard?.receiptsMonth, 208565);
  });
  it("clinique avec activité ce mois-ci : aucune retombée", () => {
    const data = initialData(true);
    data.payments.push({ ...data.payments[0]!, createdAt: new Date().toISOString(), amount: 12345 });
    const d = dashboard(data);
    assert.equal(d.monthIsFallback, false);
    assert.equal(d.month, new Date().toISOString().slice(0, 7));
    assert.equal(d.receiptsMonth, 12345);
  });
  it("clinique avec activité ancienne seulement : retombée sur ce mois-là", () => {
    const data = initialData(false, "user:test");
    data.payments.push({ ...initialData(true).payments[0]!, createdAt: "2026-10-15T10:00:00.000Z", amount: 7000 });
    assert.deepEqual(displayMonth(data), { month: "2026-10", isFallback: true });
    assert.equal(dashboard(data).receiptsMonth, 7000);
  });
  it("clinique vide : pas de retombée, mois courant", () => {
    const data = initialData(false, "user:test");
    assert.deepEqual(displayMonth(data), { month: new Date().toISOString().slice(0, 7), isFallback: false });
    assert.equal(dashboard(data).receiptsMonth, 0);
  });
  it("lastDayOfMonth : fin de mois, février non bissextile", () => {
    assert.equal(lastDayOfMonth("2025-12"), "2025-12-31");
    assert.equal(lastDayOfMonth("2026-02"), "2026-02-28");
    assert.equal(lastDayOfMonth("2026-01"), "2026-01-31");
  });
});
