import React, { useState } from 'react';
import {
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { useLogin } from '../api/hooks';
import { Button, Card, SectionLabel } from '../components/ui';
import { CLAVIER } from '../components/clavier';

interface Props {
  onGoToRegister: () => void;
}

/**
 * Porte d'entrée de l'application.
 *
 * Rien n'est visible avant d'être connecté : l'annuaire affiche des praticiens
 * de santé pour enfants, et l'agenda comme les fiches patients n'ont aucun
 * sens sans identité. Tant qu'on n'est pas entré, il n'y a que cet écran.
 */
export function SignInScreen({ onGoToRegister }: Props) {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const login = useLogin();

  const submit = () => {
    if (!email.trim() || !password) {
      Alert.alert(
        'Champs manquants',
        'Renseignez votre email et votre mot de passe.',
      );
      return;
    }
    login.mutate(
      { email: email.trim(), password },
      {
        onError: error =>
          Alert.alert('Connexion impossible', (error as Error).message),
      },
    );
  };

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
        <Text style={styles.title}>Bienvenue</Text>
        <Text style={styles.subtitle}>
          Connectez-vous pour trouver un praticien, prendre rendez-vous et
          suivre votre accompagnement.
        </Text>
      </View>

      <Card>
        <SectionLabel>Connexion</SectionLabel>
        <TextInput
          value={email}
          onChangeText={setEmail}
          placeholder="Adresse email"
          placeholderTextColor={colors.textFaint}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          style={styles.input}
        />
        <TextInput
          value={password}
          onChangeText={setPassword}
          placeholder="Mot de passe"
          placeholderTextColor={colors.textFaint}
          secureTextEntry
          style={styles.input}
          onSubmitEditing={submit}
        />
        <Button
          label="Se connecter"
          fullWidth
          loading={login.isPending}
          onPress={submit}
          style={styles.submit}
        />
        <Button
          label="Créer un compte"
          variant="outline"
          fullWidth
          onPress={onGoToRegister}
          style={styles.submit}
        />
      </Card>

      <Card style={styles.devCard}>
        <SectionLabel>Comptes de développement</SectionLabel>
        {[
          { label: 'Parent', email: 'marie.dupont@example.fr' },
          { label: 'Parent (fiche complète)', email: 'parent.abonne@example.fr' },
          { label: 'Professionnel', email: 'elodie.martin@ortho-autisme.fr' },
          { label: 'Administrateur', email: 'admin@paps.fr' },
        ].map(account => (
          <Text
            key={account.email}
            onPress={() => {
              setEmail(account.email);
              setPassword('PapsDev2026!');
            }}
            accessibilityRole="button"
            style={styles.devAccount}
          >
            <Text style={styles.devAccountLabel}>{account.label}</Text>
            {'  '}
            {account.email}
          </Text>
        ))}
        <Text style={styles.devPassword}>
          Mot de passe commun : PapsDev2026!
        </Text>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  brand: { width: 190, height: 144, alignSelf: 'center' },
  intro: { gap: 4 },
  title: { ...typography.h1, color: colors.text },
  subtitle: { ...typography.small, color: colors.textMuted, lineHeight: 19 },
  input: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    marginBottom: spacing.sm,
    ...typography.body,
    color: colors.text,
  },
  submit: { marginTop: spacing.xs },
  devCard: { backgroundColor: colors.surfaceMuted },
  devAccount: {
    ...typography.small,
    color: colors.textMuted,
    paddingVertical: 6,
  },
  devAccountLabel: { fontWeight: '700', color: colors.text },
  devPassword: {
    ...typography.micro,
    color: colors.textFaint,
    marginTop: spacing.sm,
  },
});
