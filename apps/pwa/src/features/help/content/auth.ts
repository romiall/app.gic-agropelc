/**
 * Aide contextuelle des écrans d'authentification (`AuthLayout`) : affichée via le bouton « ? »
 * dès l'écran de connexion, de changement de mot de passe ou de code PIN (avant d'entrer dans le Shell).
 */
import type { ScreenHelp } from '../help-types.js';

export const AUTH_HELP = {
  login: {
    path: '/connexion',
    title: 'Connexion à l’application',
    roles: 'ALL',
    purpose:
      'Connectez votre téléphone, tablette ou ordinateur à votre compte GIC AGROPELC. Une fois identifié avec votre mot de passe puis votre code PIN, l’appareil accède immédiatement à vos écrans et synchronise hors ligne : aucune validation préalable d’un administrateur n’est exigée pour vous connecter.',
    before: [
      'Avoir reçu votre identifiant (téléphone ou e-mail) et votre mot de passe provisoire auprès de l’administrateur ou de votre responsable.',
      'La première connexion sur cet appareil demande une connexion internet (Wi-Fi ou données mobiles) pour télécharger vos données de travail.',
    ],
    actions: [
      {
        kind: 'go',
        label: 'Se connecter avec téléphone ou e-mail + mot de passe',
        what: 'Saisissez votre identifiant exact et votre mot de passe, puis appuyez sur « Se connecter ».',
        online: true,
      },
      {
        kind: 'read',
        label: 'Afficher le mot de passe en clair',
        what: 'Appuyez sur « Afficher » pour vérifier qu’il n’y a pas d’erreur de frappe ou de majuscule.',
      },
    ],
    ifBlocked: [
      {
        symptom: '« Identifiants invalides » ou mot de passe oublié',
        fix: 'Vérifiez le format du téléphone (+237...) ou de l’e-mail sans espace. En cas d’oubli, demandez à l’administrateur de réinitialiser votre mot de passe provisoire dans Utilisateurs.',
      },
      {
        symptom: '« Pas de réseau » à la première connexion',
        fix: 'Activez les données mobiles ou le Wi-Fi : seule la première connexion sur un nouvel appareil exige internet ; les connexions suivantes fonctionnent hors ligne par code PIN.',
      },
      {
        symptom: '« Appareil bloqué / déclaré perdu / retiré »',
        fix: 'Cet appareil a été exclu par l’administrateur pour des raisons de sécurité. Contactez votre responsable ou l’administrateur pour réactiver l’appareil ou vous connecter sur un autre téléphone.',
      },
      {
        symptom: '« Appareil réservé à un autre compte »',
        fix: 'Ce téléphone est dédié à un collègue. Utilisez votre propre appareil ou demandez à l’administrateur de passer cet appareil en mode « Partagé ».',
      },
    ],
  },
  passwordChange: {
    path: '/mot-de-passe',
    title: 'Choisir votre mot de passe personnel',
    roles: 'ALL',
    purpose:
      'Votre mot de passe initial est provisoire. Remplacez-le par un mot de passe personnel (au moins 8 caractères) afin que vous soyez seul à pouvoir accéder à votre compte.',
    before: [
      'Vous venez de vous connecter avec le mot de passe provisoire remis par l’administrateur.',
    ],
    actions: [
      {
        kind: 'update',
        label: 'Enregistrer votre mot de passe personnel',
        what: 'Renseignez le mot de passe provisoire, saisissez deux fois votre nouveau mot de passe (8 caractères minimum) puis validez.',
        online: true,
      },
    ],
    ifBlocked: [
      {
        symptom: 'Le bouton « Enregistrer » reste indisponible',
        fix: 'Vérifiez que les trois champs sont remplis, que le nouveau mot de passe compte au moins 8 caractères et que les deux saisies sont strictement identiques.',
      },
      {
        symptom: '« Connexion expirée »',
        fix: 'Revenez à l’écran de connexion pour vous identifier à nouveau avec votre mot de passe provisoire.',
      },
    ],
  },
  pinSetup: {
    path: '/pin-configuration',
    title: 'Créer votre code PIN hors ligne',
    roles: 'ALL',
    purpose:
      'Ce code PIN à 6 chiffres vous permet de déverrouiller rapidement l’application sur le terrain toute la journée, même sans réseau internet.',
    before: [
      'Avoir choisi votre mot de passe personnel.',
      'Choisissez un code facile à retenir pour vous mais pas évident (évitez 000000 ou 123456).',
    ],
    actions: [
      {
        kind: 'create',
        label: 'Enregistrer le code PIN de cet appareil',
        what: 'Tapez votre code PIN à 6 chiffres puis confirmez-le. Vous accédez ensuite immédiatement à l’application.',
      },
    ],
    ifBlocked: [
      {
        symptom: 'Le bouton de validation reste inactif',
        fix: 'Saisissez exactement 6 chiffres et vérifiez que la confirmation est identique.',
      },
    ],
  },
  pinUnlock: {
    path: '/pin-deverrouillage',
    title: 'Déverrouiller l’appareil par code PIN',
    roles: 'ALL',
    purpose:
      'Saisissez votre code PIN pour reprendre votre travail là où vous l’aviez laissé, même sans connexion internet.',
    actions: [
      {
        kind: 'go',
        label: 'Entrer avec votre code PIN',
        what: 'Saisissez vos 6 chiffres pour ouvrir votre espace de travail.',
      },
    ],
    ifBlocked: [
      {
        symptom: 'Code PIN oublié ou bloqué après plusieurs essais',
        fix: 'Reconnectez-vous avec votre identifiant et votre mot de passe en ligne (l’écran vous y ramène automatiquement en cas de verrouillage du PIN) ou demandez de l’aide à votre responsable.',
      },
    ],
  },
} as const satisfies Record<string, ScreenHelp>;
