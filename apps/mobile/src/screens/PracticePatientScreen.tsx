import React from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  APPOINTMENT_PURPOSE_LABELS,
  APPOINTMENT_STATUS_LABELS,
  CHILD_NEED_LABELS,
  CONSULTATION_TYPE_LABELS,
  DIAGNOSIS_STATUS_LABELS,
  PARENT_RELATIONSHIP_LABELS,
} from '@paps/shared';
import { colors, spacing, typography } from '../theme/tokens';
import { useClosePathway, usePracticePatient } from '../api/hooks';
import { Button, Card, Chip, EmptyState, SectionLabel } from '../components/ui';
import { PathwayCard } from '../components/PathwayCard';
import { Icon } from '../components/Icon';
import { CLAVIER } from '../components/clavier';

interface Props {
  parentId: string;
  onOpenThread: (conversationId: string, name: string) => void;
}

/**
 * Fiche d'un patient.
 *
 * Tout ce que le praticien doit avoir sous les yeux avant une séance :
 * qui contacter, quel enfant, où en est le diagnostic, ce qui a déjà eu lieu.
 */
export function PracticePatientScreen({ parentId, onOpenThread }: Props) {
  const insets = useSafeAreaInsets();
  const { data, isLoading } = usePracticePatient(parentId);
  const close = useClosePathway();

  if (isLoading) {
    return <ActivityIndicator style={styles.loader} color={colors.primary} />;
  }
  if (!data) {
    return (
      <EmptyState
        title="Patient introuvable"
        message="Cette fiche n'existe plus."
      />
    );
  }

  const upcoming = data.appointments.filter(
    item => item.status === 'CONFIRMED' || item.status === 'PENDING',
  );

  return (
    <ScrollView
      {...CLAVIER} style={styles.container} contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + spacing.xxl },
      ]}>
      <Card>
        <SectionLabel>Contact</SectionLabel>
        <Text style={styles.name}>
          {data.profile ? fullName(data) : data.displayName}
        </Text>
        {data.profile ? (
          <Text style={styles.relationship}>
            {PARENT_RELATIONSHIP_LABELS[data.profile.relationship]}
          </Text>
        ) : null}

        <View style={styles.contactRow}>
          <Icon name="mail" size={15} color={colors.primaryDark} />
          <Text style={styles.contactValue}>{data.email}</Text>
        </View>
        {data.phone ? (
          <View style={styles.contactRow}>
            <Icon name="phone" size={15} color={colors.primaryDark} />
            <Text
              style={[styles.contactValue, styles.link]}
              onPress={() => void Linking.openURL(`tel:${data.phone}`)}
            >
              {data.phone}
            </Text>
          </View>
        ) : null}
        {data.profile?.addressLine ? (
          <View style={styles.contactRow}>
            <Icon name="mapPin" size={15} color={colors.primaryDark} />
            <Text style={styles.contactValue}>
              {data.profile.addressLine}, {data.profile.postalCode}{' '}
              {data.profile.city}
            </Text>
          </View>
        ) : data.profile ? (
          <View style={styles.contactRow}>
            <Icon name="mapPin" size={15} color={colors.textFaint} />
            <Text style={styles.contactMuted}>
              {data.profile.city} — l’adresse complète ne s’ouvre que pour un
              rendez-vous à domicile.
            </Text>
          </View>
        ) : null}

        {data.conversationId ? (
          <Button
            label="Ouvrir la discussion"
            icon="message"
            variant="outline"
            fullWidth
            onPress={() => onOpenThread(data.conversationId!, data.displayName)}
            style={styles.threadButton}
          />
        ) : null}
      </Card>

      <Card>
        <SectionLabel>
          {data.children.length > 1 ? 'Enfants suivis' : 'Enfant suivi'}
        </SectionLabel>
        {data.children.length === 0 ? (
          <Text style={styles.empty}>
            Aucune fiche enfant renseignée par la famille.
          </Text>
        ) : (
          data.children.map(child => (
            <View key={child.id} style={styles.child}>
              <View style={styles.childHead}>
                <Text style={styles.childName}>{child.firstName}</Text>
                <Text style={styles.childAge}>{child.ageLabel}</Text>
              </View>
              <Text style={styles.childBirth}>
                Né(e) le {dateFr(child.birthDate)}
              </Text>
              <Text style={styles.diagnosis}>
                {DIAGNOSIS_STATUS_LABELS[child.diagnosisStatus]}
              </Text>
              <View style={styles.chipRow}>
                {child.needs.map(need => (
                  <Chip
                    key={need}
                    label={CHILD_NEED_LABELS[need]}
                    tone="primary"
                  />
                ))}
              </View>
              {child.notes ? (
                <Text style={styles.childNotes}>{child.notes}</Text>
              ) : null}
            </View>
          ))
        )}
      </Card>

      {data.pathways.length > 0 ? (
        <View style={styles.pathways}>
          <SectionLabel>Prises en charge</SectionLabel>
          {data.pathways.map(pathway => (
            <View key={pathway.id} style={styles.pathway}>
              <PathwayCard pathway={pathway} side="PRO" />
              {pathway.status === 'ACTIVE' ? (
                <Button
                  label="Clore ce suivi"
                  variant="outline"
                  fullWidth
                  loading={close.isPending}
                  onPress={() =>
                    Alert.alert(
                      'Clore ce suivi ?',
                      `${pathway.child.firstName} — ${pathway.summary}. Les séances déjà réservées ne sont pas annulées.`,
                      [
                        { text: 'Garder ouvert', style: 'cancel' },
                        {
                          text: 'Objectifs atteints',
                          onPress: () =>
                            close.mutate(
                              { id: pathway.id, status: 'COMPLETED' },
                              {
                                onError: error =>
                                  Alert.alert(
                                    'Impossible',
                                    (error as Error).message,
                                  ),
                              },
                            ),
                        },
                        {
                          text: 'Suivi interrompu',
                          style: 'destructive',
                          onPress: () =>
                            close.mutate(
                              { id: pathway.id, status: 'INTERRUPTED' },
                              {
                                onError: error =>
                                  Alert.alert(
                                    'Impossible',
                                    (error as Error).message,
                                  ),
                              },
                            ),
                        },
                      ],
                    )
                  }
                />
              ) : null}
            </View>
          ))}
        </View>
      ) : null}

      <Card>
        <SectionLabel>Rendez-vous</SectionLabel>
        <Text style={styles.counts}>
          {data.appointments.length} au total · {upcoming.length} à venir
        </Text>
        {data.appointments.map(item => {
          const past = new Date(item.startsAt).getTime() < Date.now();
          return (
            <View key={item.id} style={styles.appointment}>
              <Text
                style={[styles.appointmentDate, past && styles.appointmentPast]}
              >
                {new Date(item.startsAt).toLocaleString('fr-FR', {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </Text>
              <Text style={styles.appointmentMeta}>
                {APPOINTMENT_PURPOSE_LABELS[item.purpose]} ·{' '}
                {CONSULTATION_TYPE_LABELS[item.consultationType]} ·{' '}
                {APPOINTMENT_STATUS_LABELS[item.status]}
              </Text>
              {item.parentNote ? (
                <Text style={styles.appointmentNote}>
                  « {item.parentNote} »
                </Text>
              ) : null}
            </View>
          );
        })}
      </Card>
    </ScrollView>
  );
}

function fullName(data: {
  profile: { firstName: string; lastName: string } | null;
}): string {
  return data.profile
    ? `${data.profile.firstName} ${data.profile.lastName}`
    : '';
}

/** « 2019-03-08 » → « 08/03/2019 », sans passer par un fuseau. */
function dateFr(iso: string): string {
  const [annee, mois, jour] = iso.slice(0, 10).split('-');
  return jour && mois && annee ? `${jour}/${mois}/${annee}` : iso;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  loader: { marginTop: spacing.xxl * 2 },
  name: { ...typography.h2, color: colors.text },
  relationship: {
    ...typography.small,
    color: colors.textMuted,
    marginBottom: spacing.sm,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 5,
  },
  contactValue: { ...typography.body, color: colors.text, flex: 1 },
  link: { color: colors.primaryDark, fontWeight: '700' },
  threadButton: { marginTop: spacing.sm },
  empty: { ...typography.small, color: colors.textFaint, fontStyle: 'italic' },
  contactMuted: { ...typography.small, color: colors.textMuted, flexShrink: 1 },
  childBirth: { ...typography.micro, color: colors.textMuted, marginTop: 2 },
  child: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
    marginTop: spacing.sm,
    gap: 6,
  },
  childHead: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  childName: { ...typography.title, color: colors.text },
  childAge: { ...typography.small, color: colors.textMuted },
  diagnosis: {
    ...typography.small,
    color: colors.primaryDark,
    fontWeight: '700',
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  childNotes: { ...typography.small, color: colors.textMuted, lineHeight: 18 },
  pathways: { gap: spacing.sm },
  pathway: { gap: spacing.sm },
  counts: {
    ...typography.small,
    color: colors.textMuted,
    marginBottom: spacing.xs,
  },
  appointment: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
    marginTop: spacing.sm,
    gap: 2,
  },
  appointmentDate: {
    ...typography.smallStrong,
    color: colors.text,
    textTransform: 'capitalize',
  },
  appointmentPast: { color: colors.textMuted },
  appointmentMeta: { ...typography.micro, color: colors.textMuted },
  appointmentNote: {
    ...typography.micro,
    color: colors.textFaint,
    fontStyle: 'italic',
  },
});
