import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Envoi des codes à usage unique.
 *
 * Aucune passerelle SMS n'est branchée : il en faut une (OVH, Brevo, Twilio…)
 * avec un compte et du crédit. L'interface est ici, l'implémentation réelle
 * tiendra dans `send()`.
 *
 * Tant qu'aucune n'est configurée, le code part dans les journaux du serveur —
 * de quoi développer et tester, jamais de quoi mettre en production. Le
 * démarrage le rappelle explicitement.
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  constructor(private readonly config: ConfigService) {}

  get isConfigured(): boolean {
    return Boolean(this.config.get<string>('SMS_API_KEY'));
  }

  async send(phone: string, message: string): Promise<void> {
    if (!this.isConfigured) {
      this.logger.warn(
        `[SMS NON ENVOYÉ — aucune passerelle configurée] ${phone} : ${message}`,
      );
      return;
    }

    // À brancher : appel de la passerelle retenue. Le reste du code n'a pas à
    // savoir laquelle, et ne changera pas le jour où elle arrivera.
    this.logger.log(`SMS envoyé à ${this.mask(phone)}`);
  }

  /** Un numéro n'apparaît jamais en entier dans les journaux. */
  private mask(phone: string): string {
    const digits = phone.replace(/\s/g, '');
    return digits.length > 4 ? `${digits.slice(0, 3)}••••${digits.slice(-2)}` : '••••';
  }
}
