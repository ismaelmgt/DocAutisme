/**
 * Jeu de données de développement.
 *
 * Reprend les 6 praticiens du prototype (voir ../../../data/seed.json dans le pack
 * de specs) en les faisant passer par le vrai modèle : comptes propriétaires,
 * coordonnées géocodées, avis rattachés à de vrais parents.
 *
 * Deux différences assumées avec le prototype :
 *   · aucun avis « Équipe PAP's » auto-généré à 5 étoiles ;
 *   · `verifiedParent` n'est vrai que pour un parent qui a une conversation.
 */
import { PrismaClient, type ConsultationType, type Prisma } from '@prisma/client';
import { hash } from '@node-rs/argon2';
import { departmentCodeFromPostalCode, departmentNameFromPostalCode, PRIVACY_VERSION } from '@paps/shared';

const prisma = new PrismaClient();

const DEV_PASSWORD = 'PapsDev2026!';

interface SeedSpecialist {
  ownerEmail: string;
  data: Omit<
    Prisma.SpecialistUncheckedCreateInput,
    'ownerId' | 'departmentCode' | 'departmentName'
  >;
  reviews: { authorEmail: string; rating: number; comment: string }[];
}

const SPECIALISTS: SeedSpecialist[] = [
  {
    ownerEmail: 'elodie.martin@ortho-autisme.fr',
    data: {
      displayName: 'Dr. Élodie Martin',
      title: 'Orthophoniste Spécialisée Troubles du Spectre Autistique (TSA)',
      specialization: 'ORTHOPHONISTE',
      bio: "Orthophoniste depuis 12 ans, certifiée ESDM et PECS Niveau 2. Je prends en charge les enfants en bas âge (18 mois à 8 ans) pour le développement de la communication alternative et du langage verbal.",
      experienceYears: 12,
      hourlyRateCents: 6500,
      consultationTypes: ['CABINET', 'VISIO'],
      approaches: ['PECS', 'DENVER_ESDM', 'ABA'],
      phone: '01 43 28 90 12',
      contactEmail: 'elodie.martin@ortho-autisme.fr',
      addressLine: '142 Boulevard Voltaire',
      city: 'Paris',
      postalCode: '75011',
      latitude: 48.857,
      longitude: 2.384,
      acceptingNewPatients: true,
      isPremium: true,
      status: 'ACTIVE',
      verifiedAt: new Date('2025-01-12'),
    },
    reviews: [
      {
        authorEmail: 'marie.dupont@example.fr',
        rating: 5,
        comment:
          "Dr. Martin a transformé le quotidien de notre fils Lucas (4 ans). Grâce au PECS, il communique ses besoins sereinement.",
      },
    ],
  },
  {
    ownerEmail: 'contact@dubois-psychomot.fr',
    data: {
      displayName: 'Alexandre Dubois',
      title: 'Psychomotricien D.E. - Approche Sensorielle & Intégration',
      specialization: 'PSYCHOMOTRICIEN',
      bio: "Accompagnement en psychomotricité pour enfants et adolescents présentant un TSA ou TDAH. Travail ciblé sur la régulation sensorielle, la motricité globale et la gestion du tonus.",
      experienceYears: 9,
      hourlyRateCents: 5500,
      consultationTypes: ['CABINET', 'DOMICILE'],
      approaches: ['SNOEZELEN', 'TCC', 'DENVER_ESDM'],
      phone: '04 78 60 45 89',
      contactEmail: 'contact@dubois-psychomot.fr',
      addressLine: '28 Rue Garibaldi',
      city: 'Lyon',
      postalCode: '69003',
      latitude: 45.7565,
      longitude: 4.858,
      acceptingNewPatients: true,
      isPremium: true,
      status: 'ACTIVE',
      verifiedAt: new Date('2025-02-03'),
    },
    reviews: [
      {
        authorEmail: 'camille.roux@example.fr',
        rating: 5,
        comment:
          "Le travail en salle Snoezelen a fait des merveilles sur l'anxiété de notre fille. Alexandre est d'une patience remarquable.",
      },
    ],
  },
  {
    ownerEmail: 'sarah.benali.aba@example.fr',
    data: {
      displayName: 'Sarah Benali',
      title: 'Éducatrice Spécialisée ABA & Superviseure comportementale',
      specialization: 'EDUCATEUR_SPECIALISE',
      bio: "Interventions comportementales à domicile et accompagnement scolaire (AVS/AESH). Établissement de programmes personnalisés VB-MAPP et soutien à la guidance parentale.",
      experienceYears: 11,
      hourlyRateCents: 5000,
      consultationTypes: ['DOMICILE', 'VISIO'],
      approaches: ['ABA', 'TEACCH', 'PECS'],
      phone: '06 12 34 56 78',
      contactEmail: 'sarah.benali.aba@example.fr',
      addressLine: '45 Avenue du Prado',
      city: 'Marseille',
      postalCode: '13008',
      latitude: 43.279,
      longitude: 5.386,
      // Le prototype affichait « Liste d'attente (Octobre) » en texte libre.
      acceptingNewPatients: false,
      nextAvailableAt: new Date('2026-10-01'),
      isPremium: true,
      status: 'ACTIVE',
    },
    reviews: [
      {
        authorEmail: 'karim.benali@example.fr',
        rating: 5,
        comment:
          "Sarah intervient chez nous 3 fois par semaine. Son énergie et son professionnalisme sont remarquables, notre fils progresse beaucoup.",
      },
    ],
  },
  {
    ownerEmail: 'dr.moreau.pedopsychiatre@example.fr',
    data: {
      displayName: 'Dr. Jean-Baptiste Moreau',
      title: 'Pédopsychiatre - Diagnostic Précoce & Suivi Médical',
      specialization: 'PEDOPSYCHIATRE',
      bio: "Médecin pédopsychiatre, ancien chef de clinique. Évaluations diagnostiques (ADOS-2, ADI-R) et suivi pluridisciplinaire des troubles neurodéveloppementaux de l'enfant.",
      experienceYears: 18,
      hourlyRateCents: 9000,
      consultationTypes: ['CABINET'],
      approaches: ['TCC', 'DENVER_ESDM'],
      phone: '05 56 44 22 11',
      contactEmail: 'dr.moreau.pedopsychiatre@example.fr',
      addressLine: "12 Cours de l'Intendance",
      city: 'Bordeaux',
      postalCode: '33000',
      latitude: 44.842,
      longitude: -0.578,
      acceptingNewPatients: true,
      isPremium: false,
      status: 'ACTIVE',
      verifiedAt: new Date('2025-03-06'),
    },
    reviews: [],
  },
  {
    ownerEmail: 'camille.vincent.ergo@example.fr',
    data: {
      displayName: 'Camille Vincent',
      title: 'Ergothérapeute - Autonomie & Aménagements Scolaires',
      specialization: 'ERGOTHERAPEUTE',
      bio: "Bilan d'ergothérapie, entraînement à l'autonomie quotidienne (repas, habillage), préconisation d'outils informatiques et adaptation du matériel scolaire.",
      experienceYears: 7,
      hourlyRateCents: 5800,
      consultationTypes: ['CABINET', 'DOMICILE', 'VISIO'],
      approaches: ['TEACCH', 'SNOEZELEN'],
      phone: '05 61 21 88 44',
      contactEmail: 'camille.vincent.ergo@example.fr',
      addressLine: '8 Rue Alsace Lorraine',
      city: 'Toulouse',
      postalCode: '31000',
      latitude: 43.602,
      longitude: 1.444,
      acceptingNewPatients: true,
      isPremium: false,
      status: 'ACTIVE',
    },
    reviews: [],
  },
  {
    ownerEmail: 'fontaine.neuropsychologie@example.fr',
    data: {
      displayName: 'Dr. Clara Fontaine',
      title: 'Psychologue Docteur en Neuropsychologie - Bilans ADOS-2',
      specialization: 'PSYCHOLOGUE_TCC',
      bio: "Spécialiste du bilan neuropsychologique complet (WISC-V, ADOS-2, ADI-R). Prise en charge des compétences sociales et thérapies cognitives et comportementales.",
      experienceYears: 14,
      hourlyRateCents: 7000,
      consultationTypes: ['CABINET', 'VISIO'],
      approaches: ['TCC', 'ABA', 'DENVER_ESDM'],
      phone: '03 20 55 99 10',
      contactEmail: 'fontaine.neuropsychologie@example.fr',
      addressLine: '15 Rue Faidherbe',
      city: 'Lille',
      postalCode: '59000',
      latitude: 50.637,
      longitude: 3.068,
      acceptingNewPatients: true,
      isPremium: true,
      status: 'ACTIVE',
      verifiedAt: new Date('2025-01-18'),
    },
    reviews: [],
  },
];

/** Identité civile : elle est désormais exigée à l'inscription d'un parent. */
function profile(
  firstName: string,
  lastName: string,
  birthDate: string,
  relationship: 'MOTHER' | 'FATHER' | 'LEGAL_GUARDIAN' | 'FAMILY_MEMBER' | 'OTHER',
  addressLine: string,
  postalCode: string,
  city: string,
) {
  return {
    create: {
      firstName,
      lastName,
      birthDate: new Date(birthDate),
      relationship,
      addressLine,
      postalCode,
      city,
      department: departmentCodeFromPostalCode(postalCode),
    },
  };
}

/**
 * Fiches enfants du compte de démonstration.
 *
 * Les âges sont exprimés en années révolues et non en dates fixes : ils doivent
 * rester de part et d'autre des 15 ans, qui est le seuil du consentement
 * numérique (RGPD art. 8) au-dessus duquel un adolescent peut recevoir lui-même
 * les rendez-vous dans son agenda. Une date en dur finirait par les faire
 * basculer du même côté, et la règle ne se verrait plus à l'usage.
 */
function ilYAAns(annees: number): Date {
  const date = new Date();
  date.setFullYear(date.getFullYear() - annees);
  return date;
}

const ENFANTS_DEMO = [
  {
    firstName: 'Lucas',
    ageAnnees: 6,
    diagnosisStatus: 'DIAGNOSED' as const,
    needs: ['COMMUNICATION', 'SENSORY_REGULATION'] as const,
    approachesTried: ['PECS'] as const,
    notes: 'Utilise quelques signes, très peu de mots.',
  },
  {
    firstName: 'Jade',
    ageAnnees: 16,
    diagnosisStatus: 'DIAGNOSED' as const,
    needs: ['SOCIAL_SKILLS', 'SCHOOLING'] as const,
    approachesTried: ['TCC'] as const,
    notes: 'Scolarisée en lycée général, fatigue sensorielle en fin de journée.',
  },
];

const PARENTS = [
  {
    email: 'marie.dupont@example.fr',
    displayName: 'Marie Dupont',
    phone: '0612345601',
    parentProfile: profile(
      'Marie', 'Dupont', '1988-04-12', 'MOTHER',
      '14 rue de Belleville', '75020', 'Paris',
    ),
  },
  {
    email: 'camille.roux@example.fr',
    displayName: 'Camille Roux',
    phone: '0612345602',
    parentProfile: profile(
      'Camille', 'Roux', '1991-09-03', 'MOTHER',
      '8 cours Gambetta', '69007', 'Lyon',
    ),
  },
  {
    email: 'karim.benali@example.fr',
    displayName: 'Karim Benali',
    phone: '0612345603',
    parentProfile: profile(
      'Karim', 'Benali', '1985-01-27', 'FATHER',
      '32 boulevard Baille', '13005', 'Marseille',
    ),
  },
];


/**
 * Grille hebdomadaire de démonstration.
 *
 * Sans disponibilités, aucun créneau n'existe et rien n'est réservable : le
 * jeu de données doit donc en porter, sinon l'app paraît cassée au premier
 * lancement.
 */
function weeklyGrid(
  consultationTypes: readonly ConsultationType[],
  slotMinutes: number,
): Prisma.AvailabilityRuleCreateManyInput[] {
  const main = consultationTypes[0]!;
  const secondary = consultationTypes[1] ?? main;
  const morning = { startMinute: 9 * 60, endMinute: 12 * 60 + 30 };
  const afternoon = { startMinute: 14 * 60, endMinute: 18 * 60 };
  return [
    { weekday: 1, ...morning, consultationType: main, slotMinutes, breakMinutes: 15 },
    { weekday: 2, ...morning, consultationType: main, slotMinutes, breakMinutes: 15 },
    { weekday: 2, ...afternoon, consultationType: secondary, slotMinutes, breakMinutes: 15 },
    { weekday: 3, ...morning, consultationType: main, slotMinutes, breakMinutes: 15 },
    { weekday: 4, ...morning, consultationType: main, slotMinutes, breakMinutes: 15 },
    { weekday: 4, ...afternoon, consultationType: secondary, slotMinutes, breakMinutes: 15 },
    { weekday: 5, ...morning, consultationType: main, slotMinutes, breakMinutes: 15 },
  ].map((rule) => ({ ...rule, specialistId: '' }));
}

/** Pose la grille hebdomadaire si le praticien n'en a pas encore. */
async function seedGrid(
  specialistId: string,
  consultationTypes: ConsultationType[],
): Promise<void> {
  const already = await prisma.availabilityRule.count({ where: { specialistId } });
  if (already > 0) return;
  // 45 min au cabinet, 30 min en visio.
  const slotMinutes = consultationTypes.includes('CABINET') ? 45 : 30;
  await prisma.availabilityRule.createMany({
    data: weeklyGrid(consultationTypes, slotMinutes).map((rule) => ({ ...rule, specialistId })),
  });
}

async function main(): Promise<void> {
  const passwordHash = await hash(DEV_PASSWORD);

  // ── Mots proscrits ────────────────────────────────────────────────────────
  for (const word of ['charlatan', 'miracle', 'guérison totale', 'arnaque']) {
    await prisma.bannedWord.upsert({ where: { word }, create: { word }, update: {} });
  }

  // ── Comptes ───────────────────────────────────────────────────────────────
  const admin = await prisma.user.upsert({
    where: { email: 'admin@paps.fr' },
    create: {
      email: 'admin@paps.fr',
      passwordHash,
      displayName: 'Admin PAP’s',
      role: 'ADMIN',
      phone: '0612345600',
      phoneVerifiedAt: new Date(),
      acceptedTermsAt: new Date(),
    },
    update: {},
  });

  for (const parent of PARENTS) {
    const user = await prisma.user.upsert({
      where: { email: parent.email },
      create: {
        ...parent,
        passwordHash,
        role: 'PARENT',
        phoneVerifiedAt: new Date(),
        acceptedTermsAt: new Date(),
      },
      update: {},
    });
    // Le compte peut dater d'avant l'obligation de fiche : on la pose ici pour
    // que rejouer le seed suffise à remettre le jeu de données d'aplomb.
    await prisma.parentProfile.upsert({
      where: { userId: user.id },
      create: { userId: user.id, ...parent.parentProfile.create },
      update: parent.parentProfile.create,
    });

    // Seul le premier parent porte des fiches enfants : c'est le compte sur
    // lequel on éprouve la prise de rendez-vous et le partage d'agenda.
    // Plusieurs suites de tests effacent ces fiches comme précondition ; les
    // poser ici rend `db:seed` suffisant pour remettre le jeu de données
    // d'aplomb, au lieu d'avoir à les recréer à la main.
    if (parent.email === 'marie.dupont@example.fr') {
      for (const enfant of ENFANTS_DEMO) {
        const existant = await prisma.child.findFirst({
          where: { parentId: user.id, firstName: enfant.firstName, deletedAt: null },
          select: { id: true },
        });
        const donnees = {
          firstName: enfant.firstName,
          birthDate: ilYAAns(enfant.ageAnnees),
          diagnosisStatus: enfant.diagnosisStatus,
          needs: [...enfant.needs],
          approachesTried: [...enfant.approachesTried],
          notes: enfant.notes,
        };
        if (existant) {
          await prisma.child.update({ where: { id: existant.id }, data: donnees });
        } else {
          await prisma.child.create({
            data: {
              parentId: user.id,
              ...donnees,
              // Le jeu de données simule un parent qui a donné son accord :
              // sans cette trace, ces fiches seraient indéfendables si on les
              // confondait un jour avec des données réelles.
              healthConsentAt: new Date(),
              healthConsentVersion: PRIVACY_VERSION,
            },
          });
        }
      }
    }
  }

  // Parent abonné, pour tester le chemin « accès illimité ».
  const subscriber = await prisma.user.upsert({
    where: { email: 'parent.abonne@example.fr' },
    create: {
      email: 'parent.abonne@example.fr',
      passwordHash,
      displayName: 'Sophie Lemaire',
      role: 'PARENT',
      phone: '0612345604',
      parentProfile: profile(
        'Sophie', 'Lemaire', '1983-11-19', 'MOTHER',
        '5 rue Crébillon', '44000', 'Nantes',
      ),
      phoneVerifiedAt: new Date(),
      acceptedTermsAt: new Date(),
    },
    update: {},
  });
  await prisma.parentProfile.upsert({
    where: { userId: subscriber.id },
    create: {
      userId: subscriber.id,
      firstName: 'Sophie',
      lastName: 'Lemaire',
      birthDate: new Date('1983-11-19'),
      relationship: 'MOTHER',
      addressLine: '5 rue Crébillon',
      postalCode: '44000',
      city: 'Nantes',
      department: departmentCodeFromPostalCode('44000'),
    },
    update: {},
  });
  // ── Fiches praticiens ─────────────────────────────────────────────────────
  for (const entry of SPECIALISTS) {
    const owner = await prisma.user.upsert({
      where: { email: entry.ownerEmail },
      create: {
        email: entry.ownerEmail,
        passwordHash,
        displayName: entry.data.displayName,
        role: 'PRO',
        phone: entry.data.phone,
        phoneVerifiedAt: new Date(),
        acceptedTermsAt: new Date(),
      },
      update: {},
    });

    const existing = await prisma.specialist.findFirst({
      where: { ownerId: owner.id, displayName: entry.data.displayName },
    });

    // Une fiche déjà présente n'est pas réécrite, mais elle doit tout de même
    // recevoir sa grille si elle date d'avant les disponibilités.
    if (existing) {
      await seedGrid(existing.id, existing.consultationTypes);
      await prisma.specialistSubscription.upsert({
        where: { specialistId: existing.id },
        create: {
          specialistId: existing.id,
          plan: existing.isPremium ? 'PREMIUM' : 'FREE',
          currentPeriodEnd: existing.isPremium
            ? new Date(Date.now() + 30 * 86_400_000)
            : null,
        },
        update: {},
      });
      continue;
    }

    const specialist = await prisma.specialist.create({
      data: {
        ...entry.data,
        ownerId: owner.id,
        departmentCode: departmentCodeFromPostalCode(entry.data.postalCode),
        departmentName: departmentNameFromPostalCode(entry.data.postalCode),
      },
    });

    await seedGrid(specialist.id, specialist.consultationTypes);

    // L'abonnement porte désormais la mise en avant : `isPremium` n'est plus
    // une propriété posée à la main, c'est la conséquence d'un plan payé.
    await prisma.specialistSubscription.upsert({
      where: { specialistId: specialist.id },
      create: {
        specialistId: specialist.id,
        plan: specialist.isPremium ? 'PREMIUM' : 'FREE',
        currentPeriodEnd: specialist.isPremium
          ? new Date(Date.now() + 30 * 86_400_000)
          : null,
      },
      update: {},
    });

    for (const review of entry.reviews) {
      const author = await prisma.user.findUniqueOrThrow({ where: { email: review.authorEmail } });

      // Un avis « parent vérifié » suppose un contact réel : on crée donc la
      // conversation qui le justifie, plutôt que de cocher le badge à la main.
      await prisma.conversation.upsert({
        where: {
          parentId_specialistId: { parentId: author.id, specialistId: specialist.id },
        },
        create: { parentId: author.id, specialistId: specialist.id },
        update: {},
      });

      await prisma.review.create({
        data: {
          authorId: author.id,
          specialistId: specialist.id,
          rating: review.rating,
          comment: review.comment,
          status: 'PUBLISHED',
          verifiedParent: true,
          publishedAt: new Date(),
        },
      });
    }

    const aggregate = await prisma.review.aggregate({
      where: { specialistId: specialist.id, status: 'PUBLISHED' },
      _avg: { rating: true },
      _count: true,
    });
    await prisma.specialist.update({
      where: { id: specialist.id },
      data: {
        ratingAvg: aggregate._avg.rating ?? 0,
        reviewCount: aggregate._count,
      },
    });
  }

  // ── Conversation de démonstration ─────────────────────────────────────────
  const marie = await prisma.user.findUniqueOrThrow({ where: { email: PARENTS[0]!.email } });
  const elodie = await prisma.specialist.findFirstOrThrow({
    where: { displayName: 'Dr. Élodie Martin' },
  });
  const conversation = await prisma.conversation.upsert({
    where: { parentId_specialistId: { parentId: marie.id, specialistId: elodie.id } },
    create: { parentId: marie.id, specialistId: elodie.id },
    update: {},
  });

  if ((await prisma.message.count({ where: { conversationId: conversation.id } })) === 0) {
    await prisma.message.createMany({
      data: [
        {
          conversationId: conversation.id,
          senderId: marie.id,
          content:
            "Bonjour Dr. Martin, auriez-vous un créneau pour un premier bilan pour mon fils de 5 ans ?",
          readAt: new Date(),
          createdAt: new Date(Date.now() - 90 * 60_000),
        },
        {
          conversationId: conversation.id,
          senderId: elodie.ownerId,
          content:
            'Bonjour Marie. Oui tout à fait, la semaine prochaine le mardi à 10h est disponible.',
          createdAt: new Date(Date.now() - 30 * 60_000),
        },
      ],
    });
  }

  // ── Récapitulatif ─────────────────────────────────────────────────────────
  const counts = {
    utilisateurs: await prisma.user.count(),
    praticiens: await prisma.specialist.count(),
    avis: await prisma.review.count(),
    'mots proscrits': await prisma.bannedWord.count(),
    conversations: await prisma.conversation.count(),
  };

  console.log('\nSeed terminé :');
  for (const [label, value] of Object.entries(counts)) {
    console.log(`  ${label.padEnd(16)} ${value}`);
  }
  console.log(`\nComptes de développement (mot de passe : ${DEV_PASSWORD})`);
  console.log(`  admin      ${admin.email}`);
  console.log(`  parent     ${PARENTS[0]!.email}`);
  console.log(`  pro        ${SPECIALISTS[0]!.ownerEmail}\n`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
