import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { googleEmailSchema,
  RELATIVE_ROLES,
  phoneSchema,
} from '@paps/shared';
import { ApiException } from '../common/api-error';
import { CurrentUser, Public, type RequestUser } from '../common/current-user';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { CalendarService } from './calendar.service';
import { ChildShareService } from './child-share.service';

const linkSchema = z.object({
  /** Adresse de retour, propre à chaque client : web, iOS, Android. */
  redirectUri: z.string().url(),
});

const completeSchema = z.object({
  code: z.string().min(1),
  state: z.string().min(1),
  redirectUri: z.string().url(),
});

const toggleSchema = z.object({ syncEnabled: z.boolean() });

const inviteSchema = z.object({
  // Le partage n'écrit que dans un agenda Google : une adresse d'un autre
  // fournisseur accepterait l'invitation sans que rien n'apparaisse jamais.
  email: googleEmailSchema,
  name: z.string().max(80).optional(),
  /**
   * Qui est cette personne pour l'enfant.
   *
   * Une liste de partages qui n'affiche que des adresses devient illisible dès
   * la troisième : le rôle dit d'un mot pourquoi cette personne reçoit les
   * rendez-vous. Facultatif, parce qu'aucune invitation ne doit échouer faute
   * d'avoir su choisir une étiquette.
   */
  role: z.enum(RELATIVE_ROLES).optional(),
  phone: phoneSchema.or(z.literal('')).optional(),
  /**
   * L'invitation vise-t-elle l'enfant lui-même ? Le serveur refuse alors en
   * dessous de l'âge du consentement numérique.
   */
  isChildOwnAccount: z.boolean().optional(),
});

@Controller()
export class CalendarController {
  constructor(
    private readonly calendar: CalendarService,
    private readonly shares: ChildShareService,
  ) {}

  // ─── Lien avec Google ─────────────────────────────────────────────────────

  @Get('me/calendar')
  status(@CurrentUser() user?: RequestUser) {
    if (!user) throw ApiException.unauthenticated();
    return this.calendar.status(user.id);
  }

  /** Ouvre le consentement Google. Le client ouvre l'URL rendue. */
  @Post('me/calendar/link')
  link(
    @Body(new ZodValidationPipe(linkSchema)) body: { redirectUri: string },
    @CurrentUser() user?: RequestUser,
  ) {
    if (!user) throw ApiException.unauthenticated();
    return this.calendar.linkUrl(user.id, body.redirectUri);
  }

  /** Reçoit le code du retour Google et achève le lien. */
  @Post('me/calendar/link/complete')
  complete(
    @Body(new ZodValidationPipe(completeSchema))
    body: { code: string; state: string; redirectUri: string },
    @CurrentUser() user?: RequestUser,
  ) {
    if (!user) throw ApiException.unauthenticated();
    return this.calendar.completeLink(user.id, body);
  }

  /** Dissocie l'agenda : supprime l'agenda dédié et révoque l'autorisation. */
  @Delete('me/calendar')
  unlink(@CurrentUser() user?: RequestUser) {
    if (!user) throw ApiException.unauthenticated();
    return this.calendar.unlink(user.id);
  }

  /** Suspend ou reprend la synchronisation sans rompre le lien. */
  @Patch('me/calendar')
  toggle(
    @Body(new ZodValidationPipe(toggleSchema)) body: { syncEnabled: boolean },
    @CurrentUser() user?: RequestUser,
  ) {
    if (!user) throw ApiException.unauthenticated();
    return this.calendar.setSyncEnabled(user.id, body.syncEnabled);
  }

  @Post('me/calendar/sync')
  async sync(@CurrentUser() user?: RequestUser) {
    if (!user) throw ApiException.unauthenticated();
    const synced = await this.calendar.syncAllFor(user.id);
    return { synced };
  }

  // ─── Rendez-vous, un par un ───────────────────────────────────────────────

  /** Retire un rendez-vous précis de l'agenda, durablement. */
  @Delete('me/calendar/appointments/:id')
  async desync(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: RequestUser) {
    if (!user) throw ApiException.unauthenticated();
    await this.calendar.desyncAppointment(user.id, id);
    return { desynchronized: true };
  }

  /** Remet un rendez-vous retiré à la main. */
  @Post('me/calendar/appointments/:id')
  async resync(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: RequestUser) {
    if (!user) throw ApiException.unauthenticated();
    await this.calendar.resyncAppointment(user.id, id);
    return { synchronized: true };
  }

  // ─── Partage de l'agenda d'un enfant ──────────────────────────────────────

  @Get('me/children/:childId/calendar-shares')
  listShares(@Param('childId', ParseUUIDPipe) childId: string, @CurrentUser() user?: RequestUser) {
    if (!user) throw ApiException.unauthenticated();
    return this.shares.forChild(user.id, childId);
  }

  @Post('me/children/:childId/calendar-shares')
  invite(
    @Param('childId', ParseUUIDPipe) childId: string,
    @Body(new ZodValidationPipe(inviteSchema))
    body: ReturnType<typeof inviteSchema.parse>,
    @CurrentUser() user?: RequestUser,
  ) {
    if (!user) throw ApiException.unauthenticated();
    return this.shares.invite(user.id, childId, body);
  }

  /** Enfants dont je reçois les rendez-vous, parce qu'on me les a partagés. */
  @Get('me/calendar-shares')
  received(@CurrentUser() user?: RequestUser) {
    if (!user) throw ApiException.unauthenticated();
    return this.shares.receivedBy(user.id);
  }

  @Delete('me/calendar-shares/:id')
  async revoke(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user?: RequestUser) {
    if (!user) throw ApiException.unauthenticated();
    await this.shares.revoke(user.id, id);
    return { revoked: true };
  }

  /**
   * Aperçu d'une invitation, avant connexion.
   *
   * Public à dessein : le destinataire n'a pas forcément de compte, et lui
   * demander d'en créer un pour seulement savoir de quoi il s'agit serait le
   * meilleur moyen qu'il n'accepte jamais. On n'expose que le prénom de
   * l'enfant et le nom de l'invitant, rien du dossier.
   */
  @Public()
  @Get('calendar-shares/:token')
  preview(@Param('token') token: string) {
    return this.shares.preview(token);
  }

  @Post('calendar-shares/:token/accept')
  accept(@Param('token') token: string, @CurrentUser() user?: RequestUser) {
    if (!user) throw ApiException.unauthenticated();
    return this.shares.accept(user.id, token);
  }

  /** Refus, sans compte : le destinataire doit pouvoir dire non sans s'inscrire. */
  @Public()
  @Post('calendar-shares/:token/decline')
  async decline(@Param('token') token: string) {
    await this.shares.decline(token);
    return { declined: true };
  }
}
