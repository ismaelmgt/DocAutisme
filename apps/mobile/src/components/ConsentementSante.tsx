import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { Icon } from './Icon';

/**
 * Consentement explicite au traitement des données de santé (RGPD art. 9.2.a).
 *
 * Séparé de l'acceptation des conditions générales, décoché par défaut, et
 * recueilli au moment où la fiche est créée : c'est là que la donnée sensible
 * arrive. Un accord donné à l'inscription, alors que l'enfant n'est pas encore
 * déclaré, ne serait pas spécifique — donc pas valable pour l'article 9.
 */
export function ConsentementSante({
  accepte,
  onChange,
  erreur,
  urlPolitique = 'https://docautiste.fr/confidentialite',
}: {
  accepte: boolean;
  onChange: (valeur: boolean) => void;
  erreur?: string;
  urlPolitique?: string;
}) {
  return (
    <View style={styles.bloc}>
      <Pressable
        onPress={() => onChange(!accepte)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: accepte }}
        style={styles.ligne}
      >
        <View style={[styles.case, accepte && styles.caseOn]}>
          {accepte ? <Icon name="check" size={13} color="#fff" /> : null}
        </View>
        <Text style={styles.texte}>
          J’autorise l’enregistrement des informations de santé de mon enfant —
          diagnostic, besoins et notes — pour orienter ma recherche et informer
          les praticiens que je sollicite. Je peux retirer cet accord en
          supprimant cette fiche.
        </Text>
      </Pressable>

      <Text
        onPress={() => void Linking.openURL(urlPolitique)}
        accessibilityRole="link"
        style={styles.lien}
      >
        Lire la politique de confidentialité
      </Text>

      {erreur ? <Text style={styles.erreur}>{erreur}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bloc: {
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  ligne: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  case: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  caseOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  texte: { ...typography.small, color: colors.text, lineHeight: 18, flex: 1 },
  lien: { ...typography.smallStrong, color: colors.primary },
  erreur: { ...typography.micro, color: colors.danger },
});
