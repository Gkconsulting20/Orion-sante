import { randomUUID } from "node:crypto";
import { GetWorkspaceResponse, ROLE_LABELS, type AuditLogEntry, type ClinicRole, type ExpenseCategory, type Service } from "@workspace/api-zod";
import { computeInvoiceTotals, DEFAULT_VAT_RATE, normalizeVatRate } from "./vat";

/**
 * Propriétaire de LA démo fixe partagée (décision Cap, 4 déc. 2026) :
 * tous les visiteurs anonymes ouvrent cette même clinique. NE JAMAIS
 * supprimer ni purger cette ligne — le reset nocturne restaure son
 * contenu, il ne la recrée pas.
 */
export const DEMO_OWNER = "demo:shared";

/**
 * Logo d'exemple de la clinique de démonstration (Cap, 11 déc. 2026) :
 * croix médicale blanche sur fond bleu nuit, anneau doré — PNG 256x256
 * embarqué en base64 (~2 Ko) pour montrer le logo sur les rapports PDF
 * et les documents imprimés de la démo figée.
 */
const DEMO_LOGO =
  "data:image/png;base64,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";

export type ClinicData = Omit<ReturnType<typeof GetWorkspaceResponse.parse>, "isDemo" | "role">;
export const id = () => randomUUID();

/**
 * Catégories de dépenses par défaut (Cap, 11 déc. 2026) : point de départ
 * seulement. Chaque clinique définit ensuite les siennes dans ses
 * paramètres (ajout, renommage, retrait d'une catégorie inutilisée).
 * Les identifiants historiques sont conservés pour que les dépenses déjà
 * enregistrées gardent leur catégorie.
 */
export const DEFAULT_EXPENSE_CATEGORIES: ExpenseCategory[] = [
  { id: "supplies", name: "Consommables" },
  { id: "salary", name: "Salaires" },
  { id: "utilities", name: "Eau / électricité" },
  { id: "equipment", name: "Équipement" },
  { id: "other", name: "Autre" },
];

const categoryNameKey = (name: string) => name.trim().toLocaleLowerCase("fr-FR");

/**
 * Normalise une liste de catégories stockée ou reçue. Renvoie null si la
 * liste est invalide : vide, identifiant ou nom vide/trop long, identifiant
 * en double, ou nom en double (casse et espaces ignorés).
 */
export function normalizeExpenseCategories(input: unknown): ExpenseCategory[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > 100) return null;
  const ids = new Set<string>();
  const names = new Set<string>();
  const categories: ExpenseCategory[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") return null;
    const { id: rawId, name: rawName } = raw as { id?: unknown; name?: unknown };
    if (typeof rawId !== "string" || typeof rawName !== "string") return null;
    const categoryId = rawId.trim();
    const name = rawName.trim();
    if (!categoryId || categoryId.length > 100 || !name || name.length > 100) return null;
    const nameKey = categoryNameKey(name);
    if (ids.has(categoryId) || names.has(nameKey)) return null;
    ids.add(categoryId);
    names.add(nameKey);
    categories.push({ id: categoryId, name });
  }
  return categories;
}

/** Catégories effectives d'une clinique, défauts pour les anciennes lignes. */
export function expenseCategoriesOf(data: ClinicData): ExpenseCategory[] {
  return normalizeExpenseCategories(data.settings.expenseCategories)
    ?? DEFAULT_EXPENSE_CATEGORIES.map((category) => ({ ...category }));
}

/**
 * Catégories utilisées par l'historique qu'une nouvelle liste retirerait.
 * Leur retrait est refusé côté serveur pour garder rapports et exports
 * lisibles ; le renommage, lui, conserve l'identifiant.
 */
export function removedUsedExpenseCategories(
  data: ClinicData,
  nextCategories: ExpenseCategory[],
): ExpenseCategory[] {
  const keptIds = new Set(nextCategories.map((category) => category.id));
  const usedIds = new Set(data.expenses.map((expense) => expense.category));
  return expenseCategoriesOf(data).filter(
    (category) => usedIds.has(category.id) && !keptIds.has(category.id),
  );
}

/**
 * Services / activités définis par la clinique (Cap, 11 déc. 2026) :
 * point de départ seulement. Chaque clinique ajoute les siens dans ses
 * paramètres (Radiologie, Maternité, Chirurgie…), les renomme et retire
 * ceux inutilisés. Les consultations, factures et dépenses rattachées
 * portent le nom du service ; un renommage est propagé à l'historique
 * pour que la ventilation par activité reste cohérente.
 */
export const DEFAULT_SERVICES: Service[] = [
  { id: "general", name: "Médecine générale", price: 5000 },
  { id: "pediatric", name: "Pédiatrie", price: 7500 },
  { id: "gyneco", name: "Gynécologie", price: 10000 },
  { id: "lab", name: "Laboratoire", price: 3500 },
  { id: "imaging", name: "Radiologie", price: 15000 },
  { id: "nursing", name: "Soins infirmiers", price: 2500 },
];

const serviceNameKey = (name: string) => name.trim().toLocaleLowerCase("fr-FR");

/** Normalise une liste de services reçue ; null si invalide. */
export function normalizeServices(input: unknown): Service[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > 100) return null;
  const ids = new Set<string>();
  const names = new Set<string>();
  const services: Service[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") return null;
    const { id: rawId, name: rawName, price } = raw as { id?: unknown; name?: unknown; price?: unknown };
    if (typeof rawId !== "string" || typeof rawName !== "string") return null;
    const serviceId = rawId.trim();
    const name = rawName.trim();
    if (!serviceId || serviceId.length > 100 || !name || name.length > 100) return null;
    if (typeof price !== "number" || !Number.isSafeInteger(price) || price < 0 || price > 100_000_000) return null;
    const nameKey = serviceNameKey(name);
    if (ids.has(serviceId) || names.has(nameKey)) return null;
    ids.add(serviceId);
    names.add(nameKey);
    services.push({ id: serviceId, name, price });
  }
  return services;
}

/** Noms de services utilisés par l'historique (consultations, factures, dépenses rattachées). */
export function usedServiceNames(data: ClinicData): Set<string> {
  const used = new Set<string>();
  for (const visit of data.visits) if (visit.service?.trim()) used.add(visit.service.trim());
  for (const invoice of data.invoices) if (invoice.service?.trim()) used.add(invoice.service.trim());
  for (const expense of data.expenses) if (expense.service?.trim()) used.add(expense.service.trim());
  return used;
}

/**
 * Services utilisés que la nouvelle liste retirerait (nom absent de la
 * nouvelle liste). Leur retrait est refusé côté serveur ; le renommage
 * (même identifiant) reste possible et est propagé à l'historique.
 */
export function removedUsedServices(data: ClinicData, nextServices: Service[]): Service[] {
  const nextNames = new Set(nextServices.map((service) => serviceNameKey(service.name)));
  const used = usedServiceNames(data);
  return (data.settings.services ?? []).filter(
    (service) => used.has(service.name.trim()) && !nextNames.has(serviceNameKey(service.name)),
  );
}

/** Propage les renommages (même identifiant, nouveau nom) à l'historique. */
export function applyServiceRenames(data: ClinicData, nextServices: Service[]): number {
  const renames = new Map<string, string>();
  for (const next of nextServices) {
    const previous = (data.settings.services ?? []).find((service) => service.id === next.id);
    if (previous && previous.name.trim() !== next.name.trim()) renames.set(previous.name.trim(), next.name.trim());
  }
  if (renames.size === 0) return 0;
  let changed = 0;
  for (const visit of data.visits) {
    const renamed = renames.get(visit.service?.trim() ?? "");
    if (renamed) { visit.service = renamed; changed++; }
  }
  for (const invoice of data.invoices) {
    const renamed = renames.get(invoice.service?.trim() ?? "");
    if (renamed) { invoice.service = renamed; changed++; }
  }
  for (const expense of data.expenses) {
    const renamed = expense.service ? renames.get(expense.service.trim()) : undefined;
    if (renamed) { expense.service = renamed; changed++; }
  }
  return changed;
}

/** Le nom correspond-il à un service défini par la clinique ? */
export function isConfiguredService(data: ClinicData, name: string): boolean {
  const key = serviceNameKey(name);
  return (data.settings.services ?? []).some((service) => serviceNameKey(service.name) === key);
}

export const now = () => new Date().toISOString();
export const day = (date: string) => date.slice(0, 10);
export const today = () => day(now()); // Togo is UTC year round.

/**
 * Journal d'audit de la clinique. Métadonnées seulement : jamais de données
 * médicales, jamais de diagnostic, jamais de contenu clinique. Le numéro de
 * dossier (PAT-0001) suffit à retrouver l'enregistrement concerné.
 */
export function auditLog(
  data: ClinicData,
  actorId: string,
  actorLabel: string,
  action: string,
  entity: string,
  recordId: string,
  detail: string,
) {
  const entry: AuditLogEntry = { id: id(), createdAt: now(), actorId, actorLabel, action, entity, recordId, detail };
  data.auditLog.unshift(entry);
  data.auditLog = data.auditLog.slice(0, 500);
}

/** Libellé de l'acteur pour le journal : nom du membre, sinon son rôle. */
export function actorLabelFor(data: ClinicData, userId: string | null, isDemo: boolean): string {
  if (isDemo) return "Démonstration";
  if (!userId) return "Inconnu";
  const member = data.members.find((m) => m.userId === userId);
  return member?.name?.trim() || member?.email || "Propriétaire";
}

/**
 * Normalise les lignes créées avant l'ajout de la protection des données :
 * membres et journal absents, consentement non renseigné. Appelé à chaque
 * chargement de la clinique, en mémoire ; persisté uniquement lors d'une
 * écriture (withClinic write=true).
 *
 * TVA (décision Cap, 21 nov. 2026) : les cliniques créées avant ce réglage
 * n'ont pas de vatRate — elles prennent le défaut 18 %. Les factures
 * antérieures à la TVA, elles, ne sont PAS retouchées : leur total reste
 * HT = TTC (voir `invoiceVat` dans ./vat.ts).
 */
export function ensureClinicShape(data: ClinicData, ownerUserId: string | null) {
  if (typeof data.settings.vatRate !== "number") data.settings.vatRate = DEFAULT_VAT_RATE;
  else data.settings.vatRate = normalizeVatRate(data.settings.vatRate);
  // Catégories de dépenses configurables (Cap, 11 déc. 2026) : les
  // cliniques créées avant ce réglage reçoivent les 5 catégories par
  // défaut, avec les mêmes identifiants que leurs dépenses existantes.
  data.settings.expenseCategories = expenseCategoriesOf(data);
  // Services : une ancienne clinique sans service (ou liste vide) reçoit
  // les services par défaut, pour toujours pouvoir consulter/facturer.
  if (!Array.isArray(data.settings.services) || data.settings.services.length === 0) {
    data.settings.services = DEFAULT_SERVICES.map((service) => ({ ...service }));
  }
  if (!Array.isArray(data.members)) data.members = [];
  if (data.members.length === 0 && ownerUserId) {
    data.members.push({ userId: ownerUserId, name: "", email: "", role: "owner" as ClinicRole });
  }
  if (!Array.isArray(data.auditLog)) data.auditLog = [];
  for (const p of data.patients) {
    if (typeof p.consentGiven !== "boolean") p.consentGiven = false;
    if (p.consentGiven && !p.consentDate) p.consentDate = day(p.createdAt);
    if (p.consentGiven && !p.consentMethod) p.consentMethod = "oral";
  }
}

export function initialData(isDemo: boolean, ownerUserId?: string | null): ClinicData {
  const settings: ClinicData["settings"] = {
    clinicName: isDemo ? "Clinique de démonstration" : "Mon établissement",
    address: "Lomé, Togo",
    phone: "",
    email: "",
    receiptFooter: "Merci de votre confiance. Conservez ce reçu.",
    vatRate: DEFAULT_VAT_RATE,
    // Logo d'exemple dans la démo seulement : une vraie clinique configure
    // le sien à la création ou dans les paramètres.
    ...(isDemo ? { logo: DEMO_LOGO } : {}),
    services: DEFAULT_SERVICES.map((service) => ({ ...service })),
    practitioners: ["Dr Mensah", "Dr Lawson", "Dr Amégan"],
    expenseCategories: DEFAULT_EXPENSE_CATEGORIES.map((category) => ({ ...category })),
  };
  const data: ClinicData = {
    settings, patients: [], visits: [], invoices: [], payments: [], expenses: [],
    cashSession: { isOpen: false, openingBalance: 0, openedAt: "", closedAt: "", closingBalance: 0 },
    activity: [],
    members: isDemo
      ? [{ userId: "demo", name: "Démonstration", email: "", role: "owner" as ClinicRole }]
      : ownerUserId
        ? [{ userId: ownerUserId, name: "", email: "", role: "owner" as ClinicRole }]
        : [],
    auditLog: [],
  };
  if (!isDemo) return data;
  // Exercice de démonstration 2026 (Cap, 3 déc. 2026) : une année complète
  // d'activité pour une clinique privée fictive de Lomé, en dates fixes
  // (1er janvier – 31 décembre 2026) — 15 patients, ~20 consultations par
  // mois, factures avec TVA 18 % visible (HT / TVA / TTC), règlements par
  // tous les modes (espèces, TMoney, Flooz, virement), dépenses mensuelles,
  // caisse de décembre et rapports. Démo complète (Cap, 4 déc. 2026) :
  // rendez-vous de la dernière semaine (tous les statuts, dont « en
  // consultation ») et journal d'audit couvrant 12 des 15 actions.
  // Cohérence : chaque facture payée a son règlement ; la caisse de
  // décembre s'ouvre avec les espèces accumulées de janvier à novembre
  // moins les dépenses en espèces de la même période, de sorte que le
  // solde de caisse attendu se boucle.
  const demoDay = (month: number, day: number) =>
    `2026-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const demoAt = (date: string, time: string) => `${date}T${time}:00.000Z`;
  // Ajoute des jours à une date AAAA-MM-JJ, plafonné au 31 décembre 2026.
  const demoAddDays = (date: string, days: number) => {
    const dt = new Date(`${date}T00:00:00.000Z`);
    dt.setUTCDate(dt.getUTCDate() + days);
    const out = dt.toISOString().slice(0, 10);
    return out > "2026-12-31" ? "2026-12-31" : out;
  };
  const SESSION_OPEN = "2026-12-01T06:00:00.000Z";

  // 15 patients fictifs, inscrits de janvier à décembre 2026, consentements
  // variés : écrit, oral, absent.
  const demoPatients: Array<{
    firstName: string; lastName: string; sex: "F" | "M"; birthDate: string;
    phone: string; address: string; emergencyContact: string; allergies: string;
    consent: "écrit" | "oral" | null; registered: string;
  }> = [
    { firstName: "Afi", lastName: "Mensah", sex: "F", birthDate: "1992-05-14", phone: "+228 90 00 00 01", address: "Lomé — Hédzranawoé (données fictives)", emergencyContact: "Contact de démonstration", allergies: "Pénicilline (exemple fictif)", consent: "écrit", registered: "2026-01-08" },
    { firstName: "Kossi", lastName: "Lawson", sex: "M", birthDate: "1984-09-20", phone: "+228 90 00 00 02", address: "Agoè (données fictives)", emergencyContact: "", allergies: "", consent: null, registered: "2026-01-15" },
    { firstName: "Akouvi", lastName: "Amégan", sex: "F", birthDate: "2018-03-08", phone: "+228 90 00 00 03", address: "Adidogomé (données fictives)", emergencyContact: "Parent de démonstration", allergies: "", consent: "oral", registered: "2026-02-03" },
    { firstName: "Yao", lastName: "Kpeglo", sex: "M", birthDate: "1978-11-02", phone: "+228 90 00 00 04", address: "Bè (données fictives)", emergencyContact: "", allergies: "", consent: "écrit", registered: "2026-02-20" },
    { firstName: "Adjoa", lastName: "Sossou", sex: "F", birthDate: "1995-07-25", phone: "+228 90 00 00 05", address: "Nyékonakpoè (données fictives)", emergencyContact: "Contact de démonstration", allergies: "", consent: "oral", registered: "2026-03-05" },
    { firstName: "Komlan", lastName: "Aziadzi", sex: "M", birthDate: "1968-01-30", phone: "+228 90 00 00 06", address: "Tokoin (données fictives)", emergencyContact: "", allergies: "Aspirine (exemple fictif)", consent: "écrit", registered: "2026-03-18" },
    { firstName: "Esi", lastName: "Dossou", sex: "F", birthDate: "2001-04-12", phone: "+228 90 00 00 07", address: "Kégué (données fictives)", emergencyContact: "", allergies: "", consent: null, registered: "2026-04-09" },
    { firstName: "Mawuli", lastName: "Gbekou", sex: "M", birthDate: "1989-12-05", phone: "+228 90 00 00 08", address: "Amoutivé (données fictives)", emergencyContact: "Contact de démonstration", allergies: "", consent: "oral", registered: "2026-05-14" },
    { firstName: "Abla", lastName: "Kpatcha", sex: "F", birthDate: "1975-06-19", phone: "+228 90 00 00 09", address: "Agoè-Nyivé (données fictives)", emergencyContact: "", allergies: "", consent: "écrit", registered: "2026-06-02" },
    { firstName: "Sénam", lastName: "Agbeko", sex: "M", birthDate: "2010-08-23", phone: "+228 90 00 00 10", address: "Baguida (données fictives)", emergencyContact: "Parent de démonstration", allergies: "", consent: "oral", registered: "2026-07-11" },
    { firstName: "Kafui", lastName: "Tsolenyanu", sex: "F", birthDate: "1998-02-14", phone: "+228 90 00 00 11", address: "Anfamé (données fictives)", emergencyContact: "", allergies: "", consent: null, registered: "2026-08-07" },
    { firstName: "Edem", lastName: "Kossi", sex: "M", birthDate: "1959-10-31", phone: "+228 90 00 00 12", address: "Hédzranawoé (données fictives)", emergencyContact: "Contact de démonstration", allergies: "", consent: "écrit", registered: "2026-09-16" },
    { firstName: "Ama", lastName: "Hounkpe", sex: "F", birthDate: "1986-03-27", phone: "+228 90 00 00 13", address: "Tokoin-Wuiti (données fictives)", emergencyContact: "", allergies: "", consent: "oral", registered: "2026-10-21" },
    { firstName: "Kwame", lastName: "Djobo", sex: "M", birthDate: "1993-09-09", phone: "+228 90 00 00 14", address: "Adidogomé (données fictives)", emergencyContact: "Contact de démonstration", allergies: "", consent: "écrit", registered: "2026-11-12" },
    { firstName: "Yao", lastName: "Agbessi", sex: "M", birthDate: "1980-04-17", phone: "+228 90 00 00 15", address: "Bè (données fictives)", emergencyContact: "", allergies: "", consent: null, registered: "2026-12-03" },
  ];
  data.patients = demoPatients.map((p, i) => ({
    id: id(), number: `PAT-${String(i + 1).padStart(4, "0")}`,
    firstName: p.firstName, lastName: p.lastName, sex: p.sex, birthDate: p.birthDate,
    phone: p.phone, address: p.address, emergencyContact: p.emergencyContact, allergies: p.allergies,
    consentGiven: p.consent !== null,
    ...(p.consent ? { consentDate: p.registered, consentMethod: p.consent } : {}),
    createdAt: demoAt(p.registered, "09:00"),
  }));

  // Équipe de la clinique (rôles visibles dans Utilisateurs). La démo est
  // anonyme (cookie, pas de connexion Clerk) : le visiteur est toujours
  // propriétaire et ne peut pas se connecter sous un autre rôle — les
  // restrictions par rôle ne sont donc pas démontrables en mode démo.
  data.members = [
    { userId: "demo", name: "Démonstration", email: "", role: "owner" as ClinicRole },
    { userId: "demo-medecin", name: "Dr Aya Lawson", email: "medecin.demo@exemple.tg", role: "doctor" as ClinicRole },
    { userId: "demo-secretaire", name: "Koffi Agbessi", email: "secretaire.demo@exemple.tg", role: "secretary" as ClinicRole },
    { userId: "demo-comptable", name: "Afi Dovi", email: "comptable.demo@exemple.tg", role: "accountant" as ClinicRole },
  ];

  // 20 consultations par mois, patients / services / praticiens en rotation.
  // Statuts : terminées pour l'essentiel, quelques annulées, et 2 rendez-vous
  // de décembre (en attente / planifié) pour montrer ces statuts.
  const REASONS: Record<string, string[]> = {
    "Médecine générale": ["Consultation générale", "Consultation de contrôle", "Suivi tension artérielle"],
    "Pédiatrie": ["Suivi pédiatrique", "Consultation enfant", "Suivi de croissance"],
    "Gynécologie": ["Consultation gynécologique", "Suivi de grossesse (exemple fictif)"],
    "Laboratoire": ["Analyses de contrôle", "Bilan sanguin (exemple fictif)"],
    "Radiologie": ["Échographie (exemple fictif)", "Radiographie (exemple fictif)"],
    "Soins infirmiers": ["Pansement", "Soins infirmiers"],
  };
  type VisitStatus = ClinicData["visits"][number]["status"];
  for (let m = 1; m <= 12; m++) {
    for (let k = 0; k < 20; k++) {
      const patient = data.patients[(m * 2 + k * 3) % data.patients.length]!;
      const service = settings.services[(m + k * 2) % settings.services.length]!;
      // Un jour DISTINCT par consultation dans le mois : l'ancienne formule
      // (m*7 + k*3) % 27 avait une période de 9 en k, donc k et k+9
      // tombaient le même jour à la même heure avec le même praticien —
      // jusqu'à 3 consultations à la même minute, et l'historique semblait
      // afficher chaque consultation en double. Ici (m*3 + k) % 26 donne
      // 20 jours distincts pour k = 0..19 : plus aucune collision d'horaire.
      const dayNum = 2 + ((m * 3 + k) % 26);
      const hour = 8 + (k % 9);
      const minutes = (k % 3) * 20;
      const time = `${String(hour).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
      let status: VisitStatus = "completed";
      if ((m * 10 + k) % 23 === 0) status = "cancelled";
      if (m === 12 && k === 18) status = "waiting";
      if (m === 12 && k === 19) status = "scheduled";
      const reasons = REASONS[service.name] ?? ["Consultation"];
      const completed = status === "completed";
      data.visits.push({
        id: id(), patientId: patient.id, service: service.name,
        practitioner: settings.practitioners[(m + k) % settings.practitioners.length]!,
        scheduledAt: demoAt(demoDay(m, dayNum), time), status,
        reason: reasons[(m + k) % reasons.length]!,
        notes: completed && k % 4 === 0 ? "Exemple fictif — aucune donnée médicale réelle." : "",
        prescription: completed && k % 5 === 0 ? "Ordonnance fictive (exemple)." : "",
        temperature: completed && k % 3 === 0 ? "36.8" : "",
        bloodPressure: completed && k % 3 === 0 ? "120/80" : "",
        weight: completed && k % 3 === 0 ? String(55 + ((m + k) % 30)) : "",
        createdAt: demoAt(demoDay(m, dayNum), time),
      });
    }
  }

  // Rendez-vous de la dernière semaine de décembre (démo complète) : la
  // file d'attente et les consultations en cours, absentes du reste de
  // l'exercice — pour montrer tous les statuts (programmé, en attente,
  // en consultation). Visites non terminées : aucune facture n'est créée.
  const extraVisits: Array<{ day: string; time: string; status: VisitStatus; patient: number; service: number; practitioner: number }> = [
    { day: "2026-12-29", time: "09:00", status: "scheduled", patient: 0, service: 0, practitioner: 0 },
    { day: "2026-12-30", time: "10:30", status: "waiting", patient: 5, service: 3, practitioner: 1 },
    { day: "2026-12-30", time: "14:00", status: "in_progress", patient: 9, service: 1, practitioner: 2 },
    { day: "2026-12-31", time: "09:30", status: "scheduled", patient: 3, service: 5, practitioner: 0 },
    { day: "2026-12-31", time: "11:00", status: "in_progress", patient: 12, service: 2, practitioner: 1 },
  ];
  for (const e of extraVisits) {
    const patient = data.patients[e.patient]!;
    const service = settings.services[e.service]!;
    const reasons = REASONS[service.name] ?? ["Consultation"];
    data.visits.push({
      id: id(), patientId: patient.id, service: service.name,
      practitioner: settings.practitioners[e.practitioner]!,
      scheduledAt: demoAt(e.day, e.time), status: e.status,
      reason: reasons[0]!,
      notes: "",
      prescription: "",
      temperature: e.status === "in_progress" ? "36.8" : "",
      bloodPressure: e.status === "in_progress" ? "120/80" : "",
      weight: e.status === "in_progress" ? String(55 + e.patient * 2) : "",
      createdAt: demoAt(e.day, e.time),
    });
  }

  // Une facture par consultation terminée, TVA 18 % ventilée (HT / TVA / TTC).
  // Plan de règlement : les 2 dernières factures de décembre restent
  // impayées, 2 factures restent partielles, 1 sur 12 est soldée en 2 fois.
  const METHODS = ["cash", "tmoney", "flooz", "bank"] as const;
  const METHOD_REF: Record<string, string> = { cash: "ESP-2026-", tmoney: "TM-2026-", flooz: "FZ-2026-", bank: "VIR-2026-" };
  const completedVisits = data.visits.filter((v) => v.status === "completed");
  let paymentSeq = 0;
  completedVisits.forEach((visit, i) => {
    const service = settings.services.find((s) => s.name === visit.service)!;
    const lines = [{ label: service.name, quantity: 1, unitPrice: service.price }];
    if (i % 3 === 0) {
      lines.push(i % 6 === 0
        ? { label: "Analyses complémentaires", quantity: 1, unitPrice: 3500 }
        : { label: "Médicaments", quantity: 1, unitPrice: 2500 });
    }
    const totals = computeInvoiceTotals(lines, settings.vatRate);
    const invoiceId = id();
    const invoiceDate = day(visit.scheduledAt);
    const isUnpaid = i >= completedVisits.length - 2;
    const isPartial = i === 40 || i === 75;
    const twoPayments = !isUnpaid && !isPartial && i % 12 === 5;
    let paid = 0;
    const addPayment = (amount: number, date: string, time: string) => {
      const method = METHODS[paymentSeq % METHODS.length]!;
      paymentSeq++;
      data.payments.push({
        id: id(), invoiceId, patientId: visit.patientId, amount, method,
        reference: `${METHOD_REF[method]}${String(paymentSeq).padStart(4, "0")}`,
        requestId: id(),
        receiptNumber: `REC-2026-${String(paymentSeq).padStart(4, "0")}`,
        createdAt: demoAt(date, time),
      });
    };
    if (!isUnpaid) {
      if (isPartial) {
        const amount = Math.round(totals.total * 0.55);
        addPayment(amount, invoiceDate, "14:00");
        paid = amount;
      } else if (twoPayments) {
        const first = Math.round(totals.total / 2);
        addPayment(first, invoiceDate, "14:00");
        addPayment(totals.total - first, demoAddDays(invoiceDate, 3), "16:00");
        paid = totals.total;
      } else {
        addPayment(totals.total, demoAddDays(invoiceDate, i % 2), "14:00");
        paid = totals.total;
      }
    }
    data.invoices.push({
      id: invoiceId, number: `FAC-2026-${String(i + 1).padStart(4, "0")}`,
      patientId: visit.patientId, visitId: visit.id, service: visit.service, lines,
      subtotal: totals.subtotal, vatRate: totals.vatRate, vatAmount: totals.vatAmount,
      total: totals.total, paid,
      status: paid === 0 ? "unpaid" : paid === totals.total ? "paid" : "partial",
      createdAt: demoAt(invoiceDate, "11:00"),
    });
  });

  // Dépenses mensuelles récurrentes + achats ponctuels ; la TVA déductible
  // est renseignée sur les consommables et l'équipement (18 %).
  type ExpenseSpec = {
    day: number; label: string; supplier: string;
    category: "supplies" | "salary" | "utilities" | "equipment" | "other";
    amount: number; method: "cash" | "tmoney" | "flooz" | "bank"; vat: boolean;
    // Activité rattachée (comptabilité par activités) : seulement les
    // coûts directs évidents ; salaires et charges générales restent
    // non affectés, sans imputation inventée.
    service?: string;
  };
  const expensesForMonth = (m: number): ExpenseSpec[] => {
    const list: ExpenseSpec[] = [
      { day: 5, label: "Électricité", supplier: "Compagnie d'électricité (fictif)", category: "utilities", amount: 10000 + (m % 3) * 2000, method: "bank", vat: false },
      { day: 8, label: "Eau", supplier: "Compagnie des eaux (fictif)", category: "utilities", amount: 5000, method: "bank", vat: false },
      { day: 12, label: "Consommables médicaux", supplier: "Fournisseur médical (fictif)", category: "supplies", amount: 20000 + (m % 4) * 5000, method: "bank", vat: true, service: "Laboratoire" },
      { day: 28, label: "Salaire — secrétaire", supplier: "Clinique (paie)", category: "salary", amount: 35000, method: "bank", vat: false },
      { day: 28, label: "Salaire — agent d'entretien", supplier: "Clinique (paie)", category: "salary", amount: 25000, method: "bank", vat: false },
    ];
    if (m === 2 || m === 8) list.push({ day: 18, label: "Carburant — groupe électrogène", supplier: "Station-service (fictif)", category: "other", amount: 20000, method: "cash", vat: false });
    if (m === 3 || m === 11) list.push({ day: 15, label: "Maintenance équipement", supplier: "Technicien (fictif)", category: "equipment", amount: 30000, method: "bank", vat: true, service: "Radiologie" });
    if (m === 5) list.push({ day: 20, label: "Achat tensiomètre", supplier: "Fournisseur médical (fictif)", category: "equipment", amount: 45000, method: "bank", vat: true, service: "Médecine générale" });
    if (m === 6) list.push({ day: 10, label: "Papeterie et fournitures de bureau", supplier: "Librairie (fictif)", category: "other", amount: 12000, method: "cash", vat: false });
    if (m === 4 || m === 9 || m === 12) list.push({ day: m === 12 ? 10 : 22, label: "Produits d'entretien", supplier: "Fournisseur (fictif)", category: "supplies", amount: 10000, method: "cash", vat: false });
    if (m === 10) list.push({ day: 15, label: "Achat stérilisateur", supplier: "Fournisseur médical (fictif)", category: "equipment", amount: 120000, method: "bank", vat: true, service: "Soins infirmiers" });
    return list;
  };
  for (let m = 1; m <= 12; m++) {
    for (const e of expensesForMonth(m)) {
      data.expenses.push({
        id: id(), label: e.label, supplier: e.supplier, category: e.category,
        amount: e.amount, method: e.method,
        ...(e.service ? { service: e.service } : {}),
        vatAmount: e.vat ? Math.round((e.amount * 18) / 100) : 0,
        createdAt: demoAt(demoDay(m, e.day), "10:00"),
      });
    }
  }

  // La caisse de décembre s'ouvre le 1er décembre à 06:00 avec les espèces
  // déjà en caisse : règlements en espèces de janvier à novembre, moins les
  // dépenses en espèces de la même période. Ainsi le circuit de l'argent se
  // boucle : espèces reçues − espèces dépensées = espèces attendues en caisse.
  const cashBeforeSession = data.payments
    .filter((p) => p.method === "cash" && p.createdAt < SESSION_OPEN)
    .reduce((s, p) => s + p.amount, 0)
    - data.expenses
      .filter((e) => e.method === "cash" && e.createdAt < SESSION_OPEN)
      .reduce((s, e) => s + e.amount, 0);
  data.cashSession = { isOpen: true, openingBalance: cashBeforeSession, openedAt: SESSION_OPEN, closedAt: "", closingBalance: 0 };

  // Activité et journal d'audit fictifs, construits à partir des données
  // générées (numéros et dates réels), du plus récent au plus ancien.
  const firstPatient = data.patients[0]!;
  const firstInvoice = data.invoices[0]!;
  const midInvoice = data.invoices[Math.floor(data.invoices.length / 2)]!;
  const lastInvoice = data.invoices[data.invoices.length - 1]!;
  const firstPayment = data.payments[0]!;
  const lastPayment = data.payments[data.payments.length - 1]!;
  const midPayment = data.payments[Math.floor(data.payments.length / 2)]!;
  const sterilizer = data.expenses.find((e) => e.label === "Achat stérilisateur")!;
  const octExpense = data.expenses.find((e) => e.createdAt.startsWith("2026-10"))!;
  const juneVisit = data.visits.find((v) => v.scheduledAt.startsWith("2026-06") && v.status === "completed")!;
  const julyVisit = data.visits.find((v) => v.scheduledAt.startsWith("2026-07") && v.status === "completed")!;
  data.activity = [
    { kind: "payment", label: "Règlements de décembre — démonstration", createdAt: lastPayment.createdAt },
    { kind: "cash", label: "Caisse de décembre ouverte", createdAt: SESSION_OPEN },
    { kind: "expense", label: "Dépenses de la clinique — exercice 2026", createdAt: octExpense.createdAt },
    { kind: "payment", label: "Règlements enregistrés — démonstration", createdAt: midPayment.createdAt },
    { kind: "invoice", label: "Factures de l'exercice 2026", createdAt: firstInvoice.createdAt },
    { kind: "patient", label: "Dossiers patients fictifs créés — exercice 2026", createdAt: firstPatient.createdAt },
  ]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((a) => ({ id: id(), ...a }));
  data.auditLog = [
    { action: "invoice.create", entity: "invoice", recordId: lastInvoice.number, detail: `Facture ${lastInvoice.number} créée`, createdAt: lastInvoice.createdAt },
    { action: "payment.create", entity: "payment", recordId: lastPayment.receiptNumber, detail: `Règlement ${lastPayment.receiptNumber} — démonstration`, createdAt: lastPayment.createdAt },
    { action: "cash.open", entity: "cash", recordId: "session", detail: "Caisse de décembre ouverte", createdAt: SESSION_OPEN },
    { action: "expense.create", entity: "expense", recordId: sterilizer.label, detail: `Dépense enregistrée — ${sterilizer.label}`, createdAt: sterilizer.createdAt },
    { action: "invoice.create", entity: "invoice", recordId: midInvoice.number, detail: `Facture ${midInvoice.number} créée`, createdAt: midInvoice.createdAt },
    { action: "payment.create", entity: "payment", recordId: firstPayment.receiptNumber, detail: `Règlement ${firstPayment.receiptNumber} — démonstration`, createdAt: firstPayment.createdAt },
    { action: "invoice.create", entity: "invoice", recordId: firstInvoice.number, detail: `Facture ${firstInvoice.number} créée`, createdAt: firstInvoice.createdAt },
    { action: "patient.create", entity: "patient", recordId: firstPatient.number, detail: `Dossier ${firstPatient.number} créé`, createdAt: firstPatient.createdAt },
    // Journal complété (démo complète, Cap 4 déc. 2026) : 12 des 15 actions
    // couvertes. Restent sans entrée, faute de référent cohérent : la
    // suppression d'un dossier ou d'un membre (aucun dossier ni membre
    // supprimé dans la démo) et la clôture de caisse (session ouverte).
    { action: "patient.update", entity: "patient", recordId: data.patients[4]!.number, detail: `Dossier ${data.patients[4]!.number} mis à jour`, createdAt: demoAt("2026-06-15", "10:00") },
    { action: "patient.export", entity: "patient", recordId: data.patients[1]!.number, detail: `Export des données du dossier ${data.patients[1]!.number}`, createdAt: demoAt("2026-09-20", "15:00") },
    { action: "visit.create", entity: "visit", recordId: juneVisit.id, detail: `Consultation enregistrée — ${juneVisit.service}`, createdAt: juneVisit.createdAt },
    { action: "visit.update", entity: "visit", recordId: julyVisit.id, detail: `Consultation mise à jour — ${julyVisit.service}`, createdAt: julyVisit.createdAt },
    { action: "settings.update", entity: "settings", recordId: "clinic", detail: "Paramètres de l'établissement mis à jour", createdAt: demoAt("2026-02-01", "09:00") },
    { action: "member.add", entity: "member", recordId: "demo-comptable", detail: `Membre ajouté — ${ROLE_LABELS.accountant}`, createdAt: demoAt("2026-01-10", "09:00") },
    { action: "member.role", entity: "member", recordId: "demo-secretaire", detail: `Rôle modifié — ${ROLE_LABELS.secretary}`, createdAt: demoAt("2026-04-01", "09:00") },
  ]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((a) => ({ id: id(), actorId: "demo", actorLabel: "Démonstration", ...a }));
  return data;
}

/**
 * Dernier jour d'un mois AAAA-MM, au format AAAA-MM-JJ.
 */
export function lastDayOfMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/**
 * Mois affiché du tableau de bord — retombée « dernier mois avec des
 * données » (Cap, 3 déc. 2026) : le mois courant quand il contient une
 * activité (règlement, dépense, facture ou consultation), sinon le
 * dernier mois avec une activité. Sans aucune donnée, le mois courant.
 * Générale, pas limitée à la démo : une vraie clinique dont le mois
 * courant est vide voit son dernier mois actif, étiqueté comme tel —
 * il n'est jamais présenté comme le mois courant.
 */
export function displayMonth(data: ClinicData): { month: string; isFallback: boolean } {
  const current = today().slice(0, 7);
  const months = new Set<string>();
  for (const p of data.payments) months.add(p.createdAt.slice(0, 7));
  for (const e of data.expenses) months.add(e.createdAt.slice(0, 7));
  for (const i of data.invoices) months.add(i.createdAt.slice(0, 7));
  for (const v of data.visits) months.add(v.scheduledAt.slice(0, 7));
  if (months.has(current)) return { month: current, isFallback: false };
  const sorted = [...months].sort();
  const last = sorted[sorted.length - 1];
  if (!last) return { month: current, isFallback: false };
  return { month: last, isFallback: true };
}

export function dashboard(data: ClinicData) {
  const current = today();
  const { month, isFallback: monthIsFallback } = displayMonth(data);
  const sum = <T extends { amount: number }>(items: T[]) => items.reduce((n, i) => n + i.amount, 0);
  const visitsToday = data.visits.filter(v => day(v.scheduledAt) === current && v.status !== "cancelled");
  // Graphique « période récente » : 7 derniers jours. En retombée, ancré
  // sur la fin du mois affiché (31 déc. 2026 pour la démo) ; sinon sur
  // aujourd'hui, comme avant.
  const anchor = monthIsFallback ? lastDayOfMonth(month) : current;
  return {
    patientsTotal: data.patients.length,
    patientsToday: data.patients.filter(p => day(p.createdAt) === current).length,
    visitsToday: visitsToday.length,
    waitingToday: visitsToday.filter(v => v.status === "waiting").length,
    receiptsToday: sum(data.payments.filter(p => day(p.createdAt) === current)),
    receiptsMonth: sum(data.payments.filter(p => p.createdAt.startsWith(month))),
    expensesMonth: sum(data.expenses.filter(e => e.createdAt.startsWith(month))),
    unpaidTotal: data.invoices.reduce((n, i) => n + i.total - i.paid, 0),
    month,
    monthIsFallback,
    revenue: Array.from({ length: 7 }, (_, i) => {
      const d = new Date(`${anchor}T00:00:00.000Z`);
      d.setUTCDate(d.getUTCDate() - (6 - i));
      const date = day(d.toISOString());
      return { date, receipts: sum(data.payments.filter(p => day(p.createdAt) === date)), expenses: sum(data.expenses.filter(e => day(e.createdAt) === date)) };
    }),
    // « Recettes par prestation » : le compteur et le montant décrivent le
    // MÊME ensemble — les règlements du mois pour la prestation (même
    // définition que Rapports « Encaissements par prestation »). Avant, le
    // compteur comptait les factures émises dans le mois et le montant les
    // règlements du mois : une facture de novembre réglée en décembre
    // comptait 0 en nombre mais son montant apparaissait (Pédiatrie ×0
    // pour 4 425 FCFA), et inversement une facture de décembre impayée
    // gonflait le compteur sans montant (Gynécologie ×6 contre ×5).
    services: Array.from(new Set([...data.settings.services.map(s => s.name), ...data.invoices.map(i => i.service)]))
      .map(name => {
        const serviceInvoices = new Set(data.invoices.filter(i => i.service === name).map(i => i.id));
        const receipts = data.payments.filter(p => p.createdAt.startsWith(month) && serviceInvoices.has(p.invoiceId));
        return { name, count: receipts.length, amount: sum(receipts) };
      }),
  };
}

export function cashBalance(data: ClinicData) {
  const session = data.cashSession;
  const incoming = data.payments.filter(p => p.method === "cash" && p.createdAt >= session.openedAt).reduce((s, p) => s + p.amount, 0);
  const outgoing = data.expenses.filter(p => p.method === "cash" && p.createdAt >= session.openedAt).reduce((s, p) => s + p.amount, 0);
  return session.openingBalance + incoming - outgoing;
}
