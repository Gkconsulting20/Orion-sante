import { useEffect, useMemo, useState } from "react";
import { Download, FileText, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/hooks/use-clinic";
import { ErrorState, Field, PageHeader, PageSkeleton, Stat } from "@/components/kit";
import { categoryLabel, INVOICE_STATUS, METHOD, addDays, dayKey, expenseVatAmount, fcfa, fDate, fMonth, fullName, invoiceVat, monthEnd, monthKey, remaining, todayKey, vatLabel } from "@/lib/fmt";
import { downloadReportPdf, type PdfTable } from "@/lib/report-pdf";
import { useToast } from "@/hooks/use-toast";

function csv(name: string, header: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = String(v ?? "");
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const body = [header, ...rows].map((r) => r.map(esc).join(";")).join("\r\n");
  const blob = new Blob(["\ufeff" + body], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Bars({ items }: { items: { label: string; value: number; sub?: string }[] }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (!items.length) return <p className="text-sm text-muted-foreground py-4">Aucune donnée sur la période.</p>;
  return (
    <ul className="space-y-3">
      {items.map((i) => (
        <li key={i.label}>
          <div className="flex justify-between text-sm gap-2"><span className="truncate">{i.label}{i.sub && <span className="text-xs text-muted-foreground"> · {i.sub}</span>}</span><span className="num">{fcfa(i.value)}</span></div>
          <div className="h-1.5 bg-secondary rounded-full mt-1.5 overflow-hidden"><div className="h-full bg-ink rounded-full origin-left transition-transform duration-500" style={{ transform: `scaleX(${i.value / max})` }} /></div>
        </li>
      ))}
    </ul>
  );
}

export default function Rapports() {
  const { data: ws, isLoading, error, refetch } = useWorkspace();
  const { toast } = useToast();
  const t = todayKey();
  const [from, setFrom] = useState(`${t.slice(0, 7)}-01`);
  const [to, setTo] = useState(t);
  // Retombée « dernier mois avec des données » (Cap, 3 déc. 2026) : quand
  // le mois courant est vide, la période par défaut devient le dernier
  // mois avec des données — étiquetée comme telle. Le visiteur garde la
  // main : toute modification manuelle annule la retombée.
  const [touched, setTouched] = useState(false);
  const [fallbackMonth, setFallbackMonth] = useState<string | null>(null);
  const lastDataMonth = useMemo(() => {
    if (!ws) return null;
    const cur = t.slice(0, 7);
    const months = new Set<string>();
    for (const p of ws.payments) months.add(monthKey(p.createdAt));
    for (const e of ws.expenses) months.add(monthKey(e.createdAt));
    for (const i of ws.invoices) months.add(monthKey(i.createdAt));
    if (months.has(cur)) return null;
    const sorted = [...months].sort();
    const last = sorted[sorted.length - 1];
    return last && last < cur ? last : null;
  }, [ws, t]);
  useEffect(() => {
    if (ws && lastDataMonth && !touched && !fallbackMonth) {
      setFrom(`${lastDataMonth}-01`);
      setTo(monthEnd(lastDataMonth));
      setFallbackMonth(lastDataMonth);
    }
  }, [ws, lastDataMonth, touched, fallbackMonth]);
  const changeRange = (f: string, tt: string) => { setTouched(true); setFallbackMonth(null); setFrom(f); setTo(tt); };

  const r = useMemo(() => {
    if (!ws) return null;
    const inR = (iso: string) => { const k = dayKey(iso); return k >= from && k <= to; };
    const pays = ws.payments.filter((p) => inR(p.createdAt));
    const exps = ws.expenses.filter((e) => inR(e.createdAt));
    const invs = ws.invoices.filter((i) => inR(i.createdAt));
    const group = <T,>(arr: T[], key: (x: T) => string, val: (x: T) => number) => {
      const m = new Map<string, { value: number; count: number }>();
      arr.forEach((x) => { const k = key(x); const c = m.get(k) ?? { value: 0, count: 0 }; m.set(k, { value: c.value + val(x), count: c.count + 1 }); });
      return [...m.entries()].map(([label, v]) => ({ label, value: v.value, sub: `${v.count}` })).sort((a, b) => b.value - a.value);
    };
    const invById = new Map(ws.invoices.map((i) => [i.id, i]));
    // TVA (décision Cap, 21 nov. 2026) : collectée sur les factures émises
    // sur la période, déductible sur les dépenses (montant « dont TVA »),
    // nette = collectée − déductible. Les factures antérieures à la TVA
    // n'ont pas de ventilation : elles comptent 0 en TVA collectée.
    const vatCollected = invs.reduce((s, i) => s + invoiceVat(i).vatAmount, 0);
    const vatBilledHt = invs.reduce((s, i) => s + invoiceVat(i).subtotal, 0);
    const vatDeductible = exps.reduce((s, e) => s + expenseVatAmount(e), 0);
    return {
      pays, exps, invs,
      receipts: pays.reduce((s, p) => s + p.amount, 0),
      expenses: exps.reduce((s, e) => s + e.amount, 0),
      billed: invs.reduce((s, i) => s + i.total, 0),
      vatCollected, vatBilledHt, vatDeductible, vatNet: vatCollected - vatDeductible,
      byMethod: group(pays, (p) => METHOD[p.method], (p) => p.amount),
      byService: group(pays, (p) => invById.get(p.invoiceId)?.service ?? "Autre", (p) => p.amount),
      byBilledService: group(invs, (i) => i.service, (i) => i.total),
      byCategory: group(exps, (e) => categoryLabel(ws.settings, e.category), (e) => e.amount),
      // Comptabilité par activités (Cap, 11 déc. 2026) : par service
      // défini par la clinique — facturé, encaissé, dépenses directement
      // rattachées, résultat direct. Les dépenses non affectées restent
      // dans « Non affectées » : aucune imputation n'est inventée.
      byActivity: (() => {
        const names = new Set<string>([
          ...ws.settings.services.map((sv) => sv.name),
          ...invs.map((i) => i.service),
          ...pays.map((pay) => invById.get(pay.invoiceId)?.service ?? "Autre"),
          ...exps.map((e) => e.service).filter((x): x is string => !!x),
        ]);
        const rows = [...names].map((name) => {
          const billed = invs.filter((i) => i.service === name).reduce((n, i) => n + i.total, 0);
          const receipts = pays.filter((pay) => (invById.get(pay.invoiceId)?.service ?? "Autre") === name).reduce((n, pay) => n + pay.amount, 0);
          const attached = exps.filter((e) => e.service === name).reduce((n, e) => n + e.amount, 0);
          return { name, billed, receipts, expenses: attached, result: receipts - attached };
        }).sort((a, b) => b.receipts - a.receipts || b.billed - a.billed);
        const unallocated = exps.filter((e) => !e.service).reduce((n, e) => n + e.amount, 0);
        if (unallocated > 0) rows.push({ name: "Non affectées", billed: 0, receipts: 0, expenses: unallocated, result: -unallocated });
        return rows;
      })(),
    };
  }, [ws, from, to]);

  if (isLoading) return <PageSkeleton />;
  if (error || !ws || !r) return <ErrorState error={error} onRetry={() => refetch()} />;
  const pName = (id: string) => fullName(ws.patients.find((p) => p.id === id));
  const outstanding = ws.invoices.reduce((s, i) => s + remaining(i), 0);
  const tag = `${from}_${to}`;
  // Rapports PDF (Cap, 11 déc. 2026) : en plus des exports CSV, en-tête
  // au logo et au nom de la clinique, synthèse et tableaux détaillés.
  const pdfBase = {
    clinicName: ws.settings.clinicName,
    address: ws.settings.address,
    phone: ws.settings.phone,
    email: ws.settings.email,
    logo: ws.settings.logo,
    periodLabel: `Du ${fDate(from)} au ${fDate(to)}`,
  };
  const notePdf = "Synthèse de gestion opérationnelle — ne constitue pas une comptabilité générale complète ni des états financiers certifiés.";
  const breakdown = (title: string, items: { label: string; value: number; sub?: string }[]): PdfTable => ({
    title,
    head: ["Libellé", "Nombre", "Montant"],
    align: ["l", "r", "r"],
    widths: [3, 1, 1.4],
    rows: items.map((i) => [i.label, i.sub ?? "", fcfa(i.value)]),
    foot: ["Total", String(items.reduce((n, i) => n + (Number(i.sub) || 0), 0)), fcfa(items.reduce((n, i) => n + i.value, 0))],
  });
  const makePdf = (run: () => Promise<void>) => () => {
    run().catch(() => toast({ title: "Génération du PDF impossible", description: "Réessayez ; si le problème persiste, utilisez l'export CSV.", variant: "destructive" }));
  };
  const synthesisPdf = makePdf(() => downloadReportPdf({
    ...pdfBase,
    filename: `rapport_financier_${tag}.pdf`,
    title: "Synthèse de la période",
    summary: [
      { label: "Encaissé", value: fcfa(r.receipts) },
      { label: "Dépenses", value: fcfa(r.expenses) },
      { label: "Résultat de trésorerie", value: fcfa(r.receipts - r.expenses) },
      { label: "Facturé sur la période (TTC)", value: fcfa(r.billed) },
      { label: "Facturé hors taxes (HT)", value: fcfa(r.vatBilledHt) },
      { label: "TVA collectée", value: fcfa(r.vatCollected) },
      { label: "TVA déductible", value: fcfa(r.vatDeductible) },
      { label: r.vatNet < 0 ? "Crédit de TVA" : "TVA nette à payer", value: fcfa(Math.abs(r.vatNet)) },
      { label: "Reste dû global (toutes factures)", value: fcfa(outstanding) },
    ],
    tables: [
      {
        title: "Résultat par activité",
        head: ["Activité", "Facturé", "Encaissé", "Dépenses rattachées", "Résultat direct"],
        align: ["l", "r", "r", "r", "r"],
        widths: [2.2, 1.2, 1.2, 1.5, 1.4],
        rows: r.byActivity.map((a) => [a.name, fcfa(a.billed), fcfa(a.receipts), fcfa(a.expenses), fcfa(a.result)]),
        foot: ["Total", fcfa(r.byActivity.reduce((n, a) => n + a.billed, 0)), fcfa(r.byActivity.reduce((n, a) => n + a.receipts, 0)), fcfa(r.byActivity.reduce((n, a) => n + a.expenses, 0)), fcfa(r.byActivity.reduce((n, a) => n + a.result, 0))],
      },
      breakdown("Encaissements par prestation", r.byService),
      breakdown("Facturé par prestation", r.byBilledService),
      breakdown("Encaissements par mode", r.byMethod),
      breakdown("Dépenses par catégorie", r.byCategory),
    ],
    note: notePdf,
  }));
  const paymentsPdf = makePdf(() => downloadReportPdf({
    ...pdfBase,
    filename: `encaissements_${tag}.pdf`,
    landscape: true,
    title: "Encaissements",
    tables: [{
      head: ["Date", "Reçu", "Patient", "Facture", "Prestation", "Mode", "Montant"],
      align: ["l", "l", "l", "l", "l", "l", "r"],
      widths: [1.1, 1.2, 1.8, 1.2, 1.6, 1, 1.2],
      rows: r.pays.map((pay) => { const i = ws.invoices.find((x) => x.id === pay.invoiceId); return [fDate(pay.createdAt), pay.receiptNumber, pName(pay.patientId), i?.number ?? "", i?.service ?? "", METHOD[pay.method], fcfa(pay.amount)]; }),
      foot: ["", "", "", "", "", "Total encaissé", fcfa(r.receipts)],
    }],
    note: notePdf,
  }));
  const expensesPdf = makePdf(() => downloadReportPdf({
    ...pdfBase,
    filename: `depenses_${tag}.pdf`,
    landscape: true,
    title: "Dépenses",
    tables: [{
      head: ["Date", "Libellé", "Fournisseur", "Catégorie", "Activité", "Mode", "Montant", "Dont TVA"],
      align: ["l", "l", "l", "l", "l", "l", "r", "r"],
      widths: [1.1, 1.9, 1.7, 1.2, 1.3, 1, 1.2, 1.1],
      rows: r.exps.map((e) => [fDate(e.createdAt), e.label, e.supplier, categoryLabel(ws.settings, e.category), e.service ?? "Non affectée", METHOD[e.method], fcfa(e.amount), fcfa(expenseVatAmount(e))]),
      foot: ["", "", "", "", "", "Total dépenses", fcfa(r.expenses), fcfa(r.vatDeductible)],
    }],
    note: notePdf,
  }));
  const invoicesPdf = makePdf(() => downloadReportPdf({
    ...pdfBase,
    filename: `factures_${tag}.pdf`,
    landscape: true,
    title: "Factures",
    tables: [{
      head: ["Date", "Facture", "Patient", "Prestation", "Total HT", "TVA", "Total TTC", "Payé", "Reste", "Statut"],
      align: ["l", "l", "l", "l", "r", "r", "r", "r", "r", "l"],
      widths: [1, 1.2, 1.6, 1.4, 1.1, 0.9, 1.1, 1, 1, 1],
      rows: r.invs.map((i) => { const v = invoiceVat(i); return [fDate(i.createdAt), i.number, pName(i.patientId), i.service, fcfa(v.subtotal), fcfa(v.vatAmount), fcfa(i.total), fcfa(i.paid), fcfa(remaining(i)), INVOICE_STATUS[i.status]]; }),
      foot: ["", "", "", "Totaux", fcfa(r.vatBilledHt), fcfa(r.vatCollected), fcfa(r.billed), fcfa(r.invs.reduce((n, i) => n + i.paid, 0)), fcfa(r.invs.reduce((n, i) => n + remaining(i), 0)), ""],
    }],
    note: notePdf,
  }));

  const presets = [
    { label: "Aujourd'hui", f: t, t },
    { label: "7 jours", f: addDays(t, -6), t },
    { label: "Ce mois", f: `${t.slice(0, 7)}-01`, t },
    { label: "30 jours", f: addDays(t, -29), t },
  ];

  return (
    <div>
      <PageHeader eyebrow="Pilotage" title="Rapports financiers" sub="Synthèse opérationnelle des encaissements, dépenses et prestations."
        actions={
          <>
            <Button onClick={synthesisPdf} data-testid="button-export-synthesis-pdf"><FileText className="size-4 mr-1.5" /> Rapport PDF</Button>
            <Button variant="outline" onClick={() => csv(`activites_${tag}.csv`, ["Activité", "Facturé FCFA", "Encaissé FCFA", "Dépenses rattachées FCFA", "Résultat direct FCFA"], r.byActivity.map((a) => [a.name, a.billed, a.receipts, a.expenses, a.result]))} data-testid="button-export-activities"><Download className="size-4 mr-1.5" /> Activités</Button>
            <Button variant="outline" onClick={() => csv(`encaissements_${tag}.csv`, ["Date", "Reçu", "Patient", "Facture", "Prestation", "Mode", "Référence", "Montant FCFA"], r.pays.map((p) => { const i = ws.invoices.find((x) => x.id === p.invoiceId); return [p.createdAt, p.receiptNumber, pName(p.patientId), i?.number ?? "", i?.service ?? "", METHOD[p.method], p.reference, p.amount]; }))} data-testid="button-export-payments"><Download className="size-4 mr-1.5" /> Encaissements</Button>
            <Button variant="outline" onClick={paymentsPdf} data-testid="button-export-payments-pdf"><FileText className="size-4 mr-1.5" /> PDF</Button>
            <Button variant="outline" onClick={() => csv(`depenses_${tag}.csv`, ["Date", "Libellé", "Fournisseur", "Catégorie", "Activité", "Mode", "Montant FCFA", "Dont TVA FCFA"], r.exps.map((e) => [e.createdAt, e.label, e.supplier, categoryLabel(ws.settings, e.category), e.service ?? "Non affectée", METHOD[e.method], e.amount, expenseVatAmount(e)]))} data-testid="button-export-expenses"><Download className="size-4 mr-1.5" /> Dépenses</Button>
            <Button variant="outline" onClick={expensesPdf} data-testid="button-export-expenses-pdf"><FileText className="size-4 mr-1.5" /> PDF</Button>
            <Button variant="outline" onClick={() => csv(`factures_${tag}.csv`, ["Date", "Facture", "Patient", "Prestation", "Total HT FCFA", "Taux TVA %", "TVA FCFA", "Total TTC FCFA", "Payé FCFA", "Reste FCFA", "Statut"], r.invs.map((i) => { const v = invoiceVat(i); return [i.createdAt, i.number, pName(i.patientId), i.service, v.subtotal, v.vatRate ?? "", v.vatAmount, i.total, i.paid, remaining(i), INVOICE_STATUS[i.status]]; }))} data-testid="button-export-invoices"><Download className="size-4 mr-1.5" /> Factures</Button>
            <Button variant="outline" onClick={invoicesPdf} data-testid="button-export-invoices-pdf"><FileText className="size-4 mr-1.5" /> PDF</Button>
          </>
        } />

      <div className="panel p-4 mb-4 flex flex-wrap gap-3 items-end rise">
        <Field label="Du"><input type="date" className="field" value={from} max={to} onChange={(e) => e.target.value && changeRange(e.target.value, to)} data-testid="input-report-from" /></Field>
        <Field label="Au"><input type="date" className="field" value={to} min={from} onChange={(e) => e.target.value && changeRange(from, e.target.value)} data-testid="input-report-to" /></Field>
        <div className="flex flex-wrap gap-1.5">
          {presets.map((p) => (
            <button key={p.label} onClick={() => changeRange(p.f, p.t)} className={`text-xs px-3 py-2 rounded-lg transition ${from === p.f && to === p.t ? "bg-ink text-primary-foreground" : "bg-secondary hover:brightness-95"}`} data-testid={`button-preset-${p.label}`}>{p.label}</button>
          ))}
        </div>
      </div>
      {fallbackMonth && (
        <p className="text-xs text-muted-foreground -mt-2 mb-4 flex gap-2 items-start" data-testid="report-fallback-note"><Info className="size-3.5 mt-0.5 shrink-0" /> Période par défaut : {fMonth(fallbackMonth)} — dernier mois avec des données. Modifiez les dates ou utilisez les raccourcis pour voir une autre période.</p>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
        <Stat label="Encaissé" value={fcfa(r.receipts)} tone="lagoon" hint={`${r.pays.length} reçu(s)`} />
        <Stat label="Dépenses" value={fcfa(r.expenses)} tone="saffron" hint={`${r.exps.length} sortie(s)`} />
        <Stat label="Résultat de trésorerie" value={fcfa(r.receipts - r.expenses)} hint="Encaissé moins dépenses" />
        <Stat label="Facturé sur la période (TTC)" value={fcfa(r.billed)} tone="danger" hint={`HT ${fcfa(r.vatBilledHt)} · dont TVA ${fcfa(r.vatCollected)} · Reste dû global : ${fcfa(outstanding)}`} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 mb-3">
        <Stat label="TVA collectée" value={fcfa(r.vatCollected)} tone="lagoon" hint={`Sur les factures émises du ${from} au ${to}${ws.settings.vatRate !== undefined ? ` · taux en vigueur ${vatLabel(ws.settings.vatRate ?? 18)}` : ""}`} testId="stat-vat-collected" />
        <Stat label="TVA déductible" value={fcfa(r.vatDeductible)} tone="saffron" hint="TVA incluse dans les dépenses de la période" testId="stat-vat-deductible" />
        <Stat label="TVA nette à payer" value={fcfa(r.vatNet)} hint={r.vatNet < 0 ? "Crédit de TVA : la TVA déductible dépasse la TVA collectée sur la période" : "TVA collectée moins TVA déductible"} testId="stat-vat-net" />
      </div>

      <section className="panel p-5 mb-3">
        <h3 className="font-semibold mb-1">Résultat par activité</h3>
        <p className="text-xs text-muted-foreground mb-4">Par service défini par votre clinique (Paramètres → Services). Le résultat direct = encaissé moins les dépenses rattachées à l'activité. Les charges générales non affectées ne sont pas réparties : aucune imputation n'est inventée.</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground border-b">
                <th className="py-2 pr-3 font-medium">Activité</th>
                <th className="py-2 px-3 font-medium text-right">Facturé</th>
                <th className="py-2 px-3 font-medium text-right">Encaissé</th>
                <th className="py-2 px-3 font-medium text-right">Dépenses rattachées</th>
                <th className="py-2 pl-3 font-medium text-right">Résultat direct</th>
              </tr>
            </thead>
            <tbody>
              {r.byActivity.map((a) => (
                <tr key={a.name} className="border-b last:border-0" data-testid={`row-activity-${a.name}`}>
                  <td className="py-2 pr-3">{a.name}</td>
                  <td className="py-2 px-3 num text-right">{fcfa(a.billed)}</td>
                  <td className="py-2 px-3 num text-right">{fcfa(a.receipts)}</td>
                  <td className="py-2 px-3 num text-right">{fcfa(a.expenses)}</td>
                  <td className={`py-2 pl-3 num text-right font-medium ${a.result < 0 ? "text-destructive" : ""}`}>{fcfa(a.result)}</td>
                </tr>
              ))}
              {r.byActivity.length === 0 && <tr><td colSpan={5} className="py-4 text-muted-foreground">Aucune donnée sur la période.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid md:grid-cols-2 gap-3">
        <section className="panel p-5"><h3 className="font-semibold mb-4">Encaissements par prestation</h3><Bars items={r.byService} /></section>
        <section className="panel p-5"><h3 className="font-semibold mb-4">Facturé par prestation</h3><Bars items={r.byBilledService} /></section>
        <section className="panel p-5"><h3 className="font-semibold mb-4">Encaissements par mode</h3><Bars items={r.byMethod} /></section>
        <section className="panel p-5"><h3 className="font-semibold mb-4">Dépenses par catégorie</h3><Bars items={r.byCategory} /></section>
      </div>

      <p className="text-xs text-muted-foreground mt-5 flex gap-2 items-start"><Info className="size-3.5 mt-0.5 shrink-0" /> Ces rapports sont des synthèses de gestion opérationnelle. Ils ne constituent pas une comptabilité générale complète ni des états financiers certifiés. Exports CSV au format point-virgule, compatibles tableur, et rapports PDF à l'en-tête de la clinique (logo configurable dans les paramètres).</p>
    </div>
  );
}
