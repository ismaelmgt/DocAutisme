import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MessageDto } from '@paps/shared';
import { colors, radius, spacing, typography } from '../theme/tokens';
import {
  useDismissNotifications,
  useNotifications,
  useSendMessage,
  useThread,
} from '../api/hooks';
import { AppointmentCard } from '../components/AppointmentCard';
import { Icon } from '../components/Icon';

interface Props {
  conversationId: string;
  /** Repris de la liste : le nom s'affiche en tête de fil, plus en barre. */
  counterpartName: string;
}

/**
 * Fil de discussion.
 *
 * Un rendez-vous apparaît sous forme de carte, en lecture seule : il se prend
 * et s'annule depuis l'agenda, sur la grille du praticien. Le fil sert à
 * parler, pas à négocier une date.
 */
export function ThreadScreen({ conversationId, counterpartName }: Props) {
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState('');

  const { data, isLoading } = useThread(conversationId);
  const sendMessage = useSendMessage(conversationId);

  // Ouvrir le fil consomme la notification qui y menait : la garder dans le
  // centre après avoir lu le message n'annoncerait plus rien.
  const { data: notifications } = useNotifications();
  const dismiss = useDismissNotifications();
  const pending = (notifications ?? [])
    .filter(
      entry =>
        entry.targetType === 'CONVERSATION' && entry.targetId === conversationId,
    )
    .map(entry => entry.id)
    .join(',');

  useEffect(() => {
    if (!pending) return;
    dismiss.mutate(pending.split(','));
    // `dismiss` change d'identité à chaque rendu : la dépendance utile est la
    // liste des notifications concernées, réduite à une chaîne stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  if (isLoading || !data) {
    return <ActivityIndicator style={styles.loader} color={colors.primary} />;
  }

  const { conversation, messages } = data;

  const send = () => {
    const content = draft.trim();
    if (!content) return;
    setDraft('');
    sendMessage.mutate(
      { content },
      {
        onError: error => {
          setDraft(content);
          Alert.alert('Envoi impossible', (error as Error).message);
        },
      },
    );
  };

  const renderMessage = ({ item }: { item: MessageDto }) => {
    if (item.kind === 'APPOINTMENT' && item.appointment) {
      // Le fil garde la trace du rendez-vous tel qu'il était au moment du
      // message ; son état courant se lit dans l'agenda.
      const current = conversation.appointment;
      const isLatest = current !== null && current.id === item.appointment.id;
      return (
        <View style={styles.cardWrap}>
          <AppointmentCard
            appointment={isLatest ? current : item.appointment}
          />
        </View>
      );
    }

    return (
      <View
        style={[
          styles.bubbleRow,
          item.isMine ? styles.rowMine : styles.rowTheirs,
        ]}
      >
        <View
          style={[
            styles.bubble,
            item.isMine ? styles.bubbleMine : styles.bubbleTheirs,
          ]}
        >
          <Text style={[styles.text, item.isMine && styles.textMine]}>
            {item.content}
          </Text>
          <View style={styles.meta}>
            <Text style={[styles.time, item.isMine && styles.timeMine]}>
              {new Date(item.createdAt).toLocaleTimeString('fr-FR', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </Text>
            {item.isMine && item.readAt ? (
              <Icon name="check" size={11} color="#99f6e4" />
            ) : null}
          </View>
        </View>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 96 : 0}
    >
      <FlatList
        contentContainerStyle={styles.content}
        data={messages}
        keyExtractor={item => item.id}
        renderItem={renderMessage}
        ListHeaderComponent={
          <View style={styles.introBlock}>
            <Text style={styles.introName}>{counterpartName}</Text>
            <Text style={styles.intro}>{conversation.counterpart.subtitle}</Text>
          </View>
        }
      />

      <View
        style={[styles.composer, { paddingBottom: insets.bottom + spacing.sm }]}
      >
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={`Écrire à ${
            conversation.counterpart.displayName.split(' ')[0]
          }…`}
          placeholderTextColor={colors.textFaint}
          style={styles.input}
          multiline
        />
        <Pressable
          onPress={send}
          disabled={!draft.trim() || sendMessage.isPending}
          accessibilityRole="button"
          accessibilityLabel="Envoyer"
          style={[styles.send, !draft.trim() && styles.sendDisabled]}
        >
          <Icon name="message" size={18} color="#fff" />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  loader: { marginTop: spacing.xxl * 2 },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.lg },
  introBlock: { marginBottom: spacing.sm, gap: 2 },
  introName: {
    ...typography.title,
    color: colors.text,
    textAlign: 'center',
  },
  intro: {
    ...typography.micro,
    color: colors.textFaint,
    textAlign: 'center',
  },
  cardWrap: { marginVertical: spacing.xs },
  bubbleRow: { flexDirection: 'row' },
  rowMine: { justifyContent: 'flex-end' },
  rowTheirs: { justifyContent: 'flex-start' },
  bubble: {
    maxWidth: '82%',
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: 4,
  },
  bubbleMine: { backgroundColor: colors.primary, borderBottomRightRadius: 4 },
  bubbleTheirs: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomLeftRadius: 4,
  },
  text: { ...typography.body, color: colors.text, lineHeight: 20 },
  textMine: { color: '#fff' },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  time: { fontSize: 10, color: colors.textFaint },
  timeMine: { color: '#99f6e4' },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  input: {
    flex: 1,
    maxHeight: 120,
    minHeight: 44,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingTop: 12,
    paddingBottom: 12,
    ...typography.body,
    color: colors.text,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 999,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: { opacity: 0.4 },
});
