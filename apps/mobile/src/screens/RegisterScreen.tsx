import React, { useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { registerSchema, type Role } from '@paps/shared';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { ApiRequestError } from '../api/client';
import { useRegister } from '../api/hooks';
import { Button, Card, SectionLabel } from '../components/ui';
import {
  EMPTY_IDENTITY,
  ParentIdentityForm,
  toIsoDate,
  type ParentIdentityValues,
} from '../components/ParentIdentityForm';
import { Icon } from '../components/Icon';
import { CLAVIER } from '../components/clavier';

interface Props {
  onRegistered: (role: Role) => void;
  onGoToLogin: () => void;
  /** Rôle choisi à la première ouverture : on ne le redemande pas. */
  initialRole?: 'PARENT' | 'PRO';
}

/**
 * Création de compte.
 *
 * Le formulaire est validé par `registerSchema`, le schéma que l'API applique
 * aussi : les règles ne peuvent pas diverger, et l'utilisateur voit l'erreur
 * avant l'aller-retour réseau. Les messages du serveur restent la référence
 * pour ce que seul lui sait (email déjà pris).
 */
export function RegisterScreen({
  onRegistered,
  onGoToLogin,
  initialRole,
}: Props) {
  const insets = useSafeAreaInsets();
  const register = useRegister();

  const [role, setRole] = useState<'PARENT' | 'PRO'>(initialRole ?? 'PARENT');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [identity, setIdentity] =
    useState<ParentIdentityValues>(EMPTY_IDENTITY);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = () => {
    const parsed = registerSchema.safeParse({
      email,
      password,
      displayName,
      role,
      acceptedTerms: accepted,
      // Un praticien n'a pas de fiche parent : son parcours est la vérification
      // professionnelle, demandée après l'inscription.
      profile:
        role === 'PARENT'
          ? { ...identity, birthDate: toIsoDate(identity.birthDate) }
          : undefined,
    });

    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        // Les erreurs de la fiche remontent sous `profile.<champ>` : on les
        // rattache au champ lui-même pour les afficher au bon endroit.
        const path = issue.path;
        const key = String(
          path[0] === 'profile' && path.length > 1 ? path[1] : path[0] ?? '_',
        );
        next[key] ??= issue.message;
      }
      // Une date incomplète produit une erreur de type illisible : on la nomme.
      if (role === 'PARENT' && toIsoDate(identity.birthDate) === '') {
        next.birthDate = 'Date attendue au format JJ/MM/AAAA';
      }
      setErrors(next);
      return;
    }

    setErrors({});
    register.mutate(parsed.data, {
      onSuccess: response => onRegistered(response.user.role),
      onError: error => {
        if (
          error instanceof ApiRequestError &&
          error.code === 'EMAIL_ALREADY_USED'
        ) {
          setErrors({ email: error.message });
          return;
        }
        Alert.alert('Inscription impossible', (error as Error).message);
      },
    });
  };

  /** Barème indicatif : longueur, puis variété des caractères. */
  const strength = (() => {
    if (password.length === 0) return 0;
    let score = password.length >= 10 ? 1 : 0;
    if (password.length >= 14) score += 1;
    if (/[^a-zA-Z]/.test(password) && /[a-zA-Z]/.test(password)) score += 1;
    return Math.min(score, 3);
  })();

  return (
    <ScrollView
      {...CLAVIER}
      style={[styles.container, { paddingTop: insets.top }]}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: insets.bottom + spacing.xxl },
      ]}
    >
      <Image
        source={require('../../assets/brand/logo-lockup.png')}
        style={styles.brand}
        resizeMode="contain"
        accessibilityLabel="Doc Autiste"
      />

      <View style={styles.intro}>
        <Text style={styles.title}>Créer votre compte</Text>
        <Text style={styles.subtitle}>
          Trois minutes, et vous pouvez contacter un praticien.
        </Text>
      </View>

      <View style={styles.segmented}>
        {(['PARENT', 'PRO'] as const).map(value => (
          <Pressable
            key={value}
            onPress={() => setRole(value)}
            accessibilityRole="button"
            accessibilityState={{ selected: role === value }}
            style={[styles.segment, role === value && styles.segmentActive]}
          >
            <Text
              style={[
                styles.segmentText,
                role === value && styles.segmentTextActive,
              ]}
            >
              {value === 'PARENT' ? 'Je suis parent' : 'Je suis praticien'}
            </Text>
          </Pressable>
        ))}
      </View>

      <Card>
        <Field
          label="Votre nom"
          value={displayName}
          onChange={setDisplayName}
          placeholder="Marie Dupont"
          error={errors.displayName}
        />
        <Field
          label="Adresse email"
          value={email}
          onChange={setEmail}
          placeholder="marie.dupont@exemple.fr"
          keyboardType="email-address"
          error={errors.email}
        />
        <Field
          label="Mot de passe"
          value={password}
          onChange={setPassword}
          placeholder="10 caractères minimum"
          secure
          error={errors.password}
        />

        {password.length > 0 ? (
          <View style={styles.strengthRow}>
            {[0, 1, 2].map(index => (
              <View
                key={index}
                style={[
                  styles.strengthBar,
                  index < strength ? styles.strengthBarOn : null,
                ]}
              />
            ))}
            <Text style={styles.strengthLabel}>
              {strength >= 3
                ? 'Solide'
                : strength === 2
                ? 'Correct'
                : 'Trop faible'}
            </Text>
          </View>
        ) : null}
      </Card>

      {role === 'PARENT' ? (
        <Card>
          <View style={styles.identityHead}>
            <SectionLabel>Vos informations</SectionLabel>
            <Text style={styles.identityHint}>Obligatoires</Text>
          </View>
          <ParentIdentityForm
            values={identity}
            onChange={setIdentity}
            errors={errors}
          />
        </Card>
      ) : null}

      {role === 'PARENT' ? (
        <View style={styles.gift}>
          <Icon name="check" size={18} color={colors.primaryDark} />
          <View style={styles.giftText}>
            <Text style={styles.giftTitle}>Gratuit pour les familles</Text>
            <Text style={styles.giftBody}>
              Chercher, contacter et prendre rendez-vous ne coûte rien.
            </Text>
          </View>
        </View>
      ) : null}

      <Pressable
        onPress={() => setAccepted(value => !value)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: accepted }}
        style={styles.termsRow}
      >
        <View style={[styles.checkbox, accepted && styles.checkboxOn]}>
          {accepted ? <Icon name="check" size={13} color="#fff" /> : null}
        </View>
        <Text style={styles.termsText}>
          J'accepte les conditions d'utilisation et la politique de
          confidentialité, qui décrit le traitement des données de santé.
        </Text>
      </Pressable>
      {errors.acceptedTerms ? (
        <Text style={styles.error}>{errors.acceptedTerms}</Text>
      ) : null}

      <Button
        label="Créer mon compte"
        fullWidth
        loading={register.isPending}
        onPress={submit}
        style={styles.submit}
      />

      <Pressable
        onPress={onGoToLogin}
        accessibilityRole="button"
        style={styles.loginLink}
      >
        <Text style={styles.loginText}>
          Déjà inscrit ? <Text style={styles.loginStrong}>Se connecter</Text>
        </Text>
      </Pressable>
    </ScrollView>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  error,
  secure = false,
  keyboardType,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  error?: string;
  secure?: boolean;
  keyboardType?: 'email-address';
}) {
  return (
    <View style={styles.field}>
      <SectionLabel>{label}</SectionLabel>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.textFaint}
        secureTextEntry={secure}
        keyboardType={keyboardType}
        autoCapitalize={keyboardType === 'email-address' ? 'none' : 'words'}
        autoCorrect={false}
        style={[styles.input, error ? styles.inputError : null]}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  brand: { width: 190, height: 144, alignSelf: 'center' },
  intro: { gap: 4, marginTop: spacing.xs },
  title: { ...typography.h1, color: colors.text },
  subtitle: { ...typography.small, color: colors.textMuted },
  segmented: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 4,
    gap: 4,
  },
  segment: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  segmentActive: { backgroundColor: colors.surface },
  segmentText: {
    ...typography.small,
    color: colors.textMuted,
    fontWeight: '600',
  },
  segmentTextActive: { color: colors.text, fontWeight: '700' },
  field: { marginBottom: spacing.md },
  input: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 13,
    minHeight: 46,
    ...typography.body,
    color: colors.text,
  },
  inputError: { borderColor: colors.danger },
  error: { ...typography.micro, color: colors.danger, marginTop: 4 },
  strengthRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  strengthBar: {
    flex: 1,
    height: 4,
    borderRadius: 999,
    backgroundColor: colors.border,
  },
  strengthBarOn: { backgroundColor: colors.success },
  strengthLabel: { ...typography.micro, color: colors.textMuted },
  identityHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  identityHint: {
    ...typography.micro,
    color: colors.primaryDark,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  gift: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    backgroundColor: colors.primaryTint,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  giftText: { flex: 1, gap: 2 },
  giftTitle: { ...typography.smallStrong, color: colors.primaryDark },
  giftBody: { ...typography.micro, color: colors.primaryDark, lineHeight: 16 },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    minHeight: 44,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  termsText: {
    flex: 1,
    ...typography.micro,
    color: colors.textMuted,
    lineHeight: 17,
  },
  submit: { marginTop: spacing.xs },
  loginLink: { alignItems: 'center', minHeight: 44, justifyContent: 'center' },
  loginText: { ...typography.small, color: colors.textMuted },
  loginStrong: { fontWeight: '700', color: colors.primaryDark },
});
