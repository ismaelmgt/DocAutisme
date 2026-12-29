import { useSyncExternalStore } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AccountDeletionNoticeDto,
  RelativeRole,
  RegisterInput,
  AuthResponse,
  AppointmentSummaryDto,
  AuthUser,
  ChildDto,
  ChildInput,
  ParentAgendaDto,
  ParentProfileDto,
  ParentProfileInput,
  ParentProfileUpdateInput,
  ConversationSummary,
  ConversationThread,
  CancellationInput,
  CarePathwayDetailDto,
  CarePathwaySummaryDto,
  ClosePathwayInput,
  OutcomeInput,
  ReminderDto,
  RescheduleInput,
  MessageDto,
  SendMessageInput,
  SlotsResponseDto,
  BookingInput,
  AvailabilityExceptionDto,
  AvailabilityExceptionInput,
  AvailabilityRuleDto,
  AvailabilityRuleInput,
  PatientRecordDto,
  PatientSummaryDto,
  PracticeAgendaDto,
  SpecialistPlan,
  SpecialistSubscriptionDto,
  SpecialistUpdateInput,
  EmailChangeInput,
  LoginInput,
  PasswordChangeInput,
  Paginated,
  SearchSpecialistsInput,
  SpecialistDetail,
  SpecialistSummary,
  NotificationDto,
} from '@paps/shared';
import {
  getAccessToken,
  logout,
  request,
  saveSession,
  subscribeSession,
  toQuery,
} from './client';

/** Filtres exposés à l'interface : sous-ensemble saisissable de la recherche. */
export type DirectoryFilters = Partial<
  Pick<
    SearchSpecialistsInput,
    | 'q'
    | 'location'
    | 'specialization'
    | 'approach'
    | 'consultationType'
    | 'onlyPremium'
    | 'acceptingOnly'
    | 'sortBy'
    | 'childId'
  >
>;

export const queryKeys = {
  specialists: (filters: DirectoryFilters) => ['specialists', filters] as const,
  specialist: (id: string) => ['specialist', id] as const,
  favorites: () => ['favorites'] as const,
  children: () => ['children'] as const,
  parentProfile: () => ['parent-profile'] as const,
  agenda: () => ['agenda'] as const,
  reminders: () => ['reminders'] as const,
  pathways: () => ['pathways'] as const,
  pathway: (id: string) => ['pathway', id] as const,
  practicePathways: (parentId?: string) =>
    ['practice-pathways', parentId ?? 'all'] as const,
  slots: (id: string, from: string, to: string) =>
    ['slots', id, from, to] as const,
  practiceAgenda: (from: string, to: string) =>
    ['practice-agenda', from, to] as const,
  practicePatients: () => ['practice-patients'] as const,
  practicePatient: (id: string) => ['practice-patient', id] as const,
  availability: () => ['availability'] as const,
  exceptions: () => ['availability-exceptions'] as const,
  mySpecialist: () => ['my-specialist'] as const,
  practiceSubscription: () => ['practice-subscription'] as const,
  conversations: () => ['conversations'] as const,
  thread: (id: string) => ['thread', id] as const,
  unread: () => ['unread'] as const,
  me: () => ['me'] as const,
  identity: () => ['identity'] as const,
  calendar: () => ['calendar'] as const,
  childShares: (childId: string) => ['child-shares', childId] as const,
  receivedShares: () => ['received-shares'] as const,
};

// ─── Annuaire ─────────────────────────────────────────────────────────────────

export function useSpecialists(filters: DirectoryFilters) {
  return useQuery({
    queryKey: queryKeys.specialists(filters),
    queryFn: () =>
      request<Paginated<SpecialistSummary>>(
        `/specialists${toQuery({ ...filters, perPage: 30 })}`,
      ),
  });
}

export function useSpecialist(id: string) {
  return useQuery({
    queryKey: queryKeys.specialist(id),
    queryFn: () => request<SpecialistDetail>(`/specialists/${id}`),
  });
}

// ─── Favoris ──────────────────────────────────────────────────────────────────

export function useFavorites() {
  return useQuery({
    queryKey: queryKeys.favorites(),
    queryFn: () => request<SpecialistSummary[]>('/me/favorites'),
  });
}

export function useToggleFavorite() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isFavorite }: { id: string; isFavorite: boolean }) =>
      request<void>(`/me/favorites/${id}`, {
        method: isFavorite ? 'DELETE' : 'PUT',
      }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['specialists'] }),
        client.invalidateQueries({ queryKey: ['specialist'] }),
        client.invalidateQueries({ queryKey: queryKeys.favorites() }),
      ]),
  });
}

/** Jeton courant, réactif : l'interface suit les connexions et déconnexions. */
export function useAccessToken(): string | null {
  return useSyncExternalStore(subscribeSession, getAccessToken, getAccessToken);
}

export function useMe(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.me(),
    queryFn: () => request<AuthUser>('/auth/me'),
    enabled,
  });
}

export function useLogin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: LoginInput) => {
      const response = await request<AuthResponse>('/auth/login', {
        method: 'POST',
        body: input,
      });
      // Le cache est vidé AVANT d'ouvrir la session, et non après.
      //
      // `clear` et non `invalidate` : le cache peut contenir les données d'un
      // autre compte, et invalider ne les efface pas. Mais vider après avoir
      // posé le jeton annulait la requête d'identité que ce même jeton venait
      // de déclencher : l'application restait sur un écran vide, et il fallait
      // la relancer.
      client.clear();
      await saveSession(response.tokens);
      return response;
    },
  });
}

/**
 * Changement de mot de passe.
 *
 * Le serveur révoque toutes les sessions et en rend une neuve : on l'enregistre
 * aussitôt, sinon l'appareil qui vient de changer son mot de passe se
 * retrouverait déconnecté.
 */
export function useChangePassword() {
  return useMutation({
    mutationFn: async (input: PasswordChangeInput) => {
      const response = await request<AuthResponse>('/auth/password', {
        method: 'POST',
        body: input,
      });
      await saveSession(response.tokens);
      return response;
    },
  });
}

export function useChangeEmail() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: EmailChangeInput) =>
      request<AuthUser>('/auth/email', { method: 'POST', body: input }),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.me() }),
  });
}

/**
 * Déconnexion : le jeton est révoqué côté serveur, puis le cache est vidé.
 *
 * Vidé et non invalidé — une requête désactivée ne se recharge jamais, ses
 * données resteraient donc en mémoire. Et c'est bien le jeton, pas ce cache,
 * qui décide de ce que l'application affiche (voir `App.tsx`).
 */
export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await logout();
      client.clear();
    },
  });
}

export function useRegister() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: RegisterInput) => {
      const response = await request<AuthResponse>('/auth/register', {
        method: 'POST',
        body: input,
      });
      // Même ordre qu'à la connexion : vider, puis ouvrir la session.
      client.clear();
      await saveSession(response.tokens);
      return response;
    },
  });
}

// ─── Profils des enfants ──────────────────────────────────────────────────────

export function useChildren(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.children(),
    queryFn: () => request<ChildDto[]>('/me/children'),
    enabled,
  });
}

export function useCreateChild() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: ChildInput) =>
      request<ChildDto>('/me/children', { method: 'POST', body: input }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: queryKeys.children() }),
  });
}

export function useUpdateChild() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string } & Partial<ChildInput>) =>
      request<ChildDto>(`/me/children/${id}`, { method: 'PATCH', body: input }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: queryKeys.children() }),
  });
}

export function useDeleteChild() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      request<void>(`/me/children/${id}`, { method: 'DELETE' }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: queryKeys.children() }),
  });
}

// ─── Espace parent ────────────────────────────────────────────────────────────

/** `null` quand le compte a été ouvert avant que la fiche soit exigée. */
export function useParentProfile(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.parentProfile(),
    queryFn: () => request<ParentProfileDto | null>('/me/profile'),
    enabled,
  });
}

export function useSaveParentProfile() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: ParentProfileInput | ParentProfileUpdateInput) =>
      request<ParentProfileDto>('/me/profile', { method: 'PUT', body: input }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.parentProfile() }),
        client.invalidateQueries({ queryKey: queryKeys.me() }),
      ]),
  });
}

/** Rendez-vous à venir et passés, déjà triés par le serveur. */
export function useAgenda(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.agenda(),
    queryFn: () => request<ParentAgendaDto>('/me/agenda'),
    enabled,
  });
}

// ─── Messagerie ───────────────────────────────────────────────────────────────

export function useConversations(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.conversations(),
    queryFn: () => request<ConversationSummary[]>('/me/conversations'),
    enabled,
    // Pas encore de websocket : un rafraîchissement régulier suffit tant que
    // les volumes sont faibles, et l'écran reste vivant.
    refetchInterval: 15_000,
  });
}

export function useUnreadCount(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.unread(),
    queryFn: () => request<{ unread: number }>('/me/conversations/unread'),
    enabled,
    refetchInterval: 20_000,
  });
}

export function useThread(conversationId: string) {
  const client = useQueryClient();
  return useQuery({
    queryKey: queryKeys.thread(conversationId),
    queryFn: async () => {
      // Le serveur marque les messages lus en servant le fil. Les compteurs
      // qui en dépendent deviennent donc faux à cet instant précis : sans
      // cette invalidation, la pastille de l'onglet survit jusqu'au prochain
      // rafraîchissement périodique, soit vingt secondes de trop.
      const cached = client.getQueryData<ConversationSummary[]>(
        queryKeys.conversations(),
      );
      const hadUnread =
        cached?.find(entry => entry.id === conversationId)?.unreadCount ?? 0;

      const thread = await request<ConversationThread>(
        `/me/conversations/${conversationId}`,
      );

      if (hadUnread > 0) {
        await Promise.all([
          client.invalidateQueries({ queryKey: queryKeys.unread() }),
          client.invalidateQueries({ queryKey: queryKeys.conversations() }),
        ]);
      }

      return thread;
    },
    refetchInterval: 10_000,
  });
}

/**
 * Invalide tout ce qu'une écriture dans un fil peut avoir changé.
 *
 * La promesse est rendue à l'appelant : une mutation qui la renvoie reste
 * « en cours » jusqu'au retour des données, si bien que l'interface ne rend
 * jamais la main sur un état périmé.
 */
function refreshThread(
  client: ReturnType<typeof useQueryClient>,
  conversationId: string,
) {
  return Promise.all([
    client.invalidateQueries({ queryKey: queryKeys.thread(conversationId) }),
    client.invalidateQueries({ queryKey: queryKeys.conversations() }),
    client.invalidateQueries({ queryKey: queryKeys.unread() }),
    client.invalidateQueries({ queryKey: queryKeys.agenda() }),
  ]);
}

export function useSendMessage(conversationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: SendMessageInput) =>
      request<MessageDto>(`/me/conversations/${conversationId}/messages`, {
        method: 'POST',
        body: input,
      }),
    onSuccess: () => refreshThread(client, conversationId),
  });
}

// ─── Réservation ──────────────────────────────────────────────────────────────

/** Créneaux libres d'un praticien sur une fenêtre de jours. */
export function useSlots(
  specialistId: string,
  from: string,
  to: string,
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.slots(specialistId, from, to),
    queryFn: () =>
      request<SlotsResponseDto>(
        `/specialists/${specialistId}/slots${toQuery({ from, to })}`,
      ),
    enabled: enabled && specialistId.length > 0,
    // Un créneau peut être pris par quelqu'un d'autre pendant qu'on hésite.
    staleTime: 20_000,
  });
}

export function useBookAppointment(specialistId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: BookingInput) =>
      request<AppointmentSummaryDto>(
        `/specialists/${specialistId}/appointments`,
        {
          method: 'POST',
          body: input,
        },
      ),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['slots', specialistId] }),
        client.invalidateQueries({ queryKey: queryKeys.agenda() }),
        client.invalidateQueries({ queryKey: queryKeys.pathways() }),
        client.invalidateQueries({ queryKey: queryKeys.conversations() }),
      ]),
  });
}

/** Déplacement : un seul appel, l'ancien créneau se libère et le nouveau se prend. */
export function useRescheduleAppointment() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string } & RescheduleInput) =>
      request<AppointmentSummaryDto>(`/me/appointments/${id}/reschedule`, {
        method: 'POST',
        body: input,
      }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.agenda() }),
        client.invalidateQueries({ queryKey: queryKeys.reminders() }),
        client.invalidateQueries({ queryKey: queryKeys.pathways() }),
        client.invalidateQueries({ queryKey: ['slots'] }),
        client.invalidateQueries({ queryKey: queryKeys.conversations() }),
      ]),
  });
}

/** Rappels : deux jours avant le rendez-vous, puis la veille. */
export function useReminders(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.reminders(),
    queryFn: () => request<ReminderDto[]>('/me/reminders'),
    enabled,
  });
}

export function useMarkReminderRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      request<void>(`/me/reminders/${id}/read`, { method: 'POST' }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: queryKeys.reminders() }),
  });
}

export function useCancelAppointment() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string } & CancellationInput) =>
      request<AppointmentSummaryDto>(`/me/appointments/${id}/cancel`, {
        method: 'POST',
        body: { reason },
      }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.agenda() }),
        client.invalidateQueries({ queryKey: queryKeys.reminders() }),
        client.invalidateQueries({ queryKey: ['slots'] }),
      ]),
  });
}

// ─── Espace praticien ─────────────────────────────────────────────────────────

export function usePracticeAgenda(from: string, to: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.practiceAgenda(from, to),
    queryFn: () =>
      request<PracticeAgendaDto>(`/me/practice/agenda${toQuery({ from, to })}`),
    enabled,
    refetchInterval: 60_000,
  });
}

export function usePracticePatients(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.practicePatients(),
    queryFn: () => request<PatientSummaryDto[]>('/me/practice/patients'),
    enabled,
  });
}

export function usePracticePatient(parentId: string) {
  return useQuery({
    queryKey: queryKeys.practicePatient(parentId),
    queryFn: () =>
      request<PatientRecordDto>(`/me/practice/patients/${parentId}`),
  });
}

/** Tout ce qu'une décision sur un rendez-vous peut avoir changé. */
function refreshPractice(client: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    client.invalidateQueries({ queryKey: ['practice-agenda'] }),
    client.invalidateQueries({ queryKey: queryKeys.practicePatients() }),
    client.invalidateQueries({ queryKey: ['practice-patient'] }),
    client.invalidateQueries({ queryKey: ['practice-pathways'] }),
    client.invalidateQueries({ queryKey: ['slots'] }),
  ]);
}

/** Séance effectuée ou absence constatée, après l'heure. */
export function useSetOutcome() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, outcome }: { id: string } & OutcomeInput) =>
      request<unknown>(`/me/practice/appointments/${id}/outcome`, {
        method: 'POST',
        body: { outcome },
      }),
    onSuccess: () => refreshPractice(client),
  });
}

export function useProReschedule() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string } & RescheduleInput) =>
      request<unknown>(`/me/practice/appointments/${id}/reschedule`, {
        method: 'POST',
        body: input,
      }),
    onSuccess: () => refreshPractice(client),
  });
}

export function useAnswerBooking() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      action,
      reason,
    }: {
      id: string;
      action: 'confirm' | 'decline';
      reason?: string;
    }) =>
      request<unknown>(`/me/practice/appointments/${id}/${action}`, {
        method: 'POST',
        ...(action === 'decline' ? { body: { reason } } : {}),
      }),
    onSuccess: () => refreshPractice(client),
  });
}

// ─── Disponibilités du praticien ──────────────────────────────────────────────

export function useAvailabilityRules(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.availability(),
    queryFn: () => request<AvailabilityRuleDto[]>('/me/practice/availability'),
    enabled,
  });
}

export function useCreateAvailabilityRule() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: AvailabilityRuleInput) =>
      request<AvailabilityRuleDto>('/me/practice/availability', {
        method: 'POST',
        body: input,
      }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.availability() }),
      ]),
  });
}

export function useDeleteAvailabilityRule() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      request<void>(`/me/practice/availability/${id}`, { method: 'DELETE' }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.availability() }),
      ]),
  });
}

export function useAvailabilityExceptions(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.exceptions(),
    queryFn: () =>
      request<AvailabilityExceptionDto[]>('/me/practice/exceptions'),
    enabled,
  });
}

export function useCreateAvailabilityException() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: AvailabilityExceptionInput) =>
      request<AvailabilityExceptionDto>('/me/practice/exceptions', {
        method: 'POST',
        body: input,
      }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.exceptions() }),
      ]),
  });
}

export function useDeleteAvailabilityException() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      request<void>(`/me/practice/exceptions/${id}`, { method: 'DELETE' }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.exceptions() }),
      ]),
  });
}

export function useSetAutoConfirm() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (autoConfirm: boolean) =>
      request<{ autoConfirm: boolean }>('/me/practice/auto-confirm', {
        method: 'PUT',
        body: { autoConfirm },
      }),
    onSuccess: () => refreshPractice(client),
  });
}

// ─── Fiche du praticien ───────────────────────────────────────────────────────

export function useMySpecialist(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.mySpecialist(),
    queryFn: () => request<SpecialistSummary[]>('/specialists/mine'),
    enabled,
  });
}

export function useUpdateSpecialist(specialistId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: SpecialistUpdateInput) =>
      request<SpecialistDetail>(`/specialists/${specialistId}`, {
        method: 'PATCH',
        body: input,
      }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.mySpecialist() }),
        client.invalidateQueries({ queryKey: ['specialists'] }),
        client.invalidateQueries({
          queryKey: queryKeys.specialist(specialistId),
        }),
      ]),
  });
}

// ─── Parcours de suivi ────────────────────────────────────────────────────────

/** Prises en charge du parent : un enfant, un praticien, une série de séances. */
export function usePathways(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.pathways(),
    queryFn: () => request<CarePathwaySummaryDto[]>('/me/pathways'),
    enabled,
  });
}

export function usePathway(id: string) {
  return useQuery({
    queryKey: queryKeys.pathway(id),
    queryFn: () => request<CarePathwayDetailDto>(`/me/pathways/${id}`),
  });
}

export function usePracticePathways(
  parentId: string | undefined,
  enabled: boolean,
) {
  return useQuery({
    queryKey: queryKeys.practicePathways(parentId),
    queryFn: () =>
      request<CarePathwaySummaryDto[]>(
        `/me/practice/pathways${parentId ? toQuery({ parentId }) : ''}`,
      ),
    enabled,
  });
}

export function useClosePathway() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string } & ClosePathwayInput) =>
      request<CarePathwaySummaryDto>(`/me/practice/pathways/${id}/close`, {
        method: 'POST',
        body: input,
      }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['practice-pathways'] }),
        client.invalidateQueries({ queryKey: ['practice-patient'] }),
      ]),
  });
}

// ─── Abonnement du praticien ──────────────────────────────────────────────────

export function usePractitionerSubscription(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.practiceSubscription(),
    queryFn: () =>
      request<SpecialistSubscriptionDto>('/me/practice/subscription'),
    enabled,
  });
}

export function useSetPractitionerPlan() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (plan: SpecialistPlan) =>
      request<SpecialistSubscriptionDto>('/me/practice/subscription', {
        method: 'PUT',
        body: { plan },
      }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({
          queryKey: queryKeys.practiceSubscription(),
        }),
        client.invalidateQueries({ queryKey: queryKeys.mySpecialist() }),
        client.invalidateQueries({ queryKey: ['specialists'] }),
      ]),
  });
}


// ─── Notifications ────────────────────────────────────────────────────────────

export function useNotifications(enabled = true) {
  return useQuery({
    queryKey: ['notifications'] as const,
    queryFn: () => request<NotificationDto[]>('/me/notifications'),
    enabled,
  });
}

export function useUnreadNotifications(enabled = true) {
  return useQuery({
    queryKey: ['notifications', 'unread'] as const,
    queryFn: () => request<{ count: number }>('/me/notifications/unread-count'),
    enabled,
    // Une notification peut arriver pendant qu'on lit un autre écran.
    refetchInterval: 60_000,
  });
}

/** Ouvrir une notification la retire du centre ; sans identifiants, on vide. */
export function useDismissNotifications() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (ids?: string[]) =>
      request<{ dismissed: number }>('/me/notifications/dismiss', {
        method: 'POST',
        body: ids && ids.length > 0 ? { ids } : {},
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

export function useMarkNotificationsRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (ids?: string[]) =>
      request<{ read: number }>('/me/notifications/read', {
        method: 'POST',
        body: ids && ids.length > 0 ? { ids } : {},
      }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

// ─── Agenda Google et partages ────────────────────────────────────────────────

export interface IdentityDto {
  hasPassword: boolean;
  googleLinked: boolean;
  googleEmail: string | null;
  canUnlinkGoogle: boolean;
}

export interface CalendarStatusDto {
  configured: boolean;
  linked: boolean;
  googleEmail: string | null;
  syncEnabled: boolean;
  connectedAt: string | null;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
  syncedCount: number;
}

export interface CalendarShareDto {
  id: string;
  childId: string;
  childFirstName: string;
  invitedEmail: string;
  invitedName: string | null;
  /** Qui est cette personne pour l'enfant : grand-parent, second parent… */
  invitedRole: RelativeRole | null;
  invitedPhone: string | null;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'REVOKED' | 'EXPIRED';
  createdAt: string;
  acceptedAt: string | null;
  expiresAt: string;
  /** Faux tant que l'invité n'a pas relié d'agenda : rien ne s'y écrit encore. */
  recipientHasCalendar: boolean;
}

export function useIdentity(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.identity(),
    queryFn: () => request<IdentityDto>('/auth/identity'),
    enabled,
  });
}

export function useUnlinkGoogleIdentity() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => request<IdentityDto>('/auth/google', { method: 'DELETE' }),
    onSuccess: (identity) => client.setQueryData(queryKeys.identity(), identity),
  });
}

export function useCalendarStatus(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.calendar(),
    queryFn: () => request<CalendarStatusDto>('/me/calendar'),
    enabled,
  });
}

export function useUnlinkCalendar() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => request<CalendarStatusDto>('/me/calendar', { method: 'DELETE' }),
    onSuccess: (status) => client.setQueryData(queryKeys.calendar(), status),
  });
}

export function useToggleCalendarSync() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (syncEnabled: boolean) =>
      request<CalendarStatusDto>('/me/calendar', { method: 'PATCH', body: { syncEnabled } }),
    onSuccess: (status) => client.setQueryData(queryKeys.calendar(), status),
  });
}

export function useResyncCalendar() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => request<{ synced: number }>('/me/calendar/sync', { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.calendar() }),
  });
}

/** Retire un rendez-vous précis de l'agenda, durablement. */
export function useDesyncAppointment() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (appointmentId: string) =>
      request<{ desynchronized: true }>(`/me/calendar/appointments/${appointmentId}`, {
        method: 'DELETE',
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.calendar() }),
  });
}

export function useResyncAppointment() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (appointmentId: string) =>
      request<{ synchronized: true }>(`/me/calendar/appointments/${appointmentId}`, {
        method: 'POST',
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.calendar() }),
  });
}

export function useChildShares(childId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.childShares(childId ?? ''),
    queryFn: () => request<CalendarShareDto[]>(`/me/children/${childId}/calendar-shares`),
    enabled: Boolean(childId),
  });
}

export function useReceivedShares(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.receivedShares(),
    queryFn: () => request<CalendarShareDto[]>('/me/calendar-shares'),
    enabled,
  });
}

export function useInviteShare(childId: string | undefined) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      email: string;
      name?: string;
      role?: RelativeRole;
      phone?: string;
      isChildOwnAccount?: boolean;
    }) =>
      request<CalendarShareDto>(`/me/children/${childId}/calendar-shares`, {
        method: 'POST',
        body: input,
      }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: queryKeys.childShares(childId ?? '') }),
  });
}

export function useRevokeShare(childId?: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (shareId: string) =>
      request<{ revoked: true }>(`/me/calendar-shares/${shareId}`, { method: 'DELETE' }),
    onSuccess: () => {
      if (childId) client.invalidateQueries({ queryKey: queryKeys.childShares(childId) });
      client.invalidateQueries({ queryKey: queryKeys.receivedShares() });
    },
  });
}

// ─── Identité du compte ───────────────────────────────────────────────────────

/**
 * Rectification du nom affiché et du téléphone (RGPD art. 16).
 *
 * Une donnée inexacte doit pouvoir être corrigée par la personne concernée,
 * sans passer par un support. Le nom affiché est ce que voient les praticiens :
 * il ne peut pas rester faux.
 */
export function useUpdateIdentity() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { displayName: string; phone?: string }) =>
      request<AuthUser>('/auth/me', { method: 'PATCH', body: input }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: queryKeys.me() });
    },
  });
}

// ─── Suppression de compte ────────────────────────────────────────────────────

/**
 * Ce que la suppression fera de ce compte.
 *
 * Chargé au moment de l'ouverture, jamais mis en cache : les nombres annoncés
 * doivent être ceux de l'instant où l'on confirme.
 */
export function useDeletionNotice(enabled: boolean) {
  return useQuery({
    queryKey: ['deletion-notice'],
    queryFn: () => request<AccountDeletionNoticeDto>('/auth/account/deletion-notice'),
    enabled,
    staleTime: 0,
  });
}

export function useDeleteAccount() {
  return useMutation({
    mutationFn: (input: { confirmEmail: string; password?: string }) =>
      request<{ effacementLe: string }>('/auth/account', { method: 'DELETE', body: input }),
  });
}

/** Retour avant la fin du délai de rétractation. */
export function useRestoreAccount() {
  return useMutation({
    mutationFn: (input: { email: string; password: string }) =>
      request<{ restaure: true }>('/auth/account/restore', { method: 'POST', body: input }),
  });
}
