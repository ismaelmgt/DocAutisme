import React, { useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  PARENT_RELATIONSHIP_LABELS,
  accountIdentitySchema,
  emailChangeSchema,
  parentProfileSchema,
  passwordChangeSchema,
  type AuthUser,
} from '@paps/shared';
import { colors, spacing, typography } from '../theme/tokens';
import {
  useChangeEmail,
  useChangePassword,
  useIdentity,
  useLogout,
  useParentProfile,
  useSaveParentProfile,
  useUnlinkGoogleIdentity,
  useUpdateIdentity,
} from '../api/hooks';
import { Button, Card, Field, ReadRow, SectionLabel } from '../components/ui';
import { BlocReglage } from '../components/BlocReglage';
import { Icon } from '../components/Icon';
import {
  EMPTY_IDENTITY,
  ParentIdentityForm,
  fromIsoDate,
  toIsoDate,
  type ParentIdentityValues,
} from '../components/ParentIdentityForm';
import { CLAVIER } from '../components/clavier';

interface Props {
  user: AuthUser;
  onClose: () => void;
  onOpenChildren: () => void;
  onOpenCalendar: () => void;
  onDeleteAccount: () => void;
}

/** Les erreurs de champ du serveur priment : lui seul sait ce qui cloche. */
function champsEnErreur(cause: unknown, repli: string): Record<string, string> {
  const fields = (cause as { fields?: Record<string, string[]> }).fields;
  if (fields) {
    return Object.fromEntries(
      Object.entries(fields).map(([clef, messages]) => [clef, messages[0] ?? '']),
    );
  }
  return { [repli]: (cause as Error).message };
}

function issues(
  liste: { path: (string | number)[]; message: string }[],
): Record<string, string> {
  return Object.fromEntries(
    liste.map(issue => [String(issue.path[0] ?? '_'), issue.message]),
  );
}

/**
 * Paramètres : tout au même endroit.
 *
 * L'app dispersait ces réglages dans sept écrans qui se remplaçaient l'un
 * l'autre — on ne savait plus d'où l'on venait ni ce qui restait à voir, et le
 * site, lui, présente une seule page. Ici une seule liste, des sections de même
 * forme, et une seule zone pressable par section.
 *
 * Deux exceptions restent des écrans à part, et pour une raison : l'agenda
 * porte un parcours d'autorisation Google entier, et la suppression de compte
 * doit afficher un état des lieux complet avant toute confirmation. Les inclure
 * ici noierait le reste.
 */
export function SettingsScreen({
  user,
  onClose,
  onOpenChildren,
  onOpenCalendar,
  onDeleteAccount,
}: Props) {
  const insets = useSafeAreaInsets();
  const isParent = user.role === 'PARENT';

  const { data: identity } = useIdentity(true);
  const { data: profile } = useParentProfile(isParent);
  const logout = useLogout();

  return (
    <ScrollView
      {...CLAVIER}
      style={[styles.container, { paddingTop: insets.top }]}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + spacing.xxl },
      ]}
    >
      <View style={styles.head}>
        <View>
          <Text style={styles.title}>Paramètres</Text>
          <Text style={styles.role}>
            {user.role === 'PARENT'
              ? 'Compte parent'
              : user.role === 'PRO'
                ? 'Compte praticien'
                : 'Administration'}
          </Text>
        </View>
        <Pressable onPress={onClose} accessibilityRole="button" hitSlop={12}>
          <Icon name="close" size={22} color={colors.textMuted} />
        </Pressable>
      </View>

      <Text style={styles.groupe}>Mon compte</Text>
      <SectionIdentite user={user} />
      <SectionAdresse user={user} hasPassword={identity?.hasPassword ?? true} />
      <SectionMotDePasse />
      {identity?.googleLinked ? (
        <SectionGoogle
          email={identity.googleEmail}
          peutDelier={identity.canUnlinkGoogle}
        />
      ) : null}

      {isParent ? (
        <>
          <Text style={styles.groupe}>Ma famille</Text>
          <SectionProfilCivil />
          <Lien
            titre="Mes enfants"
            chapeau={
              profile
                ? 'Prénom, date de naissance, besoins : c’est cette fiche qui oriente l’annuaire.'
                : undefined
            }
            onPress={onOpenChildren}
          />
        </>
      ) : null}

      <Text style={styles.groupe}>Agenda</Text>
      <Lien
        titre="Agenda Google et partages"
        chapeau="Vos rendez-vous écrits dans un agenda dédié, jamais ailleurs."
        onPress={onOpenCalendar}
      />

      <Text style={styles.groupe}>Mon compte, la fin</Text>
      <Button
        label="Se déconnecter"
        variant="outline"
        fullWidth
        onPress={() => logout.mutate()}
      />
      <Text
        onPress={onDeleteAccount}
        accessibilityRole="button"
        style={styles.supprimer}
      >
        Supprimer mon compte
      </Text>
    </ScrollView>
  );
}

/** Une section qui ouvre un écran plutôt qu'un formulaire. */
function Lien({
  titre,
  chapeau,
  onPress,
}: {
  titre: string;
  chapeau?: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button">
      <Card>
        <View style={styles.lienRow}>
          <View style={styles.lienTexte}>
            <SectionLabel>{titre}</SectionLabel>
            {chapeau ? <Text style={styles.chapeau}>{chapeau}</Text> : null}
          </View>
          <Icon name="chevronRight" size={18} color={colors.textFaint} />
        </View>
      </Card>
    </Pressable>
  );
}

// ─── Identité ─────────────────────────────────────────────────────────────────

/**
 * Nom affiché et téléphone.
 *
 * Droit de rectification (RGPD art. 16) : une donnée inexacte doit pouvoir être
 * corrigée sans passer par un support. Le nom affiché est ce que voient les
 * praticiens quand ils reçoivent une demande.
 */
function SectionIdentite({ user }: { user: AuthUser }) {
  const modifier = useUpdateIdentity();
  // Un praticien porte son nom sur sa fiche publique, et c'est celui-là que
  // voient les familles. Le proposer aussi ici offrait deux points d'entrée
  // pour une seule identité, donc deux façons de la laisser diverger.
  const nomSurLaFiche = user.role === 'PRO';
  const [nom, setNom] = useState(user.displayName);
  const [telephone, setTelephone] = useState(user.phone ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    setNom(user.displayName);
    setTelephone(user.phone ?? '');
  }, [user.displayName, user.phone]);

  return (
    <BlocReglage
      titre="Identité"
      chapeau="Ce que voient les praticiens et les familles."
      quoi={nomSurLaFiche ? 'mon téléphone' : 'mon nom'}
      peutEnregistrer={nom.trim().length >= 2}
      lecture={
        <>
          <ReadRow label="Nom affiché" value={user.displayName} />
          {nomSurLaFiche ? (
            <Text style={styles.ailleurs}>Se modifie dans « Ma fiche ».</Text>
          ) : null}
          <ReadRow label="Téléphone" value={user.phone} />
        </>
      }
      edition={
        <>
          {nomSurLaFiche ? null : (
            <Field
              label="Nom affiché"
              value={nom}
              onChange={setNom}
              placeholder="Prénom Nom"
              error={errors.displayName}
            />
          )}
          <Field
            label="Téléphone"
            value={telephone}
            onChange={setTelephone}
            placeholder="0612345678"
            keyboardType="phone-pad"
            error={errors.phone}
          />
        </>
      }
      onEnregistrer={async () => {
        const parsed = accountIdentitySchema.safeParse({
          displayName: nom.trim(),
          ...(telephone.trim() ? { phone: telephone.trim() } : {}),
        });
        if (!parsed.success) {
          setErrors(issues(parsed.error.issues));
          throw new Error('Vérifiez les champs signalés.');
        }
        setErrors({});
        await modifier.mutateAsync(parsed.data);
      }}
    />
  );
}

// ─── Adresse électronique ─────────────────────────────────────────────────────

function SectionAdresse({
  user,
  hasPassword,
}: {
  user: AuthUser;
  hasPassword: boolean;
}) {
  const changer = useChangeEmail();
  const [email, setEmail] = useState(user.email);
  const [motDePasse, setMotDePasse] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => setEmail(user.email), [user.email]);

  return (
    <BlocReglage
      titre="Adresse électronique"
      chapeau="Elle sert à vous connecter et à vous écrire."
      quoi="mon adresse"
      peutEnregistrer={email !== user.email && (!hasPassword || motDePasse.length > 0)}
      lecture={<ReadRow label="Adresse" value={user.email} />}
      edition={
        <>
          <Field
            label="Adresse électronique"
            value={email}
            onChange={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            error={errors.email}
          />
          {hasPassword ? (
            <Field
              label="Mot de passe, pour confirmer"
              value={motDePasse}
              onChange={setMotDePasse}
              secureTextEntry
              autoCapitalize="none"
              error={errors.currentPassword}
            />
          ) : null}
        </>
      }
      onEnregistrer={async () => {
        const parsed = emailChangeSchema.safeParse({
          email: email.trim(),
          ...(hasPassword ? { currentPassword: motDePasse } : {}),
        });
        if (!parsed.success) {
          setErrors(issues(parsed.error.issues));
          throw new Error('Vérifiez les champs signalés.');
        }
        setErrors({});
        try {
          await changer.mutateAsync(parsed.data);
          setMotDePasse('');
        } catch (cause) {
          setErrors(champsEnErreur(cause, 'currentPassword'));
          throw cause;
        }
      }}
    />
  );
}

// ─── Mot de passe ─────────────────────────────────────────────────────────────

/**
 * Le mot de passe n'a pas d'état de lecture : il n'y a rien à afficher.
 * Il garde donc sa forme de formulaire simple.
 */
function SectionMotDePasse() {
  const changer = useChangePassword();
  const [actuel, setActuel] = useState('');
  const [nouveau, setNouveau] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [ouvert, setOuvert] = useState(false);

  const soumettre = () => {
    const parsed = passwordChangeSchema.safeParse({
      currentPassword: actuel,
      newPassword: nouveau,
    });
    if (!parsed.success) {
      setErrors(issues(parsed.error.issues));
      return;
    }
    setErrors({});
    changer.mutate(parsed.data, {
      onSuccess: () => {
        setActuel('');
        setNouveau('');
        setOuvert(false);
        Alert.alert(
          'Mot de passe changé',
          'Vos autres appareils ont été déconnectés. Celui-ci reste connecté.',
        );
      },
      onError: cause => setErrors(champsEnErreur(cause, 'currentPassword')),
    });
  };

  return (
    <Card>
      <View style={styles.lienRow}>
        <View style={styles.lienTexte}>
          <SectionLabel>Mot de passe</SectionLabel>
        </View>
        {ouvert ? null : (
          <Text
            onPress={() => setOuvert(true)}
            accessibilityRole="button"
            style={styles.lien}
          >
            Changer
          </Text>
        )}
      </View>

      {ouvert ? (
        <View style={styles.corps}>
          <Field
            label="Mot de passe actuel"
            value={actuel}
            onChange={setActuel}
            secureTextEntry
            autoCapitalize="none"
            error={errors.currentPassword}
          />
          <Field
            label="Nouveau mot de passe"
            value={nouveau}
            onChange={setNouveau}
            secureTextEntry
            autoCapitalize="none"
            error={errors.newPassword}
          />
          <Button
            label="Changer"
            fullWidth
            loading={changer.isPending}
            onPress={soumettre}
          />
          <Button
            label="Annuler"
            variant="outline"
            fullWidth
            onPress={() => setOuvert(false)}
            style={styles.annuler}
          />
        </View>
      ) : null}
    </Card>
  );
}

// ─── Google ───────────────────────────────────────────────────────────────────

function SectionGoogle({
  email,
  peutDelier,
}: {
  email: string | null;
  peutDelier: boolean;
}) {
  const delier = useUnlinkGoogleIdentity();

  return (
    <Card>
      <SectionLabel>Connexion avec Google</SectionLabel>
      <Text style={styles.chapeau}>
        Distincte de l’agenda, qui est un lien à part.
      </Text>
      <View style={styles.corps}>
        <ReadRow label="Compte lié" value={email} />
        {peutDelier ? (
          <Button
            label={delier.isPending ? 'Dissociation…' : 'Ne plus se connecter avec Google'}
            variant="outline"
            fullWidth
            loading={delier.isPending}
            onPress={() =>
              delier.mutate(undefined, {
                onError: cause =>
                  Alert.alert('Dissociation impossible', (cause as Error).message),
              })
            }
            style={styles.annuler}
          />
        ) : (
          <Text style={styles.note}>
            Définissez d’abord un mot de passe : sans lui, dissocier Google vous
            empêcherait de vous connecter.
          </Text>
        )}
      </View>
    </Card>
  );
}

// ─── Identité civile ──────────────────────────────────────────────────────────

function SectionProfilCivil() {
  const { data: profil } = useParentProfile(true);
  const enregistrer = useSaveParentProfile();
  const [values, setValues] = useState<ParentIdentityValues>(EMPTY_IDENTITY);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!profil) return;
    setValues({
      firstName: profil.firstName,
      lastName: profil.lastName,
      birthDate: fromIsoDate(profil.birthDate),
      relationship: profil.relationship,
      addressLine: profil.addressLine,
      postalCode: profil.postalCode,
      city: profil.city,
    });
  }, [profil]);

  return (
    <BlocReglage
      titre="Identité civile"
      chapeau="Ce que la loi rattache au titulaire du compte. Corrigible à tout moment."
      quoi="mes informations"
      lecture={
        <>
          <ReadRow
            label="Identité"
            value={profil ? `${profil.firstName} ${profil.lastName}` : null}
          />
          <ReadRow
            label="Date de naissance"
            value={profil ? fromIsoDate(profil.birthDate) : null}
          />
          <ReadRow
            label="Lien avec l’enfant"
            value={profil ? PARENT_RELATIONSHIP_LABELS[profil.relationship] : null}
          />
          <ReadRow label="Adresse" value={profil?.addressLine ?? null} />
          <ReadRow
            label="Ville"
            value={profil ? `${profil.postalCode} ${profil.city}` : null}
          />
        </>
      }
      edition={
        <ParentIdentityForm
          values={values}
          onChange={setValues}
          errors={errors}
        />
      }
      onEnregistrer={async () => {
        const parsed = parentProfileSchema.safeParse({
          ...values,
          birthDate: toIsoDate(values.birthDate),
        });
        if (!parsed.success) {
          const next = issues(parsed.error.issues);
          if (toIsoDate(values.birthDate) === '') {
            next.birthDate = 'Date attendue au format JJ/MM/AAAA';
          }
          setErrors(next);
          throw new Error('Vérifiez les champs signalés.');
        }
        setErrors({});
        await enregistrer.mutateAsync(parsed.data);
      }}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md },
  head: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  title: { ...typography.h1, color: colors.text },
  role: { ...typography.small, color: colors.textMuted, marginTop: 2 },
  groupe: {
    ...typography.micro,
    color: colors.textFaint,
    textTransform: 'uppercase',
    fontWeight: '700',
    letterSpacing: 1,
    marginTop: spacing.sm,
  },
  chapeau: { ...typography.micro, color: colors.textMuted, lineHeight: 16 },
  ailleurs: {
    ...typography.micro,
    color: colors.textMuted,
    fontStyle: 'italic',
    marginTop: 2,
  },
  lien: { ...typography.smallStrong, color: colors.primary },
  lienRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  lienTexte: { flex: 1, gap: 2 },
  corps: { marginTop: spacing.sm },
  annuler: { marginTop: spacing.xs },
  note: {
    ...typography.micro,
    color: colors.textMuted,
    lineHeight: 16,
    marginTop: spacing.sm,
  },
  supprimer: {
    ...typography.smallStrong,
    color: colors.danger,
    alignSelf: 'center',
    marginTop: spacing.xs,
  },
});
