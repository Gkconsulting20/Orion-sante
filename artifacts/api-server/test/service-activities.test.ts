/**
 * Services / activités configurables par clinique (Cap, 11 déc. 2026) :
 * défauts (dont Radiologie), ajout libre, renommage propagé à
 * l'historique, retrait d'un service utilisé refusé, dépenses
 * rattachées à une activité, démo inchangée (15/228/245).
 *
 * Lancer depuis la racine du dépôt :
 * `./scripts/node_modules/.bin/tsx --test artifacts/api-server/test/service-activities.test.ts`
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GetWorkspaceResponse } from "@workspace/api-zod";
import {
  DEFAULT_SERVICES,
  applyServiceRenames,
  ensureClinicShape,
  initialData,
  isConfiguredService,
  normalizeServices,
  removedUsedServices,
} from "../src/lib/clinic-data.ts";

describe("services — défauts et démo", () => {
  it("nouvelle clinique : services par défaut, dont Radiologie", () => {
    const data = initialData(false, "user:test");
    assert.deepEqual(data.settings.services, DEFAULT_SERVICES);
    assert.ok(data.settings.services.some((s) => s.name === "Radiologie"));
  });

  it("démo : Radiologie présente et utilisée, comptes inchangés", () => {
    const data = initialData(true);
    assert.equal(data.patients.length, 15);
    assert.equal(data.invoices.length, 228);
    assert.equal(data.visits.length, 245);
    assert.ok(data.settings.services.some((s) => s.name === "Radiologie"));
    assert.ok(data.visits.some((v) => v.service === "Radiologie"));
    assert.ok(data.invoices.some((i) => i.service === "Radiologie"));
    // Dépenses directes rattachées ; charges générales non affectées.
    assert.ok(data.expenses.some((e) => e.service === "Radiologie"));
    assert.ok(data.expenses.some((e) => !e.service));
    const parsed = GetWorkspaceResponse.parse({ ...data, isDemo: true, role: "owner" });
    assert.equal(parsed.invoices.length, 228);
  });

  it("ancienne clinique sans service : défauts restaurés", () => {
    const data = initialData(false, "user:test");
    data.settings.services = [];
    ensureClinicShape(data, "user:test");
    assert.deepEqual(data.settings.services, DEFAULT_SERVICES);
  });
});

describe("services — validation", () => {
  it("accepte un service ajouté par la clinique et nettoie les espaces", () => {
    assert.deepEqual(
      normalizeServices([
        { id: "radio", name: " Radiologie ", price: 15000 },
        { id: "mater", name: "Maternité", price: 25000 },
      ]),
      [
        { id: "radio", name: "Radiologie", price: 15000 },
        { id: "mater", name: "Maternité", price: 25000 },
      ],
    );
  });

  it("refuse liste vide, nom vide, doublons et prix invalides", () => {
    assert.equal(normalizeServices([]), null);
    assert.equal(normalizeServices([{ id: "x", name: "  ", price: 1000 }]), null);
    assert.equal(normalizeServices([
      { id: "x", name: "Radiologie", price: 1000 },
      { id: "x", name: "Maternité", price: 1000 },
    ]), null);
    assert.equal(normalizeServices([
      { id: "a", name: "Radiologie", price: 1000 },
      { id: "b", name: " radiologie ", price: 1000 },
    ]), null);
    assert.equal(normalizeServices([{ id: "a", name: "Radiologie", price: -1 }]), null);
    assert.equal(normalizeServices([{ id: "a", name: "Radiologie", price: 10.5 }]), null);
  });
});

describe("services — historique protégé", () => {
  it("signale le retrait d'un service utilisé, pas celui d'un inutilisé", () => {
    const data = initialData(true);
    const withoutRadio = data.settings.services.filter((s) => s.name !== "Radiologie");
    assert.deepEqual(removedUsedServices(data, withoutRadio).map((s) => s.name), ["Radiologie"]);
    const withExtra = [...data.settings.services, { id: "mater", name: "Maternité", price: 25000 }];
    assert.deepEqual(removedUsedServices(data, withExtra), []);
    assert.deepEqual(removedUsedServices(data, data.settings.services), []);
  });

  it("le renommage se propage aux consultations, factures et dépenses", () => {
    const data = initialData(true);
    const next = data.settings.services.map((s) =>
      s.name === "Radiologie" ? { ...s, name: "Imagerie et radiologie" } : s);
    const changed = applyServiceRenames(data, next);
    assert.ok(changed > 0);
    assert.ok(data.visits.some((v) => v.service === "Imagerie et radiologie"));
    assert.ok(data.invoices.some((i) => i.service === "Imagerie et radiologie"));
    assert.ok(data.expenses.some((e) => e.service === "Imagerie et radiologie"));
    assert.ok(!data.visits.some((v) => v.service === "Radiologie"));
    assert.equal(data.patients.length, 15);
    assert.equal(data.invoices.length, 228);
    assert.equal(data.visits.length, 245);
  });

  it("isConfiguredService reconnaît les services définis, casse ignorée", () => {
    const data = initialData(false, "user:test");
    assert.equal(isConfiguredService(data, "radiologie"), true);
    assert.equal(isConfiguredService(data, "Maternité"), false);
  });
});
