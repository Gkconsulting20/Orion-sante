import { useState, type FormEvent } from "react";
import { Link } from "wouter";
import { BookOpen, Briefcase, Check, Copy, FlaskConical, Loader2, Send } from "lucide-react";
import { useGetCommercialMe, useCreateCommercialActivityReport, getGetCommercialMeQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { Empty, Field, PageHeader, PageSkeleton, Stat } from "@/components/kit";
import { errMsg, fDate, fcfa, intOnly, todayKey } from "@/lib/fmt";

/**
 * Espace personnel du commercial ORIONEXA (18 déc. 2026), modèle OriRisk :
 * son code court dicible et son lien d'affiliation, SES cliniques apportées
 * (sans aucun patient ni donnée médicale), SES commissions (à venir / dues /
 * payées — dues seulement quand le client a réellement payé), son rapport
 * d'activité, et les liens vers la démonstration publique et le guide.
 * Lecture seule, sauf l'envoi du rapport d'activité. Ce n'est pas l'espace
 * admin /commercialisation : un commercial ne voit ni les autres cliniques,
 * ni les autres commerciaux, ni les patients.
 */

const CLIENT_STATUS: Record<string, string> = { trial: "Essai gratuit", active: "Abonnée", suspended: "Suspendue", inactive: "Inactive" };
const COMMISSION_STATUS: Record<string, string> = {
  a_venir: "À venir — en attente du paiement de la clinique",
  due: "Due — paiement de la clinique confirmé",
  payee: "Payée",
};

export default function Commercial() {
  const { data, isLoading, error } = useGetCommercialMe({ query: { staleTime: 15_000, retry: 1 } });
  const createReport = useCreateCommercialActivityReport();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [copied, setCopied] = useState("");
  const [err, setErr] = useState("");
  const [f, setF] = useState({ date: todayKey(), visits: "0", calls: "0", trials: "0", notes: "" });

  if (isLoading) return <PageSkeleton />;
  if (error || !data) {
    return (
      <div>
        <PageHeader eyebrow="ORIONEXA" title="Mon espace commercial" sub="Cliniques apportées, commissions et rapport d'activité." />
        <div className="panel p-6 rise">
          <Empty
            icon={<Briefcase className="size-5" />}
            title="Accès réservé aux commerciaux ORIONEXA"
            text={errMsg(error) || "Connectez-vous avec le compte lié à votre fiche commercial. Si votre compte n'est pas encore lié, contactez l'administration ORIONEXA : admin@orionexa.net."}
            action={<Link href="/sign-in" className="rounded-lg bg-primary text-primary-foreground font-semibold px-4 py-2.5 text-sm hover:opacity-90" data-testid="link-commercial-sign-in">Se connecter</Link>}
          />
        </div>
      </div>
    );
  }

  const link = `${window.location.origin}/sign-up?ref=${data.code}`;

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(""), 2000);
    } catch {
      setErr("Copie impossible : copiez le texte manuellement.");
    }
  }

  async function submitReport(e: FormEvent) {
    e.preventDefault();
    setErr("");
    try {
      await createReport.mutateAsync({
        data: {
          date: f.date,
          visits: Math.max(0, intOnly(f.visits)),
          calls: Math.max(0, intOnly(f.calls)),
          trials: Math.max(0, intOnly(f.trials)),
          notes: f.notes.trim(),
        },
      });
      await qc.invalidateQueries({ queryKey: getGetCommercialMeQueryKey() });
      setF({ date: todayKey(), visits: "0", calls: "0", trials: "0", notes: "" });
      toast({ title: "Rapport d'activité envoyé", description: "Merci — l'administration ORIONEXA le verra dans son espace." });
    } catch (error) {
      setErr(errMsg(error));
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="ORIONEXA · Commercial"
        title={`Bonjour ${data.firstName} ${data.lastName}`}
        sub="Vos cliniques apportées, vos commissions et votre rapport d'activité. Vous ne voyez que vos propres cliniques — jamais leurs patients."
      />

      {err && <div className="mb-3 text-sm rounded-lg bg-destructive/10 text-destructive px-3 py-2">{err}</div>}

      {/* Code + lien d'affiliation */}
      <section className="panel p-5 rise mb-3" data-testid="commercial-affiliation">
        <h3 className="font-semibold mb-1">Votre code et votre lien d'affiliation</h3>
        <p className="text-sm text-muted-foreground mb-4">
          Partagez votre lien, ou dictez simplement votre code : la clinique le saisit à l'inscription de son essai gratuit
          et elle est rattachée automatiquement à vous.
        </p>
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="rounded-xl bg-secondary/60 px-4 py-3 flex items-center justify-between gap-3">
            <div>
              <div className="label-s">Mon code</div>
              <div className="num text-2xl font-semibold tracking-wider" data-testid="text-commercial-code">{data.code}</div>
            </div>
            <button className="inline-flex items-center gap-1.5 text-xs rounded-lg border px-2.5 py-2 hover:bg-secondary shrink-0" onClick={() => copy(data.code, "code")} data-testid="button-copy-code">
              {copied === "code" ? <Check className="size-3.5 text-lagoon" /> : <Copy className="size-3.5" />} {copied === "code" ? "Copié !" : "Copier"}
            </button>
          </div>
          <div className="rounded-xl bg-secondary/60 px-4 py-3 flex items-center justify-between gap-3 min-w-0">
            <div className="min-w-0">
              <div className="label-s">Mon lien d'affiliation</div>
              <div className="text-sm num truncate" data-testid="text-commercial-link">{link}</div>
            </div>
            <button className="inline-flex items-center gap-1.5 text-xs rounded-lg border px-2.5 py-2 hover:bg-secondary shrink-0" onClick={() => copy(link, "link")} data-testid="button-copy-link">
              {copied === "link" ? <Check className="size-3.5 text-lagoon" /> : <Copy className="size-3.5" />} {copied === "link" ? "Copié !" : "Copier le lien"}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 mt-4">
          <a href="/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-sm font-medium hover:bg-secondary" data-testid="link-commercial-demo">
            <FlaskConical className="size-4" /> Démonstration publique (lecture seule)
          </a>
          <Link href="/guide" className="inline-flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-sm font-medium hover:bg-secondary" data-testid="link-commercial-guide">
            <BookOpen className="size-4" /> Guide et forfaits
          </Link>
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          La démonstration publique s'affiche sans connexion : déconnectez-vous pour la montrer telle que la clinique la verra.
          Le guide présente les fonctionnalités et les forfaits (Clinique 9 900 FCFA/mois, Réseau 29 900 FCFA/mois, essai gratuit de 30 jours, 2 mois gratuits sur l'abonnement).
        </p>
      </section>

      {/* Chiffres */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
        <Stat label="Mes cliniques apportées" value={String(data.clinicsTotal)} hint={`${data.clinicsTrial} en essai gratuit · ${data.clinicsActive} abonnée(s)`} testId="stat-my-clinics" />
        <Stat label="Commissions dues" value={fcfa(data.commissionDue)} tone="lagoon" hint="Paiement de la clinique confirmé, à vous verser" testId="stat-commission-due" />
        <Stat label="Commissions payées" value={fcfa(data.commissionPaid)} hint="Déjà versées" testId="stat-commission-paid" />
        <Stat label="Commissions à venir" value={fcfa(data.commissionUpcoming)} tone="saffron" hint="En attente du paiement réel de la clinique — pas encore dues" testId="stat-commission-upcoming" />
      </div>
      <p className="text-xs text-muted-foreground mb-3">
        Votre commission est de {data.commissionRate} % du montant payé par la clinique. Elle n'est due que lorsque la clinique
        a réellement payé — après l'essai gratuit de 30 jours et les 2 mois gratuits de l'abonnement. Tant que le paiement
        n'est pas confirmé, elle reste « à venir ».
      </p>

      {/* Mes cliniques */}
      <section className="panel overflow-hidden rise mb-3" data-testid="commercial-clinics">
        <div className="px-5 py-4 border-b"><h3 className="font-semibold">Mes cliniques apportées</h3></div>
        {data.clinics.length === 0 ? (
          <Empty icon={<Briefcase className="size-5" />} title="Aucune clinique pour le moment" text="Partagez votre lien ou votre code : chaque clinique inscrite avec apparaîtra ici automatiquement." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left border-b bg-secondary/50">
                  <th className="label-s px-4 py-2.5">Clinique</th>
                  <th className="label-s px-4 py-2.5">Contact</th>
                  <th className="label-s px-4 py-2.5">Statut</th>
                  <th className="label-s px-4 py-2.5 hidden md:table-cell">Forfait</th>
                  <th className="label-s px-4 py-2.5 hidden md:table-cell">Inscription</th>
                  <th className="label-s px-4 py-2.5 hidden lg:table-cell">Fin de période</th>
                </tr>
              </thead>
              <tbody>
                {data.clinics.map((c) => (
                  <tr key={c.id} className="border-b last:border-0" data-testid={`row-my-clinic-${c.id}`}>
                    <td className="px-4 py-3 font-medium">{c.clinicName}</td>
                    <td className="px-4 py-3"><div>{c.contactName || "—"}</div><div className="text-xs text-muted-foreground num">{c.phone}</div></td>
                    <td className="px-4 py-3">{CLIENT_STATUS[c.status] ?? c.status}</td>
                    <td className="px-4 py-3 hidden md:table-cell">{c.planName || "—"}{c.planAmount > 0 && <span className="num text-muted-foreground"> · {fcfa(c.planAmount)}/mois</span>}</td>
                    <td className="px-4 py-3 hidden md:table-cell text-muted-foreground">{fDate(c.createdAt)}</td>
                    <td className="px-4 py-3 hidden lg:table-cell text-muted-foreground">{c.subscriptionEndDate ? fDate(c.subscriptionEndDate) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Mes commissions */}
      <section className="panel overflow-hidden rise mb-3" data-testid="commercial-commissions">
        <div className="px-5 py-4 border-b"><h3 className="font-semibold">Mes commissions</h3></div>
        {data.commissions.length === 0 ? (
          <Empty icon={<Briefcase className="size-5" />} title="Aucune commission pour le moment" text="Une ligne apparaîtra ici à chaque abonnement d'une de vos cliniques — d'abord « à venir », puis « due » quand la clinique aura payé." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left border-b bg-secondary/50">
                  <th className="label-s px-4 py-2.5">Clinique</th>
                  <th className="label-s px-4 py-2.5 hidden md:table-cell">Abonnement</th>
                  <th className="label-s px-4 py-2.5">Montant clinique</th>
                  <th className="label-s px-4 py-2.5">Ma commission</th>
                  <th className="label-s px-4 py-2.5">État</th>
                </tr>
              </thead>
              <tbody>
                {data.commissions.map((c) => (
                  <tr key={c.id} className="border-b last:border-0" data-testid={`row-my-commission-${c.id}`}>
                    <td className="px-4 py-3 font-medium">{c.clinicName}<div className="text-xs text-muted-foreground">{fDate(c.createdAt)}</div></td>
                    <td className="px-4 py-3 hidden md:table-cell text-muted-foreground">{c.label}</td>
                    <td className="px-4 py-3 num">{fcfa(c.amount)}</td>
                    <td className="px-4 py-3 num font-semibold">{fcfa(c.commission)}</td>
                    <td className="px-4 py-3">
                      {COMMISSION_STATUS[c.commissionStatus] ?? c.commissionStatus}
                      {c.commissionStatus === "a_venir" && c.commissionDueDate && (
                        <div className="text-xs text-muted-foreground">Facturation de la clinique dès le {fDate(c.commissionDueDate)}</div>
                      )}
                      {c.commissionStatus === "payee" && c.commissionPaidAt && (
                        <div className="text-xs text-muted-foreground">Versée le {fDate(c.commissionPaidAt)}</div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Rapport d'activité */}
      <section className="panel p-5 rise mb-3" data-testid="commercial-activity">
        <h3 className="font-semibold mb-1">Mon rapport d'activité</h3>
        <p className="text-sm text-muted-foreground mb-4">Visites, appels et essais accompagnés : envoyez votre rapport, l'administration ORIONEXA le suit dans son espace.</p>
        <form onSubmit={submitReport} className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <Field label="Date"><input type="date" className="field" value={f.date} max={todayKey()} onChange={(e) => setF({ ...f, date: e.target.value })} data-testid="input-report-date" /></Field>
          <Field label="Visites"><input className="field num" inputMode="numeric" value={f.visits} onChange={(e) => setF({ ...f, visits: e.target.value.replace(/[^\d]/g, "") })} data-testid="input-report-visits" /></Field>
          <Field label="Appels"><input className="field num" inputMode="numeric" value={f.calls} onChange={(e) => setF({ ...f, calls: e.target.value.replace(/[^\d]/g, "") })} data-testid="input-report-calls" /></Field>
          <Field label="Essais accompagnés"><input className="field num" inputMode="numeric" value={f.trials} onChange={(e) => setF({ ...f, trials: e.target.value.replace(/[^\d]/g, "") })} data-testid="input-report-trials" /></Field>
          <div className="sm:col-span-2 lg:col-span-3">
            <Field label="Notes (cliniques visitées, retours, prochaines étapes…)">
              <textarea className="field" value={f.notes} maxLength={2000} rows={3} onChange={(e) => setF({ ...f, notes: e.target.value })} data-testid="input-report-notes" />
            </Field>
          </div>
          <Button type="submit" disabled={createReport.isPending} data-testid="button-submit-report">
            {createReport.isPending ? <Loader2 className="size-4 mr-2 animate-spin" /> : <Send className="size-4 mr-2" />} Envoyer mon rapport
          </Button>
        </form>
        {data.activityReports.length > 0 && (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left border-b bg-secondary/50">
                  <th className="label-s px-4 py-2.5">Date</th>
                  <th className="label-s px-4 py-2.5">Visites</th>
                  <th className="label-s px-4 py-2.5">Appels</th>
                  <th className="label-s px-4 py-2.5">Essais</th>
                  <th className="label-s px-4 py-2.5 hidden md:table-cell">Notes</th>
                </tr>
              </thead>
              <tbody>
                {data.activityReports.map((r) => (
                  <tr key={r.id} className="border-b last:border-0" data-testid={`row-my-report-${r.id}`}>
                    <td className="px-4 py-3">{fDate(r.date)}</td>
                    <td className="px-4 py-3 num">{r.visits}</td>
                    <td className="px-4 py-3 num">{r.calls}</td>
                    <td className="px-4 py-3 num">{r.trials}</td>
                    <td className="px-4 py-3 hidden md:table-cell text-muted-foreground">{r.notes || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="text-xs text-muted-foreground text-center">
        Orion Santé · ORIONEXA — une question ? admin@orionexa.net · Administration ORIONEXA
      </p>
    </div>
  );
}
