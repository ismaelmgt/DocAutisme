import React, { useState, type ReactNode } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { colors, spacing, typography } from '../theme/tokens';
import { Button, Card, SectionLabel } from './ui';

/**
 * Une section de réglages : lecture par défaut, modification à la demande.
 *
 * L'état normal d'une donnée enregistrée est la lecture ; la modifier est un
 * acte que l'on demande. Le bouton vit sur la ligne du titre et nomme ce qu'il
 * ouvre — sur un écran qui compte six sections, savoir lequel on presse
 * importe, et un libellé « Modifier » seul ne le dit pas.
 *
 * Une seule zone pressable par section : superposer un texte cliquable dans
 * une carte elle-même cliquable rend la cible imprévisible au doigt.
 */
export function BlocReglage({
  titre,
  chapeau,
  quoi,
  lecture,
  edition,
  onEnregistrer,
  peutEnregistrer = true,
  enCours = false,
}: {
  titre: string;
  chapeau?: string;
  /** Complément du bouton : « mon nom », « mon adresse ». */
  quoi: string;
  lecture: ReactNode;
  edition: ReactNode;
  /**
   * Enregistre et rend la main. Une promesse tenue referme la section ; une
   * promesse rompue la laisse ouverte — on ne fait jamais disparaître un
   * formulaire dont la saisie n'est pas partie.
   */
  onEnregistrer: () => Promise<unknown>;
  peutEnregistrer?: boolean;
  enCours?: boolean;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [envoi, setEnvoi] = useState(false);

  const enregistrer = async () => {
    setEnvoi(true);
    try {
      await onEnregistrer();
      setOuvert(false);
    } catch (cause) {
      Alert.alert(
        'Enregistrement impossible',
        cause instanceof Error ? cause.message : 'Réessayez.',
      );
    } finally {
      setEnvoi(false);
    }
  };

  const occupe = envoi || enCours;

  return (
    <Card>
      <View style={styles.tete}>
        <View style={styles.teteTexte}>
          <SectionLabel>{titre}</SectionLabel>
          {chapeau ? <Text style={styles.chapeau}>{chapeau}</Text> : null}
        </View>
        {ouvert ? null : (
          <Text
            onPress={() => setOuvert(true)}
            accessibilityRole="button"
            accessibilityLabel={`Modifier ${quoi}`}
            style={styles.lien}
          >
            Modifier
          </Text>
        )}
      </View>

      {ouvert ? (
        <>
          <View style={styles.corps}>{edition}</View>
          <Button
            label="Enregistrer"
            fullWidth
            loading={occupe}
            disabled={!peutEnregistrer}
            onPress={() => void enregistrer()}
          />
          <Button
            label="Annuler"
            variant="outline"
            fullWidth
            onPress={() => setOuvert(false)}
            style={styles.annuler}
          />
        </>
      ) : (
        <View style={styles.corps}>{lecture}</View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  tete: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  teteTexte: { flex: 1, gap: 2 },
  chapeau: { ...typography.micro, color: colors.textMuted, lineHeight: 16 },
  lien: { ...typography.smallStrong, color: colors.primary },
  corps: { marginTop: spacing.sm },
  annuler: { marginTop: spacing.xs },
});
