import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  departmentCodeFromPostalCode,
  departmentNameFromPostalCode,
  type Approach,
  type Paginated,
  type SearchSpecialistsInput,
  type SpecialistDetail,
  type SpecialistInput,
  type SpecialistSummary,
  type SpecialistUpdateInput,
  type Role,
} from '@paps/shared';
import { PrismaService } from '../common/prisma.service';
import { mediaBaseUrl } from '../common/media-url';
import { scoreFor, type ChildContext } from './relevance';
import { ApiException } from '../common/api-error';
import { AccessService } from '../access/access.service';
import { SlotsService } from '../booking/slots.service';
import { ModerationService } from '../moderation/moderation.service';
import { toDetail, toSummary, type SpecialistRow } from './specialist.serializer';

/** Plafond du pré-filtre géographique (voir `geoCandidates`). */
const GEO_CANDIDATE_LIMIT = 500;

@Injectable()
export class SpecialistsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly moderation: ModerationService,
    private readonly config: ConfigService,
    private readonly access: AccessService,
    private readonly slots: SlotsService,
  ) {}

  private get mediaBaseUrl(): string {
    return mediaBaseUrl(this.config);
  }

  // ── Recherche ──────────────────────────────────────────────────────────────

  async search(
    input: SearchSpecialistsInput,
    viewerId?: string,
  ): Promise<Paginated<SpecialistSummary>> {
    const where: Prisma.SpecialistWhereInput = {
      status: 'ACTIVE',
      deletedAt: null,
    };

    if (input.q) {
      // La recherche texte couvre les mêmes champs que le prototype :
      // nom, intitulé, présentation — et les approches quand le terme en est une.
      const term = input.q;
      const matchedApproach = this.matchApproach(term);
      where.OR = [
        { displayName: { contains: term, mode: 'insensitive' } },
        { title: { contains: term, mode: 'insensitive' } },
        { bio: { contains: term, mode: 'insensitive' } },
        ...(matchedApproach ? [{ approaches: { has: matchedApproach } }] : []),
      ];
    }

    if (input.location) {
      const loc = input.location;
      where.AND = [
        {
          OR: [
            { city: { contains: loc, mode: 'insensitive' } },
            { postalCode: { startsWith: loc } },
            { departmentName: { contains: loc, mode: 'insensitive' } },
            { departmentCode: loc },
          ],
        },
      ];
    }

    if (input.specialization) where.specialization = input.specialization;
    if (input.approach) where.approaches = { has: input.approach };
    if (input.consultationType) where.consultationTypes = { has: input.consultationType };
    if (input.onlyPremium) where.isPremium = true;
    if (input.acceptingOnly) where.acceptingNewPatients = true;

    // Pré-filtre géographique : PostGIS calcule les distances, Prisma applique
    // le reste des critères sur les candidats retenus.
    let distanceById: Map<string, number> | undefined;
    if (input.lat !== undefined && input.lng !== undefined) {
      distanceById = await this.geoCandidates(input.lat, input.lng, input.radiusKm ?? 50);
      if (distanceById.size === 0) {
        return { items: [], page: input.page, perPage: input.perPage, total: 0, totalPages: 0 };
      }
      where.id = { in: [...distanceById.keys()] };
    }

    // Recherche « pour un enfant » : le classement par pertinence suppose de
    // connaître ses besoins. Une fiche qui n'appartient pas au demandeur est
    // ignorée plutôt que refusée — la recherche reste utile sans elle.
    let child: ChildContext | undefined;
    if (input.childId && viewerId) {
      const row = await this.prisma.child.findFirst({
        where: { id: input.childId, parentId: viewerId, deletedAt: null },
        select: { firstName: true, needs: true, approachesTried: true },
      });
      if (row) child = { firstName: row.firstName, needs: row.needs, approachesTried: row.approachesTried };
    }

    const total = await this.prisma.specialist.count({ where });

    // Distance et pertinence ne sont pas des colonnes : ces deux tris se font
    // en mémoire, sur l'ensemble des candidats, puis la page est découpée.
    const sortByDistance = input.sortBy === 'DISTANCE' && distanceById !== undefined;
    const sortByRelevance = input.sortBy === 'RELEVANCE' && child !== undefined;
    const inMemory = sortByDistance || sortByRelevance;

    const rows = inMemory
      ? await this.prisma.specialist.findMany({ where })
      : await this.prisma.specialist.findMany({
          where,
          orderBy: this.orderBy(input.sortBy),
          skip: (input.page - 1) * input.perPage,
          take: input.perPage,
        });

    const distances = distanceById;
    let ordered = rows;
    if (sortByRelevance && child) {
      const context = child;
      ordered = [...rows].sort((a, b) => {
        const diff = scoreFor(b, context).score - scoreFor(a, context).score;
        // À pertinence égale, la note des parents départage.
        return diff !== 0 ? diff : b.ratingAvg - a.ratingAvg;
      });
    } else if (sortByDistance && distances) {
      ordered = [...rows].sort(
        (a, b) => (distances.get(a.id) ?? Infinity) - (distances.get(b.id) ?? Infinity),
      );
    }

    const pageRows = inMemory
      ? ordered.slice((input.page - 1) * input.perPage, input.page * input.perPage)
      : ordered;

    const items = await this.decorate(pageRows, viewerId, distanceById, child);

    return {
      items,
      page: input.page,
      perPage: input.perPage,
      total,
      totalPages: Math.ceil(total / input.perPage),
    };
  }

  /**
   * Praticiens dans le rayon demandé, avec leur distance.
   *
   * Plafonné à GEO_CANDIDATE_LIMIT : au-delà, il faudra pousser tous les filtres
   * dans la requête SQL plutôt que de faire un aller-retour. Suffisant tant que
   * l'annuaire compte quelques milliers de fiches.
   */
  private async geoCandidates(
    lat: number,
    lng: number,
    radiusKm: number,
  ): Promise<Map<string, number>> {
    // Seuls les noms de tables sont mappés en snake_case : les colonnes restent
    // en camelCase et doivent donc être citées, sinon Postgres les replie en
    // minuscules et ne les trouve pas.
    const rows = await this.prisma.$queryRaw<{ id: string; distance_km: number }[]>`
      SELECT id,
             ST_Distance(
               ST_MakePoint("longitude", "latitude")::geography,
               ST_MakePoint(${lng}::double precision, ${lat}::double precision)::geography
             ) / 1000.0 AS distance_km
      FROM specialists
      WHERE "status" = 'ACTIVE'
        AND "deletedAt" IS NULL
        AND "latitude" IS NOT NULL
        AND "longitude" IS NOT NULL
        AND ST_DWithin(
              ST_MakePoint("longitude", "latitude")::geography,
              ST_MakePoint(${lng}::double precision, ${lat}::double precision)::geography,
              ${radiusKm * 1000}::double precision
            )
      ORDER BY distance_km ASC
      LIMIT ${GEO_CANDIDATE_LIMIT}
    `;

    return new Map(rows.map((row) => [row.id, Number(row.distance_km)]));
  }

  private orderBy(sortBy: SearchSpecialistsInput['sortBy']): Prisma.SpecialistOrderByWithRelationInput[] {
    switch (sortBy) {
      case 'RATING':
        return [{ ratingAvg: 'desc' }, { reviewCount: 'desc' }];
      case 'PRICE_ASC':
        return [{ hourlyRateCents: 'asc' }];
      case 'PREMIUM':
      default:
        // Fiches abonnées d'abord, puis la note des parents. C'est le tri par
        // défaut, et il est annoncé : libellé d'option, badge sur la carte et
        // mention au-dessus des résultats.
        return [{ isPremium: 'desc' }, { ratingAvg: 'desc' }, { reviewCount: 'desc' }];
    }
  }

  // ── Détail ─────────────────────────────────────────────────────────────────

  async findOne(
    id: string,
    viewer?: { id: string; role: Role },
  ): Promise<SpecialistDetail> {
    const viewerId = viewer?.id;
    const row = await this.prisma.specialist.findFirst({
      where: { id, status: 'ACTIVE', deletedAt: null },
    });
    if (!row) throw ApiException.notFound('Praticien introuvable');

    const [reviews, favorite] = await Promise.all([
      this.prisma.review.findMany({
        where: { specialistId: id, status: 'PUBLISHED' },
        include: { author: { select: { displayName: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      viewerId
        ? this.prisma.favorite.findUnique({
            where: { userId_specialistId: { userId: viewerId, specialistId: id } },
          })
        : null,
    ]);

    // Historique de consultation : alimente « Récemment consultés » côté parent
    // et les statistiques de vues côté pro (donnée que le prototype jetait).
    if (viewerId) {
      await this.prisma.profileView.create({ data: { userId: viewerId, specialistId: id } });
    }

    // Ce qui est réellement réservable : une fiche peut annoncer la visio sans
    // qu'aucune plage ne l'ouvre, et l'écran doit pouvoir le dire.
    const openModes = await this.prisma.availabilityRule.findMany({
      where: { specialistId: id },
      select: { consultationType: true },
      distinct: ['consultationType'],
    });

    return toDetail(
      row,
      reviews,
      {
        isFavorite: favorite !== null,
        mediaBaseUrl: this.mediaBaseUrl,
        nextSlots: await this.slots.nextSlotFor([id]),
      },
      await this.access.maySeeContact(id, viewer),
      openModes.map((entry) => entry.consultationType),
    );
  }

  // ── Espace pro ─────────────────────────────────────────────────────────────

  async listMine(ownerId: string): Promise<SpecialistSummary[]> {
    const rows = await this.prisma.specialist.findMany({
      where: { ownerId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    // Le propriétaire voit toujours ses propres coordonnées.
    return rows.map((row) =>
      toSummary(row, { isFavorite: false, mediaBaseUrl: this.mediaBaseUrl }),
    );
  }

  async create(ownerId: string, input: SpecialistInput): Promise<SpecialistDetail> {
    await this.moderation.assertNoBannedWord(input.title, input.bio, input.displayName);

    const row = await this.prisma.specialist.create({
      data: {
        ownerId,
        ...this.toPersistence(input),
        // Une fiche n'est jamais publiée directement : elle passe par la
        // modération. Et elle démarre sans note ni avis — pas d'avis maison
        // auto-généré à 5 étoiles comme dans le prototype.
        status: 'PENDING',
        ratingAvg: 0,
        reviewCount: 0,
      },
    });

    // Le titulaire de la fiche voit toujours ses propres coordonnées.
    return toDetail(row, [], { isFavorite: false, mediaBaseUrl: this.mediaBaseUrl }, true, []);
  }

  async update(
    id: string,
    actorId: string,
    actorRole: string,
    input: SpecialistUpdateInput,
  ): Promise<SpecialistDetail> {
    const existing = await this.prisma.specialist.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw ApiException.notFound('Fiche introuvable');
    if (existing.ownerId !== actorId && actorRole !== 'ADMIN') throw ApiException.forbidden();

    await this.moderation.assertNoBannedWord(input.title, input.bio, input.displayName);

    const row = await this.prisma.specialist.update({
      where: { id },
      data: {
        ...this.toPersistence(input),
        // Toute modification du contenu éditorial repasse par la modération.
        ...(input.title || input.bio || input.displayName ? { status: 'PENDING' as const } : {}),
      },
    });

    // Un praticien porte un seul nom. La base en gardait deux — celui du compte
    // et celui de la fiche — que rien ne maintenait d'accord : corriger l'un
    // laissait l'autre périmé, et les familles voyaient alors un nom dans
    // l'annuaire et un autre dans la messagerie. La fiche fait foi, puisque
    // c'est l'identité professionnelle publiée ; le compte la recopie.
    if (input.displayName) {
      await this.prisma.user.update({
        where: { id: existing.ownerId },
        data: { displayName: input.displayName },
      });
    }

    // Le titulaire de la fiche voit toujours ses propres coordonnées.
    return toDetail(row, [], { isFavorite: false, mediaBaseUrl: this.mediaBaseUrl }, true, []);
  }

  async softDelete(id: string, actorId: string, actorRole: string): Promise<void> {
    const existing = await this.prisma.specialist.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw ApiException.notFound('Fiche introuvable');
    if (existing.ownerId !== actorId && actorRole !== 'ADMIN') throw ApiException.forbidden();

    await this.prisma.specialist.update({
      where: { id },
      data: { status: 'REMOVED', deletedAt: new Date() },
    });
    await this.prisma.moderationLog.create({
      data: { specialistId: id, actorId, action: 'REMOVED', reason: 'OWNER_REQUEST' },
    });
  }

  // ── Interne ────────────────────────────────────────────────────────────────

  private toPersistence(
    input: SpecialistUpdateInput,
  ): Omit<Prisma.SpecialistUncheckedCreateInput, 'ownerId'> & Record<string, unknown> {
    const data: Record<string, unknown> = {};

    for (const key of [
      'displayName',
      'title',
      'specialization',
      'bio',
      'experienceYears',
      'hourlyRateCents',
      'consultationTypes',
      'approaches',
      'addressLine',
      'city',
      'phone',
      'acceptingNewPatients',
    ] as const) {
      if (input[key] !== undefined) data[key] = input[key];
    }

    if (input.contactEmail !== undefined) data.contactEmail = input.contactEmail;
    if (input.nextAvailableAt !== undefined) data.nextAvailableAt = input.nextAvailableAt;

    // Le département n'est jamais saisi : il se déduit du code postal.
    if (input.postalCode !== undefined) {
      data.postalCode = input.postalCode;
      data.departmentCode = departmentCodeFromPostalCode(input.postalCode);
      data.departmentName = departmentNameFromPostalCode(input.postalCode);
    }

    return data as Omit<Prisma.SpecialistUncheckedCreateInput, 'ownerId'> & Record<string, unknown>;
  }

  private async decorate(
    rows: SpecialistRow[],
    viewerId: string | undefined,
    distanceById?: Map<string, number>,
    child?: ChildContext,
  ): Promise<SpecialistSummary[]> {
    const ids = rows.map((row) => row.id);

    const [favorites] = await Promise.all([
      viewerId
        ? this.prisma.favorite.findMany({
            where: { userId: viewerId, specialistId: { in: ids } },
            select: { specialistId: true },
          })
        : Promise.resolve([]),
    ]);

    const favoriteIds = new Set(favorites.map((f) => f.specialistId));
    // Une seule passe pour la page entière : une requête par carte serait
    // ruineuse, et la colonne stockée ne vaut rien.
    const nextSlots = await this.slots.nextSlotFor(rows.map((row) => row.id));

    return rows.map((row) =>
      toSummary(row, {
        nextSlots,
        isFavorite: favoriteIds.has(row.id),
        ...(distanceById?.has(row.id) ? { distanceKm: distanceById.get(row.id) } : {}),
        // La pertinence n'accompagne la fiche que si la recherche portait sur
        // un enfant : hors de ce contexte, un score ne veut rien dire.
        ...(child ? { match: scoreFor(row, child) } : {}),
        mediaBaseUrl: this.mediaBaseUrl,
      }),
    );
  }

  /** « pecs », « Denver », « ESDM »… → la valeur d'enum correspondante, sinon null. */
  private matchApproach(term: string): Approach | null {
    const normalized = term.trim().toUpperCase();
    const map: Record<string, Approach> = {
      ABA: 'ABA',
      PECS: 'PECS',
      TEACCH: 'TEACCH',
      DENVER: 'DENVER_ESDM',
      ESDM: 'DENVER_ESDM',
      TCC: 'TCC',
      SNOEZELEN: 'SNOEZELEN',
    };
    return map[normalized] ?? null;
  }
}
