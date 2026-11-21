/**
 * TVA de la clinique — décision de Cap (21 nov. 2026).
 *
 * Le taux de TVA est un réglage de la clinique (settings.vatRate) : 0 %, 18 %
 * ou un taux personnalisé saisi librement ; défaut 18 %. Les prix des lignes
 * de facture sont hors taxes : TVA = arrondi(HT × taux / 100), TTC = HT + TVA.
 *
 * Les factures créées avant l'introduction de la TVA n'ont pas de ventilation
 * (ni subtotal, ni vatRate, ni vatAmount) : leur total historique reste
 * HT = TTC, TVA 0 — on ne réécrit jamais l'historique.
 *
 * Module sans dépendance (aucun import) pour rester testable tel quel avec
 * `node --test` ; la même règle de repli existe côté frontal (lib/fmt.ts,
 * `invoiceVat`) — garder les deux synchronisées.
 */

export const DEFAULT_VAT_RATE = 18;

/** Taux valide (0–100) ou défaut 18 % si absent/invalide. */
export function normalizeVatRate(value: unknown): number {
  if (value === null || value === undefined) return DEFAULT_VAT_RATE;
  if (typeof value === "string" && value.trim() === "") return DEFAULT_VAT_RATE;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 100) return DEFAULT_VAT_RATE;
  return n;
}

export type InvoiceLineLike = { quantity: number; unitPrice: number };

export function computeInvoiceTotals(
  lines: InvoiceLineLike[],
  vatRate: unknown,
): { subtotal: number; vatRate: number; vatAmount: number; total: number } {
  const subtotal = lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
  const rate = normalizeVatRate(vatRate);
  const vatAmount = Math.round((subtotal * rate) / 100);
  return { subtotal, vatRate: rate, vatAmount, total: subtotal + vatAmount };
}

export type StoredInvoiceLike = {
  total: number;
  subtotal?: number;
  vatRate?: number;
  vatAmount?: number;
};

/**
 * Ventilation d'une facture stockée. `legacy: true` = facture antérieure à la
 * TVA : pas de ventilation, total = HT = TTC, TVA 0.
 */
export function invoiceVat(invoice: StoredInvoiceLike): {
  subtotal: number;
  vatRate: number | null;
  vatAmount: number;
  legacy: boolean;
} {
  if (
    typeof invoice.subtotal === "number" &&
    typeof invoice.vatAmount === "number" &&
    typeof invoice.vatRate === "number"
  ) {
    return { subtotal: invoice.subtotal, vatRate: invoice.vatRate, vatAmount: invoice.vatAmount, legacy: false };
  }
  return { subtotal: invoice.total, vatRate: null, vatAmount: 0, legacy: true };
}

/** TVA déductible d'une dépense (0 si non renseignée). */
export function expenseVatAmount(expense: { vatAmount?: number }): number {
  return typeof expense.vatAmount === "number" && expense.vatAmount > 0 ? expense.vatAmount : 0;
}
