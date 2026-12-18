/**
 * Parcours bout en bout de l'espace commercial Orion Santé (18 déc. 2026),
 * au niveau API : le vrai routeur plateforme, avec l'identité Clerk simulée
 * par un en-tête de test et une base en mémoire (l'inscription Clerk réelle
 * est bloquée par la protection anti-robot pour les tests automatisés —
 * parcours navigateur à valider par Cap, comme l'inscription d'essai).
 *
 * Parcours prouvé : admin crée les commerciaux (code court généré, compte
 * lié) → clinique démarre son essai avec le code → elle apparaît chez le
 * commercial → admin crée l'abonnement → commission « à venir » → refus de
 * marquer payée avant paiement → admin confirme le paiement → commission
 * due → marquée payée → rapport d'activité → cloisonnement (l'autre
 * commercial ne voit rien, aucun commercial n'accède à l'admin).
 *
 * Lancer depuis la racine du dépôt :
 * `./scripts/node_modules/.bin/tsx --experimental-test-module-mocks --test artifacts/api-server/test/commercial-routes.test.ts`
 */
import { describe, it, before, after, mock } from "node:test";
import assert from "node:assert/strict";

// --- Base en mémoire : une ligne plateforme, comme en production ---
const store = new Map<string, { owner: string; data: unknown }>();
function rowsFor(cond: { value?: string } | undefined) {
  const row = cond?.value ? store.get(cond.value) : undefined;
  return row ? [row] : [];
}
const fakeDb = {
  select: () => ({ from: () => ({ where: (cond: { value?: string }) => Promise.resolve(rowsFor(cond)) }) }),
  insert: () => ({
    values: (v: { owner: string; data: unknown }) => ({
      onConflictDoNothing: () => {
        if (!store.has(v.owner)) store.set(v.owner, { owner: v.owner, data: structuredClone(v.data) });
        return Promise.resolve();
      },
    }),
  }),
  update: () => ({
    set: (v: { data: unknown }) => ({
      where: (cond: { value?: string }) => {
        if (cond?.value && store.has(cond.value)) store.get(cond.value)!.data = v.data;
        return Promise.resolve();
      },
    }),
  }),
  transaction: async (cb: (tx: unknown) => Promise<unknown>) => {
    const tx = {
      select: () => ({
        from: () => ({
          where: (cond: { value?: string }) => ({
            for: () => Promise.resolve(rowsFor(cond)),
          }),
        }),
      }),
      update: fakeDb.update,
    };
    return cb(tx);
  },
  execute: () => Promise.resolve([]),
};

mock.module("@workspace/db", {
  namedExports: { db: fakeDb, clinicsTable: { owner: "owner", data: "data" } },
});
mock.module("drizzle-orm", {
  namedExports: {
    eq: (_col: unknown, value: string) => ({ value }),
    sql: () => ({}),
  },
});
mock.module("@clerk/express", {
  namedExports: {
    getAuth: (req: { get: (h: string) => string | undefined }) => ({
      userId: req.get("x-test-user") || null,
    }),
  },
});

process.env.ORIONEXA_ADMIN_IDS = "admin-cap";

const express = (await import("express")).default;
const platformRouter = (await import("../src/routes/platform.ts")).default;

const app = express();
app.use(express.json());
app.use("/api", platformRouter);

let base = "";
let server: ReturnType<typeof app.listen>;
before(async () => {
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  const addr = server.address() as { port: number };
  base = `http://127.0.0.1:${addr.port}/api`;
});
after(() => server.close());

async function call(user: string | null, method: string, path: string, body?: unknown) {
  const res = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      origin: new URL(base).origin,
      ...(user ? { "x-test-user": user } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, json };
}

const ADMIN = "admin-cap";
const COMM_A = "user_commercial_a";
const COMM_B = "user_commercial_b";
const CLINIC = "user_clinique_a";
let codeA = "";
let saleId = "";

describe("espace commercial — parcours bout en bout (API)", () => {
  it("anonyme : aucun accès à l'espace commercial", async () => {
    const r = await call(null, "GET", "/commercial/me");
    assert.equal(r.status, 401);
  });

  it("admin crée deux commerciaux : code court généré, compte lié", async () => {
    const a = await call(ADMIN, "POST", "/platform/salespeople", {
      firstName: "Afi", lastName: "Mensah", email: "afi@example.tg", phone: "+228 90 00 00 01",
      region: "Maritime", commissionRate: 10, monthlyGoal: 500000, active: true, code: "", userId: COMM_A,
    });
    assert.equal(a.status, 201);
    codeA = a.json.code as string;
    assert.match(codeA, /^MENS\d{2}$/);
    const b = await call(ADMIN, "POST", "/platform/salespeople", {
      firstName: "Kossi", lastName: "Lawson", email: "kossi@example.tg", phone: "",
      region: "", commissionRate: 10, monthlyGoal: 0, active: true, code: "LAWS01", userId: COMM_B,
    });
    assert.equal(b.status, 201);
    // Code en double et compte déjà lié : refusés.
    const dupCode = await call(ADMIN, "POST", "/platform/salespeople", {
      firstName: "X", lastName: "Y", email: "", phone: "", region: "", commissionRate: 10,
      monthlyGoal: 0, active: true, code: "laws01", userId: "user_autre",
    });
    assert.equal(dupCode.status, 409);
    const dupUser = await call(ADMIN, "POST", "/platform/salespeople", {
      firstName: "X", lastName: "Y", email: "", phone: "", region: "", commissionRate: 10,
      monthlyGoal: 0, active: true, code: "", userId: COMM_A,
    });
    assert.equal(dupUser.status, 409);
  });

  it("le commercial se connecte à son espace : code, lien, rien d'autre", async () => {
    const me = await call(COMM_A, "GET", "/platform/me");
    assert.deepEqual(me.json, { isPlatformAdmin: false, isSalesperson: true });
    const space = await call(COMM_A, "GET", "/commercial/me");
    assert.equal(space.status, 200);
    assert.equal(space.json.code, codeA);
    assert.equal(space.json.clinicsTotal, 0);
    assert.equal(space.json.commissionDue, 0);
  });

  it("clinique inscrite via le code du commercial : rattachée automatiquement", async () => {
    const trial = await call(CLINIC, "POST", "/platform/trial/start", {
      clinicName: "Clinique Test A", contactName: "Contact A", phone: "+228 90 11 11 11",
      ref: codeA.toLowerCase(),
    });
    assert.equal(trial.status, 201);
    const space = await call(COMM_A, "GET", "/commercial/me");
    const clinics = space.json.clinics as Array<Record<string, unknown>>;
    assert.equal(clinics.length, 1);
    assert.equal(clinics[0].clinicName, "Clinique Test A");
    assert.equal(clinics[0].status, "trial");
    // Aucun patient, aucune donnée médicale dans la réponse.
    assert.ok(!JSON.stringify(space.json).includes("patient"));
  });

  it("admin crée l'abonnement : commission « à venir », pas encore due", async () => {
    const clients = await call(ADMIN, "GET", "/platform/clients");
    const client = (clients.json as unknown as Array<Record<string, unknown>>)
      .find((c) => c.clinicName === "Clinique Test A")!;
    assert.equal(client.source, "commercial");
    const sub = await call(ADMIN, "POST", "/platform/subscriptions", {
      clientId: client.id, planId: "plan-clinique",
      startDate: new Date().toISOString().slice(0, 10), durationMonths: 12,
    });
    assert.equal(sub.status, 201);
    assert.equal(sub.json.amount, 9900 * 10); // 12 mois, 2 gratuits
    assert.equal(sub.json.commission, 9900); // 10 %
    const space = await call(COMM_A, "GET", "/commercial/me");
    assert.equal(space.json.commissionUpcoming, 9900);
    assert.equal(space.json.commissionDue, 0);
    const commissions = space.json.commissions as Array<Record<string, unknown>>;
    assert.equal(commissions[0].commissionStatus, "a_venir");
    saleId = commissions[0].id as string;
  });

  it("commission non payable avant le paiement réel de la clinique", async () => {
    const early = await call(ADMIN, "POST", `/platform/sales/${saleId}/mark-commission-paid`);
    assert.equal(early.status, 400);
    const confirm = await call(ADMIN, "POST", `/platform/sales/${saleId}/confirm-payment`);
    assert.equal(confirm.status, 200);
    let space = await call(COMM_A, "GET", "/commercial/me");
    assert.equal(space.json.commissionDue, 9900);
    assert.equal(space.json.commissionUpcoming, 0);
    const paid = await call(ADMIN, "POST", `/platform/sales/${saleId}/mark-commission-paid`);
    assert.equal(paid.status, 200);
    space = await call(COMM_A, "GET", "/commercial/me");
    assert.equal(space.json.commissionPaid, 9900);
    assert.equal(space.json.commissionDue, 0);
  });

  it("rapport d'activité : envoyé par le commercial, vu par l'admin", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const report = await call(COMM_A, "POST", "/commercial/activity-reports", {
      date: today, visits: 3, calls: 5, trials: 1, notes: "Clinique Test A visitée.",
    });
    assert.equal(report.status, 201);
    const adminView = await call(ADMIN, "GET", "/platform/activity-reports");
    const reports = adminView.json as unknown as Array<Record<string, unknown>>;
    assert.equal(reports.length, 1);
    assert.equal(reports[0].commercialName, "Afi Mensah");
    const future = await call(COMM_A, "POST", "/commercial/activity-reports", {
      date: "2999-01-01", visits: 0, calls: 0, trials: 0, notes: "",
    });
    assert.equal(future.status, 400);
  });

  it("cloisonnement : l'autre commercial ne voit rien, aucun accès admin", async () => {
    const spaceB = await call(COMM_B, "GET", "/commercial/me");
    assert.equal(spaceB.status, 200);
    assert.equal(spaceB.json.clinicsTotal, 0);
    assert.equal(spaceB.json.commissionPaid, 0);
    assert.deepEqual(spaceB.json.activityReports, []);
    assert.ok(!JSON.stringify(spaceB.json).includes("Clinique Test A"));
    for (const user of [COMM_A, COMM_B]) {
      assert.equal((await call(user, "GET", "/platform/clients")).status, 403);
      assert.equal((await call(user, "GET", "/platform/dashboard")).status, 403);
      assert.equal((await call(user, "GET", "/platform/salespeople")).status, 403);
      assert.equal((await call(user, "GET", "/platform/activity-reports")).status, 403);
      assert.equal((await call(user, "POST", `/platform/sales/${saleId}/confirm-payment`)).status, 403);
    }
    // Un compte clinique ordinaire n'est pas un commercial.
    assert.equal((await call(CLINIC, "GET", "/commercial/me")).status, 403);
    const meClinic = await call(CLINIC, "GET", "/platform/me");
    assert.deepEqual(meClinic.json, { isPlatformAdmin: false, isSalesperson: false });
  });
});
