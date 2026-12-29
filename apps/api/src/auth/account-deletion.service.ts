import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { createHmac } from 'node:crypto';
import { verify } from '@node-rs/argon2';
import type { Prisma } from '@prisma/client';
import type { AccountDeletionNoticeDto } from '@paps/shared';
import { PrismaService } from '../common/prisma.service';
import { ApiException } from '../common/api-error';

/** Délai de rétractation : au-delà, l'effacement devient irréversible. */
const JOURS_DE_GRACE = 30;
/** Durée pendant laquelle un droit payé reste réclamable après l'effacement. */
const ANNEES_DE_RECLAMATION = 3;

/** Ce qu'une suppression met de côté, tel qu'il sera rendu. */
interface DroitsMisDeCote {
  unlocks: { scope: string; specialistId: string | null; expiresAt: string | null; source: string }[];
  subscription: { plan: string; currentPeriodEnd: string | null } | null;
}

function ajouterJours(depuis: Date, jours: number): Date {
  const d = new Date(depuis);
  d.setDate(d.getDate() + jours);
  return d;
}

function ajouterAnnees(depuis: Date, annees: number): Date {
  const d = new Date(depuis);
  d.setFullYear(d.getFullYear() + annees);
  return d;
}

/**
 * Suppression de compte, rétractation, effacement et retour des droits payés.
 *
 * Trois exigences qui se contredisent, tenues ensemble ici :
 *
 * 1. L'effacement doit être réel (RGPD art. 17).
 * 2. Il doit rester rattrapable : un compte supprimé par erreur emporte les
 *    enfants, les rendez-vous et l'historique. D'où trente jours pendant
 *    lesquels le compte est fermé mais rien n'est encore détruit.
 * 3. L'argent déjà versé doit revenir si la personne recrée un compte. Cela
 *    suppose de la reconnaître après l'effacement — donc de garder une trace.
 *    On garde la plus petite possible : un HMAC de l'adresse, qui répond à
 *    « cette adresse a-t-elle un droit ? » et à rien d'autre.
 *
 * Ce que l'effacement ne détruit pas est assumé : les messages déjà reçus et
 * les avis publiés appartiennent aussi à ceux qui les ont lus. Ils restent,
 * détachés de toute identité, parce que le compte n'est pas supprimé mais
 * anonymisé — un fil de discussion amputé de la moitié de ses messages n'a plus
 * de sens pour l'autre partie.
 */
@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger(AccountDeletionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  // ── Empreinte d'adresse ────────────────────────────────────────────────────

  /**
   * HMAC-SHA-256 de l'adresse normalisée.
   *
   * Un SHA-256 nu se casse par dictionnaire : les adresses e-mail forment un
   * espace devinable. La clé côté serveur rend l'empreinte inattaquable sans
   * cette clé. Le préfixe de domaine empêche qu'une empreinte calculée ici
   * serve ailleurs si le même secret venait à être réutilisé.
   */
  private empreinte(email: string): Uint8Array<ArrayBuffer> {
    return new Uint8Array(
      createHmac('sha256', this.config.getOrThrow<string>('JWT_REFRESH_SECRET'))
        .update(`entitlement-claim:v1|${email.trim().toLowerCase()}`)
        .digest(),
    );
  }

  // ── Ce que la suppression fera, dit avant de la faire ──────────────────────

  /**
   * Décrit à la personne ce qui va se passer pour *son* compte.
   *
   * Des comptages réels, pas un texte général : on ne demande pas de confirmer
   * une suppression sans dire ce qu'elle emporte.
   */
  async notice(userId: string): Promise<AccountDeletionNoticeDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, passwordHash: true, role: true },
    });
    if (!user) throw ApiException.notFound('Compte introuvable');

    const maintenant = new Date();
    const [enfants, rdvAVenir, rdvPasses, messages, avis, fiches, droits] = await Promise.all([
      this.prisma.child.count({ where: { parentId: userId, deletedAt: null } }),
      this.prisma.appointment.count({
        where: { parentId: userId, startsAt: { gt: maintenant }, status: { in: ['PENDING', 'CONFIRMED'] } },
      }),
      this.prisma.appointment.count({ where: { parentId: userId, startsAt: { lte: maintenant } } }),
      this.prisma.message.count({ where: { senderId: userId } }),
      this.prisma.review.count({ where: { authorId: userId } }),
      this.prisma.specialist.count({ where: { ownerId: userId, deletedAt: null } }),
      this.droitsPayes(userId),
    ]);

    const rendus: AccountDeletionNoticeDto['restitue'] = [];
    for (const u of droits.unlocks) {
      rendus.push({
        libelle: u.scope === 'ALL' ? 'Accès aux coordonnées de tous les praticiens' : 'Accès aux coordonnées d’un praticien',
        detail: u.expiresAt ? `jusqu’au ${u.expiresAt.slice(0, 10)}` : 'achat sans échéance',
      });
    }
    if (droits.subscription) {
      rendus.push({
        libelle: `Abonnement praticien ${droits.subscription.plan}`,
        detail: droits.subscription.currentPeriodEnd
          ? `période payée jusqu’au ${droits.subscription.currentPeriodEnd.slice(0, 10)}`
          : 'sans échéance',
      });
    }

    const supprime: AccountDeletionNoticeDto['supprime'] = [];
    if (enfants > 0) supprime.push({ libelle: 'Fiches enfant', nombre: enfants });
    if (fiches > 0) supprime.push({ libelle: 'Fiche praticien publiée', nombre: fiches });
    supprime.push({ libelle: 'Coordonnées, adresse et état civil', nombre: 1 });
    if (rdvAVenir > 0) supprime.push({ libelle: 'Rendez-vous à venir, annulés dès maintenant', nombre: rdvAVenir });

    const conserve: AccountDeletionNoticeDto['conserve'] = [];
    if (messages > 0) {
      conserve.push({
        libelle: `${messages} message${messages > 1 ? 's' : ''} envoyé${messages > 1 ? 's' : ''}`,
        motif: 'Ils restent lisibles par leur destinataire, sous la mention « Compte supprimé ». Un fil amputé de la moitié de ses messages n’a plus de sens pour l’autre partie.',
      });
    }
    if (avis > 0) {
      conserve.push({
        libelle: `${avis} avis publié${avis > 1 ? 's' : ''}`,
        motif: 'Ils éclairent d’autres parents et deviennent anonymes.',
      });
    }
    if (rdvPasses > 0) {
      conserve.push({
        libelle: `${rdvPasses} rendez-vous passé${rdvPasses > 1 ? 's' : ''}`,
        motif: 'Le praticien doit pouvoir justifier son activité (obligation comptable). Votre nom en est retiré.',
      });
    }

    return {
      joursDeGrace: JOURS_DE_GRACE,
      effacementLe: ajouterJours(maintenant, JOURS_DE_GRACE).toISOString(),
      anneesDeReclamation: ANNEES_DE_RECLAMATION,
      reclamableJusquAu: ajouterAnnees(maintenant, ANNEES_DE_RECLAMATION).toISOString(),
      adresseDeReclamation: user.email,
      motDePasseRequis: user.passwordHash !== null,
      restitue: rendus,
      supprime,
      conserve,
      rendezVousAnnules: rdvAVenir,
    };
  }

  // ── Suppression ────────────────────────────────────────────────────────────

  private async droitsPayes(userId: string): Promise<DroitsMisDeCote> {
    const maintenant = new Date();
    const unlocks = await this.prisma.contactUnlock.findMany({
      where: { userId, OR: [{ expiresAt: null }, { expiresAt: { gt: maintenant } }] },
      select: { scope: true, specialistId: true, expiresAt: true, source: true },
    });
    const abonnement = await this.prisma.specialistSubscription.findFirst({
      where: {
        specialist: { ownerId: userId },
        status: 'ACTIVE',
        NOT: { plan: 'FREE' },
      },
      select: { plan: true, currentPeriodEnd: true },
    });

    return {
      unlocks: unlocks.map((u) => ({
        scope: u.scope,
        specialistId: u.specialistId,
        expiresAt: u.expiresAt?.toISOString() ?? null,
        source: u.source,
      })),
      // Un abonnement révolu n'est plus un droit : on ne rend que ce qui reste dû.
      subscription:
        abonnement && (!abonnement.currentPeriodEnd || abonnement.currentPeriodEnd > maintenant)
          ? { plan: abonnement.plan, currentPeriodEnd: abonnement.currentPeriodEnd?.toISOString() ?? null }
          : null,
    };
  }

  /**
   * Ferme le compte et arme l'effacement.
   *
   * Rien n'est encore détruit : la personne a trente jours pour revenir. Mais
   * le compte est fermé pour de bon côté visible — les rendez-vous à venir sont
   * annulés, car laisser un praticien attendre quelqu'un qui est parti serait
   * une seconde faute.
   */
  async supprimer(userId: string, confirmEmail: string, password?: string): Promise<{ effacementLe: string }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, passwordHash: true, deletedAt: true },
    });
    if (!user) throw ApiException.notFound('Compte introuvable');
    if (user.deletedAt) throw ApiException.validation('Ce compte est déjà en cours de suppression');

    // L'adresse tapée à la main écarte le clic malheureux, et le mot de passe
    // écarte la session volée. Les deux visent des risques différents.
    if (confirmEmail.trim().toLowerCase() !== user.email.toLowerCase()) {
      throw ApiException.validation('L’adresse saisie ne correspond pas à celle du compte', {
        confirmEmail: ['Adresse différente de celle du compte'],
      });
    }
    if (user.passwordHash) {
      if (!password) {
        throw ApiException.validation('Mot de passe requis', { password: ['Confirmez avec votre mot de passe'] });
      }
      if (!(await verify(user.passwordHash, password))) {
        throw ApiException.validation('Mot de passe incorrect', { password: ['Mot de passe incorrect'] });
      }
    }

    const maintenant = new Date();
    const droits = await this.droitsPayes(userId);
    const effacementLe = ajouterJours(maintenant, JOURS_DE_GRACE);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { deletedAt: maintenant, purgeAfter: effacementLe },
      });
      // Toutes les sessions tombent : la fermeture doit être immédiate partout.
      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: maintenant },
      });
      // On cesse d'écrire dans l'agenda Google sans délier : un retour à temps
      // doit retrouver sa synchronisation telle qu'elle était.
      await tx.calendarLink.updateMany({ where: { userId }, data: { syncEnabled: false } });
      await tx.appointment.updateMany({
        where: { parentId: userId, startsAt: { gt: maintenant }, status: { in: ['PENDING', 'CONFIRMED'] } },
        data: {
          status: 'CANCELLED_BY_PARENT',
          cancelledAt: maintenant,
          cancelReason: 'Compte supprimé',
        },
      });
      // La fiche publique disparaît de l'annuaire immédiatement.
      await tx.specialist.updateMany({ where: { ownerId: userId }, data: { deletedAt: maintenant } });

      if (droits.unlocks.length > 0 || droits.subscription) {
        const empreinte = this.empreinte(user.email);
        const claimableUntil = ajouterAnnees(maintenant, ANNEES_DE_RECLAMATION);
        await tx.entitlementClaim.upsert({
          where: { emailHash: empreinte },
          create: {
            emailHash: empreinte,
            payload: droits as unknown as Prisma.InputJsonValue,
            claimableUntil,
          },
          update: {
            payload: droits as unknown as Prisma.InputJsonValue,
            claimableUntil,
            claimedAt: null,
          },
        });
      }
    });

    this.logger.log(`Compte ${userId} fermé, effacement le ${effacementLe.toISOString().slice(0, 10)}`);
    return { effacementLe: effacementLe.toISOString() };
  }

  /**
   * Retour avant l'échéance : le compte reprend tel quel.
   *
   * Les rendez-vous annulés ne reviennent pas — ils ont été annulés côté
   * praticien, qui a pu replacer le créneau. On ne ressuscite pas un engagement
   * qu'un tiers a déjà repris.
   */
  async restaurer(email: string, password: string): Promise<{ restaure: true }> {
    const user = await this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
      select: { id: true, email: true, passwordHash: true, deletedAt: true, purgeAfter: true },
    });
    // Un compte inconnu et un mot de passe faux donnent la même réponse :
    // cette route ne doit pas révéler quelles adresses ont un compte fermé.
    if (!user?.deletedAt || !user.purgeAfter || user.purgeAfter <= new Date() || !user.passwordHash) {
      throw ApiException.invalidCredentials();
    }
    if (!(await verify(user.passwordHash, password))) throw ApiException.invalidCredentials();

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { deletedAt: null, purgeAfter: null } });
      await tx.specialist.updateMany({ where: { ownerId: user.id }, data: { deletedAt: null } });
      await tx.calendarLink.updateMany({ where: { userId: user.id }, data: { syncEnabled: true } });
      // Les droits n'ont jamais quitté le compte : la réclamation n'a plus lieu d'être.
      await tx.entitlementClaim.deleteMany({ where: { emailHash: this.empreinte(user.email) } });
    });

    this.logger.log(`Compte ${user.id} restauré avant effacement`);
    return { restaure: true };
  }

  // ── Retour des droits payés ────────────────────────────────────────────────

  /**
   * Rend à un compte neuf les droits payés par le compte effacé de même adresse.
   *
   * Idempotent : ce qui a pu être rendu est retiré de la réclamation, ce qui ne
   * peut pas l'être encore y reste. Un praticien qui recrée sa fiche plus tard
   * retrouvera son abonnement à ce moment-là.
   */
  async reclamer(userId: string): Promise<{ rendus: number }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (!user) return { rendus: 0 };

    const empreinte = this.empreinte(user.email);
    const claim = await this.prisma.entitlementClaim.findUnique({ where: { emailHash: empreinte } });
    if (!claim || claim.claimedAt || claim.claimableUntil <= new Date()) return { rendus: 0 };

    const droits = claim.payload as unknown as DroitsMisDeCote;
    let rendus = 0;

    if (droits.unlocks?.length) {
      await this.prisma.contactUnlock.createMany({
        data: droits.unlocks.map((u) => ({
          userId,
          scope: u.scope as 'ALL' | 'SPECIALIST',
          specialistId: u.specialistId,
          expiresAt: u.expiresAt ? new Date(u.expiresAt) : null,
          source: u.source,
        })),
        skipDuplicates: true,
      });
      rendus += droits.unlocks.length;
      droits.unlocks = [];
    }

    if (droits.subscription) {
      const fiche = await this.prisma.specialist.findFirst({
        where: { ownerId: userId },
        select: { id: true },
      });
      if (fiche) {
        await this.prisma.specialistSubscription.upsert({
          where: { specialistId: fiche.id },
          create: {
            specialistId: fiche.id,
            plan: droits.subscription.plan as 'FREE' | 'PREMIUM',
            status: 'ACTIVE',
            currentPeriodEnd: droits.subscription.currentPeriodEnd
              ? new Date(droits.subscription.currentPeriodEnd)
              : null,
          },
          update: {
            plan: droits.subscription.plan as 'FREE' | 'PREMIUM',
            status: 'ACTIVE',
            currentPeriodEnd: droits.subscription.currentPeriodEnd
              ? new Date(droits.subscription.currentPeriodEnd)
              : null,
          },
        });
        rendus += 1;
        droits.subscription = null;
      }
    }

    const toutRendu = !droits.subscription && (droits.unlocks?.length ?? 0) === 0;
    await this.prisma.entitlementClaim.update({
      where: { id: claim.id },
      data: {
        payload: droits as unknown as Prisma.InputJsonValue,
        claimedAt: toutRendu ? new Date() : null,
      },
    });

    if (rendus > 0) this.logger.log(`${rendus} droit(s) rendu(s) au compte ${userId}`);
    return { rendus };
  }

  // ── Effacement réel ────────────────────────────────────────────────────────

  /**
   * Efface pour de bon les comptes dont le délai est écoulé.
   *
   * La ligne du compte n'est pas détruite, elle est vidée : les messages et les
   * rendez-vous des autres pointent dessus, et les supprimer amputerait des
   * données qui ne sont pas seulement les siennes. Après passage, il ne reste
   * qu'une coquille sans nom, sans adresse et sans moyen de connexion — et
   * l'adresse d'origine est libérée pour une nouvelle inscription.
   */
  @Cron(CronExpression.EVERY_DAY_AT_4AM, { name: 'effacement-comptes', timeZone: 'Europe/Paris' })
  async purgerEcheances(): Promise<number> {
    const maintenant = new Date();
    const echus = await this.prisma.user.findMany({
      where: { deletedAt: { not: null }, purgeAfter: { lte: maintenant } },
      select: { id: true },
    });

    for (const { id } of echus) await this.effacer(id);

    const reclamations = await this.prisma.entitlementClaim.deleteMany({
      where: { claimableUntil: { lte: maintenant } },
    });
    if (echus.length > 0 || reclamations.count > 0) {
      this.logger.log(`Effacement : ${echus.length} compte(s), ${reclamations.count} réclamation(s) périmée(s)`);
    }
    return echus.length;
  }

  /** Effacement d'un compte, une fois le délai écoulé. */
  async effacer(userId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // Données qui n'appartiennent qu'à la personne : elles partent.
      await tx.child.deleteMany({ where: { parentId: userId } });
      await tx.parentProfile.deleteMany({ where: { userId } });
      await tx.favorite.deleteMany({ where: { userId } });
      await tx.notification.deleteMany({ where: { userId } });
      await tx.phoneCode.deleteMany({ where: { userId } });
      await tx.refreshToken.deleteMany({ where: { userId } });
      await tx.calendarLink.deleteMany({ where: { userId } });
      await tx.profileView.deleteMany({ where: { userId } });
      await tx.contactUnlock.deleteMany({ where: { userId } });
      await tx.carePathway.deleteMany({ where: { parentId: userId } });

      // Ce qui reste appartient aussi à d'autres : on efface l'identité, pas la trace.
      await tx.user.update({
        where: { id: userId },
        data: {
          email: `supprime-${userId}@compte-efface.invalid`,
          displayName: 'Compte supprimé',
          passwordHash: null,
          phone: null,
          phoneVerifiedAt: null,
          appleSubject: null,
          googleSubject: null,
          googleEmail: null,
          emailVerifiedAt: null,
          purgeAfter: null,
        },
      });
    });
  }
}
