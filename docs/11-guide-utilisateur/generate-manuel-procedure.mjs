/* global document */
/**
 * Générateur du Manuel de Procédure Opérationnel & Recette — GIC AGROPELC
 * Produit `docs/11-guide-utilisateur/MANUEL_DE_PROCEDURE_GIC_AGROPELC.pdf` (10 à 12 pages max)
 * à partir de la charte officielle (`pieces-papier/charte/pieces.css`, `identite.json`, `logo gic.png`)
 * et du fonctionnement réel codé dans l'application.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');
const OUT_PDF = path.join(__dirname, 'MANUEL_DE_PROCEDURE_GIC_AGROPELC.pdf');
const TMP_HTML = path.join(__dirname, '_manuel-procedure.tmp.html');

const require = createRequire(path.join(ROOT, 'apps/pwa/package.json'));
let pw;
try {
  pw = require('playwright');
} catch {
  pw = require('@playwright/test');
}

async function launchBrowser() {
  try {
    return await pw.chromium.launch();
  } catch {
    const exe = path.join(
      process.env.LOCALAPPDATA ?? '',
      'ms-playwright',
      'chromium_headless_shell-1234',
      'chrome-headless-shell-win64',
      'chrome-headless-shell.exe',
    );
    return await pw.chromium.launch({ executablePath: exe });
  }
}

const identite = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'pieces-papier/charte/identite.json'), 'utf8'),
);
const logoPath = path.join(ROOT, 'logo gic.png');
const logoDataUri = fs.existsSync(logoPath)
  ? `data:image/png;base64,${fs.readFileSync(logoPath).toString('base64')}`
  : '';

const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8" />
<title>Manuel de Procédure et de Recette — GIC AGROPELC</title>
<style>
  @page {
    size: A4 portrait;
    margin: 10mm 11mm 13mm 11mm;
  }
  @page :first {
    margin: 9mm 11mm 12mm 11mm;
  }

  :root {
    --vert: #3a6351;
    --vert-fonce: #2b4b3d;
    --vert-15: #e2eae5;
    --vert-8: #f2f6f3;
    --orange: #c8780a;
    --or: #cba900;
    --or-pale: #fdf8e8;
    --encre: #15211b;
    --gris: #54635c;
    --bord: #c9d6ce;
    --rouge: #9e2a2b;
    --rouge-pale: #fdf1f1;
  }

  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; color: var(--encre); }
  body {
    font-family: "Segoe UI", Calibri, Arial, sans-serif;
    font-size: 8.6pt;
    line-height: 1.36;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  .page-break { page-break-before: always; break-before: page; }
  .keep { break-inside: avoid; page-break-inside: avoid; }

  /* Cover header band */
  .hero {
    border: 1.4pt solid var(--vert);
    border-radius: 6pt;
    overflow: hidden;
    margin-bottom: 8pt;
  }
  .hero-top {
    background: linear-gradient(135deg, var(--vert-fonce) 0%, var(--vert) 100%);
    color: #fff;
    padding: 11pt 14pt;
    display: flex;
    align-items: center;
    gap: 12pt;
  }
  .hero-logo {
    background: #fff;
    border-radius: 5pt;
    padding: 4pt 7pt;
    height: 46pt;
    display: flex;
    align-items: center;
    justify-content: center;
    flex: none;
  }
  .hero-logo img { height: 38pt; width: auto; }
  .hero-title-wrap { flex: 1; }
  .hero-kicker {
    font-size: 7.5pt;
    letter-spacing: 0.9pt;
    text-transform: uppercase;
    color: #f3dc82;
    font-weight: 700;
    margin-bottom: 2pt;
  }
  .hero-title {
    font-family: "Bahnschrift", "Segoe UI", Arial, sans-serif;
    font-size: 16.5pt;
    line-height: 1.15;
    font-weight: 700;
    margin: 0;
  }
  .hero-sub {
    font-size: 8.8pt;
    color: #e6efe9;
    margin-top: 3pt;
  }
  .hero-meta {
    background: var(--vert-8);
    border-top: 1pt solid var(--bord);
    padding: 6pt 12pt;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6pt;
    font-size: 7.6pt;
  }
  .hero-meta strong { display: block; color: var(--vert-fonce); font-size: 7.2pt; text-transform: uppercase; }

  /* Section Headings */
  h2.sec {
    font-family: "Bahnschrift", "Segoe UI", Arial, sans-serif;
    font-size: 11.4pt;
    color: var(--vert-fonce);
    border-bottom: 1.5pt solid var(--vert);
    padding-bottom: 2.5pt;
    margin: 8pt 0 5pt 0;
    display: flex;
    align-items: center;
    gap: 6pt;
    break-after: avoid;
  }
  .sec-num {
    background: var(--vert);
    color: #fff;
    font-size: 8.2pt;
    padding: 1.5pt 6pt;
    border-radius: 3pt;
    font-weight: 700;
  }
  h3.sub {
    font-family: "Bahnschrift", "Segoe UI", Arial, sans-serif;
    font-size: 9.6pt;
    color: var(--vert-fonce);
    margin: 6pt 0 3pt 0;
    break-after: avoid;
  }
  p { margin: 0 0 4.5pt 0; }
  ul, ol { margin: 0 0 5pt 0; padding-left: 14pt; }
  li { margin-bottom: 2pt; }

  /* Callouts */
  .box {
    border: 0.9pt solid var(--bord);
    border-left: 3.5pt solid var(--vert);
    background: var(--vert-8);
    border-radius: 4pt;
    padding: 6pt 8pt;
    margin-bottom: 6pt;
  }
  .box-gold {
    border-color: #e4cc8a;
    border-left-color: var(--orange);
    background: var(--or-pale);
  }
  .box-warn {
    border-color: #e2b8b8;
    border-left-color: var(--rouge);
    background: var(--rouge-pale);
  }
  .box-title {
    font-weight: 700;
    color: var(--vert-fonce);
    margin-bottom: 2pt;
    font-size: 8.6pt;
  }
  .box-gold .box-title { color: #8c5204; }
  .box-warn .box-title { color: var(--rouge); }

  /* Grids & Cards */
  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6pt; margin-bottom: 5pt; }
  .grid-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 5pt; margin-bottom: 5pt; }
  .card {
    border: 0.8pt solid var(--bord);
    border-radius: 4pt;
    padding: 5.5pt 7pt;
    background: #fff;
  }
  .card-head {
    background: var(--vert-15);
    color: var(--vert-fonce);
    font-weight: 700;
    font-size: 8.4pt;
    padding: 3pt 6pt;
    margin: -5.5pt -7pt 4.5pt -7pt;
    border-bottom: 0.8pt solid var(--bord);
    border-radius: 3.2pt 3.2pt 0 0;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .badge {
    display: inline-block;
    font-size: 7pt;
    font-weight: 700;
    padding: 1pt 4.5pt;
    border-radius: 2.5pt;
    background: #fff;
    color: var(--vert-fonce);
    border: 0.6pt solid var(--vert);
  }
  .badge-orange { color: #8c5204; border-color: var(--orange); background: #fff9eb; }

  /* Tables */
  table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 5.5pt;
    font-size: 7.9pt;
  }
  th {
    background: var(--vert-15);
    color: var(--vert-fonce);
    font-weight: 700;
    text-align: left;
    padding: 3.5pt 5pt;
    border: 0.6pt solid var(--bord);
  }
  td {
    padding: 3.2pt 5pt;
    border: 0.6pt solid var(--bord);
    vertical-align: top;
  }
  tr:nth-child(even) td { background: #fafcfa; }

  /* Workflow strip */
  .flow {
    border: 0.8pt solid var(--bord);
    border-radius: 4pt;
    padding: 5pt 7pt;
    margin-bottom: 5.5pt;
    background: #fff;
  }
  .flow-title {
    font-weight: 700;
    color: var(--vert-fonce);
    font-size: 8.6pt;
    margin-bottom: 3.5pt;
    display: flex;
    justify-content: space-between;
  }
  .steps {
    display: flex;
    align-items: stretch;
    gap: 3pt;
  }
  .step {
    flex: 1;
    background: var(--vert-8);
    border: 0.7pt solid var(--bord);
    border-radius: 3pt;
    padding: 3.5pt 4.5pt;
    font-size: 7.4pt;
  }
  .step > strong:first-of-type { display: block; color: var(--vert-fonce); font-size: 7.6pt; margin-bottom: 1pt; }
  .step em { display: block; color: var(--orange); font-style: normal; font-weight: 700; font-size: 6.9pt; margin-bottom: 1pt; }
  .arrow {
    display: flex;
    align-items: center;
    color: var(--vert);
    font-weight: 700;
    font-size: 9.5pt;
  }

  .toc-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4pt 10pt;
    font-size: 8pt;
    background: var(--vert-8);
    border: 0.8pt solid var(--bord);
    border-radius: 4pt;
    padding: 5.5pt 8pt;
    margin-bottom: 6pt;
  }
  .toc-item { display: flex; justify-content: space-between; border-bottom: 0.5pt dotted var(--bord); padding: 1pt 0; }
  .toc-item span:last-child { font-weight: 700; color: var(--vert-fonce); }

  .sign-box {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 7pt;
    margin-top: 6pt;
  }
  .sign-card {
    border: 0.8pt solid var(--bord);
    border-radius: 4pt;
    padding: 6pt 7pt;
    min-height: 58pt;
    font-size: 7.7pt;
  }
  .sign-card strong { display: block; color: var(--vert-fonce); margin-bottom: 22pt; }
  .small { font-size: 7.5pt; color: var(--gris); }
  .chk { font-family: "Segoe UI Symbol", Arial, sans-serif; }
</style>
</head>
<body>

<!-- ==================== PAGE 1 : COUVERTURE, OBJET & REGLES D'OR ==================== -->
<div class="hero keep">
  <div class="hero-top">
    ${logoDataUri ? `<div class="hero-logo"><img src="${logoDataUri}" alt="Logo GIC AGROPELC" /></div>` : ''}
    <div class="hero-title-wrap">
      <div class="hero-kicker">Document officiel d’organisation opérationnelle &amp; de recette</div>
      <h1 class="hero-title">MANUEL DE PROCÉDURE — GIC AGROPELC</h1>
      <div class="hero-sub">Organisation du travail, rôles métiers, enchaînement des opérations terrain et grille de réception de l’application de gestion intégrée</div>
    </div>
  </div>
  <div class="hero-meta">
    <div><strong>Établissement</strong>${identite.raison_sociale} — ${identite.ville}<br/>${identite.siege}</div>
    <div><strong>Immatriculation</strong>RCCM/GIC : ${identite.rccm}<br/>NIU : ${identite.niu}</div>
    <div><strong>Contacts</strong>${identite.telephones}<br/>BP ${identite.bp}</div>
    <div><strong>Statut du document</strong>Version Production / Recette<br/>Aligné 100 % sur l’application</div>
  </div>
</div>

<div class="toc-grid keep">
  <div class="toc-item"><span>§1–2. Objet, réalités terrain &amp; 5 règles d’or</span><span>p. 1</span></div>
  <div class="toc-item"><span>§7. Fiches : Ventes, Commercial &amp; Finance</span><span>p. 6</span></div>
  <div class="toc-item"><span>§3. Connexion directe, PIN &amp; contrôle appareils</span><span>p. 2</span></div>
  <div class="toc-item"><span>§8. Les 4 grands workflows bout-en-bout</span><span>p. 7</span></div>
  <div class="toc-item"><span>§4. Les 12 profils &amp; correspondance des postes</span><span>p. 3</span></div>
  <div class="toc-item"><span>§9. Mode dégradé papier (carnets à souche)</span><span>p. 8</span></div>
  <div class="toc-item"><span>§5. Ordre obligatoire avant le démarrage</span><span>p. 4</span></div>
  <div class="toc-item"><span>§10. Alertes (37), aide « ? » &amp; blocages</span><span>p. 9</span></div>
  <div class="toc-item"><span>§6. Fiches : Ferme, Stock, Achats &amp; Direction</span><span>p. 5</span></div>
  <div class="toc-item"><span>§11. Procès-verbal de recette (acceptation)</span><span>p. 10</span></div>
</div>

<h2 class="sec"><span class="sec-num">1</span> Objet du manuel &amp; réalités du terrain</h2>
<p>Ce manuel explique en langage simple <strong>qui fait quoi</strong>, <strong>dans quel ordre</strong> et <strong>selon quelles règles de contrôle</strong> au sein de ${identite.raison_sociale}, en alignement exact avec l’application métier. Il sert à la fois de référence de <strong>recette (validation avant généralisation)</strong> pour la Direction et les chefs de service, et de repère opérationnel quotidien pour des équipes non techniques.</p>

<div class="grid-2 keep">
  <div class="box">
    <div class="box-title">Ce que l’application garantit sur le terrain</div>
    <ul>
      <li><strong>Zéro dépendance permanente à Internet</strong> : vente, livraison, encaissement, mortalité, aliment, œufs, visite, transfert, inventaire et dépense s’enregistrent même sans réseau.</li>
      <li><strong>Continuité avec le papier</strong> : en cas de batterie vide ou zone blanche, la souche papier numérotée fait foi puis se reporte fidèlement à l’écran.</li>
      <li><strong>Un écran, une aide directe</strong> : chaque page porte le bouton <strong>« ? »</strong> indiquant ce qu’il faut faire et comment résoudre tout blocage.</li>
    </ul>
  </div>
  <div class="box box-gold">
    <div class="box-title">À qui s’adresse ce document ?</div>
    <ul>
      <li><strong>Direction &amp; Supervision</strong> : pilotage, arbitrages financiers, seuils d’engagement et contrôle d’audit.</li>
      <li><strong>Assistante administrative / Administrateur</strong> : structuration des sites, gestion des comptes, suivi des appareils et pièces administratives.</li>
      <li><strong>Chefs de production &amp; de ferme, Magasiniers, Acheteurs</strong> : élevage, incubation, stocks, approvisionnements.</li>
      <li><strong>Responsable commercial, Vendeuses PDV, Commerciaux, Finance</strong> : ventes, crédits, caisses, recouvrement, trésorerie et factures.</li>
    </ul>
  </div>
</div>

<h2 class="sec"><span class="sec-num">2</span> Les 5 règles d’or de fonctionnement</h2>
<table>
  <thead>
    <tr>
      <th style="width:22%">Règle d’or</th>
      <th style="width:42%">Principe opérationnel sur le terrain</th>
      <th style="width:36%">Ce que fait l’application</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>1. Accès rapide par Login + PIN</strong></td>
      <td>Chaque agent reçoit son identifiant, son mot de passe provisoire puis choisit son mot de passe et son code PIN personnel à 6 chiffres. Il démarre tout de suite.</td>
      <td><strong>Aucun blocage d’approbation avant connexion</strong> par défaut : le téléphone est opérationnel immédiatement ; l’Admin peut toutefois superviser ou bloquer un appareil à tout moment.</td>
    </tr>
    <tr>
      <td><strong>2. Traçabilité absolue (zéro suppression)</strong></td>
      <td>Une erreur de saisie ne se « gomme » jamais en silence : on passe une annulation motivée ou une pièce corrective afin de garder une comptabilité juste.</td>
      <td>Aucune donnée validée n’est supprimable. Toute annulation exige un motif tracé dans le <strong>Journal d’audit</strong> (qui, quand, avant/après, appareil).</td>
    </tr>
    <tr>
      <td><strong>3. Séparation des contrôles</strong></td>
      <td>Celui qui déclare une perte, un écart d’inventaire, une dépense ou une facture fournisseur ne peut pas s’auto-valider.</td>
      <td>Les opérations sensibles passent dans la file <strong>Validations</strong> d’un supérieur habilité. Seule la <strong>Direction</strong> dispose de l’auto-validation tracée.</td>
    </tr>
    <tr>
      <td><strong>4. Ordre strict des prérequis</strong></td>
      <td>On ne vend pas un produit absent du stock ; on ne démarre pas un lot sans bâtiment ni poussins ; on n’encaisse pas en espèces sans caisse ouverte (si activée).</td>
      <td>Tout blocage affiche désormais <strong>la cause claire et le lien exact vers l’écran ou la personne</strong> qui permet de débloquer la situation.</td>
    </tr>
    <tr>
      <td><strong>5. Réactivité sur anomalies</strong></td>
      <td>Une alerte métier (stock critique, mortalité anormale, retard client, remise en attente, appareil muet) doit mener immédiatement à l’action corrective.</td>
      <td><strong>Toutes les alertes (37 types) et signaux d’accueil</strong> portent un lien direct vers l’interface de réparation autorisée pour votre profil.</td>
    </tr>
  </tbody>
</table>

<!-- ==================== PAGE 2 : CONNEXION SIMPLIFIEE & HORS LIGNE ==================== -->
<div class="page-break"></div>
<h2 class="sec"><span class="sec-num">3</span> Connexion sans blocage, code PIN &amp; contrôle des appareils</h2>

<div class="box">
  <div class="box-title">Levé du verrou d’approbation avant connexion (nouveau comportement standard)</div>
  Pour accélérer l’adoption sur le terrain, <strong>il n’est plus nécessaire qu’un supérieur ou l’administrateur approuve manuellement le téléphone avant qu’un employé puisse travailler</strong>. Dès que le compte existe, la combinaison <strong>Identifiant + Mot de passe + Code PIN</strong> suffit pour entrer, charger son périmètre et travailler hors ligne.
</div>

<div class="flow keep">
  <div class="flow-title"><span>Parcours d’accès d’un collaborateur (de la remise du compte au travail quotidien)</span><span class="badge">Connexion en 1 minute</span></div>
  <div class="steps">
    <div class="step"><em>1. Création (Admin)</em><strong>Compte &amp; Rôle</strong>Identifiant (tél. ou e-mail), mot de passe provisoire, affectation au site ou au périmètre.</div>
    <div class="arrow">→</div>
    <div class="step"><em>2. 1re connexion (En ligne)</em><strong>Connexion directe</strong>Saisie identifiant + mot de passe provisoire (internet requis cette seule fois).</div>
    <div class="arrow">→</div>
    <div class="step"><em>3. Sécurisation</em><strong>Mot de passe perso</strong>Remplacement obligatoire par un mot de passe personnel (8 car. min.).</div>
    <div class="arrow">→</div>
    <div class="step"><em>4. Accès terrain</em><strong>Code PIN (6 chiffres)</strong>Création du PIN personnel : le téléphone synchronise et s’ouvre aussitôt.</div>
    <div class="arrow">→</div>
    <div class="step"><em>5. Tous les jours</em><strong>Hors ligne instantané</strong>Déverrouillage rapide toute la journée par code PIN, même sans réseau.</div>
  </div>
</div>

<div class="grid-2 keep">
  <div class="card">
    <div class="card-head">Contrôle permanent conservé par l’Administrateur <span class="badge">Sécurité</span></div>
    <ul>
      <li><strong>Supervision centrale</strong> : l’écran <em>Appareils</em> liste tous les téléphones et postes connectés avec leur utilisateur, site rattaché, dernière activité et retard éventuel de synchronisation.</li>
      <li><strong>Affectation site ou mode « Partagé »</strong> : un téléphone peut être réservé à un site ou autorisé en mode partagé (tablette de ferme ou caisse commune à une équipe).</li>
      <li><strong>Exclusion immédiate en cas d’incident</strong> : si un téléphone est perdu, volé ou utilisé à tort, l’Administrateur clique sur <em>Bloquer</em>, <em>Déclarer perdu</em> ou <em>Retirer</em>. L’appareil est coupé à la prochaine connexion et ne peut plus rien envoyer.</li>
      <li><strong>Option réversible</strong> : si un site ultra-sensible l’exige un jour, l’administrateur peut réactiver <em>« Approbation préalable des appareils »</em> dans <em>Paramètres</em> (désactivée par défaut).</li>
    </ul>
  </div>
  <div class="card">
    <div class="card-head">Ce qui marche hors ligne vs en ligne <span class="badge badge-orange">Terrain</span></div>
    <p><strong>100 % autonome hors ligne (stocké sur le téléphone) :</strong></p>
    <ul>
      <li>Ventes (comptant / crédit autorisé), commandes, livraisons, encaissements.</li>
      <li>Ouverture/clôture de caisse, remises de fonds, dépenses.</li>
      <li>Saisie du jour ferme (mortalité, aliment, pesée, observation), collecte d’œufs, incubation, transferts, réceptions, pertes, inventaire, report de pièces papier.</li>
      <li>Prise de service, prospects, visites, échanges clients, présence hebdo.</li>
    </ul>
    <p style="margin-top:3pt;"><strong>Exige du réseau (opérations structurantes ou lecture consolidée) :</strong> création sites/comptes/catalogue, validations hiérarchiques, bons de commande, factures &amp; paiements fournisseurs, trésorerie, clôture/annulation de lot, tableaux analytiques en direct.</p>
  </div>
</div>

<h3 class="sub">Comment se résolvent les incidents de connexion et de synchronisation ?</h3>
<table>
  <thead>
    <tr><th style="width:27%">Situation rencontrée</th><th style="width:37%">Cause réelle</th><th style="width:36%">Action immédiate pour débloquer</th></tr>
  </thead>
  <tbody>
    <tr>
      <td>« Pas de réseau » à la 1<sup>re</sup> connexion</td>
      <td>Le téléphone n’a encore jamais téléchargé le référentiel ni les droits du compte.</td>
      <td>Activer Wi-Fi ou données mobiles uniquement pour cette première connexion.</td>
    </tr>
    <tr>
      <td>« Appareil réservé à un autre&nbsp;compte&nbsp;»</td>
      <td>Téléphone personnel d’un collègue déjà associé à un autre profil.</td>
      <td>Utiliser son appareil ou demander à l’Admin d’activer le <strong>mode Partagé</strong> dans <em>Appareils</em>.</td>
    </tr>
    <tr>
      <td>« Appareil bloqué / perdu / retiré »</td>
      <td>L’Administrateur a exclu cet appareil de l’organisation.</td>
      <td>Contacter son supérieur ou l’Administrateur pour lever le blocage ou changer d’appareil.</td>
    </tr>
    <tr>
      <td>Code PIN oublié ou bloqué après essais</td>
      <td>Verrouillage local après erreurs de saisie répétées.</td>
      <td>L’écran renvoie vers la connexion complète en ligne (ou réinitialisation du mot de passe par l’Admin).</td>
    </tr>
    <tr>
      <td>Opération refusée après synchronisation</td>
      <td>L’état sur le serveur a changé pendant le travail hors ligne (stock épuisé, lot clos, doublon).</td>
      <td>Ouvrir l’écran <em>Synchronisation</em> : lire la raison claire et cliquer sur le lien de réparation proposé, ou escalader vers Supervision / Admin.</td>
    </tr>
  </tbody>
</table>

<!-- ==================== PAGE 3 : CARTOGRAPHIE DES 12 PROFILS ==================== -->
<div class="page-break"></div>
<h2 class="sec"><span class="sec-num">4</span> Les 12 profils de l’application &amp; correspondance avec les postes réels</h2>
<p>L’application découpe les responsabilités en <strong>12 profils officiels</strong> avec des périmètres précis (<strong>Global</strong> = toute l’entreprise, <strong>Zone</strong> = secteur commercial, <strong>Site</strong> = une ferme, un magasin ou un point de vente précis). Un compte utilisateur peut cumuler plusieurs profils si l’organisation l’exige, sauf règle de séparation des contrôles.</p>

<table>
  <thead>
    <tr>
      <th style="width:19%">Profil applicatif</th>
      <th style="width:20%">Poste / Fonction terrain</th>
      <th style="width:11%">Périmètre</th>
      <th style="width:50%">Responsabilités principales et décisions autorisées</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>Direction</strong></td>
      <td>Directeur Général / Gérant</td>
      <td>Global</td>
      <td>Pilote la <em>Tour de contrôle</em>, active les règles tarifaires, valide les bons de commande &amp; paiements fournisseurs au-dessus du seuil, approuve les reprises de lots en cours et dispose de l’auto-validation tracée.</td>
    </tr>
    <tr>
      <td><strong>Administrateur</strong></td>
      <td>Assistante administrative / Chef de projet / Resp. SI</td>
      <td>Global</td>
      <td>Crée sites, bâtiments, magasins, PDV (<em>Organisation</em>), gère comptes/rôles/droits, réinitialise les mots de passe, administre le <em>Catalogue</em>, configure paramètres/politiques, supervise les <em>Appareils</em> et l’archive photos. <em>Ne voit pas les marges financières ni les journaux de présence sans autre rôle.</em></td>
    </tr>
    <tr>
      <td><strong>Supervision</strong></td>
      <td>Contrôleur interne / Chef de projet contrôle</td>
      <td>Global</td>
      <td>Lecture et arbitrage transverse : contrôle les conflits de synchronisation, audite les opérations sensibles, suit les alertes, valide certaines anomalies sans modifier la structure.</td>
    </tr>
    <tr>
      <td><strong>Resp. de production</strong></td>
      <td>Chef de production / Directeur technique élevage</td>
      <td>Global (fermes)</td>
      <td>Crée et configure les lots d’élevage, supervise toutes les fermes, valide mortalités et inventaires ferme, clôt les lots, analyse coûts/marges de production.</td>
    </tr>
    <tr>
      <td><strong>Resp. de ferme</strong></td>
      <td>Chef de ferme / Technicien élevage sur site</td>
      <td>Site (ferme)</td>
      <td>Effectue l’entrée des animaux dans le lot planifié, réalise la saisie du jour (mortalité, aliment, pesée, observation), collecte les œufs, suit l’incubation, prépare les sorties vers la vente, demande des achats et saisit la présence hebdo du personnel ferme.</td>
    </tr>
    <tr>
      <td><strong>Magasinier</strong></td>
      <td>Magasinier central ou magasinier de ferme/dépôt</td>
      <td>Site (magasin)</td>
      <td>Réceptionne les livraisons fournisseurs (avec ou sans BC), prépare et expédie les transferts vers fermes/PDV/commerciaux, répond aux demandes de réapprovisionnement, accorde les quotas (si autorisé), réalise les inventaires et déclare les pertes/casses.</td>
    </tr>
    <tr>
      <td><strong>Resp. des achats</strong></td>
      <td>Acheteur / Approvisionneur</td>
      <td>Global</td>
      <td>Gère le fichier fournisseurs, instruit (approuve/refuse) les demandes d’achat soumises par les sites, émet les bons de commande, contrôle les réceptions sans BC et suit le rapprochement commande-réception-facture.</td>
    </tr>
    <tr>
      <td><strong>Resp. commercial</strong></td>
      <td>Chef des ventes / Superviseur commercial</td>
      <td>Zone / Global</td>
      <td>Fixe les objectifs de l’équipe, suit les présences/prises de service/bilans hebdo des commerciaux, réaffecte les portefeuilles clients, valide les dérogations et remises hors plafond, accorde les plafonds de crédit clients et suit la distribution PDV.</td>
    </tr>
    <tr>
      <td><strong>Commercial terrain</strong></td>
      <td>Commercial itinérant / Prospecteur</td>
      <td>Zone / Stock mobile</td>
      <td>Prend service en zone (géolocalisé), prospecte, enregistre ses visites et échanges, vend depuis son stock mobile ou sur quota, prend des commandes, encaisse les règlements clients et rédige son bilan hebdomadaire.</td>
    </tr>
    <tr>
      <td><strong>Commercial sédentaire</strong></td>
      <td>Télévendeur / Commercial bureau</td>
      <td>Site / Global</td>
      <td>Enregistre commandes, ventes et échanges clients à distance depuis le dépôt ou siège, suit son portefeuille et son bilan hebdo sans contrainte de prise de service GPS terrain.</td>
    </tr>
    <tr>
      <td><strong>Vendeur en PDV</strong></td>
      <td>Vendeuse / Gérant(e) Point de Vente</td>
      <td>Site (PDV)</td>
      <td>Ouvre sa caisse le matin, réceptionne les transferts de stock ou demande le réapprovisionnement, vend au comptoir (espèces, Mobile Money, virement ou crédit autorisé), encaisse les créances, clôture sa caisse à l’aveugle le soir et remet les fonds.</td>
    </tr>
    <tr>
      <td><strong>Finance &amp; comptabilité</strong></td>
      <td>Comptable / Caissière centrale / DAF</td>
      <td>Global</td>
      <td>Valide les sessions de caisse clôturées et écarts de remise, réceptionne les remises de fonds en trésorerie, paie les dépenses à régler, saisit/contrôle/paie les factures fournisseurs, suit créances, dettes, coûts et marges.</td>
    </tr>
  </tbody>
</table>

<div class="box box-gold keep">
  <div class="box-title">Précision organisationnelle pour les rôles transverses (Assistante administrative &amp; Chef de projet)</div>
  Selon le cahier des charges réel du GIC AGROPELC :
  <ul style="margin-bottom:0;">
    <li><strong>L’Assistante administrative</strong> porte généralement le profil <strong>Administrateur</strong> (ou <em>Administrateur + Finance</em> selon délégation de caisse/factures) pour gérer comptes, sites, catalogues, pièces papier et suivi administratif.</li>
    <li><strong>Le Chef de projet</strong> porte selon son périmètre le profil <strong>Supervision</strong> (pilotage &amp; contrôle transversal), complété au besoin par <strong>Administrateur</strong> ou <strong>Direction</strong> lors des phases de paramétrage et de recette.</li>
  </ul>
</div>

<!-- ==================== PAGE 4 : ORDRE LOGIQUE AVANT LE DEMARRAGE ==================== -->
<div class="page-break"></div>
<h2 class="sec"><span class="sec-num">5</span> Séquence indispensable AVANT de démarrer le travail</h2>
<p>Beaucoup de « blocages » apparents viennent uniquement du fait qu’une équipe tente une opération terrain avant que l’étape amont n’ait été posée. <strong>Respecter strictement ces 5 phases à la mise en service (ou à l’ouverture d’un nouveau site) supprime 90 % des refus :</strong></p>

<table>
  <thead>
    <tr>
      <th style="width:8%">Ordre</th>
      <th style="width:24%">Ce qu’il faut préparer</th>
      <th style="width:17%">Qui le fait</th>
      <th style="width:20%">Écran dans l’app</th>
      <th style="width:31%">Ce qui bloque si cette étape manque</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>Étape 1</strong></td>
      <td><strong>Créer la structure physique</strong><br/>Sites (fermes, magasins, PDV), bâtiments, cases, magasins ferme, incubateurs, éclosoirs, rattachement PDV → magasin source, zones &amp; équipes.</td>
      <td>Administrateur ou Direction</td>
      <td><em>Organisation</em></td>
      <td>Listes de fermes, bâtiments, points de vente ou destinations vides partout ; impossible de créer un lot, un stock ou une demande de réappro.</td>
    </tr>
    <tr>
      <td><strong>Étape 2</strong></td>
      <td><strong>Créer les comptes &amp; affecter les sites</strong><br/>Comptes utilisateurs, mot de passe provisoire, rôle(s) et site exact de travail.</td>
      <td>Administrateur</td>
      <td><em>Comptes et rôles</em></td>
      <td>Un vendeur ou chef de ferme ne voit aucun stock ni lot de son site ; un commercial n’a pas d’équipe ni de zone de prise de service.</td>
    </tr>
    <tr>
      <td><strong>Étape 3</strong></td>
      <td><strong>Renseigner catalogue, prix &amp; fournisseurs</strong><br/>Produits (cases vendable / achetable / consommable / suivi par lot), unités, calibres œufs, tarifs activés, fournisseurs actifs.</td>
      <td>Administrateur + Achats + Direction (tarifs)</td>
      <td><em>Catalogue</em><br/><em>Règles tarifaires</em><br/><em>Fournisseurs</em></td>
      <td>Produit introuvable en vente, en achat ou à la création de lot ; prix bloqué ou vide tant qu’une règle tarifaire est restée à l’état brouillon.</td>
    </tr>
    <tr>
      <td><strong>Étape 4</strong></td>
      <td><strong>Initialiser stocks, trésorerie &amp; lots existants</strong><br/>Import stock d’ouverture &amp; comptes de trésorerie (CSV), <em>Reprise d’un lot</em> (élevage en cours), seuils d’alerte &amp; quotas.</td>
      <td>Admin + Direction (validation reprise) + Magasinier</td>
      <td><em>Chargement de données</em><br/><em>Nouveau lot → Reprise</em><br/><em>Seuils / Quotas</em></td>
      <td>Impossible de vendre (stock nul) ou de saisir aliment/mortalité ; un lot repris n’apparaît pas tant que la Direction ne l’a pas validé.</td>
    </tr>
    <tr>
      <td><strong>Étape 5</strong></td>
      <td><strong>Routines quotidiennes d’ouverture</strong><br/>Ouvrir la caisse PDV le matin (si exigée sur le site) ; prendre service sur le terrain ; vérifier l’état actif du lot à la ferme.</td>
      <td>Vendeuse PDV<br/>Commercial terrain<br/>Chef de ferme</td>
      <td><em>Caisse PDV</em><br/><em>Prendre service</em><br/><em>Lots de production</em></td>
      <td>Vente bloquée si caisse fermée (paramètre site actif) ; visite signalée « hors session » ; impossible de saisir sur un lot resté planifié (vide).</td>
    </tr>
  </tbody>
</table>

<h3 class="sub">Rappel : la règle d’or du démarrage d’un lot à la ferme (point d’attention critique)</h3>
<div class="box box-warn keep">
  <div class="box-title">Pourquoi mon nouveau lot n’accepte-t-il ni mortalité ni aliment ?</div>
  <ol style="margin-bottom:0;">
    <li>À sa création (<em>Nouveau lot</em>), un lot est au statut <strong>« Planifié »</strong> : il est vide (0 tête) et n’apparaît donc pas encore dans les lots actifs.</li>
    <li>Avant d’y entrer des poussins ou porcelets, ces animaux doivent exister en stock sur la ferme (via <strong>Réception d’achat</strong> ou <strong>Réception sans bon de commande</strong> avec prix unitaire, ou via une <strong>Éclosion</strong> interne).</li>
    <li>C’est seulement l’opération <strong>« Entrée dans un lot »</strong> qui transfère les têtes dans le bâtiment, rend le lot <strong>« Actif »</strong> et débloque aussitôt la <em>Saisie du jour</em> (mortalité, aliment, pesée, observation).</li>
    <li><em>Cas d’un élevage déjà en cours avant mise en service :</em> ne créez pas un lot vide ; utilisez directement l’onglet <strong>« Reprise d’un lot »</strong> (date de mise en place, effectif actuel et coût déjà engagé) puis faites valider par la Direction dans <em>Validations</em>.</li>
  </ol>
</div>

<div class="box keep">
  <div class="box-title">Checklist rapide de démarrage quotidien par pôle (avant les opérations)</div>
  <div class="grid-3" style="margin-bottom:0;">
    <div><strong>À la ferme :</strong><br/>1. Déverrouiller par PIN.<br/>2. Vérifier stock aliment au magasin ferme.<br/>3. Ouvrir le lot actif → Saisie du jour.<br/>4. Pondeuses : relever la collecte d’œufs.</div>
    <div><strong>Au magasin :</strong><br/>1. Contrôler les transferts/BC attendus.<br/>2. Traiter les demandes de réappro des PDV.<br/>3. Surveiller les produits passés sous le seuil.<br/>4. Vérifier les quotas vendeurs.</div>
    <div><strong>Au point de vente :</strong><br/>1. Ouvrir la caisse avec le fonds compté.<br/>2. Accepter les livraisons/transferts arrivés.<br/>3. Demander un réappro si stock bas.<br/>4. Encaisser, vendre et compter le soir.</div>
  </div>
</div>

<!-- ==================== PAGE 5 : FICHES PRATIQUES FERME, STOCK & ACHATS ==================== -->
<div class="page-break"></div>
<h2 class="sec"><span class="sec-num">6</span> Fiches pratiques par profil — Pôles Opérationnels &amp; Chaîne d’Approvisionnement</h2>

<div class="grid-2">
  <div class="card keep">
    <div class="card-head">Resp. de production &amp; Chef de ferme <span class="badge">Élevage &amp; Couvoir</span></div>
    <p><strong>Ce qu’ils gèrent :</strong></p>
    <ul>
      <li><strong>Mise en place</strong> (<em>Resp. production</em>) : crée le lot, choisit ferme, bâtiment et espèce ; ou valide/clôture un lot arrivé en fin de bande.</li>
      <li><strong>Entrée animaux</strong> (<em>Chef de ferme / Resp. production</em>) : passe les animaux réceptionnés (ou éclos) dans le lot → lot devient <em>Actif</em>.</li>
      <li><strong>Saisie quotidienne</strong> (hors ligne OK) :
        <ul>
          <li><em>Mortalité :</em> nombre, bâtiment, cause et photo éventuelle (part en <em>Validations</em> selon politique de contrôle).</li>
          <li><em>Aliment / Intrant :</em> produit, kg/qté et nature du coût → déduit le stock ferme et impute le coût au lot.</li>
          <li><em>Pesée &amp; Observation :</em> poids moyen échantillonné (GMQ) et constats sanitaires.</li>
        </ul>
      </li>
      <li><strong>Pondeuses &amp; Reproducteurs :</strong> <em>Collecte d’œufs</em> (bilan strict = cassés + non conformes + à couver + calibres commercialisables → entrée stock immédiate).</li>
      <li><strong>Incubation :</strong> mise en incubateur des œufs à couver → mirage → transfert éclosoir → éclosion (entrée poussins en stock).</li>
      <li><strong>Sortie :</strong> déclarer <em>« Prêt à la vente »</em> puis expédier les animaux vers magasin ou point de vente.</li>
      <li><strong>Corrections autorisées :</strong> annuler une collecte récente (si non vendue/incubée) ; depuis <em>Fiche du lot</em> (en ligne) annuler une entrée ou une pesée avec motif.</li>
    </ul>
  </div>

  <div class="card keep">
    <div class="card-head">Magasinier <span class="badge">Stocks, Quotas &amp; Inventaires</span></div>
    <p><strong>Ce qu’il gère :</strong></p>
    <ul>
      <li><strong>Entrées achats :</strong> réceptionne les bons de commande envoyés sur son site (quantités livrée, rejetée, acceptée + photo BL) ou saisit une <em>Réception sans BC</em> (animaux/aliment comptant, prix unitaire obligatoire).</li>
      <li><strong>Approvisionnement interne :</strong>
        <ul>
          <li><em>Répondre aux demandes PDV :</em> expédier la marchandise ou refuser avec motif.</li>
          <li><em>Transfert entre sites :</em> passe « En transit » jusqu’à validation du destinataire ; mouvement interne possible dans le même site.</li>
          <li><em>Réception sans document :</em> si un camion arrive sans transfert saisi, réceptionner quand même puis rapprocher sous 48 h.</li>
        </ul>
      </li>
      <li><strong>Quotas vendeurs :</strong> alloue une quantité précise d’un emplacement partagé à un vendeur PDV ou commercial terrain pour qu’il vende hors ligne sans conflit ; peut révoquer le non-vendu.</li>
      <li><strong>Contrôles stock :</strong> déclare pertes/casses/péremptions (partent en validation), saisit les consommations hors lot, règle les seuils d’alerte et réalise les <em>Inventaires</em> (comptage hors ligne → écarts soumis en ligne à validation du supérieur).</li>
    </ul>
  </div>
</div>

<div class="grid-2">
  <div class="card keep">
    <div class="card-head">Responsable des achats <span class="badge">Fournisseurs &amp; Commandes</span></div>
    <ul>
      <li><strong>Fournisseurs :</strong> crée, met à jour ou désactive les fiches fournisseurs (jamais de suppression).</li>
      <li><strong>Instruction des besoins :</strong> reçoit les <em>Demandes d’achat</em> des fermes et magasins dans <em>Validations</em> → approuve ou refuse avec motif.</li>
      <li><strong>Bons de commande (BC) :</strong> crée le BC à partir d’une demande ou en direct, choisit site de livraison et prix. Si le montant dépasse le seuil paramétré, soumet à validation de la <strong>Direction</strong> avant de marquer « Envoyé ».</li>
      <li><strong>Suivi &amp; Rapprochement :</strong> suit reliquats non livrés, clôt si besoin, contrôle les <em>Réceptions sans BC</em> faites en urgence sur site et vérifie les écarts dans <em>Rapprochement commande / réception / facture</em> avant mise en paiement Finance.</li>
    </ul>
  </div>

  <div class="card keep">
    <div class="card-head">Direction &amp; Supervision <span class="badge">Arbitrages &amp; Audit</span></div>
    <ul>
      <li><strong>Tour de contrôle :</strong> synthèse en moins de 30 secondes (production, effectifs, mortalité, stocks critiques, ventes, trésorerie, alertes ouvertes) + <em>Explorateur</em> avec descente au document source.</li>
      <li><strong>Décisions &amp; Engagements :</strong> valide les BC et paiements fournisseurs au-dessus du seuil, active/termine les règles tarifaires, valide les reprises de lots en cours et publie les <em>Notes de direction</em> avec suivi de lecture.</li>
      <li><strong>Contrôle interne (Supervision &amp; Direction) :</strong> tranche les écarts sensibles dans <em>Validations</em>, résout les <em>Conflits de synchronisation</em> (doublon, stock insuffisant hors ligne, lot clos) et inspecte le <em>Journal d’audit</em> et les <em>Présences équipe</em>.</li>
    </ul>
  </div>
</div>

<!-- ==================== PAGE 6 : FICHES PRATIQUES COMMERCIAL, PDV & FINANCE ==================== -->
<div class="page-break"></div>
<h2 class="sec"><span class="sec-num">7</span> Fiches pratiques par profil — Ventes, Terrain &amp; Finance</h2>

<div class="grid-2">
  <div class="card keep">
    <div class="card-head">Vendeuse / Gérant(e) en Point de Vente <span class="badge">Comptoir &amp; Caisse</span></div>
    <ul>
      <li><strong>Ouverture de journée :</strong> vérifie l’écran <em>Accueil PDV</em>, compte le fonds initial et ouvre sa <em>Caisse du point de vente</em> (obligatoire pour vendre si le site l’exige).</li>
      <li><strong>Réception du stock :</strong> accepte les livraisons/transferts arrivant du magasin ou de la ferme ; quand un produit baisse sous le seuil, envoie une <em>Demande de réapprovisionnement</em>.</li>
      <li><strong>Vente rapide (même hors ligne) :</strong> sélectionne client (ou « client de passage »), articles au tarif catalogue (remise possible dans la limite de son plafond, sinon validation chef), mode d’encaissement (espèces, Mobile Money, banque ou crédit si client autorisé) → reçu généré instantanément.</li>
      <li><strong>Annulation d’erreur :</strong> immédiate dans la fenêtre autorisée (15 min par défaut), ou soumise à validation au-delà, toujours avec motif.</li>
      <li><strong>Commandes &amp; Recouvrement :</strong> prend des commandes clients avec acompte, encaisse les créances (imputées automatiquement sur la dette la plus ancienne), puis livre une fois soldée (ou crédit autorisé).</li>
      <li><strong>Fin de journée :</strong> clôture sa caisse <strong>à l’aveugle</strong> en saisissant les espèces comptées (tout écart calculé part en validation Finance) et enregistre la <em>Remise de fonds</em> vers la Finance.</li>
    </ul>
  </div>

  <div class="card keep">
    <div class="card-head">Commerciaux &amp; Responsable commercial <span class="badge">Terrain &amp; Objectifs</span></div>
    <ul>
      <li><strong>Commercial terrain :</strong> commence la tournée par <em>Prendre service</em> (contrôle GPS et zone ; dérogation motivée possible après refus répétés), crée des prospects (détection doublon tél.), saisit ses visites &amp; échanges, vend sur son stock mobile ou quota et rédige son <em>Bilan hebdomadaire</em> (avec chiffres réels calculés par le serveur).</li>
      <li><strong>Commercial sédentaire :</strong> traite portefeuille, prises de commande, ventes bureau et relances téléphoniques sans prise de service GPS.</li>
      <li><strong>Responsable commercial :</strong>
        <ul>
          <li>Fixe et suit les <em>Objectifs</em> (par commercial, équipe ou site).</li>
          <li>Contrôle <em>Présences et activité de l’équipe</em>, valide les demandes de dérogation de prise de service et marque les bilans hebdo comme « vus ».</li>
          <li>Réaffecte les clients entre commerciaux (ex. départ, absence), arbitre les remises hors plafond et autorise les crédits/plafonds clients.</li>
          <li>Supervise l’écran <em>Distribution par point de vente</em> (envoyé, vendu, perdu, restant, encaissé).</li>
        </ul>
      </li>
    </ul>
  </div>
</div>

<div class="card keep">
  <div class="card-head">Finance &amp; Comptabilité <span class="badge">Trésorerie, Dépenses, Dettes &amp; Marges</span></div>
  <div class="grid-2" style="margin-bottom:0;">
    <div>
      <ul>
        <li><strong>Trésorerie &amp; Contrôle caisses PDV :</strong> examine les flux des caisses clôturées par les vendeurs, valide chaque session (avec motif), réceptionne les <em>Remises de fonds</em> en transit et impute/clôt les éventuels écarts de caisse ou de remise.</li>
        <li><strong>Créances clients :</strong> suit l’échéancier par client et tranche de retard (total, échu, à échoir), relance ou oriente vers l’encaissement.</li>
        <li><strong>Dépenses :</strong> paie les dépenses saisies « à payer par la Finance » (après justificatif photo et validation si politique activée) et suit l’ensemble des dépenses de l’entreprise.</li>
      </ul>
    </div>
    <div>
      <ul>
        <li><strong>Factures fournisseurs :</strong> enregistre la facture reçue avec photo et vérifie automatiquement les écarts avec le bon de commande et la réception ; conteste, approuve (toujours par un autre que le saisisseur) ou annule.</li>
        <li><strong>Paiements fournisseurs &amp; Avances :</strong> enregistre les paiements et affecte les avances aux factures ; au-delà du seuil paramétré, attend la décision Direction.</li>
        <li><strong>Coûts, marges &amp; Audit :</strong> analyse chiffre d’affaires, marge brute, valeur des pertes et fiche financière des lots (en ligne) ; accès au journal d’audit sur les objets financiers.</li>
      </ul>
    </div>
  </div>
</div>

<div class="box box-gold keep" style="margin-top:5pt;">
  <div class="box-title">Règle métier clé sur les commandes, le stock et la facturation</div>
  <ul style="margin-bottom:0;">
    <li><strong>Commande client vs Vente :</strong> une <em>Nouvelle commande</em> fige le prix au catalogue et réserve le disponible ; le reliquat reste « en attente de stock ». La commande ne se livre qu’une fois payée (ou pour un client autorisé au crédit).</li>
    <li><strong>Séparation d’approbation :</strong> les mortalités ferme, pertes stock, écarts d’inventaire, écarts de caisse/remise, remises hors plafond, annulations tardives, dépenses au-dessus du seuil et factures fournisseurs respectent le circuit <em>Saisisseur → Approbateur différent</em>.</li>
  </ul>
</div>

<!-- ==================== PAGE 7 : GRANDS WORKFLOWS BOUT EN BOUT ==================== -->
<div class="page-break"></div>
<h2 class="sec"><span class="sec-num">8</span> Les 4 grands workflows métier de bout en bout</h2>
<p>Chaque workflow relie plusieurs rôles dans l’entreprise sans rupture de responsabilité ni double saisie :</p>

<div class="flow keep">
  <div class="flow-title"><span>Circuit A — Cycle complet d’un lot d’élevage (de l’achat à la sortie vers la vente)</span><span class="badge">Ferme ↔ Achats ↔ Direction</span></div>
  <div class="steps">
    <div class="step"><em>Achats / Magasinier</em><strong>1. Approvisionnement</strong>Demande → BC (Direction si seuil) → Réception BC ou <em>Sans BC</em> (animaux/aliment, prix obligatoire).</div>
    <div class="arrow">→</div>
    <div class="step"><em>Resp. prod. / Ferme</em><strong>2. Ouverture du lot</strong>Créer lot planifié → <em>Entrée dans un lot</em> depuis stock ferme/éclosion → lot devient <strong>Actif</strong>.</div>
    <div class="arrow">→</div>
    <div class="step"><em>Chef de ferme</em><strong>3. Suivi quotidien</strong>Mortalité (validée si seuil), aliment (coût imputé), pesées, collecte d’œufs &amp; incubation.</div>
    <div class="arrow">→</div>
    <div class="step"><em>Ferme → Resp. prod.</em><strong>4. Sortie &amp; Clôture</strong>Déclarer <em>Prêt à la vente</em> → transfert vers magasin/PDV → vérifier stock/mortalités → clôturer fiche.</div>
  </div>
</div>

<div class="flow keep">
  <div class="flow-title"><span>Circuit B — Distribution stock, vente au comptoir/terrain &amp; commandes clients</span><span class="badge">Magasin ↔ PDV ↔ Commercial</span></div>
  <div class="steps">
    <div class="step"><em>Vendeuse PDV</em><strong>1. Demande / Caisse</strong>Ouvre caisse matin + émet <em>Demande de réappro</em> si stock sous seuil.</div>
    <div class="arrow">→</div>
    <div class="step"><em>Magasinier</em><strong>2. Envoi / Quota</strong>Expédie le transfert (« en transit ») ou attribue un <em>Quota</em> sur stock partagé.</div>
    <div class="arrow">→</div>
    <div class="step"><em>Vendeuse / Commercial</em><strong>3. Réception &amp; Vente</strong>Confirme réception (signale écart si besoin), puis vend comptant, à crédit ou sur commande.</div>
    <div class="arrow">→</div>
    <div class="step"><em>Vendeuse / Resp. Ccial</em><strong>4. Livraison &amp; Encaiss.</strong>Encaisse reste dû → livre commande → suit créances &amp; libère quotas invendus.</div>
  </div>
</div>

<div class="flow keep">
  <div class="flow-title"><span>Circuit C — Chaîne financière : caisse terrain, remises, dépenses &amp; factures fournisseurs</span><span class="badge">PDV ↔ Finance ↔ Direction</span></div>
  <div class="steps">
    <div class="step"><em>Vendeuse PDV / Agent</em><strong>1. Clôture &amp; Remise</strong>Clôture caisse à l’aveugle le soir → envoie <em>Remise de fonds</em> vers caisse centrale/banque ; saisit dépenses + photo.</div>
    <div class="arrow">→</div>
    <div class="step"><em>Finance</em><strong>2. Trésorerie &amp; Validation</strong>Contrôle flux caisse, valide session, réceptionne la remise en transit et impute tout écart avec motif.</div>
    <div class="arrow">→</div>
    <div class="step"><em>Achats &amp; Finance</em><strong>3. Contrôle 3 voies</strong>Rapprochement automatique <em>BC ↔ Réception ↔ Facture</em> ; facture validée par tiers différent.</div>
    <div class="arrow">→</div>
    <div class="step"><em>Finance → Direction</em><strong>4. Paiement &amp; Marges</strong>Paiement fournisseur (validé par Direction si &gt; seuil) → marge réelle du lot &amp; trésorerie à jour.</div>
  </div>
</div>

<div class="flow keep">
  <div class="flow-title"><span>Circuit D — Prospection terrain, visites clients, objectifs et supervision équipe</span><span class="badge">Terrain ↔ Resp. Commercial</span></div>
  <div class="steps">
    <div class="step"><em>Resp. commercial</em><strong>1. Planification</strong>Fixe objectifs équipe/site, affecte clients et vérifie zones de prospection.</div>
    <div class="arrow">→</div>
    <div class="step"><em>Commercial terrain</em><strong>2. Prise de service</strong>Pointage d’arrivée GPS en zone (dérogation motivée si GPS refusé) avant tournée.</div>
    <div class="arrow">→</div>
    <div class="step"><em>Commercial</em><strong>3. Visites &amp; Ventes</strong>Crée prospects, enregistre visites/échanges hors ligne, vend sur quota et encaisse.</div>
    <div class="arrow">→</div>
    <div class="step"><em>Vendredi / Fin sem.</em><strong>4. Bilan &amp; Revue</strong>Rédige bilan hebdo (chiffres serveur) → Resp. commercial contrôle présences et vise le bilan.</div>
  </div>
</div>

<div class="box keep" style="margin-top:4pt;">
  <div class="box-title">Précision importante sur l’annulation et les erreurs de saisie (principe comptable uniforme)</div>
  Toute correction suit un chemin officiel selon la fenêtre temporelle et le statut :
  <ul style="margin-bottom:0;">
    <li><strong>Vente récente :</strong> annulation immédiate par le vendeur dans le délai configuré (15 min par défaut), ou demande envoyée en <em>Validations</em> passé ce délai.</li>
    <li><strong>Collecte d’œufs / Présence / Entrée ou Pesée de lot :</strong> annulables depuis l’écran dédié tant que les œufs n’ont pas déjà été vendus/incubés ou le lot clôturé ; les quantités retournent proprement à leur origine.</li>
    <li><strong>Transfert ou Remise de fonds :</strong> annulables uniquement tant que le destinataire n’a pas encore enregistré la réception (sinon effectuer un mouvement retour ou un constat d’écart).</li>
  </ul>
</div>

<!-- ==================== PAGE 8 : MODE DEGRADE PAPIER ==================== -->
<div class="page-break"></div>
<h2 class="sec"><span class="sec-num">9</span> Mode dégradé papier : carnets à souche &amp; report dans l’application</h2>
<p>Sur le terrain (ferme isolée, coupure d’électricité, téléphone déchargé ou en panne), l’activité ne doit jamais s’arrêter. <strong>Le GIC AGROPELC utilise des carnets papier pré-imprimés et numérotés</strong> qui reflètent exactement les mêmes écrans que l’application, puis se reportent dès que l’appareil est disponible via l’écran <strong>« Reporter une pièce papier »</strong>.</p>

<table>
  <thead>
    <tr>
      <th style="width:10%">Code</th>
      <th style="width:27%">Pièce papier (carnet)</th>
      <th style="width:25%">Qui l’utilise sur le terrain</th>
      <th style="width:38%">Effet au report dans « Reporter une pièce papier »</th>
    </tr>
  </thead>
  <tbody>
    <tr><td><strong>BV / CC / BL</strong></td><td>Bon de vente / Commande / Livraison</td><td>Vendeur PDV, Commercial</td><td>Enregistre vente, commande ou livraison horodatée à la date réelle ; numéro souche conservé en référence locale.</td></tr>
    <tr><td><strong>RE</strong></td><td>Reçu d’encaissement</td><td>Vendeur PDV, Commercial, Finance</td><td>Affecte le paiement client sur les échéances les plus anciennes ; numéro de reçu contrôlé en doublon.</td></tr>
    <tr><td><strong>BD / RF</strong></td><td>Bon de dépense / Remise de fonds</td><td>Chef ferme, Vendeur PDV, Finance</td><td>Enregistre la dépense ou remise envoyée (avec justificatif photo pris au report).</td></tr>
    <tr><td><strong>BR / BT / FP</strong></td><td>Réception / Transfert / Fiche de perte</td><td>Magasinier, Chef ferme</td><td>Entre la livraison, enregistre le transfert expédié ou déclare la perte/casse avec référence du bon papier.</td></tr>
    <tr><td><strong>DA / BC</strong></td><td>Demande d’achat / Bon de commande</td><td>Chef ferme, Magasinier, Achats</td><td>Reconstitue la demande soumise ou le BC (créé + soumis) avec numéro du carnet.</td></tr>
    <tr><td><strong>FI / FL</strong></td><td>Fiche inventaire / Suivi de lot</td><td>Magasinier, Chef ferme</td><td>Reporte le comptage physique (FI) ou une grille journalière multi-jours du lot (FL : mortalité, aliment, pesée, observation).</td></tr>
    <tr><td><strong>VC / PT</strong></td><td>Fiche visite client / Présence semaine</td><td>Commercial / Chef de site</td><td>Reporte la visite (VC) dans le journal CRM ; la fiche de présence hebdo (PT) dispose de son écran dédié imprimable.</td></tr>
  </tbody>
</table>

<div class="grid-2 keep">
  <div class="box">
    <div class="box-title">Procédure stricte de report d’une pièce papier (5 étapes)</div>
    <ol style="margin-bottom:0;">
      <li><strong>Établir la souche complète sur place :</strong> date et heure réelles, client/fournisseur ou lot exact, lignes, montants et signature/remise du double au tiers.</li>
      <li><strong>Photographier la souche :</strong> lors du report dans l’application, prendre en photo la pièce papier signée (jointe automatiquement à l’opération).</li>
      <li><strong>Renseigner le numéro de carnet :</strong> saisir le numéro exact pré-imprimé ; le registre local prévient immédiatement si ce numéro a déjà été reporté.</li>
      <li><strong>Date antérieure (antidatage) :</strong> saisir l’heure exacte de l’opération terrain ; au-delà du délai standard, un motif de retard est demandé (jamais bloqué si justifié).</li>
      <li><strong>Vérification serveur non bloquante :</strong> l’application marque la pièce « saisie hors système / fait accompli » ; si le stock théorique avait déjà bougé entre-temps, une alerte non bloquante est créée pour régularisation sans perdre la pièce.</li>
    </ol>
  </div>
  <div class="box box-gold">
    <div class="box-title">Pièces complémentaires gérées hors carnet de report</div>
    <ul>
      <li><strong>Impressions officielles directes :</strong> les reçus, bons et factures (dont <em>FA Facture</em>, <em>FJC Feuille de journée de caisse</em>, <em>JE Journal entrées/sorties</em>, <em>EL État de lot</em>, <em>BH Bilan hebdo</em>) s’impriment directement depuis l’application aux formats calibrés A4/A5/A6.</li>
      <li><strong>Règle sur les carnets physiques :</strong> tout carnet entamé est suivi par numéros continus ; une souche raturée doit être barrée « ANNULÉ » et conservée dans le carnet, jamais arrachée.</li>
      <li><strong>Délai de report recommandé :</strong> au plus tard le soir même ou dès le retour sur site / zone couverte, avant la clôture de caisse ou de semaine.</li>
    </ul>
  </div>
</div>

<!-- ==================== PAGE 9 : ALERTES, AIDE CONTEXTUELLE & LEVEE DES BLOCAGES ==================== -->
<div class="page-break"></div>
<h2 class="sec"><span class="sec-num">10</span> Alertes actionnables, aide « ? » sur chaque page &amp; levée des blocages</h2>

<div class="grid-2 keep">
  <div class="box">
    <div class="box-title">Documentation contextuelle « ? » sur 100 % des écrans</div>
    <p style="margin-bottom:3pt;"><strong>Chaque écran sans exception</strong> (y compris connexion, mot de passe, code PIN et les 67 écrans métiers) comporte le bouton <strong>« ? »</strong> en haut de page. Il affiche immédiatement :</p>
    <ul style="margin-bottom:0;">
      <li>À quoi sert précisément la page et ce qu’il faut avoir fait avant.</li>
      <li>Les actions disponibles pour <strong>votre profil</strong> (et celles réservées à un autre collègue).</li>
      <li>Une rubrique <strong>« En cas de blocage ou de restriction »</strong> avec la solution concrète et le bouton d’accès direct vers l’écran réparateur.</li>
    </ul>
  </div>
  <div class="box box-gold">
    <div class="box-title">37 alertes métiers + Signaux d’accueil : zéro impasse</div>
    <p style="margin-bottom:3pt;">Toutes les alertes (stock, lots, mortalité, œufs, ventes, livraisons, caisse, créances, achats, factures, équipes, synchro) et tous les signaux d’accueil obéissent désormais à la règle suivante :</p>
    <ul style="margin-bottom:0;">
      <li><strong>Lien direct de réparation :</strong> chaque alerte porte un bouton qui ouvre directement l’interface permettant de traiter l’anomalie (ou indique l’interlocuteur habilité si votre rôle est en lecture seule).</li>
      <li><strong>Traitement en 2 temps :</strong> <em>Accuser réception</em> (possible hors ligne) confirme que l’équipe a vu l’alerte ; <em>Résoudre / Écarter avec motif</em> (en ligne) la clôt une fois l’anomalie réglée.</li>
    </ul>
  </div>
</div>

<h3 class="sub">Guide rapide de levée des blocages : si une action est impossible ou un bouton bloqué</h3>
<table>
  <thead>
    <tr>
      <th style="width:24%">Blocage / Message rencontré</th>
      <th style="width:36%">Pourquoi cela bloque (logique métier)</th>
      <th style="width:40%">Comment débloquer tout de suite (action ou interlocuteur)</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>Bouton « Enregistrer la vente » bloqué ou caisse manquante</td>
      <td>Le paramètre « caisse exigée » est actif sur ce point de vente, ou aucun emplacement avec stock n’est disponible.</td>
      <td>Ouvrir la <em>Caisse PDV</em> ; si stock à zéro, envoyer une <em>Demande de réapprovisionnement</em> ou demander un <em>Quota</em> au Magasinier.</td>
    </tr>
    <tr>
      <td>Vente à crédit refusée pour un client</td>
      <td>Le client n’est pas autorisé au crédit, dépasse son plafond ou a des créances en retard bloquant un nouvel encours.</td>
      <td>Encaisser au comptant, régulariser ses impayés via <em>Encaisser une créance</em>, ou solliciter le <em>Resp. commercial / Direction</em>.</td>
    </tr>
    <tr>
      <td>Livraison de commande impossible</td>
      <td>Règle métier stricte : une commande se livre uniquement une fois payée (sauf client autorisé au crédit).</td>
      <td>Utiliser le lien direct <em>Encaisser le reste dû</em> puis revenir livrer la commande.</td>
    </tr>
    <tr>
      <td>Saisie du jour impossible ou lot invisible</td>
      <td>Le lot créé est encore « Planifié » (aucun animal entré), ou est déjà « Clôturé », ou n’est pas affecté à votre ferme.</td>
      <td>Entrer d’abord les animaux réceptionnés via <em>Nouveau lot → Entrée</em> (ou faire valider une <em>Reprise de lot</em> par la Direction).</td>
    </tr>
    <tr>
      <td>Clôture d’un lot refusée</td>
      <td>Il reste des têtes dans le bâtiment, une mortalité est encore en attente de validation ou une commande/sortie n’est pas soldée.</td>
      <td>Sortir/régulariser les animaux restants, faire approuver les demandes dans <em>Validations</em>, puis clôturer.</td>
    </tr>
    <tr>
      <td>Impossible d’approuver une perte, un inventaire, une dépense ou facture</td>
      <td>Règle de séparation : vous êtes l’auteur de la demande (sauf Direction), ou votre rôle ne porte pas ce site/module.</td>
      <td>Demander au supérieur hiérarchique ou collègue habilité (<em>Resp. ferme / Magasinier / Finance / Direction</em>) d’ouvrir <em>Validations</em>.</td>
    </tr>
    <tr>
      <td>Prise de service terrain refusée</td>
      <td>Position GPS trop imprécise ou appareil détecté en dehors du périmètre géographique de la zone.</td>
      <td>Sortir à l’extérieur et activer la localisation ; après refus répétés, utiliser la <em>Demande de dérogation motivée</em> validée par le chef des ventes.</td>
    </tr>
    <tr>
      <td>Prix absent à la vente ou produit introuvable</td>
      <td>Le produit manque de drapeau d’usage (vendable/achetable/suivi lot) ou sa règle de prix est restée à l’état brouillon.</td>
      <td><em>Administrateur</em> coche les usages dans <em>Catalogue</em> et la <em>Direction</em> active la règle dans <em>Règles tarifaires</em>.</td>
    </tr>
  </tbody>
</table>

<div class="box keep" style="margin-top:4pt;">
  <div class="box-title">Cartographie des 37 alertes métiers couvertes (toutes reliées directement à l’écran de traitement)</div>
  <div class="grid-2" style="margin-bottom:0; font-size:7.6pt;">
    <div>
      <strong>• Stock &amp; Quotas :</strong> rupture imminente sous seuil, stock bloqué/négatif, transfert en attente prolongée, réception sans document à rapprocher sous 48 h, quota expirant ou épuisé.<br/>
      <strong>• Élevage &amp; Couvoir :</strong> mortalité anormale du jour ou cumulée, absence de saisie journalière, dérive de poids/aliment, retard mirage, transfert éclosoir ou éclosion, baisse de ponte.
    </div>
    <div>
      <strong>• Ventes, Caisse &amp; Achats :</strong> commande bloquée faute de stock/paiement, créance échue en retard, caisse non clôturée, écart de caisse ou remise en transit, demande/facture fournisseur en écart ou en retard.<br/>
      <strong>• Équipes &amp; Synchro :</strong> prise de service hors zone ou refusée, appareil muet en retard d’envoi, opération refusée ou conflit de synchronisation à arbitrer.
    </div>
  </div>
</div>

<!-- ==================== PAGE 10 : FICHE DE RECETTE OPERATIONNELLE ==================== -->
<div class="page-break"></div>
<h2 class="sec"><span class="sec-num">11</span> Procès-Verbal de Recette Opérationnelle (Validation Parties Prenantes)</h2>
<p>Cette fiche sert d’acceptation officielle lors de la recette applicative en présence de la Direction et des responsables opérationnels. Chaque ligne correspond à un circuit critique réellement exécutable dans l’application.</p>

<table>
  <thead>
    <tr>
      <th style="width:17%">Pôle testé</th>
      <th style="width:45%">Scénario de recette vérifié sur téléphone / poste</th>
      <th style="width:14%">Profil testeur</th>
      <th style="width:12%">Résultat</th>
      <th style="width:12%">Observations</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>1. Accès &amp; PIN (sans verrou préalable)</strong></td>
      <td>Connexion 1<sup>re</sup> fois (identifiant + mot de passe provisoire → changement MDP → PIN 6 chiffres) : accès immédiat sans attente d’approbation admin ; test blocage/déblocage depuis <em>Appareils</em>.</td>
      <td>Admin + Agent test</td>
      <td class="chk">☐ OK<br/>☐ Réserve</td>
      <td></td>
    </tr>
    <tr>
      <td><strong>2. Aide &amp; Zéro blocage muet</strong></td>
      <td>Ouverture du bouton <strong>« ? »</strong> sur connexion, accueil, vente, lot, caisse ; vérification du bandeau clair (raison + lien réparateur) quand un formulaire est bloqué (caisse fermée, stock nul…).</td>
      <td>Chef de projet + Assistant(e)</td>
      <td class="chk">☐ OK<br/>☐ Réserve</td>
      <td></td>
    </tr>
    <tr>
      <td><strong>3. Mise en route structure &amp; prix</strong></td>
      <td>Vérification des sites, bâtiments, magasins, PDV, catalogue produits (lots/œufs/aliments) et règles tarifaires actives + simulateur de prix cohérent.</td>
      <td>Admin + Direction</td>
      <td class="chk">☐ OK<br/>☐ Réserve</td>
      <td></td>
    </tr>
    <tr>
      <td><strong>4. Achats &amp; Magasin</strong></td>
      <td>Demande d’achat → BC (avec seuil Direction) → Réception sur site (ou Réception sans BC avec prix) → Transfert vers ferme/PDV + Réception transfert + Inventaire soumis à validation.</td>
      <td>Achats + Magasinier</td>
      <td class="chk">☐ OK<br/>☐ Réserve</td>
      <td></td>
    </tr>
    <tr>
      <td><strong>5. Ferme &amp; Élevage</strong></td>
      <td>Création / reprise de lot → entrée animaux → Saisie du jour hors ligne (mortalité, aliment, pesée) → Collecte d’œufs / Incubation → Sortie vente → Fiche du lot &amp; marges.</td>
      <td>Resp. prod. + Chef ferme</td>
      <td class="chk">☐ OK<br/>☐ Réserve</td>
      <td></td>
    </tr>
    <tr>
      <td><strong>6. PDV, Caisse &amp; Commercial</strong></td>
      <td>Ouverture caisse → Vente comptant &amp; commande avec acompte → Encaissement créance &amp; livraison → Prise de service GPS &amp; visite → Clôture caisse à l’aveugle &amp; remise de fonds.</td>
      <td>Vendeuse PDV + Resp. ccial</td>
      <td class="chk">☐ OK<br/>☐ Réserve</td>
      <td></td>
    </tr>
    <tr>
      <td><strong>7. Finance &amp; Contrôle</strong></td>
      <td>Validation session de caisse &amp; réception remise en Trésorerie ; saisie &amp; rapprochement Facture fournisseur ↔ BC ↔ Réception ; paiement ; vérification Coûts &amp; marges et Audit.</td>
      <td>Finance + Direction</td>
      <td class="chk">☐ OK<br/>☐ Réserve</td>
      <td></td>
    </tr>
    <tr>
      <td><strong>8. Mode papier, Synchro &amp; Alertes</strong></td>
      <td>Saisie hors ligne puis synchro au retour réseau ; report d’une souche papier (BV/BR/BD/FL) avec photo ; vérification des liens directs de réparation sur signaux Accueil et <em>Alertes</em>.</td>
      <td>Supervision + Chef projet</td>
      <td class="chk">☐ OK<br/>☐ Réserve</td>
      <td></td>
    </tr>
  </tbody>
</table>

<div class="box keep" style="margin-top:5pt;">
  <div class="box-title">Décision de recette et mise en production</div>
  <p style="margin-bottom:5pt;">
    <strong>Date :</strong> <span style="border-bottom:0.7pt solid #7d9187;display:inline-block;width:62pt;">&nbsp;</span> &nbsp;&nbsp;
    <strong>Lieu :</strong> <span style="border-bottom:0.7pt solid #7d9187;display:inline-block;width:110pt;">&nbsp;</span> &nbsp;&nbsp;
    <strong>Décision :</strong> &nbsp;
    <span style="white-space:nowrap;" class="chk">☐ <strong>Recette prononcée sans réserve (Go Production)</strong></span> &nbsp;&nbsp;
    <span style="white-space:nowrap;" class="chk">☐ <strong>Avec réserves à lever sous ____ jours</strong></span>
  </p>
  <p class="small" style="margin-bottom:4pt;"><strong>Réserves ou remarques éventuelles :</strong></p>
  <div style="border-bottom:0.7pt solid #9db0a6;height:14pt;margin-bottom:4pt;"></div>
  <div style="border-bottom:0.7pt solid #9db0a6;height:14pt;"></div>
</div>

<div class="sign-box keep">
  <div class="sign-card"><strong>Pour la Direction Générale</strong>Nom : <span style="border-bottom:0.6pt solid #7d9187;display:inline-block;width:95pt;">&nbsp;</span><br/><br/>Signature &amp; Cachet :</div>
  <div class="sign-card"><strong>Pour le Pilotage / Chef de projet</strong>Nom : <span style="border-bottom:0.6pt solid #7d9187;display:inline-block;width:95pt;">&nbsp;</span><br/><br/>Signature :</div>
  <div class="sign-card"><strong>Pour l’Administration / Les Services</strong>Noms : <span style="border-bottom:0.6pt solid #7d9187;display:inline-block;width:95pt;">&nbsp;</span><br/><br/>Signatures :</div>
</div>

</body>
</html>
`;

fs.writeFileSync(TMP_HTML, html, 'utf8');
const browser = await launchBrowser();
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(TMP_HTML).href, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({
    path: OUT_PDF,
    format: 'A4',
    printBackground: true,
    preferCSSPageSize: true,
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate:
      '<div style="width:100%;font-family:Segoe UI,Calibri,Arial,sans-serif;font-size:7.5pt;color:#5f6d66;padding:0 11mm;display:flex;justify-content:space-between;align-items:center;"><span>GIC AGROPELC — Manuel de Procédure &amp; Recette Opérationnelle</span><span style="color:#2b4b3d;font-weight:600;">Page <span class="pageNumber"></span> / <span class="totalPages"></span></span></div>',
  });
  await page.close();
} finally {
  await browser.close();
  if (fs.existsSync(TMP_HTML)) fs.unlinkSync(TMP_HTML);
}

console.log(`PDF généré : ${OUT_PDF}`);
