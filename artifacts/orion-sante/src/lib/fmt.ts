import type { Patient, Visit, VisitInput, Invoice, Payment, Settings, ExpenseCategory } from "@workspace/api-client-react";

export const TZ = "Africa/Lome";
export const LOC = "fr-TG";

const nf = new Intl.NumberFormat(LOC, { maximumFractionDigits: 0 });
export const num = (n: number) => nf.format(Math.round(n || 0)).replace(/\u202f|\u00a0/g, " ");
export const fcfa = (n: number) => `${num(n)} FCFA`;

function safe(iso: string | undefined | null): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return isNaN(d.getTime()) ? null : d;
}
export const fDate = (iso?: string | null) => {
  const d = safe(iso);
  return d ? d.toLocaleDateString(LOC, { timeZone: TZ, day: "2-digit", month: "short", year: "numeric" }) : "—";
};
export const fDateLong = (iso?: string | null) => {
  const d = safe(iso);
  return d ? d.toLocaleDateString(LOC, { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "—";
};
export const fTime = (iso?: string | null) => {
  const d = safe(iso);
  return d ? d.toLocaleTimeString(LOC, { timeZone: TZ, hour: "2-digit", minute: "2-digit" }) : "—";
};
export const fDateTime = (iso?: string | null) => (safe(iso) ? `${fDate(iso)} · ${fTime(iso)}` : "—");

/** Africa/Lome is UTC+0, so ISO UTC day keys are Lomé day keys. */
export const dayKey = (iso: string) => {
  const d = safe(iso);
  return d ? d.toISOString().slice(0, 10) : "";
};
export const todayKey = () => new Date().toISOString().slice(0, 10);
export const addDays = (key: string, n: number) => {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const monthKey = (iso: string) => dayKey(iso).slice(0, 7);
/** Libellé court d'un mois AAAA-MM : « déc. 2025 ». */
export const fMonth = (month: string) => {
  const d = new Date(`${month}-01T00:00:00Z`);
  return isNaN(d.getTime()) ? month : d.toLocaleDateString(LOC, { timeZone: TZ, month: "short", year: "numeric" });
};
/** Dernier jour d'un mois AAAA-MM : « 2025-12-31 ». */
export const monthEnd = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m || m < 1 || m > 12) return "";
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

export const toLocalInput = (iso?: string) => {
  const d = safe(iso);
  return d ? d.toISOString().slice(0, 16) : "";
};
export const nowLocalInput = () => {
  const d = new Date();
  d.setUTCSeconds(0, 0);
  return d.toISOString().slice(0, 16);
};
export const fromLocalInput = (v: string): string | null => {
  if (!v) return null;
  const d = new Date(`${v}:00Z`);
  return isNaN(d.getTime()) ? null : d.toISOString();
};

export const age = (birth: string) => {
  const d = safe(birth);
  if (!d) return null;
  const now = new Date();
  let a = now.getUTCFullYear() - d.getUTCFullYear();
  const m = now.getUTCMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < d.getUTCDate())) a--;
  return a;
};

export const fullName = (p?: Patient | null) => (p ? `${p.lastName.toUpperCase()} ${p.firstName}` : "Patient inconnu");
/** Nom affiché d'un patient dont le dossier a été supprimé (factures et paiements conservés, anonymisés). */
export const patientDisplayName = (p: Patient | null | undefined, anonymized?: boolean) =>
  anonymized ? "Patient supprimé" : fullName(p);
export const initials = (p?: Patient | null) => (p ? `${p.firstName[0] ?? ""}${p.lastName[0] ?? ""}`.toUpperCase() : "?");

export const METHOD: Record<string, string> = { cash: "Espèces", tmoney: "T-Money", flooz: "Flooz", bank: "Banque / virement" };
export const VISIT_STATUS: Record<string, string> = {
  scheduled: "Programmé",
  waiting: "En attente",
  in_progress: "En consultation",
  completed: "Terminé",
  cancelled: "Annulé",
};
export const INVOICE_STATUS: Record<string, string> = { unpaid: "Impayée", partial: "Partielle", paid: "Soldée" };
export const CATEGORY: Record<string, string> = {
  supplies: "Consommables",
  salary: "Salaires",
  utilities: "Eau / électricité",
  equipment: "Équipement",
  other: "Autre",
};
/**
 * Catégories de dépenses définies par la clinique (Cap, 11 déc. 2026).
 * Les 5 catégories historiques sont les valeurs par défaut ; chaque
 * clinique ajoute, renomme et retire les siennes dans les paramètres.
 */
export const DEFAULT_EXPENSE_CATEGORIES: ExpenseCategory[] = Object.entries(CATEGORY).map(([id, name]) => ({ id, name }));
export const expenseCategoriesOf = (settings: Settings | undefined | null): ExpenseCategory[] => {
  const categories = settings?.expenseCategories
    ?.map((c) => ({ id: c.id.trim(), name: c.name.trim() }))
    .filter((c) => c.id && c.name);
  return categories?.length ? categories : DEFAULT_EXPENSE_CATEGORIES;
};
/** Nom affiché d'une catégorie ; repli sur les anciens libellés, puis l'identifiant. */
export const categoryLabel = (settings: Settings | undefined | null, categoryId: string): string =>
  expenseCategoriesOf(settings).find((c) => c.id === categoryId)?.name ?? CATEGORY[categoryId] ?? categoryId;

export const remaining = (inv: Invoice) => Math.max(0, inv.total - inv.paid);

/**
 * TVA (décision Cap, 21 nov. 2026) — taux de la clinique, défaut 18 %.
 * Les lignes de facture sont hors taxes ; total TTC = HT + TVA.
 * Règle miroir du serveur (artifacts/api-server/src/lib/vat.ts) : garder
 * les deux synchronisées.
 */
export const DEFAULT_VAT_RATE = 18;
export const vatRateOf = (settings: Settings | undefined | null): number => {
  const r = settings?.vatRate;
  return typeof r === "number" && Number.isFinite(r) && r >= 0 && r <= 100 ? r : DEFAULT_VAT_RATE;
};
/** TVA d'une ligne HT : arrondi(HT × taux / 100). */
export const vatOn = (subtotal: number, vatRate: number) => Math.round((subtotal * vatRate) / 100);
/**
 * Ventilation d'une facture stockée. `legacy: true` = facture antérieure à
 * la TVA (pas de ventilation) : total = HT = TTC, TVA 0.
 */
export function invoiceVat(inv: Invoice): { subtotal: number; vatRate: number | null; vatAmount: number; legacy: boolean } {
  if (typeof inv.subtotal === "number" && typeof inv.vatAmount === "number" && typeof inv.vatRate === "number") {
    return { subtotal: inv.subtotal, vatRate: inv.vatRate, vatAmount: inv.vatAmount, legacy: false };
  }
  return { subtotal: inv.total, vatRate: null, vatAmount: 0, legacy: true };
}
/** TVA déductible d'une dépense (0 si non renseignée). */
export const expenseVatAmount = (e: { vatAmount?: number }) =>
  typeof e.vatAmount === "number" && e.vatAmount > 0 ? e.vatAmount : 0;
/** Libellé d'un taux, sans décimale inutile : 18 %, 10 %, 5,5 %. */
export const vatLabel = (rate: number) => `${rate.toLocaleString("fr-TG", { maximumFractionDigits: 2 })} %`;

export const visitToInput = (v: Visit): VisitInput => ({
  patientId: v.patientId,
  service: v.service,
  practitioner: v.practitioner,
  scheduledAt: v.scheduledAt,
  status: v.status,
  reason: v.reason ?? "",
  notes: v.notes ?? "",
  prescription: v.prescription ?? "",
  temperature: v.temperature ?? "",
  bloodPressure: v.bloodPressure ?? "",
  weight: v.weight ?? "",
});

/** Balance before & after a given payment, from the server-recorded payment history. */
export function paymentBalances(payment: Payment, invoice: Invoice | undefined, payments: Payment[]) {
  if (!invoice) return { before: payment.amount, after: 0 };
  const prior = payments
    .filter((p) => p.invoiceId === invoice.id && p.id !== payment.id)
    .filter((p) => p.createdAt < payment.createdAt || (p.createdAt === payment.createdAt && p.receiptNumber < payment.receiptNumber))
    .reduce((s, p) => s + p.amount, 0);
  const before = Math.max(0, invoice.total - prior);
  return { before, after: Math.max(0, before - payment.amount) };
}

export function errMsg(e: unknown): string {
  const any = e as { data?: { error?: string; message?: string }; message?: string } | undefined;
  return any?.data?.error || any?.data?.message || any?.message || "Une erreur est survenue.";
}

export const intOnly = (v: string) => {
  const n = Math.round(Number(String(v).replace(/\s/g, "")));
  return Number.isFinite(n) ? n : 0;
};
