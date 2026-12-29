import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  APPROACH_LABELS,
  CONSULTATION_TYPE_LABELS,
  SPECIALIZATION_LABELS,
} from '@paps/shared';
import {
  colors,
  formatPrice,
  radius,
  spacing,
  typography,
} from '../theme/tokens';
import {
  useMe,
  useSlots,
  useSpecialist,
} from '../api/hooks';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  PremiumBadge,
  Rating,
  SectionLabel,
} from '../components/ui';
import { Icon } from '../components/Icon';
import { CLAVIER } from '../components/clavier';

interface Props {
  specialistId: string;
  onBook: (specialistId: string, specialistName: string) => void;
}

/**
 * Fiche praticien.
 *
 * La prise de rendez-vous est libre : elle ne dépend d'aucun déblocage payant.
 * Le bloc « coordonnées » reste verrouillé tant qu'il n'a pas été débloqué —
 * l'app ne devine jamais, elle affiche ce que le serveur a renvoyé.
 */
export function SpecialistDetailScreen({ specialistId, onBook }: Props) {
  const insets = useSafeAreaInsets();
  const { data: me } = useMe(true);
  // Le serveur garde la réservation par `@Roles('PARENT', 'ADMIN')`. On s'aligne
  // dessus : proposer le geste à un praticien ne mènerait qu'à un 403.
  const peutReserver = me?.role === 'PARENT' || me?.role === 'ADMIN';
  const { data: specialist, isLoading } = useSpecialist(specialistId);

  // Fenêtre de deux semaines : de quoi annoncer le prochain créneau libre.
  const window = useMemo(() => {
    const now = new Date();
    return {
      from: now.toISOString().slice(0, 10),
      to: new Date(now.getTime() + 14 * 86_400_000).toISOString().slice(0, 10),
    };
  }, []);
  const { data: slots } = useSlots(specialistId, window.from, window.to);
  const [tab, setTab] = useState<'about' | 'reviews'>('about');

  if (isLoading || !specialist) {
    return <ActivityIndicator style={styles.loader} color={colors.primary} />;
  }

  // Nul tant que le parent n'a pas débloqué ce praticien.
  const contact = specialist.contact;

  return (
    <ScrollView
      {...CLAVIER} style={styles.container} contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + spacing.xxl },
      ]}>
      <View style={styles.hero}>
        <View style={styles.heroTop}>
          {specialist.avatarUrl ? (
            <Image
              source={{ uri: specialist.avatarUrl }}
              style={styles.avatar}
            />
          ) : (
            <View style={[styles.avatar, styles.avatarFallback]}>
              <Icon name="user" size={30} color="#fff" />
            </View>
          )}
          <View style={styles.heroText}>
            <View style={styles.nameRow}>
              <Text style={styles.name}>{specialist.displayName}</Text>
              {specialist.isPremium ? <PremiumBadge compact /> : null}
            </View>
            <Text style={styles.title}>{specialist.title}</Text>
          </View>
        </View>

        <View style={styles.heroMeta}>
          <Rating value={specialist.rating} count={specialist.reviewCount} />
          <Text style={styles.heroMetaItem}>· {specialist.city}</Text>
          <Text style={styles.heroPrice}>
            {formatPrice(specialist.hourlyRateCents)} /h
          </Text>
        </View>

        {specialist.verifiedAt ? (
          <View style={styles.verified}>
            <Icon name="check" size={13} color={colors.primaryLight} />
            <Text style={styles.verifiedText}>
              Qualification vérifiée par PAP's
            </Text>
          </View>
        ) : null}
      </View>

      {/* La réservation est le premier geste attendu : elle passe avant tout
          le reste, et ne dépend d'aucun paiement. */}
      <View style={styles.bookBar}>
        <View style={styles.bookText}>
          <Text style={styles.bookLabel}>
            {slots?.nextSlotAt
              ? 'Prochaine disponibilité'
              : 'Aucun créneau publié'}
          </Text>
          <Text style={styles.bookValue}>
            {slots?.nextSlotAt
              ? new Date(slots.nextSlotAt).toLocaleString('fr-FR', {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : 'Écrivez-lui pour convenir d’une date'}
          </Text>
        </View>
        {peutReserver ? (
          <Button
            label={
              specialist.contactLocked
                ? 'Débloquer pour réserver'
                : 'Prendre rendez-vous'
            }
            icon={specialist.contactLocked ? 'lock' : 'calendar'}
            disabled={!specialist.contactLocked && !slots?.nextSlotAt}
            onPress={() =>
              specialist.contactLocked
                ? Alert.alert(
                    'Praticien à débloquer',
                    `Pour prendre rendez-vous avec ${specialist.displayName}, débloquez sa fiche. Vous continuez à consulter l'annuaire librement.`,
                  )
                : onBook(specialist.id, specialist.displayName)
            }
          />
        ) : (
          <Text style={styles.roleNote}>
            La prise de rendez-vous est réservée aux familles.
          </Text>
        )}
      </View>

      <View style={styles.tabs}>
        {(['about', 'reviews'] as const).map(key => (
          <Text
            key={key}
            onPress={() => setTab(key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === key }}
            style={[styles.tab, tab === key && styles.tabActive]}
          >
            {key === 'about'
              ? 'Présentation'
              : `Avis des parents (${specialist.reviews.length})`}
          </Text>
        ))}
      </View>

      {tab === 'about' ? (
        <View style={styles.section}>
          <Card>
            <SectionLabel>À propos</SectionLabel>
            <Text style={styles.bio}>{specialist.bio}</Text>
            <Text style={styles.experience}>
              {specialist.experienceYears} ans d'expérience ·{' '}
              {SPECIALIZATION_LABELS[specialist.specialization]}
            </Text>
          </Card>

          <Card>
            <SectionLabel>Méthodes &amp; outils</SectionLabel>
            <View style={styles.chipRow}>
              {specialist.approaches.map(approach => (
                <Chip
                  key={approach}
                  label={APPROACH_LABELS[approach]}
                  tone="primary"
                />
              ))}
            </View>
          </Card>

          <Card>
            <SectionLabel>Lieux d'intervention</SectionLabel>
            <View style={styles.chipRow}>
              {specialist.consultationTypes.map(type => {
                // Déclarer un mode ne l'ouvre pas : sans plage, il n'est pas
                // réservable, et le taire promettrait un rendez-vous impossible.
                const bookable =
                  specialist.bookableConsultationTypes.includes(type);
                return (
                  <Chip
                    key={type}
                    label={
                      bookable
                        ? CONSULTATION_TYPE_LABELS[type]
                        : `${CONSULTATION_TYPE_LABELS[type]} · sur demande`
                    }
                  />
                );
              })}
            </View>
            <View style={styles.availability}>
              <View
                style={[
                  styles.availabilityDot,
                  {
                    backgroundColor: specialist.acceptingNewPatients
                      ? colors.success
                      : colors.textFaint,
                  },
                ]}
              />
              <Text style={styles.availabilityText}>
                {specialist.acceptingNewPatients
                  ? 'Accepte de nouveaux patients'
                  : "Liste d'attente"}
              </Text>
            </View>
          </Card>

          {/* Fermées, les coordonnées ne sont pas seulement masquées : le
              serveur ne les envoie pas. Rien à révéler dans la réponse. */}
          {contact === null ? (
            <Card style={styles.lockedCard}>
              <View style={styles.lockedHead}>
                <View style={styles.lockedIcon}>
                  <Icon name="lock" size={18} color={colors.primaryDark} />
                </View>
                <View style={styles.lockedText}>
                  <Text style={styles.lockedTitle}>Coordonnées à débloquer</Text>
                  <Text style={styles.lockedBody}>
                    Téléphone, adresse et e-mail de {specialist.displayName}.
                    Le déblocage ouvre aussi la prise de rendez-vous.
                  </Text>
                </View>
              </View>
            </Card>
          ) : (
          <Card style={styles.contactCard}>
            <SectionLabel>Coordonnées</SectionLabel>
            {([contact.phone, contact.mobile].filter(Boolean) as string[]).map(numero => (
              <View style={styles.contactRow} key={numero}>
                <Icon name="phone" size={15} color={colors.primaryDark} />
                <Text
                  style={[styles.contactValue, styles.contactLink]}
                  onPress={() => void Linking.openURL(`tel:${numero}`)}
                >
                  {numero}
                </Text>
              </View>
            ))}
            <View style={styles.contactRow}>
              <Icon name="mail" size={15} color={colors.primaryDark} />
              <Text style={styles.contactValue}>
                {contact.email}
              </Text>
            </View>
            <View style={styles.contactRow}>
              <Icon name="mapPin" size={15} color={colors.primaryDark} />
              <Text style={styles.contactValue}>
                {contact.addressLine}, {contact.postalCode} {specialist.city}
              </Text>
            </View>
          </Card>
          )}
        </View>
      ) : (
        <View style={styles.section}>
          {specialist.reviews.length === 0 ? (
            <EmptyState
              title="Aucun avis pour le moment"
              message="Les avis sont déposés par des parents ayant réellement contacté ce praticien."
            />
          ) : (
            specialist.reviews.map(review => (
              <Card key={review.id}>
                <View style={styles.reviewHead}>
                  <Text style={styles.reviewAuthor}>
                    {review.authorDisplayName}
                  </Text>
                  {review.verifiedParent ? (
                    <View style={styles.verifiedParent}>
                      <Icon name="check" size={10} color={colors.primaryDark} />
                      <Text style={styles.verifiedParentText}>
                        Parent vérifié
                      </Text>
                    </View>
                  ) : null}
                </View>
                <View style={styles.stars}>
                  {Array.from({ length: 5 }).map((_, index) => (
                    <Icon
                      key={index}
                      name="star"
                      size={12}
                      color={
                        index < review.rating ? colors.premium : colors.border
                      }
                      filled={index < review.rating}
                    />
                  ))}
                </View>
                <Text style={styles.reviewComment}>{review.comment}</Text>
              </Card>
            ))
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  roleNote: {
    ...typography.small,
    color: colors.textMuted,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    padding: spacing.md,
    lineHeight: 18,
  },
  container: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: spacing.xxl },
  loader: { marginTop: spacing.xxl * 2 },
  hero: {
    backgroundColor: colors.primaryDark,
    padding: spacing.xl,
    gap: spacing.md,
  },
  heroTop: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  avatar: { width: 68, height: 68, borderRadius: radius.lg },
  avatarFallback: {
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroText: { flex: 1, gap: 4 },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  name: { ...typography.h2, color: '#fff' },
  title: { ...typography.small, color: '#99f6e4', lineHeight: 18 },
  heroMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  heroMetaItem: { ...typography.small, color: '#ccfbf1' },
  heroPrice: { ...typography.bodyStrong, color: '#fff', marginLeft: 'auto' },
  verified: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  verifiedText: { ...typography.micro, color: colors.primaryLight },
  tabs: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tab: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    ...typography.smallStrong,
    color: colors.textMuted,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: { color: colors.primaryDark, borderBottomColor: colors.primary },
  section: { padding: spacing.lg, gap: spacing.md },
  bio: { ...typography.body, color: colors.text, lineHeight: 21 },
  experience: {
    ...typography.small,
    color: colors.textMuted,
    marginTop: spacing.sm,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  availability: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  availabilityDot: { width: 8, height: 8, borderRadius: 4 },
  availabilityText: { ...typography.small, color: colors.text },
  lockedCard: {
    backgroundColor: colors.primaryTint,
    borderColor: colors.primary,
  },
  lockedHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  lockedIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockedText: { flex: 1, gap: 3 },
  lockedTitle: { ...typography.bodyStrong, color: colors.text },
  lockedBody: { ...typography.micro, color: colors.textMuted, lineHeight: 16 },
  contactCard: { gap: spacing.xs },
  contactLink: { color: colors.primaryDark, fontWeight: '700' },
  contactHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  contactHeaderText: { ...typography.smallStrong, color: colors.success },
  contactRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  contactValue: { ...typography.body, color: colors.text, flex: 1 },
  bookBar: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  bookText: { gap: 2 },
  bookLabel: {
    ...typography.micro,
    color: colors.textMuted,
    textTransform: 'uppercase',
    fontWeight: '700',
  },
  bookValue: {
    ...typography.bodyStrong,
    color: colors.text,
    textTransform: 'capitalize',
  },
  contactLocked: {
    backgroundColor: colors.locked,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  contactLockedTitle: { ...typography.smallStrong, color: colors.premiumLight },
  contactLockedText: { ...typography.small, color: '#cbd5e1', lineHeight: 18 },
  reviewHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  reviewAuthor: { ...typography.smallStrong, color: colors.text },
  verifiedParent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.primaryLight,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  verifiedParentText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  stars: { flexDirection: 'row', gap: 2, marginVertical: 6 },
  reviewComment: {
    ...typography.small,
    color: colors.textMuted,
    lineHeight: 19,
  },
});
