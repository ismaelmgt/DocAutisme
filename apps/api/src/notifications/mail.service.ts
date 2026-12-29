import { Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { loadEnv, IS_MAIL_LOGGING, type Env } from '../config/env';

export interface MailMessage {
  to: string;
  subject: string;
  /** Corps en texte brut : lisible partout, y compris en notification push. */
  text: string;
}

/**
 * Expédition des e-mails.
 *
 * Sans SMTP_HOST, rien ne part : le message est écrit dans les journaux. Le
 * développement n'envoie donc jamais de courrier à un vrai parent, et une
 * réservation ne peut pas échouer parce qu'un serveur de mail est absent.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly env: Env = loadEnv();
  private transporter: Transporter | null = null;

  private get transport(): Transporter | null {
    if (IS_MAIL_LOGGING(this.env)) return null;
    if (!this.transporter) {
      this.transporter = createTransport({
        host: this.env.SMTP_HOST,
        port: this.env.SMTP_PORT,
        secure: this.env.SMTP_SECURE,
        auth: this.env.SMTP_USER
          ? { user: this.env.SMTP_USER, pass: this.env.SMTP_PASSWORD ?? '' }
          : undefined,
      });
    }
    return this.transporter;
  }

  /**
   * Retourne la date d'envoi, ou l'erreur rencontrée.
   *
   * Ne lève jamais : un e-mail perdu ne doit pas annuler le rendez-vous qui
   * vient d'être pris.
   */
  async send(message: MailMessage): Promise<{ sentAt: Date | null; error: string | null }> {
    const transport = this.transport;

    if (!transport) {
      this.logger.log(`[mail non expédié] à ${message.to} — ${message.subject}\n${message.text}`);
      return { sentAt: null, error: 'Aucun serveur SMTP configuré' };
    }

    try {
      await transport.sendMail({
        from: this.env.MAIL_FROM,
        to: message.to,
        subject: message.subject,
        text: message.text,
      });
      return { sentAt: new Date(), error: null };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Envoi à ${message.to} refusé : ${reason}`);
      return { sentAt: null, error: reason };
    }
  }

  get appUrl(): string {
    return this.env.PUBLIC_APP_URL;
  }
}
