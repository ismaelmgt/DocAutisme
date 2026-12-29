import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { WEEKDAY_LABELS, type AvailabilityExceptionInput } from '@paps/shared';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { Button, SectionLabel } from './ui';
import { Icon } from './Icon';
import { DateField } from './DateField';
import { toIsoDate } from './dates';
import { CLAVIER } from './clavier';

const JOURS = [1, 2, 3, 4, 5, 6, 7] as const;

type Forme = 'journee' | 'periode' | 'chaqueSemaine';

/**
 * Fermer une journée, une période, ou un jour chaque semaine.
 *
 * Le calendrier de l'écran ferme aussi une journée d'un geste, et c'est le
 * chemin le plus court quand on a la date sous les yeux. Mais quelqu'un qui
 * vient poser une fermeture cherche ici, pas là : ne proposer que la période et
 * la récurrence l'obligeait à deviner que le cas simple se traite ailleurs.
 * Les trois formes sont donc au même endroit, comme sur le site.
 *
 * Le serveur se charge de dérouler les dates d'un lot.
 */
export function FermetureSheet({
  visible,
  onClose,
  onValider,
  enCours,
}: {
  visible: boolean;
  onClose: () => void;
  onValider: (input: AvailabilityExceptionInput) => void;
  enCours: boolean;
}) {
  const [forme, setForme] = useState<Forme>('journee');
  const [debut, setDebut] = useState('');
  const [fin, setFin] = useState('');
  const [jours, setJours] = useState<number[]>([]);
  const [motif, setMotif] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);

  const basculer = (jour: number) =>
    setJours(precedent =>
      precedent.includes(jour) ? precedent.filter(j => j !== jour) : [...precedent, jour],
    );

  const valider = () => {
    setErreur(null);
    const debutIso = toIsoDate(debut);
    // Une journée seule se termine le jour même : on ne demande pas deux fois
    // la même date.
    const finIso = forme === 'journee' ? debutIso : toIsoDate(fin);
    if (!debutIso) {
      setErreur('Indiquez la date, au format JJ/MM/AAAA.');
      return;
    }
    if (!finIso) {
      setErreur('Indiquez la date de fin, au format JJ/MM/AAAA.');
      return;
    }
    if (forme === 'chaqueSemaine' && jours.length === 0) {
      setErreur('Choisissez au moins un jour de la semaine.');
      return;
    }
    onValider({
      date: new Date(debutIso),
      // Pas d'échéance pour une journée seule : le serveur refuse une
      // récurrence sans fin, mais n'attend pas de borne pour un jour unique.
      ...(forme === 'journee' ? {} : { until: new Date(finIso) }),
      isOpening: false,
      reason: motif.trim() || undefined,
      ...(forme === 'chaqueSemaine'
        ? { weekdays: jours as AvailabilityExceptionInput['weekdays'] }
        : {}),
    } as AvailabilityExceptionInput);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.voile}>
        <View style={styles.feuille}>
          <View style={styles.entete}>
            <Text style={styles.titre}>Fermer</Text>
            <Pressable onPress={onClose} accessibilityRole="button" hitSlop={12}>
              <Icon name="close" size={22} color={colors.textMuted} />
            </Pressable>
          </View>

          <ScrollView
      {...CLAVIER} contentContainerStyle={styles.contenu}>
            <View style={styles.formes}>
              {([
                ['journee', 'Une journée'],
                ['periode', 'Une période'],
                ['chaqueSemaine', 'Chaque semaine'],
              ] as const).map(([valeur, libelle]) => {
                const actif = forme === valeur;
                return (
                  <Pressable
                    key={valeur}
                    onPress={() => {
                      setForme(valeur);
                      setErreur(null);
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: actif }}
                    style={[styles.forme, actif && styles.formeActive]}
                  >
                    <Text style={[styles.formeTexte, actif && styles.formeTexteActif]}>
                      {libelle}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <DateField
              label={forme === 'journee' ? 'Date' : 'À partir du'}
              value={debut}
              onChange={setDebut}
              anneesEnArriere={0}
            />
            {forme === 'journee' ? null : (
              <DateField label="Jusqu’au" value={fin} onChange={setFin} anneesEnArriere={0} />
            )}

            {forme === 'chaqueSemaine' ? (
              <View style={styles.bloc}>
                <SectionLabel>Jours concernés</SectionLabel>
                <View style={styles.jours}>
                  {JOURS.map(jour => {
                    const actif = jours.includes(jour);
                    return (
                      <Pressable
                        key={jour}
                        onPress={() => basculer(jour)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: actif }}
                        style={[styles.jour, actif && styles.jourActif]}
                      >
                        <Text style={[styles.jourTexte, actif && styles.jourTexteActif]}>
                          {WEEKDAY_LABELS[jour].slice(0, 3)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            <View style={styles.bloc}>
              <SectionLabel>Motif (facultatif)</SectionLabel>
              <TextInput
                value={motif}
                onChangeText={setMotif}
                placeholder="Congés"
                placeholderTextColor={colors.textFaint}
                style={styles.saisie}
              />
            </View>

            <Text style={styles.aide}>
              {forme === 'periode'
                ? 'Toutes les journées de l’intervalle sont retirées de vos créneaux.'
                : 'Seuls les jours cochés sont retirés, chaque semaine jusqu’à la date de fin.'}
            </Text>

            {erreur ? <Text style={styles.erreur}>{erreur}</Text> : null}

            <Button
              label={enCours ? 'Enregistrement…' : 'Enregistrer la fermeture'}
              onPress={valider}
              disabled={enCours}
            />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  voile: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  feuille: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    maxHeight: '88%',
  },
  entete: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  titre: { ...typography.title, color: colors.text },
  contenu: { padding: spacing.lg, gap: spacing.md },

  formes: { flexDirection: 'row', gap: spacing.sm },
  forme: {
    flex: 1,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
  },
  formeActive: { backgroundColor: colors.primary },
  formeTexte: { ...typography.smallStrong, color: colors.text },
  formeTexteActif: { color: '#fff' },

  bloc: { gap: spacing.xs },
  jours: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  jour: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
  },
  jourActif: { backgroundColor: colors.primary },
  jourTexte: { ...typography.small, color: colors.text },
  jourTexteActif: { color: '#fff', fontWeight: '800' },

  saisie: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 15,
  },
  aide: { ...typography.small, color: colors.textMuted, lineHeight: 18 },
  erreur: { ...typography.smallStrong, color: colors.danger },
});
