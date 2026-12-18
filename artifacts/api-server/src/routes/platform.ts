import { Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import { getAuth } from "@clerk/express";
import { eq } from "drizzle-orm";
import { db, clinicsTable } from "@workspace/db";
import {
  CreatePlatformClientBody, CreatePlatformClientResponse,
  UpdatePlatformClientBody, UpdatePlatformClientParams, UpdatePlatformClientResponse,
  DeletePlatformClientParams, DeletePlatformClientResponse,
  CreatePlatformSalespersonBody, CreatePlatformSalespersonResponse,
  UpdatePlatformSalespersonBody, UpdatePlatformSalespersonParams, UpdatePlatformSalespersonResponse,
  DeletePlatformSalespersonParams, DeletePlatformSalespersonResponse,
  CreatePlatformPlanBody, CreatePlatformPlanResponse,
  UpdatePlatformPlanBody, UpdatePlatformPlanParams, UpdatePlatformPlanResponse,
  DeletePlatformPlanParams, DeletePlatformPlanResponse,
  CreatePlatformSubscriptionBody, CreatePlatformSubscriptionResponse,
  CancelPlatformSubscriptionParams,
  GetPlatformClientsResponse, GetPlatformSalespeopleResponse, GetPlatformPlansResponse,
  GetPlatformSubscriptionsResponse, GetPlatformSalesResponse, GetPlatformDashboardResponse,
  GetPlatformMeResponse, GetPlatformTrialStatusResponse,
  StartPlatformTrialBody, StartPlatformTrialResponse,
  GetCommercialMeResponse, CreateCommercialActivityReportBody, CreateCommercialActivityReportResponse,
  GetPlatformActivityReportsResponse,
  ConfirmPlatformSalePaymentParams, ConfirmPlatformSalePaymentResponse,
  MarkPlatformSaleCommissionPaidParams, MarkPlatformSaleCommissionPaidResponse,
  type PlatformClient,
} from "@workspace/api-zod";
import { id, now, today } from "../lib/clinic-data";
import { PLATFORM_OWNER, initialPlatformData, migrateLegacyPlans, platformAudit, addMonths, daysUntil, effectiveSubscriptionStatus, isPaidSubscription, billingStartDateOf, paidMonthsOf, trialStatusFor, ensureCommercialShape, generateSalespersonCode, normalizeSalespersonCode, salespersonForRef, salespersonForUser, commercialSpaceFor, FREE_MONTHS_ON_SUBSCRIPTION, type PlatformData } from "../lib/platform-data";
import { getClerkProxyHost } from "../middlewares/clerkProxyMiddleware";
import { isPlatformAdmin } from "./clinic";

const router: IRouter = Router();
class DomainError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
function fail(message: string, status = 400): never { throw new DomainError(status, message); }

// Mutations are same-origin only.
router.use((req, res, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const origin = req.get("origin");
    if (origin) {
      try {
        if (new URL(origin).host !== getClerkProxyHost(req)) {
          res.status(403).json({ error: "Origine de la requête non autorisée." }); return;
        }
      } catch { res.status(403).json({ error: "Origine invalide." }); return; }
    }
  }
  next();
});

async function withPlatform<T>(write: boolean, action: (data: PlatformData) => T): Promise<T> {
  // Lecture : une seule requête SELECT ; la ligne n'est créée (INSERT) que
  // si elle n'existe pas encore. Avant : INSERT systématique + SELECT dans
  // une transaction verrouillée, soit 2 allers-retours base à chaque lecture.
  // La migration des plans, si elle s'applique, reste une seule requête UPDATE.
  if (!write) {
    let [row] = await db.select().from(clinicsTable).where(eq(clinicsTable.owner, PLATFORM_OWNER));
    if (!row) {
      await db.insert(clinicsTable).values({ owner: PLATFORM_OWNER, data: initialPlatformData() }).onConflictDoNothing();
      [row] = await db.select().from(clinicsTable).where(eq(clinicsTable.owner, PLATFORM_OWNER));
    }
    if (!row) throw new Error("Platform initialization failed");
    const data = row.data as PlatformData;
    // Codes courts des commerciaux + rapports d'activité (18 déc. 2026) :
    // complétés une fois, persistés, ensuite idempotent.
    if (migrateLegacyPlans(data) || ensureCommercialShape(data)) {
      await db.update(clinicsTable).set({ data, updatedAt: new Date() }).where(eq(clinicsTable.owner, PLATFORM_OWNER));
    }
    return action(data);
  }
  await db.insert(clinicsTable).values({ owner: PLATFORM_OWNER, data: initialPlatformData() }).onConflictDoNothing();
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(clinicsTable).where(eq(clinicsTable.owner, PLATFORM_OWNER)).for("update");
    if (!row) throw new Error("Platform initialization failed");
    const data = row.data as PlatformData;
    // Fusion des plans du 27 nov. 2026 : aligne une ligne existante (le seed
    // ne réécrit pas une ligne déjà présente). Persistée dès ce premier accès.
    const migrated = migrateLegacyPlans(data) || ensureCommercialShape(data);
    const result = action(data);
    if (write || migrated) await tx.update(clinicsTable).set({ data, updatedAt: new Date() }).where(eq(clinicsTable.owner, PLATFORM_OWNER));
    return result;
  });
}

function actorId(req: Request): string {
  return getAuth(req).userId ?? "admin";
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!isPlatformAdmin(getAuth(req).userId)) {
    res.status(403).json({ error: "Accès réservé à l'administration de la plateforme ORIONEXA." });
    return;
  }
  next();
}

/**
 * Publique : indique si l'utilisateur courant administre la plateforme
 * et/ou est un commercial lié (espace personnel /commercial). En démo
 * (sans session), toujours faux. Ne révèle rien d'autre.
 */
router.get("/platform/me", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  const userId = getAuth(req).userId;
  let isSalesperson = false;
  if (userId) {
    isSalesperson = await withPlatform(false, (data) => !!salespersonForUser(data, userId));
  }
  res.json(GetPlatformMeResponse.parse({ isPlatformAdmin: isPlatformAdmin(userId), isSalesperson }));
});

// ---------- Espace personnel du commercial ----------
// Lecture seule de SES cliniques apportées et de SES commissions, plus
// l'envoi de SON rapport d'activité. Jamais l'espace admin, jamais un
// patient ni une donnée médicale : le filtrage est côté serveur
// (commercialSpaceFor) sur la fiche liée au compte Clerk connecté.
// Déclarées avant `router.use("/platform", requireAdmin)` car ce ne sont
// pas des routes admin ; /commercial/* n'est pas sous /platform.

router.get("/commercial/me", handler(async (req, res) => {
  const userId = getAuth(req).userId;
  if (!userId) { res.status(401).json({ error: "Connectez-vous pour ouvrir votre espace commercial." }); return; }
  const result = await withPlatform(false, (data) => {
    const sp = salespersonForUser(data, userId);
    if (!sp) fail("Ce compte n'est lié à aucune fiche commercial active. Contactez l'administration ORIONEXA (admin@orionexa.net) pour lier votre compte.", 403);
    return GetCommercialMeResponse.parse(commercialSpaceFor(data, sp));
  });
  res.json(result);
}));

router.post("/commercial/activity-reports", handler(async (req, res) => {
  const userId = getAuth(req).userId;
  if (!userId) { res.status(401).json({ error: "Connectez-vous pour envoyer votre rapport d'activité." }); return; }
  const parsed = CreateCommercialActivityReportBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Vérifiez la date et les nombres saisis." }); return; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(parsed.data.date) || parsed.data.date > today()) {
    res.status(400).json({ error: "La date du rapport ne peut pas être dans le futur." }); return;
  }
  const result = await withPlatform(true, (data) => {
    const sp = salespersonForUser(data, userId);
    if (!sp) fail("Ce compte n'est lié à aucune fiche commercial active.", 403);
    const report = {
      id: id(), commercialId: sp.id, commercialName: `${sp.firstName} ${sp.lastName}`,
      date: parsed.data.date, visits: parsed.data.visits, calls: parsed.data.calls,
      trials: parsed.data.trials, notes: parsed.data.notes.trim(), createdAt: now(),
    };
    data.activityReports = [report, ...(data.activityReports ?? [])].slice(0, 2000);
    platformAudit(data, userId, "activity.report", "salesperson", sp.id, `Rapport d'activité ${report.date} — ${sp.firstName} ${sp.lastName} : ${report.visits} visite(s), ${report.calls} appel(s), ${report.trials} essai(s)`);
    return CreateCommercialActivityReportResponse.parse(report);
  });
  res.status(201).json(result);
}));

// ---------- Essai gratuit en libre-service ----------
// Ces deux routes ne sont PAS réservées aux administrateurs : toute clinique
// connectée peut connaître l'état de son essai et le démarrer elle-même.
// Elles sont déclarées avant `router.use("/platform", requireAdmin)`.
// La démo (sans session Clerk) reçoit 401 : aucun essai en mode anonyme.
// L'état de l'essai est aussi renvoyé dans /workspace (trialStatusFor, dans
// lib/platform-data.ts) pour éviter un appel séparé au chargement.

router.get("/platform/trial/status", handler(async (req, res) => {
  const userId = getAuth(req).userId;
  if (!userId) { res.status(401).json({ error: "Connectez-vous pour voir votre essai gratuit." }); return; }
  const result = await withPlatform(false, (data) =>
    GetPlatformTrialStatusResponse.parse(trialStatusFor(data, `user:${userId}`)));
  res.json(result);
}));

router.post("/platform/trial/start", handler(async (req, res) => {
  const userId = getAuth(req).userId;
  if (!userId) { res.status(401).json({ error: "Connectez-vous pour démarrer votre essai gratuit." }); return; }
  const parsed = StartPlatformTrialBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Vérifiez les champs obligatoires." }); return; }
  const owner = `user:${userId}`;
  const result = await withPlatform(true, (data) => {
    // Un seul essai par clinique, non renouvelable par elle-même.
    const existing = data.clients.find((c) => c.ownerId === owner);
    if (existing) {
      fail("Votre clinique a déjà une fiche sur la plateforme (essai ou abonnement). Un seul essai gratuit par clinique : contactez ORIONEXA pour passer à un abonnement payant.", 409);
    }
    const trialPlan = data.plans.find((p) => p.id === "plan-trial" && p.active);
    if (!trialPlan) {
      fail("L'essai gratuit n'est pas disponible pour le moment. Contactez ORIONEXA.", 503);
    }
    // Parrainage : le paramètre ref= désigne un commercial existant et actif,
    // par son code court dicible (ex. AGBE01, saisi ou via le lien) ou par
    // l'ancien identifiant interne. Un ref inconnu ou inactif est
    // simplement ignoré (source web).
    const salesperson = salespersonForRef(data, parsed.data.ref ?? "");
    const start = today();
    const endDate = addMonths(start, 1);
    const client: PlatformClient = {
      id: id(),
      clinicName: parsed.data.clinicName.trim(),
      contactName: parsed.data.contactName.trim(),
      email: (parsed.data.email ?? "").trim(),
      phone: parsed.data.phone.trim(),
      status: "trial",
      source: salesperson ? "commercial" : "web",
      commercialId: salesperson ? salesperson.id : "",
      ownerId: owner,
      planId: trialPlan.id,
      planAmount: 0,
      createdAt: now(),
      lastLoginAt: "",
    };
    data.clients.unshift(client);
    data.subscriptions.unshift({
      id: id(), clientId: client.id, planId: trialPlan.id, startDate: start,
      durationMonths: 1, endDate, status: "active", amount: 0, commission: 0,
      // L'essai n'est pas un abonnement payant : aucun mois gratuit d'abonnement.
      freeMonths: 0, billingStartDate: start,
    });
    platformAudit(data, userId, "trial.start", "client", client.id, `Essai gratuit démarré — ${client.clinicName} (30 jours)`);
    return StartPlatformTrialResponse.parse({
      status: "active" as const,
      daysLeft: Math.max(0, daysUntil(endDate)),
      endDate,
      planName: trialPlan.name,
    });
  });
  res.status(201).json(result);
}));

router.use("/platform", requireAdmin);

function handler(fn: (req: Request, res: Response) => Promise<void>) {
  return async (req: Request, res: Response): Promise<void> => {
    try { await fn(req, res); }
    catch (error) {
      if (error instanceof DomainError) { res.status(error.status).json({ error: error.message }); return; }
      throw error;
    }
  };
}

/**
 * Code court du commercial : celui saisi par l'admin (validé, unique) ou
 * généré automatiquement depuis le nom. Un code déjà pris par un autre
 * commercial est refusé : le rattachement des essais doit rester sans ambiguïté.
 */
function resolveSalespersonCode(data: PlatformData, raw: string, firstName: string, lastName: string, selfId: string): string {
  if (!raw.trim()) return generateSalespersonCode(data, firstName, lastName);
  const code = normalizeSalespersonCode(raw);
  if (!code) fail("Le code du commercial doit contenir 4 à 12 lettres ou chiffres (ex. AGBE01).");
  if (data.salespeople.some((s) => s.id !== selfId && (s.code ?? "").toUpperCase() === code)) {
    fail(`Le code ${code} est déjà utilisé par un autre commercial.`, 409);
  }
  return code;
}

/** Un compte Clerk ne peut être lié qu'à une seule fiche commercial. */
function assertSalespersonLinkUnique(data: PlatformData, userId: string, selfId: string) {
  if (userId && data.salespeople.some((s) => s.id !== selfId && s.userId === userId)) {
    fail("Ce compte est déjà lié à un autre commercial.", 409);
  }
}

// ---------- Tableau de bord ----------
router.get("/platform/dashboard", handler(async (_req, res) => {
  const result = await withPlatform(false, (data) => {
    const activeSubs = data.subscriptions.filter((s) => effectiveSubscriptionStatus(s) === "active");
    // MRR = somme des prix mensuels des abonnements actifs EN FACTURATION.
    // Une clinique en période gratuite (avant billingStartDate) ne contribue
    // pas au MRR ; un abonnement sans mois payé (durée ≤ mois gratuits)
    // ne contribue jamais. On utilise le prix mensuel du plan, pas
    // montant / durée (qui sous-estimerait à cause des mois gratuits).
    const mrr = activeSubs.reduce((sum, s) => {
      if (paidMonthsOf(s) === 0) return sum;
      if (billingStartDateOf(s) > today()) return sum;
      const plan = data.plans.find((p) => p.id === s.planId);
      return sum + (plan ? plan.priceMonthly : Math.round(s.amount / Math.max(1, s.durationMonths)));
    }, 0);
    const confirmed = data.sales.filter((s) => s.status === "confirmée");
    const recentClients = [...data.clients].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 10);
    return GetPlatformDashboardResponse.parse({
      clientsTotal: data.clients.length,
      clientsTrial: data.clients.filter((c) => c.status === "trial").length,
      clientsActive: data.clients.filter((c) => c.status === "active").length,
      mrr,
      revenueTotal: confirmed.reduce((sum, s) => sum + s.amount, 0),
      // Commissions dues ou payées seulement : une commission n'est due que
      // quand le paiement du client est confirmé reçu (jamais avant).
      commissionsTotal: confirmed.filter((s) => s.paymentConfirmedAt).reduce((sum, s) => sum + s.commission, 0),
      salespeopleCount: data.salespeople.filter((s) => s.active).length,
      recentClients,
    });
  });
  res.json(result);
}));

// ---------- Cliniques clientes ----------
router.get("/platform/clients", handler(async (_req, res) => {
  const result = await withPlatform(false, (data) => GetPlatformClientsResponse.parse(data.clients));
  res.json(result);
}));

router.post("/platform/clients", handler(async (req, res) => {
  const parsed = CreatePlatformClientBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Vérifiez les champs obligatoires." }); return; }
  const result = await withPlatform(true, (data) => {
    const client = {
      ...parsed.data, id: id(), status: "trial" as const,
      planId: "", planAmount: 0, createdAt: now(), lastLoginAt: "",
    };
    data.clients.unshift(client);
    // Essai gratuit de 30 jours : un abonnement d'essai est créé
    // automatiquement (plan à 0 FCFA s'il existe).
    const trialPlan = data.plans.find((p) => p.active && p.priceMonthly === 0) ?? null;
    if (trialPlan) {
      const start = today();
      data.subscriptions.unshift({
        id: id(), clientId: client.id, planId: trialPlan.id, startDate: start,
        durationMonths: 1, endDate: addMonths(start, 1), status: "active", amount: 0, commission: 0,
        freeMonths: 0, billingStartDate: start,
      });
      client.planId = trialPlan.id;
    }
    platformAudit(data, actorId(req), "client.create", "client", client.id, `Clinique ${client.clinicName} inscrite (essai)`);
    return CreatePlatformClientResponse.parse(client);
  });
  res.status(201).json(result);
}));

router.put("/platform/clients/:id", handler(async (req, res) => {
  const params = UpdatePlatformClientParams.safeParse(req.params);
  const parsed = UpdatePlatformClientBody.safeParse(req.body);
  if (!params.success || !parsed.success) { res.status(400).json({ error: "Vérifiez les champs obligatoires." }); return; }
  const result = await withPlatform(true, (data) => {
    const client = data.clients.find((c) => c.id === params.data.id);
    if (!client) fail("Clinique introuvable.", 404);
    // Liste blanche : seuls les champs du schéma sont repris (jamais req.body étalé).
    Object.assign(client, parsed.data);
    platformAudit(data, actorId(req), "client.update", "client", client.id, `Clinique ${client.clinicName} mise à jour`);
    return UpdatePlatformClientResponse.parse(client);
  });
  res.json(result);
}));

router.delete("/platform/clients/:id", handler(async (req, res) => {
  const params = DeletePlatformClientParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Identifiant invalide." }); return; }
  const result = await withPlatform(true, (data) => {
    const idx = data.clients.findIndex((c) => c.id === params.data.id);
    if (idx < 0) fail("Clinique introuvable.", 404);
    const [client] = data.clients.splice(idx, 1);
    // Les abonnements de la clinique partent avec elle ; les ventes sont
    // conservées (historique comptable) et affichées « Client supprimé ».
    data.subscriptions = data.subscriptions.filter((s) => s.clientId !== client.id);
    platformAudit(data, actorId(req), "client.delete", "client", client.id, `Clinique ${client.clinicName} supprimée`);
    return DeletePlatformClientResponse.parse({ ok: true });
  });
  res.json(result);
}));

// ---------- Commerciaux ----------
router.get("/platform/salespeople", handler(async (_req, res) => {
  const result = await withPlatform(false, (data) => GetPlatformSalespeopleResponse.parse(data.salespeople));
  res.json(result);
}));

router.post("/platform/salespeople", handler(async (req, res) => {
  const parsed = CreatePlatformSalespersonBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Vérifiez les champs obligatoires." }); return; }
  const result = await withPlatform(true, (data) => {
    const sp = { ...parsed.data, id: id(), code: "", userId: (parsed.data.userId ?? "").trim() };
    sp.code = resolveSalespersonCode(data, parsed.data.code ?? "", sp.firstName, sp.lastName, "");
    assertSalespersonLinkUnique(data, sp.userId, "");
    data.salespeople.unshift(sp);
    platformAudit(data, actorId(req), "salesperson.create", "salesperson", sp.id, `Commercial ${sp.firstName} ${sp.lastName} créé`);
    return CreatePlatformSalespersonResponse.parse(sp);
  });
  res.status(201).json(result);
}));

router.put("/platform/salespeople/:id", handler(async (req, res) => {
  const params = UpdatePlatformSalespersonParams.safeParse(req.params);
  const parsed = UpdatePlatformSalespersonBody.safeParse(req.body);
  if (!params.success || !parsed.success) { res.status(400).json({ error: "Vérifiez les champs obligatoires." }); return; }
  const result = await withPlatform(true, (data) => {
    const sp = data.salespeople.find((s) => s.id === params.data.id);
    if (!sp) fail("Commercial introuvable.", 404);
    const code = resolveSalespersonCode(data, parsed.data.code ?? sp.code ?? "", parsed.data.firstName, parsed.data.lastName, sp.id);
    const userId = (parsed.data.userId ?? sp.userId ?? "").trim();
    assertSalespersonLinkUnique(data, userId, sp.id);
    Object.assign(sp, parsed.data, { code, userId });
    platformAudit(data, actorId(req), "salesperson.update", "salesperson", sp.id, `Commercial ${sp.firstName} ${sp.lastName} mis à jour`);
    return UpdatePlatformSalespersonResponse.parse(sp);
  });
  res.json(result);
}));

router.delete("/platform/salespeople/:id", handler(async (req, res) => {
  const params = DeletePlatformSalespersonParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Identifiant invalide." }); return; }
  const result = await withPlatform(true, (data) => {
    const idx = data.salespeople.findIndex((s) => s.id === params.data.id);
    if (idx < 0) fail("Commercial introuvable.", 404);
    const [sp] = data.salespeople.splice(idx, 1);
    // Les ventes passées sont conservées ; le commercial s'affiche « Commercial supprimé ».
    platformAudit(data, actorId(req), "salesperson.delete", "salesperson", sp.id, `Commercial ${sp.firstName} ${sp.lastName} supprimé`);
    return DeletePlatformSalespersonResponse.parse({ ok: true });
  });
  res.json(result);
}));

// ---------- Plans tarifaires ----------
router.get("/platform/plans", handler(async (_req, res) => {
  const result = await withPlatform(false, (data) => GetPlatformPlansResponse.parse(data.plans));
  res.json(result);
}));

router.post("/platform/plans", handler(async (req, res) => {
  const parsed = CreatePlatformPlanBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Vérifiez les champs obligatoires." }); return; }
  const result = await withPlatform(true, (data) => {
    const plan = { ...parsed.data, id: id() };
    data.plans.push(plan);
    platformAudit(data, actorId(req), "plan.create", "plan", plan.id, `Plan ${plan.name} créé — ${plan.priceMonthly.toLocaleString("fr-FR")} FCFA/mois`);
    return CreatePlatformPlanResponse.parse(plan);
  });
  res.status(201).json(result);
}));

router.put("/platform/plans/:id", handler(async (req, res) => {
  const params = UpdatePlatformPlanParams.safeParse(req.params);
  const parsed = UpdatePlatformPlanBody.safeParse(req.body);
  if (!params.success || !parsed.success) { res.status(400).json({ error: "Vérifiez les champs obligatoires." }); return; }
  const result = await withPlatform(true, (data) => {
    const plan = data.plans.find((p) => p.id === params.data.id);
    if (!plan) fail("Plan introuvable.", 404);
    Object.assign(plan, parsed.data);
    platformAudit(data, actorId(req), "plan.update", "plan", plan.id, `Plan ${plan.name} mis à jour`);
    return UpdatePlatformPlanResponse.parse(plan);
  });
  res.json(result);
}));

router.delete("/platform/plans/:id", handler(async (req, res) => {
  const params = DeletePlatformPlanParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Identifiant invalide." }); return; }
  const result = await withPlatform(true, (data) => {
    const plan = data.plans.find((p) => p.id === params.data.id);
    if (!plan) fail("Plan introuvable.", 404);
    if (data.subscriptions.some((s) => s.planId === plan.id && effectiveSubscriptionStatus(s) === "active")) {
      fail("Ce plan est utilisé par un abonnement actif.", 409);
    }
    data.plans = data.plans.filter((p) => p.id !== plan.id);
    platformAudit(data, actorId(req), "plan.delete", "plan", plan.id, `Plan ${plan.name} supprimé`);
    return DeletePlatformPlanResponse.parse({ ok: true });
  });
  res.json(result);
}));

// ---------- Abonnements ----------
router.get("/platform/subscriptions", handler(async (_req, res) => {
  const result = await withPlatform(false, (data) => GetPlatformSubscriptionsResponse.parse(data.subscriptions));
  res.json(result);
}));

router.post("/platform/subscriptions", handler(async (req, res) => {
  const parsed = CreatePlatformSubscriptionBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Vérifiez les champs obligatoires." }); return; }
  const result = await withPlatform(true, (data) => {
    const { clientId, planId, startDate, durationMonths } = parsed.data;
    const client = data.clients.find((c) => c.id === clientId);
    if (!client) fail("Clinique introuvable : créez d'abord la clinique cliente.", 400);
    const plan = data.plans.find((p) => p.id === planId);
    if (!plan) fail("Plan introuvable.", 404);
    if (!plan.active) fail("Ce plan n'est plus actif.", 400);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) fail("La date de début est invalide.");
    // Un abonnement payant actif existe déjà : annulez-le avant d'en créer un autre.
    // (Détection par le plan : un abonnement payant de 2 mois a un montant de 0 FCFA.)
    const existingPaid = data.subscriptions.find(
      (s) => s.clientId === clientId && effectiveSubscriptionStatus(s) === "active" && isPaidSubscription(data, s),
    );
    if (existingPaid) fail("Un abonnement payant actif existe déjà pour cette clinique.", 409);
    // L'essai en cours est remplacé par l'abonnement payant (les abonnements
    // gratuits actifs sont annulés, jamais les abonnements payants).
    for (const s of data.subscriptions) {
      if (s.clientId === clientId && effectiveSubscriptionStatus(s) === "active" && !isPaidSubscription(data, s)) s.status = "cancelled";
    }
    // Offre : 2 mois gratuits sur chaque nouvel abonnement payant. Les mois
    // gratuits font partie de la durée : le client paie prix × (durée − 2)
    // et la facturation commence 2 mois après le début. Durée ≤ 2 mois :
    // le client ne paie rien sur toute la durée (montant 0, vente à 0).
    const freeMonths = FREE_MONTHS_ON_SUBSCRIPTION;
    const billingStartDate = addMonths(startDate, freeMonths);
    const paidMonths = Math.max(0, durationMonths - freeMonths);
    const amount = plan.priceMonthly * paidMonths;
    const salesperson = client.commercialId ? data.salespeople.find((s) => s.id === client.commercialId) : undefined;
    const rate = salesperson ? salesperson.commissionRate : 0;
    const commission = Math.round(amount * (rate / 100));
    const subscription = {
      id: id(), clientId, planId, startDate, durationMonths,
      endDate: addMonths(startDate, durationMonths), status: "active" as const,
      amount, commission, freeMonths, billingStartDate,
    };
    data.subscriptions.unshift(subscription);
    // Vente confirmée automatique (comme dans ComptaOrion) : la commission
    // est de 0 si aucun commercial n'est assigné à la clinique. Le montant
    // et la commission ne sont dus qu'à partir du début de facturation
    // (commissionDueDate), après les mois gratuits.
    const freeLabel = paidMonths === 0
      ? ` (entièrement gratuit — ${freeMonths} mois offerts)`
      : ` (${freeMonths} mois gratuits, facturation dès le ${billingStartDate})`;
    data.sales.unshift({
      id: id(), clientId, commercialId: client.commercialId,
      source: client.commercialId ? "commercial" as const : client.source === "partner" ? "partner" as const : "web" as const,
      amount, commission, status: "confirmée",
      createdAt: now(), label: `Abonnement ${plan.name} — ${durationMonths} mois${freeLabel}`,
      commissionDueDate: billingStartDate,
      // Commission « à venir » tant que le paiement du client n'est pas
      // confirmé reçu par l'admin : elle ne devient due qu'à ce moment.
      paymentConfirmedAt: "", commissionPaidAt: "",
    });
    client.status = "active";
    client.planId = plan.id;
    client.planAmount = plan.priceMonthly;
    platformAudit(data, actorId(req), "subscription.create", "subscription", subscription.id, `Abonnement ${plan.name} — ${client.clinicName} (${amount.toLocaleString("fr-FR")} FCFA, ${freeMonths} mois gratuits, facturation dès le ${billingStartDate})`);
    return CreatePlatformSubscriptionResponse.parse(subscription);
  });
  res.status(201).json(result);
}));

router.post("/platform/subscriptions/:id/cancel", handler(async (req, res) => {
  const params = CancelPlatformSubscriptionParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Identifiant invalide." }); return; }
  const result = await withPlatform(true, (data) => {
    const sub = data.subscriptions.find((s) => s.id === params.data.id);
    if (!sub) fail("Abonnement introuvable.", 404);
    if (sub.status !== "active") fail("Cet abonnement n'est pas actif.", 400);
    sub.status = "cancelled";
    const client = data.clients.find((c) => c.id === sub.clientId);
    if (client && !data.subscriptions.some((s) => s.clientId === client.id && effectiveSubscriptionStatus(s) === "active")) {
      client.status = "inactive";
    }
    platformAudit(data, actorId(req), "subscription.cancel", "subscription", sub.id, `Abonnement annulé — ${client?.clinicName ?? sub.clientId}`);
    return CreatePlatformSubscriptionResponse.parse(sub);
  });
  res.json(result);
}));

// ---------- Ventes ----------
router.get("/platform/sales", handler(async (req, res) => {
  const source = typeof req.query.source === "string" ? req.query.source : "";
  const result = await withPlatform(false, (data) => {
    const sales = source && source !== "all"
      ? data.sales.filter((s) => s.source === source)
      : data.sales;
    return GetPlatformSalesResponse.parse(sales);
  });
  res.json(result);
}));

// ---------- Rapports d'activité (admin) ----------
router.get("/platform/activity-reports", handler(async (_req, res) => {
  const result = await withPlatform(false, (data) => {
    const reports = [...(data.activityReports ?? [])]
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
      .slice(0, 200)
      .map((r) => ({
        ...r,
        commercialName: r.commercialName || (() => {
          const sp = data.salespeople.find((s) => s.id === r.commercialId);
          return sp ? `${sp.firstName} ${sp.lastName}` : "Commercial supprimé";
        })(),
      }));
    return GetPlatformActivityReportsResponse.parse(reports);
  });
  res.json(result);
}));

// ---------- Paiement client et commission (admin) ----------
// Règle ORIONEXA : la commission n'est due que quand le client paie
// réellement. L'admin confirme le paiement reçu (commission due), puis
// marque la commission versée au commercial.
router.post("/platform/sales/:id/confirm-payment", handler(async (req, res) => {
  const params = ConfirmPlatformSalePaymentParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Identifiant invalide." }); return; }
  const result = await withPlatform(true, (data) => {
    const sale = data.sales.find((s) => s.id === params.data.id);
    if (!sale) fail("Vente introuvable.", 404);
    if (sale.amount <= 0) fail("Aucun paiement n'est attendu sur cette vente (montant 0 FCFA).", 400);
    if (sale.paymentConfirmedAt) fail("Le paiement de cette vente est déjà confirmé.", 409);
    sale.paymentConfirmedAt = now();
    const client = data.clients.find((c) => c.id === sale.clientId);
    platformAudit(data, actorId(req), "sale.payment_confirmed", "sale", sale.id, `Paiement confirmé — ${client?.clinicName ?? sale.clientId} (${sale.amount.toLocaleString("fr-FR")} FCFA), commission due : ${sale.commission.toLocaleString("fr-FR")} FCFA`);
    return ConfirmPlatformSalePaymentResponse.parse(sale);
  });
  res.json(result);
}));

router.post("/platform/sales/:id/mark-commission-paid", handler(async (req, res) => {
  const params = MarkPlatformSaleCommissionPaidParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Identifiant invalide." }); return; }
  const result = await withPlatform(true, (data) => {
    const sale = data.sales.find((s) => s.id === params.data.id);
    if (!sale) fail("Vente introuvable.", 404);
    if (!sale.paymentConfirmedAt) fail("Confirmez d'abord le paiement du client : la commission n'est due qu'après paiement réel.", 400);
    if (sale.commission <= 0) fail("Aucune commission sur cette vente.", 400);
    if (sale.commissionPaidAt) fail("Cette commission est déjà marquée payée.", 409);
    sale.commissionPaidAt = now();
    const sp = data.salespeople.find((s) => s.id === sale.commercialId);
    platformAudit(data, actorId(req), "sale.commission_paid", "sale", sale.id, `Commission payée — ${sp ? `${sp.firstName} ${sp.lastName}` : sale.commercialId} (${sale.commission.toLocaleString("fr-FR")} FCFA)`);
    return MarkPlatformSaleCommissionPaidResponse.parse(sale);
  });
  res.json(result);
}));

export default router;
