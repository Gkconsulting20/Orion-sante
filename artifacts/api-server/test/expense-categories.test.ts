/**
 * Catégories de dépenses configurables par clinique (Cap, 11 déc. 2026) :
 * défauts à la création, reprise des anciennes cliniques, validation
 * (nom non vide, pas de doublon), démo inchangée.
 *
 * Lancer depuis la racine du dépôt :
 * `./scripts/node_modules/.bin/tsx --test artifacts/api-server/test/expense-categories.test.ts`
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GetWorkspaceResponse } from "@workspace/api-zod";
import {
  DEFAULT_EXPENSE_CATEGORIES,
  ensureClinicShape,
  expenseCategoriesOf,
  initialData,
  normalizeExpenseCategories,
  removedUsedExpenseCategories,
} from "../src/lib/clinic-data.ts";

describe("catégories de dépenses — défauts", () => {
  it("nouvelle clinique : les 5 catégories par défaut", () => {
    const data = initialData(false, "user:test");
    assert.deepEqual(data.settings.expenseCategories, DEFAULT_EXPENSE_CATEGORIES);
    assert.deepEqual(
      data.settings.expenseCategories?.map((c) => c.name),
      ["Consommables", "Salaires", "Eau / électricité", "Équipement", "Autre"],
    );
  });

  it("démo : catégories par défaut et toutes les dépenses y appartiennent", () => {
    const data = initialData(true);
    assert.deepEqual(data.settings.expenseCategories, DEFAULT_EXPENSE_CATEGORIES);
    const ids = new Set(DEFAULT_EXPENSE_CATEGORIES.map((c) => c.id));
    assert.ok(data.expenses.length > 0);
    for (const expense of data.expenses) assert.ok(ids.has(expense.category));
    assert.equal(data.patients.length, 15);
    assert.equal(data.invoices.length, 228);
    assert.equal(data.visits.length, 245);
  });

  it("ancienne clinique sans catégories : défauts ajoutés, dépenses conservées", () => {
    const data = initialData(false, "user:test");
    delete data.settings.expenseCategories;
    data.expenses.push({
      id: "exp-1", label: "Loyer", supplier: "", category: "other",
      amount: 100000, method: "bank", vatAmount: 0, createdAt: "2026-01-05T09:00:00.000Z",
    });
    ensureClinicShape(data, "user:test");
    assert.deepEqual(data.settings.expenseCategories, DEFAULT_EXPENSE_CATEGORIES);
    assert.equal(data.expenses[0]?.category, "other");
    const parsed = GetWorkspaceResponse.parse({ ...data, isDemo: false, role: "owner" });
    assert.deepEqual(parsed.settings.expenseCategories, DEFAULT_EXPENSE_CATEGORIES);
  });
});

describe("catégories de dépenses — validation", () => {
  it("accepte des catégories définies par la clinique et nettoie les espaces", () => {
    assert.deepEqual(
      normalizeExpenseCategories([
        { id: "loyer", name: " Loyer " },
        { id: "assurance", name: "Assurance" },
      ]),
      [
        { id: "loyer", name: "Loyer" },
        { id: "assurance", name: "Assurance" },
      ],
    );
  });

  it("refuse liste vide, nom vide, doublons d'identifiant et de nom", () => {
    assert.equal(normalizeExpenseCategories([]), null);
    assert.equal(normalizeExpenseCategories([{ id: "x", name: "  " }]), null);
    assert.equal(normalizeExpenseCategories([
      { id: "x", name: "Loyer" },
      { id: "x", name: "Assurance" },
    ]), null);
    assert.equal(normalizeExpenseCategories([
      { id: "a", name: "Loyer" },
      { id: "b", name: " loyer " },
    ]), null);
    assert.equal(normalizeExpenseCategories("Loyer"), null);
  });

  it("conserve les catégories personnalisées d'une clinique existante", () => {
    const data = initialData(false, "user:test");
    data.settings.expenseCategories = [{ id: "loyer", name: "Loyer du local" }];
    ensureClinicShape(data, "user:test");
    assert.deepEqual(expenseCategoriesOf(data), [{ id: "loyer", name: "Loyer du local" }]);
  });

  it("signale le retrait d'une catégorie utilisée, pas celui d'une inutilisée", () => {
    const data = initialData(false, "user:test");
    data.expenses.push({
      id: "exp-1", label: "Loyer", supplier: "", category: "other",
      amount: 100000, method: "bank", vatAmount: 0, createdAt: "2026-01-05T09:00:00.000Z",
    });
    const withoutOther = DEFAULT_EXPENSE_CATEGORIES.filter((c) => c.id !== "other");
    assert.deepEqual(removedUsedExpenseCategories(data, withoutOther), [{ id: "other", name: "Autre" }]);
    const withoutEquipment = DEFAULT_EXPENSE_CATEGORIES.filter((c) => c.id !== "equipment");
    assert.deepEqual(removedUsedExpenseCategories(data, withoutEquipment), []);
    const renamed = DEFAULT_EXPENSE_CATEGORIES.map((c) => c.id === "other" ? { ...c, name: "Loyer et charges" } : c);
    assert.deepEqual(removedUsedExpenseCategories(data, renamed), []);
  });
});
