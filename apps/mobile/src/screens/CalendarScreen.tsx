import React, { useEffect, useState } from 'react';
import {
  Alert,
  BackHandler,
  Linking,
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
  RELATIVE_ROLES,
  RELATIVE_ROLE_LABELS,
  type AuthUser,
  type RelativeRole,
} from '@paps/shared';
import { colors, radius, spacing, typography } from '../theme/tokens';
import {
  useCalendarStatus,
  useChildren,
  useChildShares,
  useIdentity,
  useInviteShare,
  useReceivedShares,
  useResyncCalendar,
  useRevokeShare,
  useToggleCalendarSync,
  useUnlinkCalendar,
  useUnlinkGoogleIdentity,
  type CalendarShareDto,
} from '../api/hooks';
import { Button, Card, Chip, SectionLabel } from '../components/ui';
import { Icon } from '../components/Icon';
import { CLAVIER } from '../components/clavier';

interface Props {
  user: AuthUser;
  onDone: () => void;
  /** Adresse publique du site, où se fait la liaison avec Google. */
  siteUrl?: string;
}

/**
 * Âge du consentement numérique en France.
 *
 * RGPD article 8, transposé à l'article 45 de la loi Informatique et Libertés.
 * En dessous, l'enfant ne consent pas seul et n'a pas de compte Google
 * autonome : on invite un adulte à sa place.
 */
const DIGITAL_CONSENT_AGE = 15;

const SHARE_LABELS: Record<CalendarShareDto['status'], string> = {
  PENDING: 'Invitation envoyée',
  ACCEPTED: 'Reçoit les rendez-vous',
  DECLINED: 'Refusée',
  REVOKED: 'Retirée',
  EXPIRED: 'Expirée',
};

function ageFrom(birthDate: string): number {
  const born = new Date(birthDate);
  const now = new Date();
  let age = now.getFullYear() - born.getFullYear();
  const month = now.getMonth() - born.getMonth();
  if (month < 0 || (month === 0 && now.getDate() < born.getDate())) age -= 1;
  return age;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

// ─── Partages d'une fiche enfant ──────────────────────────────────────────────

function ChildShares({
  child,
}: {
  child: { id: string; firstName: string; birthDate: string };
}) {
  const { data: shares } = useChildShares(child.id);
  const invite = useInviteShare(child.id);
  const revoke = useRevokeShare(child.id);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<RelativeRole | null>(null);
  const [phone, setPhone] = useState('');
  const [asChild, setAsChild] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const age = ageFrom(child.birthDate);
  const mayBeOwnAccount = age >= DIGITAL_CONSENT_AGE;

  const send = () => {
    setError(null);
    invite.mutate(
      {
        email: email.trim(),
        name: name.trim() || undefined,
        role: role ?? undefined,
        phone: phone.trim() || undefined,
        isChildOwnAccount: asChild || undefined,
      },
      {
        onSuccess: () => {
          setEmail('');
          setName('');
          setRole(null);
          setPhone('');
          setAsChild(false);
          setOpen(false);
        },
        onError: (cause) => setError((cause as Error).message),
      },
    );
  };

  return (
    <Card>
      <View style={styles.rowBetween}>
        <Text style={styles.cardTitle}>
          {child.firstName} <Text style={styles.muted}>· {age} ans</Text>
        </Text>
        <Text
          onPress={() => {
            setError(null);
            setOpen((value) => !value);
          }}
          accessibilityRole="button"
          style={styles.link}
        >
          {open ? 'Fermer' : 'Inviter'}
        </Text>
      </View>

      {shares && shares.length > 0 ? (
        <View style={styles.shareList}>
          {shares.map((share) => (
            <View key={share.id} style={styles.share}>
              <View style={styles.shareBody}>
                <Text style={styles.shareWho}>
                  {share.invitedName ?? share.invitedEmail}
                  {share.invitedRole
                    ? ` · ${RELATIVE_ROLE_LABELS[share.invitedRole]}`
                    : ''}
                </Text>
                <Text style={styles.muted}>
                  {SHARE_LABELS[share.status]}
                  {share.status === 'ACCEPTED' && !share.recipientHasCalendar
                    ? ' · aucun agenda relié pour l’instant'
                    : ''}
                </Text>
              </View>
              <Text
                onPress={() =>
                  Alert.alert(
                    'Retirer le partage',
                    `${share.invitedName ?? share.invitedEmail} ne recevra plus les rendez-vous de ${child.firstName}, et ceux déjà posés seront retirés de son agenda.`,
                    [
                      { text: 'Annuler', style: 'cancel' },
                      {
                        text: 'Retirer',
                        style: 'destructive',
                        onPress: () => revoke.mutate(share.id),
                      },
                    ],
                  )
                }
                accessibilityRole="button"
                style={styles.linkDanger}
              >
                Retirer
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.muted}>
          Personne d’autre ne reçoit les rendez-vous de {child.firstName}.
        </Text>
      )}

      {open ? (
        <View style={styles.form}>
          <Text style={styles.label}>Adresse Google de la personne</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="autre.parent@example.fr"
            placeholderTextColor={colors.textFaint}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
          />

          <Text style={styles.label}>Son nom (facultatif)</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            autoCorrect={false}
          />

          {/* Une liste de partages qui n'affiche que des adresses devient
              illisible dès la troisième : le rôle dit d'un mot pourquoi cette
              personne reçoit les rendez-vous. */}
          <Text style={styles.label}>Qui est-ce pour {child.firstName} ?</Text>
          <View style={styles.roles}>
            {RELATIVE_ROLES.map((valeur) => (
              <Chip
                key={valeur}
                label={RELATIVE_ROLE_LABELS[valeur]}
                selected={role === valeur}
                onPress={() => setRole((actuel) => (actuel === valeur ? null : valeur))}
              />
            ))}
          </View>

          <Text style={styles.label}>Son téléphone (facultatif)</Text>
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={setPhone}
            placeholder="0612345678"
            placeholderTextColor={colors.textFaint}
            keyboardType="phone-pad"
            autoCorrect={false}
          />

          {mayBeOwnAccount ? (
            <Pressable
              style={styles.check}
              onPress={() => setAsChild((value) => !value)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: asChild }}
            >
              <View style={[styles.box, asChild && styles.boxOn]}>
                {asChild ? <Icon name="check" size={13} color="#fff" /> : null}
              </View>
              <Text style={styles.checkText}>C’est l’adresse de {child.firstName}</Text>
            </Pressable>
          ) : (
            <Text style={styles.note}>
              En dessous de {DIGITAL_CONSENT_AGE} ans, {child.firstName} ne peut pas donner seul son
              accord et n’a pas de compte Google autonome. Invitez l’autre parent ou un proche : les
              rendez-vous apparaîtront dans leur agenda.
            </Text>
          )}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Button
            label={invite.isPending ? 'Envoi…' : 'Envoyer l’invitation'}
            onPress={send}
            disabled={invite.isPending || email.trim().length === 0}
          />
          <Text style={styles.muted}>
            La personne reçoit un courriel. Rien n’est partagé tant qu’elle n’a pas accepté.
          </Text>
        </View>
      ) : null}
    </Card>
  );
}

// ─── Écran ────────────────────────────────────────────────────────────────────

export function CalendarScreen({ user, onDone, siteUrl = 'https://docautiste.fr' }: Props) {
  const insets = useSafeAreaInsets();
  const isParent = user.role === 'PARENT';

  const { data: status } = useCalendarStatus(true);
  const { data: identity } = useIdentity(true);
  const { data: children } = useChildren(isParent);
  const { data: received } = useReceivedShares(true);
  const toggle = useToggleCalendarSync();
  const resync = useResyncCalendar();
  const unlink = useUnlinkCalendar();
  const unlinkGoogle = useUnlinkGoogleIdentity();
  const revoke = useRevokeShare();

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onDone();
      return true;
    });
    return () => sub.remove();
  }, [onDone]);

  const confirmUnlink = () =>
    Alert.alert(
      'Dissocier l’agenda',
      'L’agenda « Doc Autiste » sera supprimé de votre compte Google, avec les rendez-vous qu’il contient. Vos rendez-vous eux-mêmes ne sont pas annulés.',
      [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Dissocier', style: 'destructive', onPress: () => unlink.mutate() },
      ],
    );

  return (
    <ScrollView
      {...CLAVIER}
      style={[styles.container, { paddingTop: insets.top }]}
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
    >
      <View style={styles.head}>
        <Text style={styles.title}>Agenda</Text>
        <Pressable onPress={onDone} accessibilityRole="button" hitSlop={12}>
          <Icon name="close" size={22} color={colors.textMuted} />
        </Pressable>
      </View>

      <Text style={styles.intro}>
        {isParent
          ? 'Retrouvez vos rendez-vous dans votre agenda Google, et choisissez qui d’autre reçoit ceux de vos enfants.'
          : 'Retrouvez vos consultations dans votre agenda Google, sans les ressaisir.'}
      </Text>

      <SectionLabel>Agenda Google</SectionLabel>
      <Card>
        {!status ? (
          <Text style={styles.muted}>Chargement…</Text>
        ) : !status.configured ? (
          <>
            <Text style={styles.muted}>
              Une fois activée, chaque rendez-vous — pris, confirmé, déplacé ou annulé — se posera
              tout seul dans un agenda dédié « Doc Autiste » de votre compte Google. Vous pourrez
              en retirer un rendez-vous précis, suspendre la synchronisation, ou tout dissocier.
            </Text>
            <Text style={styles.note}>
              Pas encore activée sur ce serveur : elle attend des identifiants Google.
            </Text>
          </>
        ) : !status.linked ? (
          <>
            <Text style={styles.muted}>
              Vos rendez-vous apparaîtront dans un agenda dédié « Doc Autiste », créé dans votre
              compte Google. L’application n’écrit jamais dans vos autres agendas et ne les lit pas.
            </Text>
            <Button
              label="Relier un compte Google"
              onPress={() => Linking.openURL(`${siteUrl}/parametres`)}
            />
            <Text style={styles.muted}>
              La liaison se fait sur le site, dans le navigateur : c’est là que Google renvoie après
              votre accord. Revenez ensuite ici, l’agenda apparaîtra relié.
            </Text>
          </>
        ) : (
          <>
            <View style={styles.rowBetween}>
              <View style={styles.shareBody}>
                <Text style={styles.cardTitle}>{status.googleEmail}</Text>
                <Text style={styles.muted}>
                  {status.syncedCount} rendez-vous dans l’agenda
                  {status.lastSyncedAt ? ` · mis à jour le ${formatDate(status.lastSyncedAt)}` : ''}
                </Text>
              </View>
              <Switch
                value={status.syncEnabled}
                disabled={toggle.isPending}
                onValueChange={(value) => toggle.mutate(value)}
                trackColor={{ true: colors.primary, false: colors.borderStrong }}
              />
            </View>

            {status.lastSyncError ? (
              <Text style={styles.error}>Dernière erreur : {status.lastSyncError}</Text>
            ) : null}

            <Button
              label={resync.isPending ? 'Mise à jour…' : 'Resynchroniser maintenant'}
              variant="outline"
              onPress={() => resync.mutate()}
              disabled={resync.isPending || !status.syncEnabled}
            />
            <Text onPress={confirmUnlink} accessibilityRole="button" style={styles.linkDanger}>
              Dissocier l’agenda
            </Text>
          </>
        )}
      </Card>

      {status?.configured || identity?.googleLinked ? (
        <>
      <SectionLabel>Connexion avec Google</SectionLabel>
      <Card>
        {identity?.googleLinked ? (
          <>
            <Text style={styles.cardTitle}>{identity.googleEmail}</Text>
            <Text style={styles.muted}>Vous pouvez vous connecter avec ce compte Google.</Text>
            {identity.canUnlinkGoogle ? (
              <>
                <Text
                  onPress={() =>
                    Alert.alert(
                      'Ne plus se connecter avec Google',
                      'Vous vous connecterez avec votre adresse et votre mot de passe. Votre agenda n’est pas touché : c’est un lien à part.',
                      [
                        { text: 'Annuler', style: 'cancel' },
                        { text: 'Dissocier', onPress: () => unlinkGoogle.mutate() },
                      ],
                    )
                  }
                  accessibilityRole="button"
                  style={styles.link}
                >
                  Ne plus se connecter avec Google
                </Text>
              </>
            ) : (
              <Text style={styles.note}>
                Définissez d’abord un mot de passe dans « Mes identifiants » : sans lui, dissocier
                Google vous empêcherait de vous connecter.
              </Text>
            )}
          </>
        ) : (
          <Text style={styles.muted}>
            Aucun compte Google n’est associé à votre connexion. Vous vous connectez avec votre
            adresse et votre mot de passe.
          </Text>
        )}
      </Card>
        </>
      ) : null}

      {isParent ? (
        <>
          <SectionLabel>Partager l’agenda d’un enfant</SectionLabel>
          {children && children.length > 0 ? (
            <>
              <Text style={styles.muted}>
                La personne invitée voit la date, le praticien et le type de consultation — rien
                d’autre du dossier.
              </Text>
              {children.map((child) => (
                <ChildShares key={child.id} child={child} />
              ))}
            </>
          ) : (
            <Card>
              <Text style={styles.muted}>
                L’autre parent, un proche ou un accompagnant peut recevoir les rendez-vous d’un
                enfant dans son propre agenda. Il faut d’abord créer sa fiche, depuis « Mon compte ».
              </Text>
            </Card>
          )}
        </>
      ) : null}

      {received && received.length > 0 ? (
        <>
          <SectionLabel>Ce que l’on vous partage</SectionLabel>
          {received.map((share) => (
            <Card key={share.id}>
              <View style={styles.rowBetween}>
                <View style={styles.shareBody}>
                  <Text style={styles.cardTitle}>Rendez-vous de {share.childFirstName}</Text>
                  <Text style={styles.muted}>Partagé par {share.invitedEmail}</Text>
                </View>
                <Text
                  onPress={() => revoke.mutate(share.id)}
                  accessibilityRole="button"
                  style={styles.linkDanger}
                >
                  Ne plus recevoir
                </Text>
              </View>
            </Card>
          ))}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  title: { ...typography.h1, color: colors.text },
  intro: { ...typography.small, color: colors.textMuted, lineHeight: 19, marginBottom: spacing.xs },

  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  cardTitle: { ...typography.title, color: colors.text },
  muted: { ...typography.small, color: colors.textMuted, lineHeight: 18 },

  note: {
    ...typography.small,
    color: colors.premiumDark,
    backgroundColor: colors.premiumTint,
    borderRadius: radius.md,
    padding: spacing.md,
    lineHeight: 18,
  },
  error: { ...typography.smallStrong, color: colors.danger },

  link: { ...typography.smallStrong, color: colors.primary },
  linkDanger: { ...typography.smallStrong, color: colors.danger },

  roles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: spacing.sm },
  form: { gap: spacing.sm, marginTop: spacing.sm },
  label: { ...typography.smallStrong, color: colors.textMuted },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 15,
  },

  check: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  box: {
    width: 20,
    height: 20,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  checkText: { ...typography.small, color: colors.text },

  shareList: { gap: spacing.sm, marginTop: spacing.xs },
  share: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  shareBody: { flex: 1, gap: 2 },
  shareWho: { ...typography.smallStrong, color: colors.text },
});
