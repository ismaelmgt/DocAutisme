import React, { useRef, useState } from 'react';
import {
  Dimensions,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  APPROACH_LABELS,
  APPROACHES,
  CONSULTATION_TYPES,
  CONSULTATION_TYPE_LABELS,
  SPECIALIZATIONS,
  SPECIALIZATION_LABELS,
} from '@paps/shared';
import { colors, radius, shadow, spacing, typography } from '../theme/tokens';
import { Button } from '../components/ui';
import { Icon, type IconName } from '../components/Icon';
import { CLAVIER } from '../components/clavier';

interface Props {
  /** Le rôle choisi ici pré-remplit le formulaire d'inscription. */
  onRegister: (role: 'PARENT' | 'PRO') => void;
  onSignIn: () => void;
}

const { width } = Dimensions.get('window');

/** Les modes de consultation portent chacun leur icône, comme à la réservation. */
const MODE_ICONS: Record<string, IconName> = {
  CABINET: 'mapPin',
  DOMICILE: 'home',
  VISIO: 'video',
};

// ─── Illustrations ────────────────────────────────────────────────────────────

/**
 * Les six métiers de l'annuaire, tels qu'ils sont réellement référencés.
 *
 * Montrer la liste vaut mieux que la décrire : on voit d'un coup si son besoin
 * est couvert, et le praticien reconnaît le sien.
 */
function Metiers() {
  return (
    <View style={styles.grid}>
      {SPECIALIZATIONS.map(value => (
        <View key={value} style={styles.metier}>
          <Text style={styles.metierText}>{SPECIALIZATION_LABELS[value]}</Text>
        </View>
      ))}
    </View>
  );
}

/** Les méthodes que les praticiens déclarent pratiquer. */
function Methodes() {
  return (
    <View style={styles.pills}>
      {APPROACHES.map(value => (
        <View key={value} style={styles.pill}>
          <Text style={styles.pillText}>{APPROACH_LABELS[value]}</Text>
        </View>
      ))}
    </View>
  );
}

/** Un aperçu de la prise de rendez-vous : le mode, puis l'heure. */
function Creneaux() {
  return (
    <View style={styles.preview}>
      <View style={styles.pills}>
        {CONSULTATION_TYPES.map((value, index) => (
          <View
            key={value}
            style={[styles.pill, index === 0 && styles.pillOn]}
          >
            <Icon
              name={MODE_ICONS[value]}
              size={13}
              color={index === 0 ? colors.primaryDark : colors.textMuted}
            />
            <Text style={[styles.pillText, index === 0 && styles.pillTextOn]}>
              {CONSULTATION_TYPE_LABELS[value]}
            </Text>
          </View>
        ))}
      </View>

      <View style={styles.slotRow}>
        {['09:00', '10:00', '11:00', '14:00'].map((hour, index) => (
          <View key={hour} style={[styles.slot, index === 1 && styles.slotOn]}>
            <Text
              style={[styles.slotText, index === 1 && styles.slotTextOn]}
            >
              {hour}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Ce que le parent retrouve ensuite : son rendez-vous et son rappel. */
function Suivi() {
  return (
    <View style={styles.preview}>
      <View style={styles.card}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>ÉM</Text>
        </View>
        <View style={styles.cardText}>
          <Text style={styles.cardTitle}>Lundi 21 septembre à 09:00</Text>
          <Text style={styles.cardBody}>Orthophoniste · au cabinet</Text>
        </View>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>Confirmé</Text>
        </View>
      </View>

      <View style={styles.reminder}>
        <Icon name="bell" size={14} color={colors.primaryDark} />
        <Text style={styles.reminderText}>
          Rappel la veille, puis deux heures avant
        </Text>
      </View>
    </View>
  );
}

/** La semaine type du praticien, telle qu'il la décrit dans sa fiche. */
function Semaine() {
  const days = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
  const open = [true, true, false, true, true, false, false];
  return (
    <View style={styles.preview}>
      <View style={styles.week}>
        {days.map((day, index) => (
          <View
            key={index}
            style={[styles.day, open[index] && styles.dayOn]}
          >
            <Text
              style={[styles.dayText, open[index] && styles.dayTextOn]}
            >
              {day}
            </Text>
          </View>
        ))}
      </View>
      <View style={styles.slotRow}>
        {['9 h – 12 h 30', '14 h – 18 h'].map(range => (
          <View key={range} style={styles.range}>
            <Text style={styles.slotText}>{range}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Les familles suivies, et ce dont le praticien est averti. */
function Patients() {
  return (
    <View style={styles.preview}>
      <View style={styles.card}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>MD</Text>
        </View>
        <View style={styles.cardText}>
          <Text style={styles.cardTitle}>Marie Dupont</Text>
          <Text style={styles.cardBody}>Lucas · 5 ans · communication</Text>
        </View>
        <Icon name="chevronRight" size={16} color={colors.textFaint} />
      </View>

      <View style={styles.reminder}>
        <Icon name="bell" size={14} color={colors.primaryDark} />
        <Text style={styles.reminderText}>
          Averti de chaque demande, annulation ou déplacement
        </Text>
      </View>
    </View>
  );
}

// ─── Contenus ─────────────────────────────────────────────────────────────────

interface Slide {
  eyebrow: string;
  title: string;
  body: string;
  visual: () => React.ReactElement;
}

/**
 * Ce que chaque public trouve dans l'application.
 *
 * Les textes décrivent des fonctions qui existent, et les illustrations sont
 * faites des vrais métiers et méthodes de l'annuaire : rien n'y annonce un
 * service que l'application ne rend pas.
 */
const PARENT_SLIDES: Slide[] = [
  {
    eyebrow: 'Trouver',
    title: 'Les six métiers de l’accompagnement',
    body: 'Chaque qualification est contrôlée avant que la fiche paraisse dans l’annuaire. Filtrez par ville, par métier et par méthode.',
    visual: Metiers,
  },
  {
    eyebrow: 'Réserver',
    title: 'Des créneaux réels, pas une demande en l’air',
    body: 'Le praticien publie ses disponibilités : vous voyez les heures libres, au cabinet, à domicile ou en visio, et vous en choisissez une.',
    visual: Creneaux,
  },
  {
    eyebrow: 'Suivre',
    title: 'Le parcours de votre enfant, au même endroit',
    body: 'Vos rendez-vous, vos rappels, l’ajout à l’agenda du téléphone et le fil des séances avec chaque praticien.',
    visual: Suivi,
  },
];

const PRO_SLIDES: Slide[] = [
  {
    eyebrow: 'Votre fiche',
    title: 'Votre métier et vos méthodes',
    body: 'Déclarez ce que vous pratiquez vraiment. Votre qualification est vérifiée avant publication : les familles savent à qui elles s’adressent.',
    visual: Methodes,
  },
  {
    eyebrow: 'Votre agenda',
    title: 'Vous décidez de vos disponibilités',
    body: 'Décrivez votre semaine type, fermez une journée, posez vos congés. Les créneaux réservables s’en déduisent — confirmation automatique ou après votre accord.',
    visual: Semaine,
  },
  {
    eyebrow: 'Vos patients',
    title: 'Les familles que vous suivez',
    body: 'Leurs rendez-vous, leurs enfants, vos échanges. Rien ne se décide sans que vous en soyez averti.',
    visual: Patients,
  },
];

// ─── Écran ────────────────────────────────────────────────────────────────────

/**
 * Première ouverture.
 *
 * Avant de demander un mot de passe, on montre à quoi sert l'application — et
 * on demande à qui l'on parle, car un parent et un praticien n'y font pas la
 * même chose. Le rôle choisi ici suit jusqu'au formulaire d'inscription.
 */
export function OnboardingScreen({ onRegister, onSignIn }: Props) {
  const insets = useSafeAreaInsets();
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const [role, setRole] = useState<'PARENT' | 'PRO' | null>(null);
  const [page, setPage] = useState(0);

  const slides = role === 'PRO' ? PRO_SLIDES : PARENT_SLIDES;
  const last = page === slides.length - 1;

  const goTo = (index: number) => {
    scroller.current?.scrollTo({ x: index * width, animated: true });
    setPage(index);
  };

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(event.nativeEvent.contentOffset.x / width);
    if (next !== page) setPage(next);
  };

  // ── Premier écran : à qui parle-t-on ? ──────────────────────────────────────
  if (!role) {
    return (
      <View style={styles.container}>
        <View style={[styles.hero, { paddingTop: insets.top + spacing.xl }]}>
          <Image
            source={require('../../assets/brand/logo-lockup-light.png')}
            style={styles.heroLogo}
            resizeMode="contain"
          />
          <Text style={styles.heroTitle}>
            L’accompagnement de l’autisme, sans le parcours du combattant
          </Text>
          <Text style={styles.heroBody}>
            Doc Autiste réunit les familles et les praticiens qui suivent les
            enfants avec un trouble du spectre de l’autisme.
          </Text>
        </View>

        <View style={styles.choices}>
          <Text style={styles.question}>Vous êtes…</Text>

          <Pressable
            onPress={() => setRole('PARENT')}
            accessibilityRole="button"
            style={styles.choice}
          >
            <View style={styles.choiceIcon}>
              <Icon name="heart" size={22} color={colors.primaryDark} />
            </View>
            <View style={styles.choiceText}>
              <Text style={styles.choiceTitle}>Un parent ou un proche</Text>
              <Text style={styles.choiceBody}>
                Vous cherchez un praticien pour un enfant.
              </Text>
            </View>
            <Icon name="chevronRight" size={18} color={colors.textFaint} />
          </Pressable>

          <Pressable
            onPress={() => setRole('PRO')}
            accessibilityRole="button"
            style={styles.choice}
          >
            <View style={styles.choiceIcon}>
              <Icon name="star" size={22} color={colors.primaryDark} />
            </View>
            <View style={styles.choiceText}>
              <Text style={styles.choiceTitle}>Un praticien</Text>
              <Text style={styles.choiceBody}>
                Vous recevez des familles et souhaitez être trouvé.
              </Text>
            </View>
            <Icon name="chevronRight" size={18} color={colors.textFaint} />
          </Pressable>
        </View>

        <View style={styles.spacer} />

        <Text
          onPress={onSignIn}
          accessibilityRole="button"
          style={[styles.already, { marginBottom: insets.bottom + spacing.md }]}
        >
          J’ai déjà un compte
        </Text>
      </View>
    );
  }

  // ── Les trois écrans de présentation ────────────────────────────────────────
  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => {
            setRole(null);
            setPage(0);
          }}
          accessibilityRole="button"
          accessibilityLabel="Revenir au choix"
          hitSlop={12}
        >
          <Icon name="chevronLeft" size={22} color={colors.textMuted} />
        </Pressable>
        <Text
          onPress={onSignIn}
          accessibilityRole="button"
          style={styles.skip}
        >
          Passer
        </Text>
      </View>

      <ScrollView
      {...CLAVIER}
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScroll}
        style={styles.pager}
      >
        {slides.map(slide => (
          <View key={slide.title} style={[styles.slide, { width }]}>
            <View style={styles.stage}>
              <View style={styles.stageInner}>{slide.visual()}</View>
            </View>
            <View style={styles.words}>
              <Text style={styles.eyebrow}>{slide.eyebrow}</Text>
              <Text style={styles.slideTitle}>{slide.title}</Text>
              <Text style={styles.slideBody}>{slide.body}</Text>
            </View>
          </View>
        ))}
      </ScrollView>

      <View style={styles.dots}>
        {slides.map((slide, index) => (
          <Pressable
            key={slide.title}
            onPress={() => goTo(index)}
            accessibilityRole="button"
            accessibilityLabel={`Écran ${index + 1} sur ${slides.length}`}
            hitSlop={10}
            style={[styles.dot, index === page && styles.dotOn]}
          />
        ))}
      </View>

      <View
        style={[styles.footer, { paddingBottom: insets.bottom + spacing.lg }]}
      >
        {role === 'PARENT' && last ? (
          <View style={styles.free}>
            <Icon name="check" size={14} color={colors.success} />
            <Text style={styles.freeText}>
              Gratuit pour les familles : chercher, contacter et réserver ne
              coûte rien.
            </Text>
          </View>
        ) : null}

        <Button
          label={last ? 'Créer mon compte' : 'Suivant'}
          fullWidth
          onPress={() => (last ? onRegister(role) : goTo(page + 1))}
        />
        <Text
          onPress={onSignIn}
          accessibilityRole="button"
          style={styles.already}
        >
          J’ai déjà un compte
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },

  // ── Choix du rôle ───────────────────────────────────────────────────────────
  hero: {
    backgroundColor: colors.primaryDark,
    borderBottomLeftRadius: radius.xl,
    borderBottomRightRadius: radius.xl,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.sm,
  },
  heroLogo: { width: 160, height: 82, marginLeft: -6 },
  heroTitle: { ...typography.h1, color: '#fff', lineHeight: 30 },
  heroBody: { ...typography.small, color: colors.primaryLight, lineHeight: 19 },

  choices: { padding: spacing.lg, paddingTop: spacing.xl, gap: spacing.md },
  spacer: { flex: 1 },
  question: { ...typography.title, color: colors.text },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    ...shadow.card,
  },
  choiceIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceText: { flex: 1, gap: 3 },
  choiceTitle: { ...typography.bodyStrong, color: colors.text },
  choiceBody: { ...typography.micro, color: colors.textMuted, lineHeight: 16 },

  // ── Diapositives ────────────────────────────────────────────────────────────
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  skip: { ...typography.smallStrong, color: colors.textMuted },

  pager: { flexGrow: 0 },
  slide: { gap: spacing.xl },
  /**
   * Le plateau donne sa couleur et sa structure à l'écran : sans lui, une
   * illustration posée sur du blanc flotte sans tenir la page.
   */
  stage: {
    backgroundColor: colors.primaryTint,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    minHeight: 286,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    marginTop: -spacing.md,
  },
  stageInner: { justifyContent: 'center' },
  words: { paddingHorizontal: spacing.lg, gap: 6 },
  eyebrow: {
    ...typography.label,
    color: colors.primaryDark,
  },
  slideTitle: { ...typography.h1, color: colors.text, lineHeight: 30 },
  slideBody: {
    ...typography.body,
    color: colors.textMuted,
    lineHeight: 22,
    marginTop: 2,
  },

  // ── Illustrations ───────────────────────────────────────────────────────────
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
  },
  metier: {
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 12,
    ...shadow.card,
  },
  metierText: { ...typography.smallStrong, color: colors.text },

  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 10,
    ...shadow.card,
  },
  pillOn: { backgroundColor: colors.primaryDark },
  pillText: { ...typography.small, color: colors.textMuted },
  pillTextOn: { color: '#fff', fontWeight: '700' },

  preview: { gap: spacing.md },
  slotRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  slot: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: 18,
    paddingVertical: 12,
    ...shadow.card,
  },
  slotOn: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
  },
  slotText: { ...typography.bodyStrong, color: colors.text },
  slotTextOn: { color: '#fff' },
  range: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    ...shadow.card,
  },

  week: { flexDirection: 'row', gap: 6 },
  day: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  dayOn: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
  },
  dayText: { ...typography.smallStrong, color: colors.textFaint },
  dayTextOn: { color: '#fff' },

  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    ...shadow.raised,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { ...typography.smallStrong, color: colors.primaryDark },
  cardText: { flex: 1, gap: 2 },
  cardTitle: { ...typography.bodyStrong, color: colors.text },
  cardBody: { ...typography.micro, color: colors.textMuted },
  badge: {
    backgroundColor: colors.successLight,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: { fontSize: 10, fontWeight: '800', color: colors.success },

  reminder: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    alignSelf: 'center',
    ...shadow.card,
  },
  reminderText: {
    ...typography.micro,
    color: colors.primaryDark,
    flex: 1,
    lineHeight: 16,
  },

  // ── Pied ────────────────────────────────────────────────────────────────────
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: spacing.lg,
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.border },
  dotOn: { backgroundColor: colors.primaryDark, width: 22 },

  footer: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  free: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.successLight,
    borderWidth: 1,
    borderColor: colors.successBorder,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.xs,
  },
  freeText: {
    ...typography.micro,
    color: colors.success,
    flex: 1,
    lineHeight: 16,
  },
  already: {
    ...typography.smallStrong,
    color: colors.primaryDark,
    textAlign: 'center',
    paddingVertical: spacing.sm,
  },
});
