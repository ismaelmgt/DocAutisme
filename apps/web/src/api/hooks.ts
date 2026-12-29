import { useSyncExternalStore } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AccountDeletionNoticeDto,
  AppointmentSummaryDto,
  ChildDto,
  RelativeRole,
  ParentProfileDto,
  ConversationSummary,
  ConversationThread,
  MessageDto,
  SpecialistSummary as SpecialistSummaryDto,
  AvailabilityExceptionDto,
  AvailabilityRuleDto,
  PatientRecordDto,
  PatientSummaryDto,
  PracticeAgendaDto,
  AuthResponse,
  AuthUser,
  ParentAgendaDto,
  SlotsResponseDto,
  SpecialistDetail,
  SpecialistSummary,
} from '@paps/shared';
import {
  clearSession,
  request,
  saveSession,
  storedToken,
  subscribeSession,
  toQuery,
} from './client';

// ─── Session ──────────────────────────────────────────────────────────────────

/**
 * Le jeton, lu comme une source extérieure.
 *
 * Sans cela, se connecter ne rafraîchit rien : React ne sait pas que
 * `localStorage` a changé, et l'interface reste sur l'écran d'avant.
 */
export function useAccessToken(): string | null {
  return useSyncExternalStore(subscribeSession, storedToken, () => null);
}

/**
 * Identité du compte connecté.
 *
 * `data` est forcé à `undefined` hors session. Vider le cache à la déconnexion
 * ne suffit pas : une requête **désactivée** n'est pas notifiée du vidage et
 * garde sa dernière valeur, si bien que le bandeau continuait d'afficher le
 * compte précédent — nom, rôle et liens — après la déconnexion.
 */
export function useMe(enabled: boolean) {
  const query = useQuery({
    queryKey: ['me'],
    queryFn: () => request<AuthUser>('/auth/me'),
    enabled,
  });
  return { ...query, data: enabled ? query.data : undefined };
}

export function useLogin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: { email: string; password: string }) => {
      const response = await request<AuthResponse>('/auth/login', {
        method: 'POST',
        body: input,
        anonymous: true,
      });
      // Le cache est vidé AVANT d'ouvrir la session : après, on annulerait la
      // requête d'identité qui vient de partir.
      client.clear();
      saveSession(response.tokens);
      return response;
    },
  });
}

export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      clearSession();
      client.removeQueries();
      client.clear();
    },
  });
}

// ─── Annuaire ─────────────────────────────────────────────────────────────────

export interface DirectoryFilters {
  q?: string;
  location?: string;
  specialization?: string;
  approach?: string;
  consultationType?: string;
  onlyPremium?: boolean;
  acceptingOnly?: boolean;
  sortBy?: string;
  page?: number;
  perPage?: number;
}

export function useSpecialists(filters: DirectoryFilters) {
  return useQuery({
    queryKey: ['specialists', filters],
    queryFn: () =>
      request<{ items: SpecialistSummary[]; total: number; page: number; perPage: number }>(
        `/specialists${toQuery({ ...filters, perPage: filters.perPage ?? 20 })}`,
      ),
  });
}

export function useSpecialist(id: string | undefined) {
  return useQuery({
    queryKey: ['specialist', id],
    queryFn: () => request<SpecialistDetail>(`/specialists/${id}`),
    enabled: Boolean(id),
  });
}

// ─── Favoris ──────────────────────────────────────────────────────────────────

export function useFavorites(enabled: boolean) {
  return useQuery({
    queryKey: ['favorites'],
    queryFn: () => request<SpecialistSummary[]>('/me/favorites'),
    enabled,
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
        client.invalidateQueries({ queryKey: ['favorites'] }),
        client.invalidateQueries({ queryKey: ['specialists'] }),
        client.invalidateQueries({ queryKey: ['specialist'] }),
      ]),
  });
}

// ─── Droits d'accès ───────────────────────────────────────────────────────────

export interface AccessStatus {
  subscribed: boolean;
  subscriptionEndsAt: string | null;
  unlockedSpecialistIds: string[];
}

export function useAccess(enabled: boolean) {
  return useQuery({
    queryKey: ['access'],
    queryFn: () => request<AccessStatus>('/me/access'),
    enabled,
  });
}


// ─── Créneaux et rendez-vous ──────────────────────────────────────────────────

/** Deux mois : au-delà, plus personne ne planifie. Le serveur borne à 62 jours. */
export const BOOKING_WINDOW_DAYS = 60;

export function useSlots(specialistId: string | undefined, from: string, to: string) {
  return useQuery({
    queryKey: ['slots', specialistId, from, to],
    queryFn: () =>
      request<SlotsResponseDto>(`/specialists/${specialistId}/slots${toQuery({ from, to })}`),
    enabled: Boolean(specialistId),
    // Un créneau peut partir pendant qu'on hésite.
    staleTime: 20_000,
  });
}

export interface BookingInput {
  startsAt: string;
  consultationType: string;
  purpose: string;
  childId?: string;
  note?: string;
}

export function useBook(specialistId: string | undefined) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: BookingInput) =>
      request<AppointmentSummaryDto>(`/specialists/${specialistId}/appointments`, {
        method: 'POST',
        body: input,
      }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['agenda'] }),
        client.invalidateQueries({ queryKey: ['slots'] }),
      ]),
  });
}

export function useAgenda(enabled: boolean) {
  return useQuery({
    queryKey: ['agenda'],
    queryFn: () => request<ParentAgendaDto>('/me/agenda'),
    enabled,
  });
}

export function useCancelAppointment() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      request<AppointmentSummaryDto>(`/me/appointments/${id}/cancel`, {
        method: 'POST',
        body: { reason },
      }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['agenda'] }),
        client.invalidateQueries({ queryKey: ['slots'] }),
      ]),
  });
}

// ─── Réglages du compte ───────────────────────────────────────────────────────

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

export interface ShareDto {
  id: string;
  childId: string;
  childFirstName: string;
  invitedEmail: string;
  invitedName: string | null;
  invitedRole: RelativeRole | null;
  invitedPhone: string | null;
  status: string;
  createdAt: string;
  acceptedAt: string | null;
  expiresAt: string;
  recipientHasCalendar: boolean;
}

/**
 * Le type partagé fait foi.
 *
 * Le site en portait une copie tronquée à quatre champs : le diagnostic, les
 * besoins et les approches existaient côté serveur mais restaient invisibles
 * ici, ce qui rendait la fiche enfant du site incomplète sans qu'aucun
 * compilateur ne s'en plaigne. Une seule définition, dans `@paps/shared`.
 */
export type { ChildDto };

/** Moyens de connexion : mot de passe, Google, ou les deux. */
export function useIdentity(enabled: boolean) {
  return useQuery({
    queryKey: ['identity'],
    queryFn: () => request<IdentityDto>('/auth/identity'),
    enabled,
  });
}

export function useUnlinkGoogleIdentity() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => request<IdentityDto>('/auth/google', { method: 'DELETE' }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['identity'] });
    },
  });
}

/**
 * Définir ou changer son mot de passe.
 *
 * `currentPassword` est absent quand le compte n'en a jamais eu — c'est le
 * geste qui rend autonome un compte créé par Google.
 */
export function useChangePassword() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: { currentPassword?: string; newPassword: string }) => {
      const response = await request<AuthResponse>('/auth/password', {
        method: 'POST',
        body: input,
      });
      // Toutes les sessions viennent d'être révoquées : on adopte la nouvelle,
      // sinon la page suivante nous trouverait déconnecté.
      saveSession(response.tokens);
      return response;
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['identity'] });
    },
  });
}

export function useChangeEmail() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { currentPassword?: string; email: string }) =>
      request<AuthUser>('/auth/email', { method: 'POST', body: input }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['me'] });
      client.invalidateQueries({ queryKey: ['identity'] });
    },
  });
}

// ─── Agenda Google ────────────────────────────────────────────────────────────

const CALENDAR_KEY = ['calendar'];

export function useCalendar(enabled: boolean) {
  return useQuery({
    queryKey: CALENDAR_KEY,
    queryFn: () => request<CalendarStatusDto>('/me/calendar'),
    enabled,
  });
}

/** Adresse de retour du consentement Google, propre à ce site. */
export function googleRedirectUri(): string {
  return `${window.location.origin}/retour-google`;
}

export function useStartCalendarLink() {
  return useMutation({
    mutationFn: () =>
      request<{ url: string; state: string }>('/me/calendar/link', {
        method: 'POST',
        body: { redirectUri: googleRedirectUri() },
      }),
  });
}

export function useCompleteCalendarLink() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { code: string; state: string }) =>
      request<CalendarStatusDto>('/me/calendar/link/complete', {
        method: 'POST',
        body: { ...input, redirectUri: googleRedirectUri() },
      }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: CALENDAR_KEY });
    },
  });
}

export function useUnlinkCalendar() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => request<CalendarStatusDto>('/me/calendar', { method: 'DELETE' }),
    onSuccess: (status) => {
      client.setQueryData(CALENDAR_KEY, status);
    },
  });
}

export function useToggleCalendarSync() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (syncEnabled: boolean) =>
      request<CalendarStatusDto>('/me/calendar', { method: 'PATCH', body: { syncEnabled } }),
    onSuccess: (status) => {
      client.setQueryData(CALENDAR_KEY, status);
    },
  });
}

export function useResyncCalendar() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => request<{ synced: number }>('/me/calendar/sync', { method: 'POST' }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: CALENDAR_KEY });
    },
  });
}

// ─── Partage de l'agenda d'un enfant ──────────────────────────────────────────

export function useChildren(enabled: boolean) {
  return useQuery({
    queryKey: ['children'],
    queryFn: () => request<ChildDto[]>('/me/children'),
    enabled,
  });
}

export function useChildShares(childId: string | undefined) {
  return useQuery({
    queryKey: ['child-shares', childId],
    queryFn: () => request<ShareDto[]>(`/me/children/${childId}/calendar-shares`),
    enabled: Boolean(childId),
  });
}

export function useReceivedShares(enabled: boolean) {
  return useQuery({
    queryKey: ['received-shares'],
    queryFn: () => request<ShareDto[]>('/me/calendar-shares'),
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
      request<ShareDto>(`/me/children/${childId}/calendar-shares`, { method: 'POST', body: input }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['child-shares', childId] });
    },
  });
}

export function useRevokeShare() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (shareId: string) =>
      request<{ revoked: true }>(`/me/calendar-shares/${shareId}`, { method: 'DELETE' }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['child-shares'] });
      client.invalidateQueries({ queryKey: ['received-shares'] });
    },
  });
}

// ─── Invitation reçue ─────────────────────────────────────────────────────────

export interface SharePreviewDto {
  childFirstName: string;
  inviterName: string;
  invitedEmail: string;
}

export function useSharePreview(token: string | undefined) {
  return useQuery({
    queryKey: ['share-preview', token],
    queryFn: () => request<SharePreviewDto>(`/calendar-shares/${token}`, { anonymous: true }),
    enabled: Boolean(token),
    retry: false,
  });
}

export function useAcceptShare(token: string | undefined) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => request<ShareDto>(`/calendar-shares/${token}/accept`, { method: 'POST' }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['received-shares'] });
    },
  });
}

export function useDeclineShare(token: string | undefined) {
  return useMutation({
    mutationFn: () =>
      request<{ declined: true }>(`/calendar-shares/${token}/decline`, {
        method: 'POST',
        anonymous: true,
      }),
  });
}

/** Connexion Google depuis le site : on revient avec un code d'autorisation. */
export function useGoogleSignIn() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: { code: string }) => {
      const response = await request<AuthResponse & { created: boolean }>('/auth/google', {
        method: 'POST',
        body: { ...input, redirectUri: googleRedirectUri() },
        anonymous: true,
      });
      client.clear();
      saveSession(response.tokens);
      return response;
    },
  });
}

// ─── Espace praticien ─────────────────────────────────────────────────────────

const PRACTICE_KEY = ['practice'];

/** Fenêtre par défaut de l'agenda : la semaine en cours et les suivantes. */
export const PRACTICE_WINDOW_DAYS = 28;

export function usePracticeAgenda(enabled: boolean, from: string, to: string) {
  return useQuery({
    queryKey: [...PRACTICE_KEY, 'agenda', from, to],
    queryFn: () =>
      request<PracticeAgendaDto>(`/me/practice/agenda${toQuery({ from, to })}`),
    enabled,
  });
}

/**
 * Gestes du praticien sur un rendez-vous.
 *
 * Tous invalident l'agenda entier plutôt que la seule journée touchée :
 * confirmer une demande la fait sortir de « à confirmer » et entrer dans un
 * jour, et qualifier une séance la retire de « à constater ». Rafraîchir une
 * portion laisserait l'autre menteuse.
 */
function usePracticeAction<TInput>(
  chemin: (input: TInput) => string,
  corps?: (input: TInput) => unknown,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: TInput) =>
      request<unknown>(chemin(input), { method: 'POST', body: corps?.(input) }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: PRACTICE_KEY });
    },
  });
}

export function useConfirmAppointment() {
  return usePracticeAction<string>(id => `/me/practice/appointments/${id}/confirm`);
}

export function useDeclineAppointment() {
  return usePracticeAction<{ id: string; reason?: string }>(
    ({ id }) => `/me/practice/appointments/${id}/decline`,
    ({ reason }) => ({ reason }),
  );
}

/** Séance effectuée ou absence constatée, une fois l'heure passée. */
export function useAppointmentOutcome() {
  return usePracticeAction<{ id: string; outcome: 'HONORED' | 'NO_SHOW' }>(
    ({ id }) => `/me/practice/appointments/${id}/outcome`,
    ({ outcome }) => ({ outcome }),
  );
}

export function useSetAutoConfirm() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (autoConfirm: boolean) =>
      request<unknown>('/me/practice/auto-confirm', { method: 'PUT', body: { autoConfirm } }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: PRACTICE_KEY });
    },
  });
}

export function usePatients(enabled: boolean) {
  return useQuery({
    queryKey: [...PRACTICE_KEY, 'patients'],
    queryFn: () => request<PatientSummaryDto[]>('/me/practice/patients'),
    enabled,
  });
}

export function usePatient(parentId: string | undefined) {
  return useQuery({
    queryKey: [...PRACTICE_KEY, 'patient', parentId],
    queryFn: () => request<PatientRecordDto>(`/me/practice/patients/${parentId}`),
    enabled: Boolean(parentId),
  });
}

// ─── Disponibilités ───────────────────────────────────────────────────────────

export function useAvailability(enabled: boolean) {
  return useQuery({
    queryKey: [...PRACTICE_KEY, 'availability'],
    queryFn: () => request<AvailabilityRuleDto[]>('/me/practice/availability'),
    enabled,
  });
}

export function useAvailabilityExceptions(enabled: boolean) {
  return useQuery({
    queryKey: [...PRACTICE_KEY, 'exceptions'],
    queryFn: () => request<AvailabilityExceptionDto[]>('/me/practice/exceptions'),
    enabled,
  });
}

export function useCreateAvailability() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: unknown) =>
      request<AvailabilityRuleDto>('/me/practice/availability', { method: 'POST', body: input }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: PRACTICE_KEY });
    },
  });
}

export function useDeleteAvailability() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      request<void>(`/me/practice/availability/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: PRACTICE_KEY });
    },
  });
}

export function useCreateException() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: unknown) =>
      request<AvailabilityExceptionDto>('/me/practice/exceptions', { method: 'POST', body: input }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: PRACTICE_KEY });
    },
  });
}

export function useDeleteException() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      request<void>(`/me/practice/exceptions/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: PRACTICE_KEY });
    },
  });
}

// ─── Ma fiche ─────────────────────────────────────────────────────────────────

/**
 * Fiche du praticien connecté.
 *
 * `/specialists/mine` rend une **liste de résumés** — sans coordonnées ni
 * adresse. Pour éditer il faut le détail, que seule `/specialists/:id` sert ;
 * depuis la règle du 2026-09-21 un praticien y voit bien ses propres
 * coordonnées. D'où ces deux requêtes enchaînées.
 */
export function useMySpecialist(enabled: boolean) {
  const resume = useQuery({
    queryKey: [...PRACTICE_KEY, 'mine'],
    queryFn: async () => {
      const fiches = await request<SpecialistSummaryDto[]>('/specialists/mine');
      return fiches[0] ?? null;
    },
    enabled,
  });

  const detail = useSpecialist(resume.data?.id);

  return {
    data: detail.data,
    // En attente tant que l'une des deux requêtes n'a pas abouti — mais pas
    // quand la première a conclu qu'aucune fiche n'existe.
    isPending: resume.isPending || (resume.data !== null && detail.isPending),
    aucuneFiche: resume.data === null,
  };
}

export function useUpdateSpecialist(id: string | undefined) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: Record<string, unknown>) =>
      request<SpecialistDetail>(`/specialists/${id}`, { method: 'PATCH', body: input }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: PRACTICE_KEY });
      client.invalidateQueries({ queryKey: ['specialists'] });
    },
  });
}

// ─── Messagerie ───────────────────────────────────────────────────────────────

const CONVERSATIONS_KEY = ['conversations'];

export function useConversations(enabled: boolean) {
  return useQuery({
    queryKey: CONVERSATIONS_KEY,
    queryFn: () => request<ConversationSummary[]>('/me/conversations'),
    enabled,
    // Faute de temps réel, on relit régulièrement : un fil ouvert doit voir
    // arriver la réponse sans que l'utilisateur recharge la page.
    refetchInterval: 15_000,
  });
}

export function useConversation(id: string | undefined) {
  return useQuery({
    queryKey: [...CONVERSATIONS_KEY, id],
    queryFn: () => request<ConversationThread>(`/me/conversations/${id}`),
    enabled: Boolean(id),
    refetchInterval: 10_000,
  });
}

export function useUnreadCount(enabled: boolean) {
  return useQuery({
    queryKey: [...CONVERSATIONS_KEY, 'unread'],
    queryFn: () => request<{ count: number }>('/me/conversations/unread'),
    enabled,
    refetchInterval: 30_000,
  });
}

export function useSendMessage(conversationId: string | undefined) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (content: string) =>
      request<MessageDto>(`/me/conversations/${conversationId}/messages`, {
        method: 'POST',
        body: { content },
      }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: CONVERSATIONS_KEY });
    },
  });
}

/** Ouvre — ou retrouve — le fil avec un praticien, depuis sa fiche. */
export function useOpenConversation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (specialistId: string) =>
      request<ConversationSummary>(`/specialists/${specialistId}/conversation`, { method: 'POST' }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: CONVERSATIONS_KEY });
    },
  });
}

// ─── Rectification des données personnelles (RGPD art. 16) ────────────────────

/** Nom affiché et téléphone du compte. */
export function useUpdateIdentity() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { displayName: string; phone?: string }) =>
      request<AuthUser>('/auth/me', { method: 'PATCH', body: input }),
    onSuccess: (user) => {
      client.setQueryData(['me'], user);
    },
  });
}

export function useParentProfile(enabled: boolean) {
  return useQuery({
    queryKey: ['parent-profile'],
    queryFn: () => request<ParentProfileDto | null>('/me/profile'),
    enabled,
  });
}

export function useSaveParentProfile() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: Record<string, unknown>) =>
      request<ParentProfileDto>('/me/profile', { method: 'PUT', body: input }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['parent-profile'] });
      client.invalidateQueries({ queryKey: ['me'] });
    },
  });
}

export function useCreateChild() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: Record<string, unknown>) =>
      request<ChildDto>('/me/children', { method: 'POST', body: input }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['children'] });
    },
  });
}

export function useDeleteChild() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => request<void>(`/me/children/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['children'] });
    },
  });
}

export function useUpdateChild() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string } & Record<string, unknown>) =>
      request<ChildDto>(`/me/children/${id}`, { method: 'PATCH', body: input }),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['children'] });
    },
  });
}

// ── Suppression de compte ────────────────────────────────────────────────────

/**
 * Ce que la suppression fera de ce compte.
 *
 * Chargé à l'ouverture du bloc et jamais mis en cache longtemps : les nombres
 * annoncés (rendez-vous annulés, fiches supprimées) doivent être ceux du moment
 * où l'on confirme, pas ceux d'une visite précédente.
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

export function useRestoreAccount() {
  return useMutation({
    mutationFn: (input: { email: string; password: string }) =>
      request<{ restaure: true }>('/auth/account/restore', { method: 'POST', body: input }),
  });
}
