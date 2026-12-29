import { Alert, Platform } from 'react-native';
import AddCalendarEvent from 'react-native-add-calendar-event';
import {
  APPOINTMENT_PURPOSE_LABELS,
  CONSULTATION_TYPE_LABELS,
  type AppointmentSummaryDto,
} from '@paps/shared';

/**
 * Ajout d'un rendez-vous à l'agenda du téléphone.
 *
 * Le module ouvre la fiche « nouvel événement » du système : c'est
 * l'utilisateur qui valide, dans son propre calendrier, avec ses propres
 * réglages d'alerte. L'application n'écrit jamais rien à son insu, et n'a donc
 * pas besoin d'un accès permanent au calendrier.
 */
export async function addAppointmentToPhoneCalendar(
  appointment: AppointmentSummaryDto,
): Promise<void> {
  const title = `${appointment.specialist.displayName} — ${
    APPOINTMENT_PURPOSE_LABELS[appointment.purpose]
  }`;

  try {
    await AddCalendarEvent.presentEventCreatingDialog({
      title,
      startDate: appointment.startsAt,
      endDate: appointment.endsAt,
      location: appointment.specialist.city,
      notes: [
        CONSULTATION_TYPE_LABELS[appointment.consultationType],
        appointment.child ? `Pour ${appointment.child.firstName}` : null,
        appointment.parentNote,
      ]
        .filter(Boolean)
        .join('\n'),
      // Android n'affiche la fiche que si on lui donne le fuseau.
      ...(Platform.OS === 'android'
        ? { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }
        : {}),
    });
  } catch {
    // Un refus d'accès au calendrier n'est pas une panne : on l'explique.
    Alert.alert(
      'Ajout impossible',
      "Autorisez l'accès au calendrier dans les réglages de votre téléphone pour y ajouter vos rendez-vous.",
    );
  }
}
