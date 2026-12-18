import {
  type ActivityReport,
  type AuditLogEntry,
  type CommercialSpace,
  type PlatformClient,
  type PlatformPlan,
  type PlatformSale,
  type PlatformSalesperson,
  type PlatformSubscription,
} from "@workspace/api-zod";
import { day, id, now, today } from "./clinic-data";

/** Ligne spéciale de la table `clinics` qui porte les données SaaS de la plateforme. */
export const PLATFORM_OWNER = "platform:orionexa";

/**
 * Offre commerciale (décision ORIONEXA, 20 nov. 2026) : chaque NOUVEL
 * abonnement payant inclut 2 mois gratuits. L'essai gratuit reste à
 * 30 jours et n'est pas concerné. Les 2 mois gratuits font partie de la
 * durée de l'abonnement : le client paie prix × (durée − 2), la facturation
 * commence au 3e mois. La commission du commercial n'est due que quand le
 * client paie, donc à partir de la date de début de facturation.
 */
export const FREE_MONTHS_ON_SUBSCRIPTION = 2;

/**
 * Agrégat commercial de la plateforme ORIONEXA. Il vit dans la même table
 * `clinics` que les cliniques (aucune migration possible) : une seule ligne,
 * propriétaire `platform:orionexa`. Aucune donnée de patient ici.
 */
export interface PlatformData {
  plans: PlatformPlan[];
  clients: PlatformClient[];
  salespeople: PlatformSalesperson[];
  subscriptions: PlatformSubscription[];
  sales: PlatformSale[];
  auditLog: AuditLogEntry[];
  /** Rapports d'activité des commerciaux (18 déc. 2026). Absent des anciennes lignes. */
  activityReports?: ActivityReport[];
}

/**
 * Code court dicible du commercial (18 déc. 2026) : 4 lettres du nom +
 * numéro sur 2 chiffres (ex. AGBE01), unique, facile à dicter au téléphone
 * contrairement à l'ancien lien avec l'identifiant interne. Le lien
 * d'affiliation devient /sign-up?ref=CODE ; l'ancien ref=<id> reste accepté.
 */
export function generateSalespersonCode(data: PlatformData, firstName: string, lastName: string): string {
  const letters = `${lastName}${firstName}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z]/g, "");
  const base = (letters + "XXXX").slice(0, 4);
  const taken = new Set(data.salespeople.map((sp) => (sp.code ?? "").toUpperCase()));
  for (let n = 1; n <= 99; n++) {
    const code = `${base}${String(n).padStart(2, "0")}`;
    if (!taken.has(code)) return code;
  }
  return `${base}${id().slice(0, 4).toUpperCase()}`;
}

/** Normalise un code saisi par l'admin : majuscules, lettres/chiffres, 4 à 12 caractères. */
export function normalizeSalespersonCode(raw: string): string | null {
  const code = raw.trim().toUpperCase();
  return /^[A-Z0-9]{4,12}$/.test(code) ? code : null;
}

/**
 * Complète les fiches commerciales anciennes : code court généré si absent,
 * userId vide si absent, tableau des rapports d'activité créé. Idempotent ;
 * renvoie vrai si quelque chose a changé (à persister).
 */
export function ensureCommercialShape(data: PlatformData): boolean {
  let changed = false;
  if (!Array.isArray(data.activityReports)) { data.activityReports = []; changed = true; }
  for (const sp of data.salespeople) {
    if (!sp.code) { sp.code = generateSalespersonCode(data, sp.firstName, sp.lastName); changed = true; }
    if (sp.userId === undefined) { sp.userId = ""; changed = true; }
  }
  return changed;
}

/** Commercial actif lié à un compte Clerk, ou undefined. C'est le seul accès à /commercial. */
export function salespersonForUser(data: PlatformData, userId: string | null | undefined): PlatformSalesperson | undefined {
  if (!userId) return undefined;
  return data.salespeople.find((sp) => sp.active && sp.userId === userId);
}

/**
 * Rattachement d'un essai : le ref= peut être le code court dicible
 * (insensible à la casse) ou, pour les anciens liens, l'identifiant interne.
 * Seul un commercial actif est rattaché ; inconnu = source web.
 */
export function salespersonForRef(data: PlatformData, ref: string): PlatformSalesperson | undefined {
  const clean = ref.trim();
  if (!clean) return undefined;
  return data.salespeople.find(
    (sp) => sp.active && (sp.id === clean || (sp.code ?? "").toUpperCase() === clean.toUpperCase()),
  );
}

/**
 * État d'une commission (règle ORIONEXA : due seulement quand le client
 * paie réellement) : a_venir tant que l'admin n'a pas confirmé le paiement
 * du client, due après confirmation, payee une fois versée au commercial.
 */
export function commissionStatusOf(sale: PlatformSale): "a_venir" | "due" | "payee" {
  if (sale.commissionPaidAt) return "payee";
  if (sale.paymentConfirmedAt) return "due";
  return "a_venir";
}

/**
 * Espace personnel d'un commercial : SES cliniques apportées et SES
 * commissions uniquement. Aucun patient, aucune donnée médicale, aucune
 * autre clinique, aucun autre commercial — le filtrage est fait ici, côté
 * serveur, sur l'identifiant de la fiche liée au compte connecté.
 */
export function commercialSpaceFor(data: PlatformData, sp: PlatformSalesperson): CommercialSpace {
  const myClients = data.clients.filter((c) => c.commercialId === sp.id);
  const clinics = myClients.map((c) => {
    const plan = data.plans.find((pl) => pl.id === c.planId);
    const sub = data.subscriptions
      .filter((s) => s.clientId === c.id)
      .sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
    return {
      id: c.id,
      clinicName: c.clinicName,
      contactName: c.contactName,
      phone: c.phone,
      status: c.status,
      planName: plan?.name ?? "",
      planAmount: c.planAmount,
      createdAt: c.createdAt,
      subscriptionStatus: sub ? effectiveSubscriptionStatus(sub) : ("none" as const),
      subscriptionEndDate: sub?.endDate ?? "",
    };
  });
  const commissions = data.sales
    .filter((s) => s.commercialId === sp.id)
    .map((s) => ({
      id: s.id,
      clinicName: data.clients.find((c) => c.id === s.clientId)?.clinicName ?? "Clinique supprimée",
      label: s.label,
      amount: s.amount,
      commission: s.commission,
      commissionStatus: commissionStatusOf(s),
      commissionDueDate: s.commissionDueDate ?? "",
      paymentConfirmedAt: s.paymentConfirmedAt ?? "",
      commissionPaidAt: s.commissionPaidAt ?? "",
      createdAt: s.createdAt,
    }));
  const sum = (status: string) => commissions.filter((c) => c.commissionStatus === status).reduce((n, c) => n + c.commission, 0);
  return {
    firstName: sp.firstName,
    lastName: sp.lastName,
    code: sp.code ?? "",
    commissionRate: sp.commissionRate,
    clinicsTotal: clinics.length,
    clinicsTrial: clinics.filter((c) => c.status === "trial").length,
    clinicsActive: clinics.filter((c) => c.status === "active").length,
    commissionDue: sum("due"),
    commissionPaid: sum("payee"),
    commissionUpcoming: sum("a_venir"),
    clinics,
    commissions,
    activityReports: (data.activityReports ?? [])
      .filter((r) => r.commercialId === sp.id)
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
      .slice(0, 100),
  };
}

export function platformAudit(
  data: PlatformData,
  actorId: string,
  action: string,
  entity: string,
  recordId: string,
  detail: string,
) {
  const entry: AuditLogEntry = {
    id: id(), createdAt: now(), actorId, actorLabel: "Administration ORIONEXA",
    action, entity, recordId, detail,
  };
  data.auditLog.unshift(entry);
  data.auditLog = data.auditLog.slice(0, 200);
}

/** Ajoute `months` mois à une date AAAA-MM-JJ (mois calendaires). */
export function addMonths(dateKey: string, months: number): string {
  const d = new Date(`${dateKey}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return day(d.toISOString());
}

/** Nombre de jours entiers entre aujourd'hui (UTC) et une date AAAA-MM-JJ (peut être négatif). */
export function daysUntil(dateKey: string): number {
  const ms = Date.parse(`${dateKey}T00:00:00Z`) - Date.parse(`${today()}T00:00:00Z`);
  return Math.round(ms / 86400000);
}

/** Statut effectif d'un abonnement : un abonnement actif passé d'échéance est expiré. */
export function effectiveSubscriptionStatus(sub: PlatformSubscription): "active" | "cancelled" | "expired" {
  if (sub.status !== "active") return sub.status;
  return sub.endDate < today() ? "expired" : "active";
}

/**
 * Un abonnement est « payant » si son plan a un prix mensuel > 0 (l'essai
 * est à 0 FCFA). Ne PAS se baser sur le montant : un abonnement payant de
 * 2 mois seulement a un montant de 0 FCFA (2 mois gratuits) mais reste un
 * abonnement payant — sinon il serait confondu avec un essai.
 */
export function isPaidSubscription(data: PlatformData, sub: PlatformSubscription): boolean {
  const plan = data.plans.find((p) => p.id === sub.planId);
  return (plan?.priceMonthly ?? 0) > 0;
}

/** Mois gratuits d'un abonnement (0 pour l'essai et les anciennes lignes sans le champ). */
export function freeMonthsOf(sub: PlatformSubscription): number {
  return sub.freeMonths ?? 0;
}

/** Date de début de facturation = début + mois gratuits (début pour les anciennes lignes). */
export function billingStartDateOf(sub: PlatformSubscription): string {
  return sub.billingStartDate ?? sub.startDate;
}

/** Nombre de mois effectivement payés par le client sur cet abonnement. */
export function paidMonthsOf(sub: PlatformSubscription): number {
  return Math.max(0, sub.durationMonths - freeMonthsOf(sub));
}

/** Plan actif de la clinique (via son abonnement actif), ou null si aucun. */
export function clinicPlan(platform: PlatformData | null, owner: string): PlatformPlan | null {
  if (!platform) return null;
  const client = platform.clients.find((c) => c.ownerId === owner);
  if (!client) return null;
  const sub = platform.subscriptions.find(
    (s) => s.clientId === client.id && effectiveSubscriptionStatus(s) === "active",
  );
  if (!sub) return null;
  return platform.plans.find((p) => p.id === sub.planId && p.active) ?? null;
}

/**
 * État de l'essai gratuit d'une clinique (par son identifiant de compte
 * `user:<id Clerk>`) : pas d'essai, essai actif, essai expiré ou essai
 * converti en abonnement payant. Aussi renvoyé dans /workspace pour éviter
 * un appel /platform/trial/status séparé au chargement du tableau de bord.
 */
export function trialStatusFor(data: PlatformData, owner: string) {
  const none = { status: "none" as const, daysLeft: 0, endDate: "", planName: "" };
  const client = data.clients.find((c) => c.ownerId === owner);
  if (!client) return none;
  // Un abonnement payant actif signifie que l'essai a été converti.
  // (Détection par le plan, pas par le montant : un abonnement payant de
  // 2 mois seulement a un montant de 0 FCFA à cause des 2 mois gratuits.)
  const paid = data.subscriptions.find(
    (s) => s.clientId === client.id && effectiveSubscriptionStatus(s) === "active" && isPaidSubscription(data, s),
  );
  if (paid) {
    const plan = data.plans.find((p) => p.id === paid.planId);
    return { status: "converted" as const, daysLeft: Math.max(0, daysUntil(paid.endDate)), endDate: paid.endDate, planName: plan?.name ?? "" };
  }
  const trial = data.subscriptions.find((s) => s.clientId === client.id && !isPaidSubscription(data, s));
  if (!trial) return none;
  const plan = data.plans.find((p) => p.id === trial.planId);
  const planName = plan?.name ?? "Essai gratuit";
  if (effectiveSubscriptionStatus(trial) === "expired" || trial.status !== "active") {
    // Essai expiré, ou annulé (remplacé ou retiré) sans abonnement payant : essai consommé.
    return { status: "expired" as const, daysLeft: 0, endDate: trial.endDate, planName };
  }
  return { status: "active" as const, daysLeft: Math.max(0, daysUntil(trial.endDate)), endDate: trial.endDate, planName };
}

/**
 * Données commerciales fictives de démonstration (code seulement, jamais
 * écrites en base par le seed lui-même : la ligne est créée à la première
 * visite de l'espace Commercialisation). Prix validés par ORIONEXA le
 * 27 novembre 2026 (Clinique 9 900, Réseau 29 900 FCFA/mois), modifiables
 * dans l'interface par l'administrateur.
 */
export function initialPlatformData(): PlatformData {
  const createdAt = now();
  const start = today();
  const plans: PlatformPlan[] = [
    { id: "plan-trial", name: "Essai gratuit", priceMonthly: 0, periodMonths: 1, maxUsers: 2, maxPatients: 50, maxStorageGb: 1, features: "30 jours d'essai · 2 utilisateurs · 50 patients", active: true },
    { id: "plan-clinique", name: "Clinique", priceMonthly: 9900, periodMonths: 1, maxUsers: 10, maxPatients: 1000, maxStorageGb: 20, features: "10 utilisateurs · 1 000 patients", active: true },
    { id: "plan-reseau", name: "Réseau", priceMonthly: 29900, periodMonths: 1, maxUsers: 30, maxPatients: 5000, maxStorageGb: 100, features: "30 utilisateurs · 5 000 patients", active: true },
  ];
  const salespeople: PlatformSalesperson[] = [
    { id: "sp-1", firstName: "Kossi", lastName: "Agbeko", email: "kossi.agbeko@example.tg", phone: "+228 90 11 22 33", region: "Maritime", commissionRate: 10, monthlyGoal: 500000, active: true, code: "AGBE01", userId: "" },
  ];
  const clients: PlatformClient[] = [
    { id: "cl-1", clinicName: "Clinique Sainte-Marie (fictif)", contactName: "Afi Mensah", email: "contact@sainte-marie.example.tg", phone: "+228 90 44 55 66", status: "trial", source: "web", commercialId: "", ownerId: "", planId: "plan-trial", planAmount: 0, createdAt, lastLoginAt: "" },
    { id: "cl-2", clinicName: "Clinique Espoir (fictif)", contactName: "Kossi Lawson", email: "contact@espoir.example.tg", phone: "+228 90 77 88 99", status: "active", source: "commercial", commercialId: "sp-1", ownerId: "", planId: "plan-clinique", planAmount: 9900, createdAt, lastLoginAt: "" },
  ];
  const subscriptions: PlatformSubscription[] = [
    { id: "sub-1", clientId: "cl-1", planId: "plan-trial", startDate: start, durationMonths: 1, endDate: addMonths(start, 1), status: "active", amount: 0, commission: 0, freeMonths: 0, billingStartDate: start },
    { id: "sub-2", clientId: "cl-2", planId: "plan-clinique", startDate: start, durationMonths: 12, endDate: addMonths(start, 12), status: "active", amount: 9900 * 10, commission: 9900 * 10 * 0.1, freeMonths: FREE_MONTHS_ON_SUBSCRIPTION, billingStartDate: addMonths(start, FREE_MONTHS_ON_SUBSCRIPTION) },
  ];
  const sales: PlatformSale[] = [
    { id: "sale-1", clientId: "cl-2", commercialId: "sp-1", source: "commercial", amount: 9900 * 10, commission: 9900 * 10 * 0.1, status: "confirmée", createdAt, label: "Abonnement Clinique — 12 mois (2 mois gratuits)", commissionDueDate: addMonths(start, FREE_MONTHS_ON_SUBSCRIPTION), paymentConfirmedAt: "", commissionPaidAt: "" },
  ];
  return {
    plans,
    clients,
    salespeople,
    subscriptions,
    sales,
    activityReports: [],
    auditLog: [
      { id: id(), createdAt, actorId: "admin", actorLabel: "Administration ORIONEXA", action: "client.create", entity: "client", recordId: "cl-2", detail: "Clinique Espoir (fictif) inscrite" },
    ],
  };
}

/**
 * Fusion des plans (décision ORIONEXA, 27 nov. 2026) : le plan Solo
 * disparaît, Clinique passe à 9 900 FCFA/mois (10 utilisateurs,
 * 1 000 patients) et Réseau à 29 900 FCFA/mois. La ligne plateforme
 * existante en base n'est pas réécrite par le seed (insertion seulement si
 * absente), donc cette migration aligne les plans déjà stockés au premier
 * accès après le déploiement. Idempotente : ne fait rien une fois appliquée.
 * Ne touche qu'aux plans (jamais aux clients, abonnements, ventes, essais
 * ni à la démo) et conserve les plans créés par l'administrateur.
 */
export function migrateLegacyPlans(data: PlatformData): boolean {
  let changed = false;
  const before = data.plans.length;
  data.plans = data.plans.filter((p) => p.id !== "plan-solo");
  if (data.plans.length !== before) changed = true;
  for (const plan of data.plans) {
    // Audit guide/plans (18 déc. 2026) : aucun quota de stockage n'est
    // appliqué dans le code (maxStorageGb n'est qu'un champ admin) ; la
    // mention « X Go » est retirée des textes de plans déjà stockés pour
    // ne pas promettre une limite non développée. Prix inchangés.
    const features = plan.features.replace(/\s*·\s*\d+\s*Go/g, "");
    if (features !== plan.features) {
      plan.features = features;
      changed = true;
    }
    if (plan.id === "plan-clinique") {
      if (plan.priceMonthly !== 9900 || plan.maxUsers !== 10 || plan.maxPatients !== 1000 || plan.maxStorageGb !== 20) {
        plan.priceMonthly = 9900;
        plan.maxUsers = 10;
        plan.maxPatients = 1000;
        plan.maxStorageGb = 20;
        plan.features = "10 utilisateurs · 1 000 patients";
        changed = true;
      }
    }
    if (plan.id === "plan-reseau") {
      if (plan.priceMonthly !== 29900 || plan.maxUsers !== 30 || plan.maxPatients !== 5000 || plan.maxStorageGb !== 100) {
        plan.priceMonthly = 29900;
        plan.maxUsers = 30;
        plan.maxPatients = 5000;
        plan.maxStorageGb = 100;
        plan.features = "30 utilisateurs · 5 000 patients";
        changed = true;
      }
    }
  }
  return changed;
}
