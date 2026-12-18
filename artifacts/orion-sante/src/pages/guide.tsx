import { Link } from "wouter";

/**
 * Guide public d'Orion Santé (guide + forfaits) — page SANS connexion.
 *
 * Contenu statique uniquement : aucun appel API, aucune route
 * /api/platform/*, aucune session Clerk. Les prix sont en dur, comme dans
 * le guide de l'espace admin. La gestion commerciale (tableau de bord,
 * cliniques, commerciaux, plans, abonnements, ventes) reste dans
 * /commercialisation, réservée à l'administration de la plateforme.
 * Décision Cap, 27 nov. 2026 : guide de démarrage + forfaits = EN LIGNE.
 */
export function GuideContent() {
  return (
    <div className="panel p-5 md:p-6 rise space-y-5 text-sm max-w-3xl">
      <h3 className="font-semibold text-base">Guide de démarrage</h3>
      <p className="text-muted-foreground">La démonstration publique est figée, en lecture seule : elle montre les fonctionnalités de gestion d'une clinique avec des données fictives. Pour tester par vous-même, démarrez l'essai gratuit de 30 jours — votre clinique privée, vide et séparée.</p>
      <ol className="list-decimal pl-5 space-y-1.5 text-muted-foreground">
        <li><b className="text-foreground">Créez votre compte</b> avec le bouton « Démarrer l'essai gratuit » (connexion Google ou e-mail et mot de passe).</li>
        <li><b className="text-foreground">Démarrez l'essai de 30 jours</b> depuis le tableau de bord : nom de la clinique, contact, téléphone — et, si vous le souhaitez, le logo de votre clinique, configurable dès la création. Si un commercial ORIONEXA vous accompagne, saisissez son code (ou inscrivez-vous depuis son lien) : votre clinique lui sera rattachée pour le suivi.</li>
        <li><b className="text-foreground">Réglez vos paramètres</b> : adresse, téléphone, e-mail, logo, pied de page des reçus, taux de TVA (0 %, 18 % ou personnalisé), services et tarifs définis par votre clinique (radiologie, laboratoire, maternité…), praticiens et catégories de dépenses définies par votre clinique.</li>
        <li><b className="text-foreground">Créez vos premiers dossiers patients</b> (avec le consentement du patient), puis enregistrez consultations et rendez-vous.</li>
        <li><b className="text-foreground">Facturez et encaissez</b> : ouvrez la caisse, émettez les factures (HT / TVA / TTC), enregistrez les règlements en espèces, Mobile Money (T-Money, Flooz) ou virement bancaire, imprimez factures et reçus à l'en-tête de votre clinique.</li>
        <li><b className="text-foreground">Suivez vos rapports</b> : encaissements, dépenses, TVA collectée / déductible / nette, exports CSV et rapports PDF au logo de votre clinique.</li>
        <li><b className="text-foreground">Ajoutez votre équipe</b> depuis « Utilisateurs et accès », avec les rôles Propriétaire, Médecin, Secrétaire et Comptable ; chaque membre se connecte avec son propre compte (aucune invitation par courriel n'est envoyée) et le journal d'activité trace qui a fait quoi.</li>
      </ol>
      <h3 className="font-semibold text-base pt-2">Liste des fonctionnalités</h3>
      <p className="text-muted-foreground">Orion Santé est le logiciel de gestion des cliniques d'ORIONEXA, en français, montants en francs CFA (FCFA) : gestion quotidienne de la clinique et comptabilité par activités. Ce n'est pas une comptabilité générale SYSCOHADA et il ne produit pas d'états financiers certifiés — les exports CSV et rapports PDF servent de passerelle vers votre comptable externe. Voici ce qu'une clinique peut faire avec :</p>
      <section>
        <h4 className="font-semibold mb-1">Patients</h4>
        <p className="text-muted-foreground">Dossiers patients (identité, sexe, date de naissance, téléphone, adresse, contact d'urgence, allergies), fiche complète avec solde dû, historique des consultations et des factures, recherche ; export du dossier (JSON, réservé au propriétaire et au médecin) et suppression par le propriétaire, les factures et paiements étant conservés sous forme anonymisée pour la comptabilité.</p>
      </section>
      <section>
        <h4 className="font-semibold mb-1">Consultations et rendez-vous</h4>
        <p className="text-muted-foreground">Enregistrement des consultations (motif, constantes, notes, ordonnance) avec historique par patient ; agenda des rendez-vous avec vue par semaine et rendez-vous du jour sur le tableau de bord.</p>
      </section>
      <section>
        <h4 className="font-semibold mb-1">Facturation et paiements</h4>
        <p className="text-muted-foreground">Factures avec ventilation HT / TVA / TTC, encaissements en espèces, Mobile Money (T-Money, Flooz) ou virement bancaire, statuts (soldée, partielle, impayée) et reste à recouvrer. Facture et reçu imprimés avec ventilation HT / TVA / TTC.</p>
      </section>
      <section>
        <h4 className="font-semibold mb-1">TVA</h4>
        <p className="text-muted-foreground">Taux de TVA de la clinique : 0 % (exonérée), 18 % (taux normal, défaut) ou taux personnalisé entre 0 et 100 %. La TVA est calculée à la création de chaque facture ; les factures déjà émises ne changent pas. Les dépenses peuvent indiquer un montant « Dont TVA déductible ». Les rapports affichent la TVA collectée, la TVA déductible et la TVA nette à payer (ou le crédit de TVA), avec exports CSV et rapports PDF enrichis.</p>
      </section>
      <section>
        <h4 className="font-semibold mb-1">Caisse et dépenses</h4>
        <p className="text-muted-foreground">Ouverture et fermeture de la session de caisse espèces, fond de caisse, journal des entrées et sorties (tous modes de paiement, avec filtres) ; enregistrement des dépenses de la clinique. Les catégories de dépenses sont définies par votre clinique dans les paramètres (ajout, renommage, retrait d'une catégorie inutilisée) : les 5 catégories proposées au départ — Consommables, Salaires, Eau / électricité, Équipement, Autre — ne sont qu'un point de départ, vous pouvez créer par exemple « Loyer » ou « Assurance ». Une catégorie déjà utilisée ne peut pas être retirée, pour garder l'historique et les rapports lisibles. Un encaissement met à jour la facture, la caisse et les rapports en même temps, sans double comptage.</p>
      </section>
      <section>
        <h4 className="font-semibold mb-1">Services et comptabilité par activités</h4>
        <p className="text-muted-foreground">Les services que votre clinique offre sont définis par vous dans les paramètres (ajout, renommage, retrait d'un service inutilisé) : médecine générale, pédiatrie, gynécologie, laboratoire, radiologie, soins infirmiers au départ, puis les vôtres — maternité, chirurgie, dentisterie… Chaque consultation et chaque facture est rattachée à un service, et une dépense peut être rattachée à une activité. Les rapports donnent alors, par activité : le facturé, l'encaissé, les dépenses rattachées et le résultat direct. Les charges générales (loyer, salaires) restent « non affectées » si vous ne les rattachez pas : aucune répartition n'est inventée. Un service déjà utilisé ne peut pas être retiré, seulement renommé, pour garder l'historique lisible.</p>
      </section>
      <section>
        <h4 className="font-semibold mb-1">Rapports</h4>
        <p className="text-muted-foreground">Recettes et dépenses de la période, résultat par activité, répartition des encaissements par mode de paiement et par prestation, TVA collectée / déductible / nette, graphiques d'activité. Exports CSV (activités, encaissements, dépenses, factures) et rapports PDF — synthèse de la période avec le résultat par activité, et tableaux détaillés — à l'en-tête de votre clinique, avec son logo.</p>
      </section>
      <section>
        <h4 className="font-semibold mb-1">Identité et logo de la clinique</h4>
        <p className="text-muted-foreground">Nom, adresse, téléphone, e-mail et logo de la clinique, configurables dès la création de la clinique puis modifiables dans les paramètres. Le logo (image PNG ou JPEG) apparaît sur les rapports PDF et les documents imprimés : factures, reçus et ordonnances.</p>
      </section>
      <section>
        <h4 className="font-semibold mb-1">Protection des données et rôles</h4>
        <p className="text-muted-foreground">Consentement du patient à la création du dossier, jamais coché d'avance. Quatre rôles : Propriétaire, Médecin, Secrétaire, Comptable, avec des droits de lecture et d'écriture différents selon les modules (patients, consultations, rendez-vous, facturation, caisse, rapports, paramètres) ; sur la fiche patient, les allergies et les détails médicaux des consultations sont réservés au propriétaire et au médecin, et les téléphones des patients sont masqués pour le comptable. L'export d'un dossier est réservé au propriétaire et au médecin, sa suppression au propriétaire. Journal d'activité (métadonnées seulement, jamais de données médicales).</p>
      </section>
      <section>
        <h4 className="font-semibold mb-1">Essai et abonnements</h4>
        <p className="text-muted-foreground">Essai gratuit de 30 jours en libre-service (2 utilisateurs, 50 patients), un seul par clinique, accès bloqué à l'expiration. Plans : Clinique 9 900 FCFA/mois (10 utilisateurs, 1 000 patients), Réseau 29 900 FCFA/mois (30 utilisateurs, 5 000 patients). Chaque nouvel abonnement payant inclut 2 mois gratuits : la facturation commence au 3e mois. Le paiement en ligne n'est pas encore disponible : contactez ORIONEXA (admin@orionexa.net) pour activer votre abonnement.</p>
      </section>
    </div>
  );
}

export default function GuidePage() {
  return (
    <div className="min-h-[100dvh] bg-background">
      <header className="border-b">
        <div className="mx-auto max-w-3xl px-4 py-4 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-3">
            <img src="/logo-mark.png" alt="Orion Santé" className="size-10 rounded-xl bg-white object-contain border" />
            <span className="font-display font-semibold text-lg">Orion Santé</span>
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <Link href="/sign-in" className="text-muted-foreground hover:text-foreground">Connexion</Link>
            <Link href="/sign-up" className="rounded-lg bg-primary text-primary-foreground font-semibold px-3 py-2 hover:opacity-90">Créer ma clinique</Link>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8 space-y-5">
        <GuideContent />
        <div className="panel p-5 rise flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
          <p className="text-sm text-muted-foreground">Essai gratuit de 30 jours, sans paiement en ligne pour le moment.</p>
          <Link href="/sign-up" className="rounded-lg bg-primary text-primary-foreground font-semibold px-4 py-2.5 text-sm text-center hover:opacity-90">Démarrer l'essai gratuit</Link>
        </div>
        <p className="text-xs text-muted-foreground text-center">Orion Santé · ORIONEXA · Lomé</p>
      </main>
    </div>
  );
}
