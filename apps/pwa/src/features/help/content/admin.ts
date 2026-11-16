/** Aide des pages d'administration et de supervision (AV-525) : appareils, comptes, organisation, paramètres, audit, validations, synchronisation. */
import { ROUTES } from '../../../app/screens.js';
import type { ScreenHelp } from '../help-types.js';
import { act, go } from './helpers.js';

export const ADMIN_HELP: readonly ScreenHelp[] = [
  {
    path: ROUTES.organization,
    title: 'Organisation',
    purpose:
      'La structure de l’entreprise : sites (fermes, magasins, points de vente), leurs emplacements (bâtiments, cases, magasins, incubateurs), zones et géorepères, équipes, points de vente. Tout ce que les autres écrans proposent (fermes, magasins, destinations) vient d’ici. En ligne.',
    before: [
      'À faire en premier, avant de créer des comptes de terrain : une ferme, ses bâtiments et un magasin d’aliment ; un magasin central ; les points de vente.',
    ],
    actions: [
      act('create', 'Créer un site', 'Nom, type (ferme, magasin, point de vente…), zone.', {
        online: true,
      }),
      act(
        'create',
        'Ajouter un emplacement',
        'Dans la fiche d’un site : bâtiment, case, magasin, incubateur, éclosoir…',
        { online: true },
      ),
      act(
        'update',
        'Modifier, déplacer, fermer',
        'Un site, une zone (déplacement), une équipe (fermeture) se corrigent ; rien ne se supprime.',
        { online: true },
      ),
      act(
        'create',
        'Définir un point de vente',
        'Rattache un site de vente à sa source d’approvisionnement.',
        { online: true },
      ),
    ],
    ifBlocked: [
      {
        symptom: 'La création d’un site ou d’un emplacement est impossible hors ligne.',
        fix: 'Revenez en zone couverte et lancez une synchronisation : la structure de l’entreprise se modifie en ligne.',
        to: ROUTES.sync,
      },
      {
        symptom: 'Le site ou l’emplacement n’apparaît pas chez les utilisateurs.',
        fix: 'Vérifiez que l’affectation du compte pointe bien sur le bon site et demandez à l’utilisateur de synchroniser son appareil.',
        to: ROUTES.users,
      },
    ],
    next: [
      go(
        'Comptes et rôles',
        ROUTES.users,
        'pour affecter un responsable de ferme ou un magasinier à ce site',
      ),
      go('Catalogue', ROUTES.catalog, 'produits que la ferme gère'),
    ],
  },
  {
    path: ROUTES.users,
    title: 'Comptes et rôles',
    purpose:
      'Créer les comptes, leur donner un ou plusieurs rôles sur un périmètre (global ou un site), suspendre, réactiver, désactiver, réinitialiser un mot de passe. En ligne.',
    before: [
      'Un rôle de terrain (responsable de ferme, magasinier, vendeur) s’affecte à un site : créez le site avant.',
    ],
    actions: [
      act(
        'create',
        'Créer un compte',
        'Nom, téléphone, e-mail, mot de passe provisoire (changé à la première connexion) et premier rôle.',
        { online: true },
      ),
      act(
        'update',
        'Ajouter ou retirer un rôle',
        'Sur « Global » ou un site. Un compte peut cumuler plusieurs rôles (administrateur et direction, par exemple).',
        { online: true },
      ),
      act('update', 'Réinitialiser un mot de passe', 'Pour une personne qui l’a oublié.', {
        online: true,
      }),
      act(
        'cancel',
        'Suspendre ou désactiver',
        'Un compte désactivé ne se connecte plus ; son historique reste.',
        { online: true },
      ),
    ],
    ifBlocked: [
      {
        symptom: 'Aucun site n’est proposé pour affecter un rôle de terrain.',
        fix: 'Créez d’abord la ferme, le magasin ou le point de vente dans Organisation, puis revenez affecter le compte.',
        to: ROUTES.organization,
      },
      {
        symptom: 'Une personne a oublié son mot de passe ou son code PIN.',
        fix: 'Réinitialisez le mot de passe ici et transmettez le nouveau mot de passe provisoire : à sa prochaine connexion, elle choisira son mot de passe et son PIN.',
      },
    ],
    next: [
      go(
        'Appareils',
        ROUTES.devices,
        'suivre les téléphones connectés, les rattacher à un site ou bloquer un accès si besoin',
      ),
    ],
  },
  {
    path: ROUTES.devices,
    title: 'Appareils',
    purpose:
      'Les téléphones et ordinateurs connectés avec un compte : suivre leur activité, les rattacher à un site ou les rendre partagés, et bloquer, déclarer perdu ou retirer un appareil en cas d’incident. Chaque collaborateur se connecte directement avec son identifiant, son mot de passe et son code PIN sans attendre d’approbation préalable (sauf si l’option de validation avant connexion est réactivée dans Paramètres). En ligne.',
    actions: [
      act(
        'update',
        'Rattacher à un site ou au mode partagé',
        'Définit où l’appareil travaille ou autorise plusieurs opérateurs du même site à s’y connecter.',
        { online: true },
      ),
      act(
        'cancel',
        'Bloquer, déclarer perdu ou retirer',
        'Exclut immédiatement l’appareil : il ne peut plus envoyer ni recevoir de données.',
        { online: true },
      ),
    ],
    ifBlocked: [
      {
        symptom:
          'Un collaborateur se connecte pour la première fois et demande si son appareil doit être approuvé.',
        fix: 'Aucune attente n’est nécessaire par défaut : avec son identifiant, son mot de passe et son code PIN, son appareil est opérationnel immédiatement. Utilisez cette page seulement pour contrôler, affecter à un site ou bloquer un appareil.',
      },
      {
        symptom: 'Un message signale qu’un appareil est en attente d’approbation.',
        fix: 'L’option « Approbation préalable des appareils » a été activée dans Paramètres : approuvez l’appareil ici avec son code court, ou désactivez cette contrainte dans Paramètres.',
        to: ROUTES.settings,
      },
      {
        symptom: 'Un appareil a été bloqué par erreur.',
        fix: 'L’utilisateur ne peut plus synchroniser : demandez à l’Administrateur de lever le blocage ou connectez le collaborateur sur un nouvel appareil.',
      },
    ],
  },
  {
    path: ROUTES.approvals,
    title: 'Validations',
    purpose:
      'La file des demandes que vous pouvez décider : mortalités, pertes, écarts d’inventaire ou de transfert, remises, annulations, dépenses, demandes d’achat… Chacun ne voit que ce qu’il peut décider. En ligne ; la plus ancienne d’abord.',
    actions: [
      act(
        'validate',
        'Approuver ou refuser',
        'Ouvrez la demande, lisez le motif et les pièces, puis décidez. Un refus appelle une raison.',
        { online: true },
      ),
    ],
    before: [
      'Vous ne pouvez pas valider votre propre demande, sauf la Direction (marquée « auto-validée »).',
    ],
    ifBlocked: [
      {
        symptom: 'Le bouton de décision est absent ou la demande n’apparaît pas.',
        fix: 'On ne peut pas approuver sa propre demande (hors Direction) et un rôle n’affiche que son domaine et son site. Demandez au supérieur compétent ou vérifiez l’affectation dans Comptes et rôles.',
        to: ROUTES.users,
      },
      {
        symptom: 'Les validations ne se chargent pas.',
        fix: 'La file des validations exige du réseau : attendez une connexion stable et rechargez l’écran.',
      },
    ],
  },
  {
    path: ROUTES.settings,
    title: 'Paramètres et politiques',
    purpose:
      'Trois onglets : les paramètres système (seuils, délais, interrupteurs, par domaine, globaux ou par site), les politiques de contrôle (photo, commentaire, validation, approbateur, portée) et l’archive des photos jointes (Administrateur seul : téléchargement par période puis vidage du serveur, plancher de 30 jours). Toute modification crée une nouvelle version et garde l’historique. En ligne.',
    actions: [
      act(
        'update',
        'Modifier un paramètre',
        'La valeur est contrôlée selon ses bornes ; l’historique de la clé reste consultable.',
        { online: true },
      ),
      act(
        'update',
        'Modifier une politique de contrôle',
        'Nouvelle version : photo, commentaire, validation exigés ou non, approbateur.',
        { online: true },
      ),
    ],
    ifBlocked: [
      {
        symptom: 'La valeur saisie est refusée ou l’onglet Archive n’est pas disponible.',
        fix: 'Respectez les bornes affichées sous le paramètre. L’archive et la purge des photos sont réservées à l’Administrateur, en ligne uniquement.',
      },
    ],
  },
  {
    path: ROUTES.rolePermissions,
    title: 'Droits des rôles',
    purpose:
      'Les droits de chaque rôle : choisissez un rôle, voyez ses droits groupés par module avec leur portée (soi-même, son équipe, son site, sa zone, toute l’entreprise), puis accordez un droit, changez sa portée ou retirez-le, toujours avec un motif. Chaque changement est inscrit à l’historique du rôle et au journal d’audit. On ne donne ou ne retire que ce qu’on détient soi-même ; les droits du rôle Administrateur et le droit de modifier les droits ne se changent pas ici. En ligne.',
    before: [
      'Un changement s’applique tout de suite côté serveur, mais l’affichage des écrans suit le rôle : un droit ajouté ne fait pas apparaître d’écran, un droit retiré ne cache pas l’écran (le serveur refuse alors l’opération).',
    ],
    actions: [
      act(
        'update',
        'Accorder, changer ou retirer un droit',
        'Bouton « Modifier » sur la ligne du droit : nouvelle portée ou retrait, puis le motif (obligatoire).',
        { online: true },
      ),
      act(
        'read',
        'Retrouver un droit',
        'Recherche sur le code ou la description ; « Droits accordés seulement » pour ne voir que ceux du rôle.',
      ),
      act(
        'read',
        'Consulter l’historique du rôle',
        'Les derniers changements : qui, quand, avant, après et pourquoi.',
      ),
    ],
  },
  {
    path: ROUTES.audit,
    title: 'Journal d’audit',
    purpose:
      'La trace de tout ce qui a été fait : qui, quand, quoi, avant et après. Recherche par période, type d’objet, acteur et action. Chaque recherche est elle-même inscrite au journal. La Finance ne voit que les objets financiers.',
    actions: [
      act(
        'read',
        'Rechercher dans le journal',
        'Filtrez, puis ouvrez une ligne pour le détail avant/après, le motif, l’appareil et la commande.',
        { online: true },
      ),
    ],
  },
  {
    path: ROUTES.syncMonitor,
    title: 'Supervision de la synchronisation',
    purpose:
      'La fraîcheur de chaque appareil (dernier envoi, dernier téléchargement, dernier contact) et les files d’opérations en attente qu’il a signalées. En ligne.',
    actions: [
      act(
        'read',
        'Repérer un appareil en retard',
        'Filtre « en retard » ; mène à la file des conflits.',
        { online: true },
      ),
    ],
    next: [go('Conflits', ROUTES.syncConflicts, 'traiter les opérations en conflit')],
  },
  {
    path: ROUTES.syncConflicts,
    title: 'Conflits de synchronisation',
    purpose:
      'Les opérations faites hors ligne que le serveur a appliquées avec un signalement ou mises de côté (stock insuffisant, lot clôturé, doublon…). Vous traitez ceux de votre domaine. En ligne.',
    actions: [
      act('validate', 'Clore un conflit', 'Avec un motif : résolu ou écarté.', { online: true }),
    ],
    ifBlocked: [
      {
        symptom: 'Une opération terrain est en conflit et bloque ou signale une anomalie.',
        fix: 'Vérifiez si l’état réel a déjà été saisi (doublon), s’il manque du stock à transférer ou si le lot est déjà clôturé, puis régularisez l’état avant de clore le conflit avec un motif.',
        to: ROUTES.stock,
      },
    ],
  },
];
