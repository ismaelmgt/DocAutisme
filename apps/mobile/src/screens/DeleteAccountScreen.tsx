import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AuthUser } from '@paps/shared';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { useDeleteAccount, useDeletionNotice, useLogout } from '../api/hooks';
import { Button, Card, Field, SectionLabel } from '../components/ui';
import { Icon } from '../components/Icon';
import { CLAVIER } from '../components/clavier';

interface Props {
  user: AuthUser;
  onClose: () => void;
}

/** « 2026-10-21T… » → « 21/10/2026 », sans passer par un fuseau. */
function dateFr(iso: string): string {
  const [annee, mois, jour] = iso.slice(0, 10).split('-');
  return jour && mois && annee ? `${jour}/${mois}/${annee}` : iso;
}

/**
 * Suppression de compte (RGPD art. 17), dite avant d'être faite.
 *
 * L'écran n'affiche pas un avertissement générique mais l'état réel du compte,
 * servi par le serveur : combien de fiches enfant partent, combien de
 * rendez-vous sont annulés sur-le-champ, ce qui subsiste malgré tout et
 * pourquoi, et quels droits payés reviendront à une nouvelle inscription.
 * Demander de confirmer une suppression sans dire ce qu'elle emporte n'est pas
 * un consentement éclairé.
 */
export function DeleteAccountScreen({ user, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { data: avis, isLoading } = useDeletionNotice(true);
  const supprimer = useDeleteAccount();
  const logout = useLogout();

  const [confirmEmail, setConfirmEmail] = useState('');
  const [password, setPassword] = useState('');

  if (isLoading || !avis) {
    return <ActivityIndicator style={styles.loader} color={colors.primary} />;
  }

  const adresseOk =
    confirmEmail.trim().toLowerCase() === avis.adresseDeReclamation.toLowerCase();
  const pret = adresseOk && (!avis.motDePasseRequis || password.length > 0);

  const confirmer = () => {
    supprimer.mutate(
      {
        confirmEmail: confirmEmail.trim(),
        ...(avis.motDePasseRequis ? { password } : {}),
      },
      {
        // Le serveur a déjà révoqué les sessions : on vide la session locale
        // sans rappeler la route de déconnexion, qui répondrait 401.
        onSuccess: () => logout.mutate(),
        onError: error =>
          Alert.alert('Suppression impossible', (error as Error).message),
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
      <View style={styles.head}>
        <Text style={styles.title}>Supprimer mon compte</Text>
        <Pressable onPress={onClose} accessibilityRole="button" hitSlop={12}>
          <Icon name="close" size={22} color={colors.textMuted} />
        </Pressable>
      </View>

      <Card>
        <SectionLabel>Vous avez {avis.joursDeGrace} jours pour revenir</SectionLabel>
        <Text style={styles.texte}>
          Votre compte se ferme immédiatement, mais rien n'est détruit avant le{' '}
          <Text style={styles.fort}>{dateFr(avis.effacementLe)}</Text>. Vous
          reconnecter avec les mêmes identifiants avant cette date rétablit tout :
          fiches enfant, historique, réglages.
          {avis.rendezVousAnnules > 0
            ? ` À une exception près : les ${avis.rendezVousAnnules} rendez-vous annulés ne reviennent pas, le praticien ayant pu replacer le créneau.`
            : ''}
        </Text>
      </Card>

      {avis.restitue.length > 0 ? (
        <Card style={styles.credit}>
          <SectionLabel>Ce que vous avez payé vous reste dû</SectionLabel>
          {avis.restitue.map(droit => (
            <Text style={styles.puce} key={droit.libelle}>
              • <Text style={styles.fort}>{droit.libelle}</Text> — {droit.detail}
            </Text>
          ))}
          <Text style={styles.texte}>
            Jusqu'au <Text style={styles.fort}>{dateFr(avis.reclamableJusquAu)}</Text>,
            soit {avis.anneesDeReclamation} ans, recréer un compte avec l'adresse{' '}
            <Text style={styles.fort}>{avis.adresseDeReclamation}</Text> vous rend
            ces droits automatiquement.
          </Text>
          <Text style={styles.note}>
            Pour que ce soit possible, une empreinte chiffrée de cette adresse est
            conservée après l'effacement — elle ne permet ni de retrouver votre
            adresse, ni de vous écrire, et elle est détruite à cette même date.
          </Text>
        </Card>
      ) : null}

      {avis.supprime.length > 0 ? (
        <Card>
          <SectionLabel>Ce qui disparaît</SectionLabel>
          {avis.supprime.map(item => (
            <Text style={styles.puce} key={item.libelle}>
              • {item.libelle}
              {item.nombre > 1 ? ` × ${item.nombre}` : ''}
            </Text>
          ))}
        </Card>
      ) : null}

      {avis.conserve.length > 0 ? (
        <Card>
          <SectionLabel>Ce qui reste, et pourquoi</SectionLabel>
          {avis.conserve.map(item => (
            <Text style={styles.puce} key={item.libelle}>
              • <Text style={styles.fort}>{item.libelle}</Text> — {item.motif}
            </Text>
          ))}
        </Card>
      ) : null}

      <Card>
        <Field
          label={`Retapez ${avis.adresseDeReclamation} pour confirmer`}
          value={confirmEmail}
          onChange={setConfirmEmail}
          placeholder={user.email}
          keyboardType="email-address"
          autoCapitalize="none"
        />
        {avis.motDePasseRequis ? (
          <Field
            label="Mot de passe"
            value={password}
            onChange={setPassword}
            secureTextEntry
            autoCapitalize="none"
          />
        ) : null}
      </Card>

      <Button
        label="Supprimer mon compte"
        variant="danger"
        fullWidth
        disabled={!pret}
        loading={supprimer.isPending}
        onPress={confirmer}
      />
      <Button label="Annuler" variant="outline" fullWidth onPress={onClose} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md },
  loader: { marginTop: spacing.xxl * 2 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { ...typography.h1, color: colors.text },
  texte: {
    ...typography.small,
    color: colors.text,
    lineHeight: 19,
    marginTop: 4,
  },
  fort: { ...typography.smallStrong, color: colors.text },
  puce: {
    ...typography.small,
    color: colors.text,
    lineHeight: 19,
    marginTop: 4,
  },
  note: {
    ...typography.micro,
    color: colors.textMuted,
    lineHeight: 16,
    marginTop: spacing.sm,
  },
  // La seule bonne nouvelle du lot : on la distingue du reste, qui énumère
  // des pertes.
  credit: {
    backgroundColor: colors.primaryTint,
    borderWidth: 1,
    borderColor: colors.primaryLight,
    borderRadius: radius.md,
  },
});
