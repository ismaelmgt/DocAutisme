import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  APPROACHES,
  APPROACH_LABELS,
  CONSULTATION_TYPES,
  CONSULTATION_TYPE_LABELS,
  SPECIALIZATION_LABELS,
  type Approach,
  type ConsultationType,
} from '@paps/shared';
import { TAB_BAR_HEIGHT, colors, formatPrice, radius, spacing, typography } from '../theme/tokens';
import {
  useMySpecialist,
  usePracticeAgenda,
  useAvailabilityRules,
  useSetAutoConfirm,
  useUpdateSpecialist,
  useSpecialist,
} from '../api/hooks';
import { Button, Card, EmptyState, Field, SectionLabel } from '../components/ui';
import { Icon } from '../components/Icon';
import { CLAVIER } from '../components/clavier';

interface Props {
  onOpenAvailability: () => void;
}

/**
 * Ma fiche : ce que les familles voient, et comment les rendez-vous arrivent.
 *
 * Toute modification du texte éditorial repasse par la modération, ce qui
 * retire la fiche de l'annuaire en attendant — c'est dit avant d'enregistrer,
 * pas découvert après.
 */
export function PracticeProfileScreen({ onOpenAvailability }: Props) {
  const insets = useSafeAreaInsets();
  const { data: fiches, isLoading } = useMySpecialist(true);
  const specialist = fiches?.[0];


  const today = new Date().toISOString().slice(0, 10);
  const { data: agenda } = usePracticeAgenda(today, today, Boolean(specialist));
  const setAutoConfirm = useSetAutoConfirm();
  const update = useUpdateSpecialist(specialist?.id ?? '');

  const [bio, setBio] = useState('');
  const [rate, setRate] = useState('');
  const [accepting, setAccepting] = useState(true);
  const [approaches, setApproaches] = useState<Approach[]>([]);
  const [modes, setModes] = useState<ConsultationType[]>([]);
  const [fixe, setFixe] = useState('');
  const [portable, setPortable] = useState('');
  /**
   * Modes annoncés sans qu'aucune plage ne les ouvre.
   *
   * Déclarer « téléconsultation » sur sa fiche et n'ouvrir que du cabinet
   * promet aux familles un rendez-vous qu'elles ne pourront jamais prendre.
   */
  const { data: fiche } = useSpecialist(specialist?.id ?? '');
  const { data: rules } = useAvailabilityRules(true);
  const openedModes = new Set((rules ?? []).map(rule => rule.consultationType));
  const unopenedModes = modes.filter(type => !openedModes.has(type));
  const [loaded, setLoaded] = useState(false);

  // Une seule recopie : un rafraîchissement ne doit pas écraser la saisie.
  useEffect(() => {
    // On attend le détail : recopier avant lui viderait les deux numéros.
    if (loaded || !specialist || !fiche) return;
    setBio(specialist.bio);
    setRate(String(Math.round(specialist.hourlyRateCents / 100)));
    setAccepting(specialist.acceptingNewPatients);
    setApproaches([...specialist.approaches]);
    setModes([...specialist.consultationTypes]);
    setFixe(fiche.contact?.phone ?? '');
    setPortable(fiche.contact?.mobile ?? '');
    setLoaded(true);
  }, [specialist, fiche, loaded]);

  if (isLoading) {
    return <ActivityIndicator style={styles.loader} color={colors.primary} />;
  }
  if (!specialist) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <EmptyState
          title="Aucune fiche"
          message="Votre dossier de vérification doit être validé avant de publier une fiche."
        />
      </View>
    );
  }

  const toggle = <T,>(list: T[], value: T): T[] =>
    list.includes(value)
      ? list.filter(item => item !== value)
      : [...list, value];

  const save = () => {
    const cents = Math.round(Number(rate.replace(',', '.')) * 100);
    if (!Number.isFinite(cents) || cents < 0) {
      Alert.alert('Tarif invalide', 'Indiquez un montant en euros.');
      return;
    }
    if (modes.length === 0 || approaches.length === 0) {
      Alert.alert(
        'Fiche incomplète',
        'Indiquez au moins un mode de consultation et une approche.',
      );
      return;
    }
    // Une fiche d'annuaire sans aucun moyen d'appeler ne remplit pas son objet.
    if (fixe.trim() === '' && portable.trim() === '') {
      Alert.alert(
        'Aucun numéro',
        'Indiquez au moins un numéro, fixe ou portable, pour qu\u2019une famille puisse vous joindre.',
      );
      return;
    }

    const editorial = bio.trim() !== specialist.bio;
    const apply = () =>
      update.mutate(
        {
          bio: bio.trim(),
          hourlyRateCents: cents,
          acceptingNewPatients: accepting,
          approaches,
          consultationTypes: modes,
          phone: fixe.trim() || null,
          mobile: portable.trim() || null,
        },
        {
          onSuccess: () => Alert.alert('Fiche enregistrée'),
          onError: error =>
            Alert.alert('Enregistrement impossible', (error as Error).message),
        },
      );

    if (editorial) {
      Alert.alert(
        'Repasser par la modération ?',
        'Modifier votre présentation renvoie la fiche en validation : elle sort de l’annuaire le temps de l’examen, et personne ne peut réserver.',
        [
          { text: 'Annuler', style: 'cancel' },
          { text: 'Enregistrer quand même', onPress: apply },
        ],
      );
      return;
    }
    apply();
  };

  return (
    <ScrollView
      {...CLAVIER}
      style={[styles.container, { paddingTop: insets.top }]}
      contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + TAB_BAR_HEIGHT + spacing.lg },
        ]}
    >
      <Text style={styles.title}>Ma fiche</Text>

      <Card>
        <Text style={styles.name}>{specialist.displayName}</Text>
        <Text style={styles.subtitle}>
          {SPECIALIZATION_LABELS[specialist.specialization]} · {specialist.city}
        </Text>
        <View style={styles.statusRow}>
          <View
            style={[
              styles.dot,
              {
                backgroundColor: accepting ? colors.success : colors.textFaint,
              },
            ]}
          />
          <Text style={styles.statusText}>
            {specialist.experienceYears} ans d'expérience ·{' '}
            {specialist.reviewCount} avis
          </Text>
        </View>
      </Card>

      {/* Le réglage que le praticien vient chercher en premier. */}
      <Card>
        <View style={styles.switchRow}>
          <View style={styles.switchText}>
            <Text style={styles.switchTitle}>Confirmation automatique</Text>
            <Text style={styles.switchHint}>
              {agenda?.autoConfirm
                ? 'Les créneaux réservés sont confirmés sur-le-champ.'
                : 'Chaque demande attend votre validation.'}
            </Text>
          </View>
          <Switch
            value={agenda?.autoConfirm ?? false}
            onValueChange={value =>
              setAutoConfirm.mutate(value, {
                onError: error =>
                  Alert.alert('Impossible', (error as Error).message),
              })
            }
            trackColor={{ true: colors.primary, false: colors.borderStrong }}
          />
        </View>
      </Card>

      <Pressable
        onPress={onOpenAvailability}
        accessibilityRole="button"
        style={styles.link}
      >
        <Icon name="calendar" size={18} color={colors.primaryDark} />
        <View style={styles.linkText}>
          <Text style={styles.linkTitle}>Mes disponibilités</Text>
          <Text style={styles.linkHint}>
            Horaires de consultation, congés et fermetures
          </Text>
        </View>
        <Icon name="chevronRight" size={16} color={colors.textFaint} />
      </Pressable>

      <Card>
        <View style={styles.switchRow}>
          <View style={styles.switchText}>
            <Text style={styles.switchTitle}>
              J'accepte de nouveaux patients
            </Text>
            <Text style={styles.switchHint}>
              {accepting
                ? 'Votre fiche annonce que vous prenez des familles.'
                : 'Vos créneaux restent visibles mais ne sont plus réservables.'}
            </Text>
          </View>
          <Switch
            value={accepting}
            onValueChange={value => {
              // Cet interrupteur est jumeau de « Confirmation automatique » :
              // il doit donc s'enregistrer comme lui, sur-le-champ. Attendre
              // un bouton « Enregistrer » au bas de l'écran donnait
              // l'impression qu'il ne servait à rien.
              setAccepting(value);
              update.mutate(
                { acceptingNewPatients: value },
                {
                  onError: error => {
                    setAccepting(!value);
                    Alert.alert(
                      'Changement impossible',
                      (error as Error).message,
                    );
                  },
                },
              );
            }}
            disabled={update.isPending}
            trackColor={{ true: colors.primary, false: colors.borderStrong }}
          />
        </View>
      </Card>

      <Card>
        <SectionLabel>Présentation</SectionLabel>
        <TextInput
          value={bio}
          onChangeText={setBio}
          multiline
          placeholder="Votre pratique, vos publics, vos méthodes."
          placeholderTextColor={colors.textFaint}
          style={styles.bio}
        />
        <Text style={styles.counter}>
          {bio.trim().length} caractères (80 minimum)
        </Text>
      </Card>

      <Card>
        <SectionLabel>Tarif horaire</SectionLabel>
        <View style={styles.rateRow}>
          <TextInput
            value={rate}
            onChangeText={value => setRate(value.replace(/[^\d,.]/g, ''))}
            keyboardType="decimal-pad"
            style={styles.rate}
          />
          <Text style={styles.rateUnit}>
            € / heure · affiché{' '}
            {formatPrice(Math.round(Number(rate.replace(',', '.')) * 100) || 0)}
          </Text>
        </View>
      </Card>

      <Card>
        <SectionLabel>Coordonnées</SectionLabel>
        <Field
          label="Téléphone fixe"
          value={fixe}
          onChange={setFixe}
          placeholder="01 23 45 67 89"
          keyboardType="phone-pad"
        />
        <Field
          label="Portable"
          value={portable}
          onChange={setPortable}
          placeholder="06 12 34 56 78"
          keyboardType="phone-pad"
          aide="Fixe, portable, ou les deux — au moins un des deux est nécessaire."
        />

        <SectionLabel>Modes de consultation</SectionLabel>
        {unopenedModes.length > 0 ? (
          <View style={styles.warn}>
            <Icon name="calendar" size={14} color={colors.premiumDark} />
            <Text style={styles.warnText}>
              {unopenedModes
                .map(type => CONSULTATION_TYPE_LABELS[type])
                .join(', ')}{' '}
              : annoncé sur votre fiche, mais aucune plage n'est ouverte dans ce
              mode. Personne ne peut y réserver.
            </Text>
          </View>
        ) : null}
        <View style={styles.chipRow}>
          {CONSULTATION_TYPES.map(type => (
            <Choice
              key={type}
              label={CONSULTATION_TYPE_LABELS[type]}
              selected={modes.includes(type)}
              onPress={() => setModes(list => toggle(list, type))}
            />
          ))}
        </View>
      </Card>

      <Card>
        <SectionLabel>Approches &amp; méthodes</SectionLabel>
        <View style={styles.chipRow}>
          {APPROACHES.map(approach => (
            <Choice
              key={approach}
              label={APPROACH_LABELS[approach]}
              selected={approaches.includes(approach)}
              onPress={() => setApproaches(list => toggle(list, approach))}
            />
          ))}
        </View>
      </Card>

      <Button
        label="Enregistrer ma fiche"
        fullWidth
        loading={update.isPending}
        onPress={save}
      />
    </ScrollView>
  );
}

function Choice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      style={[styles.choice, selected && styles.choiceOn]}
    >
      <Text style={[styles.choiceText, selected && styles.choiceTextOn]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  warn: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: colors.premiumTint,
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  warnText: {
    ...typography.micro,
    color: colors.premiumDark,
    flex: 1,
    lineHeight: 16,
  },
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  loader: { marginTop: spacing.xxl * 2 },
  title: { ...typography.h1, color: colors.text },
  name: { ...typography.h2, color: colors.text },
  subtitle: { ...typography.small, color: colors.textMuted },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.sm,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { ...typography.micro, color: colors.textMuted },
  infoHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  planLabel: { ...typography.smallStrong, color: colors.primaryDark },
  feature: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 3,
  },
  featureText: { ...typography.small, color: colors.text, flex: 1 },
  period: {
    ...typography.micro,
    color: colors.textMuted,
    marginTop: spacing.xs,
  },
  billingNote: {
    ...typography.micro,
    color: colors.textFaint,
    lineHeight: 16,
    marginTop: 6,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  switchText: { flex: 1, gap: 2 },
  switchTitle: { ...typography.title, color: colors.text },
  switchHint: { ...typography.micro, color: colors.textMuted, lineHeight: 16 },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  linkText: { flex: 1, gap: 2 },
  linkTitle: { ...typography.title, color: colors.text },
  linkHint: { ...typography.micro, color: colors.textMuted },
  bio: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    minHeight: 140,
    textAlignVertical: 'top',
    ...typography.body,
    color: colors.text,
    lineHeight: 20,
  },
  counter: { ...typography.micro, color: colors.textFaint, marginTop: 6 },
  rateRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rate: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    width: 100,
    ...typography.bodyStrong,
    color: colors.text,
  },
  rateUnit: { ...typography.small, color: colors.textMuted, flex: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  choiceOn: {
    backgroundColor: colors.primaryTint,
    borderColor: colors.primary,
  },
  choiceText: { ...typography.small, color: colors.textMuted },
  choiceTextOn: { color: colors.primaryDark, fontWeight: '700' },
});
