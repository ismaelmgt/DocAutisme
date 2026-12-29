import {
  APPROACH_LABELS,
  CHILD_NEED_LABELS,
  MATCH_WEIGHTS,
  NEED_TO_APPROACHES,
  NEED_TO_SPECIALIZATIONS,
  SPECIALIZATION_LABELS,
  type Approach,
  type ChildNeed,
  type Specialization,
} from '@paps/shared';

export interface ChildContext {
  needs: ChildNeed[];
  approachesTried: Approach[];
  firstName: string;
}

export interface MatchResult {
  score: number;
  reasons: string[];
}

/**
 * Pertinence d'un praticien au regard d'un enfant.
 *
 * Le classement s'explique : chaque point marqué produit une phrase que le
 * parent lit sur la fiche. Un score sans justification serait un oracle, et
 * une famille qui cherche de l'aide n'a pas à faire confiance sur parole.
 *
 * Volontairement simple — une correspondance entre besoins déclarés et
 * spécialités, pas une recommandation clinique. Le praticien reste le seul à
 * juger de ce qui convient.
 */
export function scoreFor(
  specialist: {
    specialization: Specialization;
    approaches: Approach[];
    acceptingNewPatients: boolean;
  },
  child: ChildContext,
): MatchResult {
  let score = 0;
  const reasons: string[] = [];

  for (const need of child.needs) {
    if (NEED_TO_SPECIALIZATIONS[need].includes(specialist.specialization)) {
      score += MATCH_WEIGHTS.SPECIALIZATION_PER_NEED;
      reasons.push(
        `${SPECIALIZATION_LABELS[specialist.specialization]} — pour ${CHILD_NEED_LABELS[
          need
        ].toLowerCase()}`,
      );
    }

    const matching = specialist.approaches.filter((approach) =>
      NEED_TO_APPROACHES[need].includes(approach),
    );
    for (const approach of matching) {
      score += MATCH_WEIGHTS.APPROACH_PER_NEED;
    }
    if (matching.length > 0) {
      reasons.push(
        `Pratique ${matching.map((a) => APPROACH_LABELS[a]).join(', ')} pour ${CHILD_NEED_LABELS[
          need
        ].toLowerCase()}`,
      );
    }
  }

  const untried = specialist.approaches.filter(
    (approach) => !child.approachesTried.includes(approach),
  );
  if (child.approachesTried.length > 0) {
    if (untried.length === 0) {
      score += MATCH_WEIGHTS.ALL_APPROACHES_TRIED;
      reasons.push(`Approches déjà suivies avec ${child.firstName}`);
    } else {
      score += MATCH_WEIGHTS.NEW_APPROACH;
      reasons.push(
        `${untried.map((a) => APPROACH_LABELS[a]).join(', ')} — pas encore essayé`,
      );
    }
  }

  if (!specialist.acceptingNewPatients) {
    score += MATCH_WEIGHTS.NOT_ACCEPTING;
    reasons.push("N'accepte pas de nouveaux patients pour le moment");
  }

  // Deux raisons identiques n'apportent rien : un besoin et une approche
  // peuvent produire la même phrase.
  return { score, reasons: [...new Set(reasons)] };
}
