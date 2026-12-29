import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { Icon } from './Icon';
import { SectionLabel } from './ui';
import { formatFrenchDate, fromIsoDate, toIsoDate } from './dates';
import { CLAVIER } from './clavier';

const MOIS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];
const MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const JOURS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

/** Majuscule sur la première lettre seulement : « Janvier », pas « Janvier 2021 » entier. */
function majusculeInitiale(texte: string): string {
  return texte.charAt(0).toUpperCase() + texte.slice(1);
}

/** Nombre de jours du mois, en comptant les années bissextiles. */
function joursDuMois(annee: number, mois: number): number {
  return new Date(annee, mois + 1, 0).getDate();
}

/** Position du 1er du mois dans une semaine qui commence le lundi. */
function decalage(annee: number, mois: number): number {
  return (new Date(annee, mois, 1).getDay() + 6) % 7;
}

function deuxChiffres(valeur: number): string {
  return String(valeur).padStart(2, '0');
}

type Etape = 'annee' | 'mois' | 'jour';

/**
 * Saisie d'une date, au clavier ou au calendrier.
 *
 * La valeur échangée est toujours en JJ/MM/AAAA : c'est la convention déjà
 * établie par les formulaires d'identité, et la changer aurait obligé à toucher
 * chaque appelant. La conversion vers l'ISO reste au moment de l'envoi.
 *
 * Le calendrier va de l'année au jour, et non l'inverse. Pour une date de
 * naissance c'est le seul ordre praticable : remonter quarante ans mois par
 * mois est inutilisable, alors que choisir l'année d'abord ne demande qu'un
 * défilement.
 */
export function DateField({
  label,
  value,
  onChange,
  error,
  /** Années proposées, comptées en arrière depuis l'année en cours. */
  anneesEnArriere = 100,
  placeholder = 'JJ/MM/AAAA',
}: {
  label: string;
  value: string;
  onChange: (french: string) => void;
  error?: string;
  anneesEnArriere?: number;
  placeholder?: string;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [etape, setEtape] = useState<Etape>('annee');
  const [annee, setAnnee] = useState<number | null>(null);
  const [mois, setMois] = useState<number | null>(null);

  const anneeCourante = new Date().getFullYear();
  const annees = useMemo(
    () => Array.from({ length: anneesEnArriere + 1 }, (_, i) => anneeCourante - i),
    [anneeCourante, anneesEnArriere],
  );

  const ouvrir = () => {
    // On repart de la date déjà saisie quand elle est complète, pour corriger
    // un jour sans avoir à resaisir l'année.
    const iso = toIsoDate(value);
    if (iso) {
      const [a, m] = iso.split('-').map(Number);
      setAnnee(a ?? null);
      setMois((m ?? 1) - 1);
      setEtape('jour');
    } else {
      setAnnee(null);
      setMois(null);
      setEtape('annee');
    }
    setOuvert(true);
  };

  const choisirJour = (jour: number) => {
    if (annee === null || mois === null) return;
    onChange(fromIsoDate(`${annee}-${deuxChiffres(mois + 1)}-${deuxChiffres(jour)}`));
    setOuvert(false);
  };

  return (
    <View style={styles.bloc}>
      <SectionLabel>{label}</SectionLabel>

      <View style={[styles.champ, error ? styles.champErreur : null]}>
        <TextInput
          value={value}
          onChangeText={saisie => onChange(formatFrenchDate(saisie, value))}
          placeholder={placeholder}
          placeholderTextColor={colors.textFaint}
          keyboardType="number-pad"
          maxLength={10}
          style={styles.saisie}
        />
        <Pressable
          onPress={ouvrir}
          accessibilityRole="button"
          accessibilityLabel="Choisir la date dans un calendrier"
          hitSlop={10}
          style={styles.bouton}
        >
          <Icon name="calendar" size={19} color={colors.primary} />
        </Pressable>
      </View>

      {error ? <Text style={styles.erreur}>{error}</Text> : null}

      <Modal visible={ouvert} transparent animationType="fade" onRequestClose={() => setOuvert(false)}>
        <Pressable style={styles.voile} onPress={() => setOuvert(false)}>
          <Pressable style={styles.feuille} onPress={event => event.stopPropagation()}>
            <View style={styles.entete}>
              <Pressable
                onPress={() => {
                  if (etape === 'jour') setEtape('mois');
                  else if (etape === 'mois') setEtape('annee');
                  else setOuvert(false);
                }}
                accessibilityRole="button"
                hitSlop={12}
              >
                <Icon
                  name={etape === 'annee' ? 'close' : 'chevronLeft'}
                  size={20}
                  color={colors.textMuted}
                />
              </Pressable>
              <Text style={styles.titre}>
                {etape === 'annee'
                  ? 'Année de naissance'
                  : etape === 'mois'
                    ? String(annee)
                    : `${majusculeInitiale(MOIS[mois ?? 0] ?? '')} ${annee}`}
              </Text>
              <View style={styles.espaceur} />
            </View>

            {etape === 'annee' ? (
              <ScrollView
      {...CLAVIER} style={styles.liste} contentContainerStyle={styles.listeContenu}>
                {annees.map(a => (
                  <Pressable
                    key={a}
                    onPress={() => {
                      setAnnee(a);
                      setEtape('mois');
                    }}
                    accessibilityRole="button"
                    style={[styles.ligne, a === annee && styles.ligneActive]}
                  >
                    <Text style={[styles.ligneTexte, a === annee && styles.ligneTexteActive]}>{a}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : etape === 'mois' ? (
              <View style={styles.grilleMois}>
                {MOIS_COURTS.map((nom, index) => (
                  <Pressable
                    key={nom + index}
                    onPress={() => {
                      setMois(index);
                      setEtape('jour');
                    }}
                    accessibilityRole="button"
                    style={[styles.caseMois, index === mois && styles.caseActive]}
                  >
                    <Text style={[styles.caseTexte, index === mois && styles.caseTexteActive]}>{nom}</Text>
                  </Pressable>
                ))}
              </View>
            ) : (
              <View>
                <View style={styles.enteteJours}>
                  {JOURS.map((jour, index) => (
                    <Text key={index} style={styles.jourLettre}>{jour}</Text>
                  ))}
                </View>
                <View style={styles.grilleJours}>
                  {Array.from({ length: decalage(annee ?? anneeCourante, mois ?? 0) }).map((_, i) => (
                    <View key={`vide-${i}`} style={styles.caseJour} />
                  ))}
                  {Array.from({ length: joursDuMois(annee ?? anneeCourante, mois ?? 0) }).map((_, i) => {
                    const jour = i + 1;
                    const choisi = toIsoDate(value) ===
                      `${annee}-${deuxChiffres((mois ?? 0) + 1)}-${deuxChiffres(jour)}`;
                    return (
                      <Pressable
                        key={jour}
                        onPress={() => choisirJour(jour)}
                        accessibilityRole="button"
                        style={[styles.caseJour, choisi && styles.caseActive]}
                      >
                        <Text style={[styles.jourTexte, choisi && styles.caseTexteActive]}>{jour}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  bloc: { gap: spacing.xs },
  champ: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingRight: spacing.md,
  },
  champErreur: { borderColor: colors.danger },
  saisie: {
    flex: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    color: colors.text,
    fontSize: 15,
  },
  bouton: { padding: spacing.xs },
  erreur: { ...typography.smallStrong, color: colors.danger },

  voile: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  feuille: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
    maxHeight: '75%',
  },
  entete: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titre: { ...typography.title, color: colors.text },
  espaceur: { width: 20 },

  liste: { maxHeight: 320 },
  listeContenu: { gap: 2 },
  ligne: { paddingVertical: spacing.md, borderRadius: radius.sm, alignItems: 'center' },
  ligneActive: { backgroundColor: colors.primaryLight },
  ligneTexte: { ...typography.body, color: colors.text },
  ligneTexteActive: { color: colors.primaryDark, fontWeight: '800' },

  grilleMois: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  caseMois: {
    width: '30%',
    flexGrow: 1,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
  },
  caseActive: { backgroundColor: colors.primary },
  caseTexte: { ...typography.small, color: colors.text },
  caseTexteActive: { color: '#fff', fontWeight: '800' },

  enteteJours: { flexDirection: 'row', marginBottom: spacing.xs },
  jourLettre: {
    flex: 1,
    textAlign: 'center',
    ...typography.smallStrong,
    color: colors.textFaint,
  },
  grilleJours: { flexDirection: 'row', flexWrap: 'wrap' },
  caseJour: {
    width: `${100 / 7}%`,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  jourTexte: { ...typography.body, color: colors.text },
});
