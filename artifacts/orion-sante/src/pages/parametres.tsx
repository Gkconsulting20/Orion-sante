import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { Plus, Trash2, Loader2, Save, ShieldCheck, Users, ScrollText } from "lucide-react";
import { useUpdateSettings, type Settings, type Service, type ExpenseCategory } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useRefresh, useWorkspace } from "@/hooks/use-clinic";
import { ErrorState, Field, PageHeader, PageSkeleton } from "@/components/kit";
import { LogoField } from "@/components/logo-field";
import { errMsg, expenseCategoriesOf, intOnly } from "@/lib/fmt";
import { can } from "@/lib/roles";

type SvcDraft = { id: string; name: string; price: string };

export default function Parametres() {
  const { data: ws, isLoading, error, refetch } = useWorkspace();
  const update = useUpdateSettings();
  const refresh = useRefresh();
  const { toast } = useToast();
  const [f, setF] = useState<Omit<Settings, "services" | "practitioners" | "expenseCategories"> | null>(null);
  const [svcs, setSvcs] = useState<SvcDraft[]>([]);
  const [pracs, setPracs] = useState<string[]>([]);
  const [newPrac, setNewPrac] = useState("");
  const [cats, setCats] = useState<ExpenseCategory[]>([]);
  const [newCat, setNewCat] = useState("");
  // TVA (décision Cap, 21 nov. 2026) : 0 %, 18 % ou taux personnalisé ; défaut 18 %.
  const [vatMode, setVatMode] = useState<"0" | "18" | "custom">("18");
  const [vatCustom, setVatCustom] = useState("");
  const [err, setErr] = useState("");
  const inited = useRef(false);

  useEffect(() => {
    if (ws && !inited.current) {
      inited.current = true;
      const s = ws.settings;
      setF({ clinicName: s.clinicName, address: s.address, phone: s.phone, email: s.email, receiptFooter: s.receiptFooter, vatRate: s.vatRate ?? 18, logo: s.logo ?? "" });
      const rate = typeof s.vatRate === "number" && Number.isFinite(s.vatRate) ? s.vatRate : 18;
      if (rate === 0) setVatMode("0");
      else if (rate === 18) setVatMode("18");
      else { setVatMode("custom"); setVatCustom(String(rate)); }
      setSvcs(s.services.map((x) => ({ id: x.id, name: x.name, price: String(x.price) })));
      setPracs(s.practitioners);
      setCats(expenseCategoriesOf(s));
    }
  }, [ws]);

  if (isLoading || (ws && !f)) return <PageSkeleton />;
  if (error || !ws || !f) return <ErrorState error={error} onRetry={() => refetch()} />;

  async function save() {
    if (!f) return;
    setErr("");
    if (!f.clinicName.trim()) return setErr("Le nom de la clinique est obligatoire.");
    const vatRate = vatMode === "0" ? 0 : vatMode === "18" ? 18 : Math.round(Number(vatCustom.replace(",", ".")) * 100) / 100;
    if (!Number.isFinite(vatRate) || vatRate < 0 || vatRate > 100) return setErr("Taux de TVA invalide : choisissez 0 %, 18 % ou un taux personnalisé entre 0 et 100 %.");
    const services: Service[] = [];
    for (const s of svcs) {
      if (!s.name.trim()) return setErr("Chaque service doit avoir un nom.");
      services.push({ id: s.id, name: s.name.trim(), price: Math.max(0, intOnly(s.price)) });
    }
    if (services.length === 0) return setErr("Gardez au moins un service.");
    if (new Set(services.map((x) => x.name.toLocaleLowerCase("fr-FR"))).size !== services.length) {
      return setErr("Deux services ne peuvent pas porter le même nom.");
    }
    const expenseCategories = cats.map((c) => ({ id: c.id, name: c.name.trim() }));
    if (expenseCategories.length === 0 || expenseCategories.some((c) => !c.name)) {
      return setErr("Gardez au moins une catégorie de dépenses, avec un nom pour chacune.");
    }
    if (new Set(expenseCategories.map((c) => c.name.toLocaleLowerCase("fr-FR"))).size !== expenseCategories.length) {
      return setErr("Deux catégories de dépenses ne peuvent pas porter le même nom.");
    }
    try {
      await update.mutateAsync({ data: { ...f, clinicName: f.clinicName.trim(), vatRate, services, practitioners: pracs.map((p) => p.trim()).filter(Boolean), expenseCategories } });
      await refresh();
      toast({ title: "Paramètres enregistrés" });
    } catch (e) {
      setErr(errMsg(e));
    }
  }

  const set = (k: keyof typeof f, v: string) => setF({ ...f, [k]: v });
  const canWrite = can(ws, "parametres", "write");

  return (
    <div>
      <PageHeader eyebrow="Configuration" title="Paramètres de la clinique" sub="Ces informations apparaissent sur les reçus, factures et ordonnances imprimés."
        actions={<Button onClick={save} disabled={update.isPending || !canWrite} data-testid="button-save-settings">{update.isPending ? <Loader2 className="size-4 mr-1.5 animate-spin" /> : <Save className="size-4 mr-1.5" />} Enregistrer</Button>} />
      {err && <div className="mb-3 text-sm rounded-lg bg-destructive/10 text-destructive px-3 py-2" data-testid="text-settings-error">{err}</div>}
      {!canWrite && <div className="mb-3 text-sm rounded-lg bg-secondary px-3 py-2 text-muted-foreground">La modification des paramètres est réservée au propriétaire de la clinique.</div>}

      <div className="grid lg:grid-cols-2 gap-3">
        <section className="panel p-5 space-y-3 rise">
          <h3 className="font-semibold flex items-center gap-2"><ShieldCheck className="size-4" /> Protection des données</h3>
          <p className="text-sm text-muted-foreground">Journal d'activité, utilisateurs et rôles, consentement des patients.</p>
          <div className="flex flex-wrap gap-2">
            <Link href="/journal" className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-secondary" data-testid="link-journal"><ScrollText className="size-4" /> Journal d'activité</Link>
            <Link href="/utilisateurs" className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-secondary" data-testid="link-utilisateurs"><Users className="size-4" /> Utilisateurs et accès</Link>
          </div>
          <p className="text-[11px] text-muted-foreground">Le journal enregistre qui a fait quoi (création de dossier, consultation, règlement, export, suppression, caisse) — sans jamais contenir de données médicales.</p>
        </section>
        <section className="panel p-5 space-y-3 rise">
          <h3 className="font-semibold">Identité</h3>
          <Field label="Nom de la clinique"><input className="field" maxLength={150} value={f.clinicName} onChange={(e) => set("clinicName", e.target.value)} data-testid="input-clinic-name" /></Field>
          <Field label="Adresse"><input className="field" maxLength={300} value={f.address} onChange={(e) => set("address", e.target.value)} data-testid="input-clinic-address" /></Field>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Téléphone"><input className="field" maxLength={30} value={f.phone} onChange={(e) => set("phone", e.target.value)} data-testid="input-clinic-phone" /></Field>
            <Field label="E-mail"><input className="field" type="email" maxLength={150} value={f.email} onChange={(e) => set("email", e.target.value)} data-testid="input-clinic-email" /></Field>
          </div>
          <Field label="Logo de la clinique"><LogoField value={f.logo ?? ""} onChange={(logo) => setF({ ...f, logo })} disabled={!canWrite} /></Field>
          <Field label="Pied de page des reçus"><textarea className="field" maxLength={500} value={f.receiptFooter} onChange={(e) => set("receiptFooter", e.target.value)} data-testid="input-receipt-footer" /></Field>
        </section>

        <section className="panel p-5 rise">
          <h3 className="font-semibold mb-1">TVA</h3>
          <p className="text-sm text-muted-foreground mb-3">Taux appliqué automatiquement à chaque nouvelle facture. Les prix des prestations sont hors taxes.</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Taux de TVA">
            {([
              { value: "0", label: "0 % — exonérée" },
              { value: "18", label: "18 % — taux normal (défaut)" },
              { value: "custom", label: "Taux personnalisé" },
            ] as const).map((o) => (
              <button key={o.value} type="button" role="radio" aria-checked={vatMode === o.value} onClick={() => setVatMode(o.value)}
                className={`px-3 py-2 rounded-lg border text-sm transition ${vatMode === o.value ? "border-ink bg-ink text-primary-foreground" : "hover:border-ink/40 bg-card"}`}
                data-testid={`button-vat-${o.value}`}>
                {o.label}
              </button>
            ))}
          </div>
          {vatMode === "custom" && (
            <div className="mt-3 max-w-52">
              <Field label="Taux personnalisé (%)">
                <input className="field num" inputMode="decimal" placeholder="ex. 10" value={vatCustom}
                  onChange={(e) => setVatCustom(e.target.value.replace(/[^0-9.,]/g, ""))} data-testid="input-vat-custom" />
              </Field>
            </div>
          )}
          <p className="text-[11px] text-muted-foreground mt-3">
            {vatMode === "0" ? "Factures sans TVA : total HT = total TTC." : vatMode === "18" ? "Exemple : prestation à 10 000 FCFA HT → TVA 1 800 FCFA → total TTC 11 800 FCFA." : "Le taux saisi s'applique à toutes les nouvelles factures."}
            {" "}Les factures déjà émises ne changent pas.
          </p>
        </section>

        <section className="panel p-5 rise">
          <h3 className="font-semibold mb-3">Praticiens</h3>
          <ul className="space-y-1.5 mb-3">
            {pracs.length === 0 && <li className="text-sm text-muted-foreground">Aucun praticien. Ajoutez les noms utilisés dans les consultations.</li>}
            {pracs.map((p, i) => (
              <li key={i} className="flex gap-2">
                <input className="field h-9" value={p} maxLength={100} onChange={(e) => setPracs(pracs.map((x, j) => (j === i ? e.target.value : x)))} data-testid={`input-practitioner-${i}`} />
                <button className="size-9 grid place-items-center rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10" onClick={() => setPracs(pracs.filter((_, j) => j !== i))} aria-label="Retirer" data-testid={`button-remove-practitioner-${i}`}><Trash2 className="size-4" /></button>
              </li>
            ))}
          </ul>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (newPrac.trim()) { setPracs([...pracs, newPrac.trim()]); setNewPrac(""); } }}>
            <input className="field h-9" placeholder="Dr Afi Mensah" value={newPrac} maxLength={100} onChange={(e) => setNewPrac(e.target.value)} data-testid="input-new-practitioner" />
            <Button type="submit" size="sm" variant="outline" className="h-9" data-testid="button-add-practitioner"><Plus className="size-4" /></Button>
          </form>
          <p className="text-[11px] text-muted-foreground mt-3">Liste de noms pour les consultations et ordonnances. Les comptes d'équipe se gèrent dans « Utilisateurs et accès ».</p>
        </section>

        <section className="panel p-5 rise">
          <h3 className="font-semibold mb-1">Catégories de dépenses</h3>
          <p className="text-sm text-muted-foreground mb-3">Définissez vos propres catégories (loyer, assurance, transport…). Elles apparaissent à la saisie des dépenses, dans la caisse et dans les rapports CSV et PDF. Renommer une catégorie met à jour son nom dans les rapports ; une catégorie déjà utilisée ne peut pas être retirée, pour garder l'historique lisible.</p>
          <ul className="space-y-1.5 mb-3">
            {cats.map((c, i) => {
              const used = ws.expenses.filter((e) => e.category === c.id).length;
              const locked = used > 0 || cats.length <= 1;
              return (
                <li key={c.id} className="flex gap-2 items-center">
                  <input className="field h-9" value={c.name} maxLength={100} disabled={!canWrite}
                    onChange={(e) => setCats(cats.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                    data-testid={`input-expense-category-${i}`} />
                  <span className="text-[11px] text-muted-foreground whitespace-nowrap">{used > 0 ? `${used} dépense${used > 1 ? "s" : ""}` : "inutilisée"}</span>
                  <button className="size-9 grid place-items-center rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-muted-foreground"
                    disabled={!canWrite || locked}
                    title={used > 0 ? "Catégorie déjà utilisée : renommez-la plutôt que de la retirer" : cats.length <= 1 ? "Gardez au moins une catégorie" : "Retirer"}
                    onClick={() => setCats(cats.filter((_, j) => j !== i))} aria-label="Retirer" data-testid={`button-remove-expense-category-${i}`}>
                    <Trash2 className="size-4" />
                  </button>
                </li>
              );
            })}
          </ul>
          <form className="flex gap-2" onSubmit={(e) => {
            e.preventDefault();
            const name = newCat.trim();
            if (!name) return;
            if (cats.some((c) => c.name.trim().toLocaleLowerCase("fr-FR") === name.toLocaleLowerCase("fr-FR"))) {
              setErr("Cette catégorie de dépenses existe déjà.");
              return;
            }
            setErr("");
            setCats([...cats, { id: crypto.randomUUID(), name }]);
            setNewCat("");
          }}>
            <input className="field h-9" placeholder="Ex. Loyer" value={newCat} maxLength={100} disabled={!canWrite} onChange={(e) => setNewCat(e.target.value)} data-testid="input-new-expense-category" />
            <Button type="submit" size="sm" variant="outline" className="h-9" disabled={!canWrite} data-testid="button-add-expense-category"><Plus className="size-4" /></Button>
          </form>
          <p className="text-[11px] text-muted-foreground mt-3">Pensez à cliquer « Enregistrer » pour appliquer les changements.</p>
        </section>

        <section className="panel p-5 lg:col-span-2 rise">
          <div className="flex justify-between items-center mb-1">
            <h3 className="font-semibold">Services et tarifs des prestations</h3>
            <Button size="sm" variant="outline" disabled={!canWrite} onClick={() => setSvcs([...svcs, { id: crypto.randomUUID(), name: "", price: "0" }])} data-testid="button-add-service"><Plus className="size-4 mr-1" /> Service</Button>
          </div>
          <p className="text-sm text-muted-foreground mb-3">Définissez les services que votre clinique offre (radiologie, laboratoire, maternité, chirurgie…). Chaque consultation et chaque facture est rattachée à un service, et les rapports ventilent les recettes par activité ; une dépense peut aussi être rattachée à un service pour obtenir son résultat direct. Renommer un service met à jour son nom dans l'historique et les rapports ; un service déjà utilisé ne peut pas être retiré.</p>
          <div className="grid grid-cols-[1fr_160px_auto_40px] gap-2 label-s px-1 mb-1"><span>Service / activité</span><span className="text-right">Prix FCFA</span><span /><span /></div>
          <ul className="space-y-1.5">
            {svcs.map((s, i) => {
              const used = ws.visits.filter((v) => v.service === s.name).length
                + ws.invoices.filter((inv) => inv.service === s.name).length
                + ws.expenses.filter((e) => e.service === s.name).length;
              const locked = used > 0 || svcs.length <= 1;
              return (
                <li key={s.id} className="grid grid-cols-[1fr_160px_auto_40px] gap-2 items-center">
                  <input className="field h-9" value={s.name} maxLength={100} disabled={!canWrite} placeholder="Ex. Radiologie" onChange={(e) => setSvcs(svcs.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} data-testid={`input-service-name-${i}`} />
                  <input className="field h-9 num text-right" inputMode="numeric" value={s.price} disabled={!canWrite} onChange={(e) => setSvcs(svcs.map((x, j) => (j === i ? { ...x, price: e.target.value.replace(/[^\d]/g, "") } : x)))} data-testid={`input-service-price-${i}`} />
                  <span className="text-[11px] text-muted-foreground whitespace-nowrap">{used > 0 ? `${used} utilisation${used > 1 ? "s" : ""}` : "inutilisé"}</span>
                  <button className="size-9 grid place-items-center rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-muted-foreground"
                    disabled={!canWrite || locked}
                    title={used > 0 ? "Service déjà utilisé : renommez-le plutôt que de le retirer" : svcs.length <= 1 ? "Gardez au moins un service" : "Retirer"}
                    onClick={() => setSvcs(svcs.filter((_, j) => j !== i))} aria-label="Retirer" data-testid={`button-remove-service-${i}`}><Trash2 className="size-4" /></button>
                </li>
              );
            })}
            {svcs.length === 0 && <li className="text-sm text-muted-foreground">Aucun service. Ajoutez les services offerts par votre clinique.</li>}
          </ul>
          <p className="text-[11px] text-muted-foreground mt-3">Pensez à cliquer « Enregistrer » pour appliquer les changements.</p>
        </section>
      </div>
    </div>
  );
}
