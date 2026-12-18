/**
 * Espace personnel du commercial Orion Santé (18 déc. 2026) : code court
 * dicible, rattachement par code ou ancien lien, cloisonnement strict
 * (ses cliniques et commissions uniquement, aucun patient), commission due
 * seulement après paiement réel confirmé.
 *
 * Lancer depuis la racine du dépôt :
 * `./scripts/node_modules/.bin/tsx --test artifacts/api-server/test/commercial-space.test.ts`
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  commercialSpaceFor,
  commissionStatusOf,
  ensureCommercialShape,
  generateSalespersonCode,
  initialPlatformData,
  normalizeSalespersonCode,
  salespersonForRef,
  salespersonForUser,
  type PlatformData,
} from "../src/lib/platform-data.ts";

function fixture(): PlatformData {
  const data = initialPlatformData();
  // Deux commerciaux, chacun avec sa clinique ; une troisième sans commercial.
  data.salespeople.push(
    { id: "sp-a", firstName: "Afi", lastName: "Mensah", email: "afi@example.tg", phone: "", region: "", commissionRate: 10, monthlyGoal: 0, active: true, code: "MENS01", userId: "user_aaa" },
    { id: "sp-b", firstName: "Kossi", lastName: "Lawson", email: "kossi@example.tg", phone: "", region: "", commissionRate: 10, monthlyGoal: 0, active: true, code: "LAWS01", userId: "user_bbb" },
  );
  data.clients.push(
    { id: "cl-a", clinicName: "Clinique A", contactName: "Contact A", email: "", phone: "+228 90 00 00 01", status: "active", source: "commercial", commercialId: "sp-a", ownerId: "user:clinic-a", planId: "plan-clinique", planAmount: 9900, createdAt: "2026-12-18T00:00:00.000Z", lastLoginAt: "" },
    { id: "cl-b", clinicName: "Clinique B", contactName: "Contact B", email: "", phone: "+228 90 00 00 02", status: "trial", source: "commercial", commercialId: "sp-b", ownerId: "user:clinic-b", planId: "plan-trial", planAmount: 0, createdAt: "2026-12-18T00:00:00.000Z", lastLoginAt: "" },
  );
  data.sales.push(
    { id: "sale-a1", clientId: "cl-a", commercialId: "sp-a", source: "commercial", amount: 99000, commission: 9900, status: "confirmée", createdAt: "2026-12-18T00:00:00.000Z", label: "Abonnement Clinique — 12 mois", commissionDueDate: "2027-02-18", paymentConfirmedAt: "", commissionPaidAt: "" },
    { id: "sale-a2", clientId: "cl-a", commercialId: "sp-a", source: "commercial", amount: 99000, commission: 9900, status: "confirmée", createdAt: "2026-12-18T00:00:00.000Z", label: "Abonnement Clinique — 12 mois", commissionDueDate: "2026-12-18", paymentConfirmedAt: "2026-12-18T10:00:00.000Z", commissionPaidAt: "" },
    { id: "sale-a3", clientId: "cl-a", commercialId: "sp-a", source: "commercial", amount: 99000, commission: 9900, status: "confirmée", createdAt: "2026-12-18T00:00:00.000Z", label: "Abonnement Clinique — 12 mois", commissionDueDate: "2026-12-18", paymentConfirmedAt: "2026-12-18T10:00:00.000Z", commissionPaidAt: "2026-12-18T11:00:00.000Z" },
    { id: "sale-b1", clientId: "cl-b", commercialId: "sp-b", source: "commercial", amount: 99000, commission: 9900, status: "confirmée", createdAt: "2026-12-18T00:00:00.000Z", label: "Abonnement Clinique — 12 mois", commissionDueDate: "2027-02-18", paymentConfirmedAt: "", commissionPaidAt: "" },
  );
  data.activityReports = [
    { id: "rep-a", commercialId: "sp-a", commercialName: "Afi Mensah", date: "2026-12-18", visits: 3, calls: 5, trials: 1, notes: "Note A", createdAt: "2026-12-18T12:00:00.000Z" },
    { id: "rep-b", commercialId: "sp-b", commercialName: "Kossi Lawson", date: "2026-12-18", visits: 2, calls: 2, trials: 0, notes: "Note B", createdAt: "2026-12-18T12:00:00.000Z" },
  ];
  return data;
}

describe("code court dicible", () => {
  it("généré depuis le nom, unique, 6 caractères", () => {
    const data = fixture();
    assert.equal(generateSalespersonCode(data, "Afi", "Mensah"), "MENS02"); // MENS01 déjà pris
    assert.equal(generateSalespersonCode(data, "Élodie", "D'Agostino"), "DAGO01");
  });
  it("normalisation du code saisi par l'admin", () => {
    assert.equal(normalizeSalespersonCode(" agbe01 "), "AGBE01");
    assert.equal(normalizeSalespersonCode("ab"), null);
    assert.equal(normalizeSalespersonCode("AGBE-01"), null);
  });
  it("anciennes fiches complétées une fois, idempotent", () => {
    const data = initialPlatformData();
    delete data.salespeople[0].code;
    delete data.salespeople[0].userId;
    delete data.activityReports;
    assert.equal(ensureCommercialShape(data), true);
    assert.equal(data.salespeople[0].code, "AGBE01");
    assert.equal(data.salespeople[0].userId, "");
    assert.deepEqual(data.activityReports, []);
    assert.equal(ensureCommercialShape(data), false);
  });
});

describe("rattachement d'un essai", () => {
  it("par code court, insensible à la casse", () => {
    const data = fixture();
    assert.equal(salespersonForRef(data, "mens01")?.id, "sp-a");
    assert.equal(salespersonForRef(data, " LAWS01 ")?.id, "sp-b");
  });
  it("ancien lien avec identifiant interne toujours accepté", () => {
    const data = fixture();
    assert.equal(salespersonForRef(data, "sp-a")?.id, "sp-a");
  });
  it("inconnu ou inactif : aucun rattachement", () => {
    const data = fixture();
    assert.equal(salespersonForRef(data, "XXXX99"), undefined);
    data.salespeople.find((s) => s.id === "sp-a")!.active = false;
    assert.equal(salespersonForRef(data, "MENS01"), undefined);
  });
});

describe("accès à l'espace personnel", () => {
  it("seul le compte lié à une fiche active entre", () => {
    const data = fixture();
    assert.equal(salespersonForUser(data, "user_aaa")?.id, "sp-a");
    assert.equal(salespersonForUser(data, "user_inconnu"), undefined);
    assert.equal(salespersonForUser(data, null), undefined);
    data.salespeople.find((s) => s.id === "sp-a")!.active = false;
    assert.equal(salespersonForUser(data, "user_aaa"), undefined);
  });
});

describe("cloisonnement de l'espace personnel", () => {
  it("le commercial A ne voit que sa clinique, ses commissions, ses rapports", () => {
    const data = fixture();
    const spA = salespersonForUser(data, "user_aaa")!;
    const space = commercialSpaceFor(data, spA);
    assert.deepEqual(space.clinics.map((c) => c.clinicName), ["Clinique A"]);
    assert.deepEqual(space.commissions.map((c) => c.id).sort(), ["sale-a1", "sale-a2", "sale-a3"]);
    assert.deepEqual(space.activityReports.map((r) => r.id), ["rep-a"]);
    const serialized = JSON.stringify(space);
    assert.ok(!serialized.includes("Clinique B"));
    assert.ok(!serialized.includes("Note B"));
    assert.ok(!serialized.includes("patient"));
  });
  it("le commercial B ne voit rien de A", () => {
    const data = fixture();
    const space = commercialSpaceFor(data, salespersonForUser(data, "user_bbb")!);
    assert.deepEqual(space.clinics.map((c) => c.clinicName), ["Clinique B"]);
    assert.equal(space.clinicsTrial, 1);
    assert.equal(space.commissionUpcoming, 9900);
    assert.equal(space.commissionDue, 0);
  });
});

describe("commission due seulement après paiement réel", () => {
  it("à venir / due / payée selon confirmation et versement", () => {
    const data = fixture();
    const byId = (id: string) => data.sales.find((s) => s.id === id)!;
    assert.equal(commissionStatusOf(byId("sale-a1")), "a_venir");
    assert.equal(commissionStatusOf(byId("sale-a2")), "due");
    assert.equal(commissionStatusOf(byId("sale-a3")), "payee");
    // Ancienne vente sans les champs : à venir, jamais due d'office.
    assert.equal(commissionStatusOf({ ...byId("sale-a1"), paymentConfirmedAt: undefined, commissionPaidAt: undefined }), "a_venir");
  });
  it("totaux séparés : due, payée, à venir", () => {
    const data = fixture();
    const space = commercialSpaceFor(data, salespersonForUser(data, "user_aaa")!);
    assert.equal(space.commissionUpcoming, 9900);
    assert.equal(space.commissionDue, 9900);
    assert.equal(space.commissionPaid, 9900);
  });
});
