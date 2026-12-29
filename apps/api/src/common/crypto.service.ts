import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createPrivateKey,
  createPublicKey,
  decapsulate,
  encapsulate,
  generateKeyPairSync,
  randomBytes,
  type KeyObject,
} from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

export interface SealedPayload {
  ciphertext: Buffer;
  kemCiphertext: Buffer;
  iv: Buffer;
  authTag: Buffer;
  keyId: string;
}

/**
 * Chiffrement des pièces jointes au repos, en ML-KEM-768 (FIPS 203).
 *
 * ML-KEM est un mécanisme d'encapsulation de clé, pas un chiffrement : il ne
 * chiffre pas des données, il met deux parties d'accord sur un secret. Le
 * montage est donc KEM-DEM — on encapsule un secret de 32 octets, et ce secret
 * chiffre le fichier en AES-256-GCM. Chaque document a son propre secret, jamais
 * conservé : il est reconstitué à la lecture depuis l'encapsulation stockée.
 *
 * Ce que cela protège : le vol du stockage, d'une sauvegarde, d'un disque.
 * Ce que cela ne protège pas : la compromission du serveur, qui détient la clé
 * privée. Un vrai bout-en-bout supposerait des clés chez les utilisateurs, ce
 * qui rendrait toute analyse de contenu impossible et la perte de clé fatale.
 *
 * Node 24 expose ML-KEM via OpenSSL 3.5 : pas de dépendance native à compiler.
 */
@Injectable()
export class CryptoService implements OnModuleInit {
  private readonly logger = new Logger(CryptoService.name);
  private publicKey!: KeyObject;
  private privateKey!: KeyObject;
  private keyIdValue!: string;

  constructor(private readonly config: ConfigService) {}

  async onModuleInit(): Promise<void> {
    const fromEnv = this.config.get<string>('DOCUMENT_KEY_PRIVATE');
    if (fromEnv) {
      this.load(Buffer.from(fromEnv, 'base64'));
      this.logger.log(`Clé ML-KEM chargée depuis l'environnement (${this.keyIdValue})`);
      return;
    }

    // En développement, la clé est persistée sur disque : sans cela, un
    // redémarrage rendrait illisible tout ce qui a été chiffré auparavant.
    const path = resolve(
      this.config.get<string>('DOCUMENT_KEY_PATH', './.keys/document-mlkem.der'),
    );
    try {
      this.load(await readFile(path));
      this.logger.log(`Clé ML-KEM chargée depuis ${path} (${this.keyIdValue})`);
    } catch {
      const { publicKey, privateKey } = generateKeyPairSync('ml-kem-768');
      const der = privateKey.export({ type: 'pkcs8', format: 'der' });
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, der, { mode: 0o600 });
      this.publicKey = publicKey;
      this.privateKey = privateKey;
      this.keyIdValue = this.fingerprint(publicKey);
      this.logger.warn(
        `Nouvelle clé ML-KEM générée dans ${path} (${this.keyIdValue}) — ` +
          'en production, fournir DOCUMENT_KEY_PRIVATE et sauvegarder cette clé.',
      );
    }
  }

  get keyId(): string {
    return this.keyIdValue;
  }

  /** Chiffre un contenu. Le secret de session n'existe qu'en mémoire. */
  seal(plaintext: Buffer): SealedPayload {
    const { sharedKey, ciphertext: kemCiphertext } = encapsulate(this.publicKey);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', sharedKey, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);

    return {
      ciphertext,
      kemCiphertext: Buffer.from(kemCiphertext),
      iv,
      authTag: cipher.getAuthTag(),
      keyId: this.keyIdValue,
    };
  }

  /**
   * Déchiffre. L'étiquette d'authentification GCM fait échouer l'opération si
   * l'objet stocké a été altéré : un fichier trafiqué ne se déchiffre pas en
   * silence, il lève.
   */
  open(sealed: Omit<SealedPayload, 'keyId'>): Buffer {
    const sharedKey = decapsulate(this.privateKey, sealed.kemCiphertext);
    const decipher = createDecipheriv('aes-256-gcm', sharedKey, sealed.iv);
    decipher.setAuthTag(sealed.authTag);
    return Buffer.concat([decipher.update(sealed.ciphertext), decipher.final()]);
  }

  private load(pkcs8Der: Buffer): void {
    this.privateKey = createPrivateKey({ key: pkcs8Der, format: 'der', type: 'pkcs8' });
    this.publicKey = createPublicKey(this.privateKey);
    this.keyIdValue = this.fingerprint(this.publicKey);
  }

  /** Empreinte courte de la clé publique : permet de faire tourner les clés. */
  private fingerprint(key: KeyObject): string {
    const spki = key.export({ type: 'spki', format: 'der' });
    return createHash('sha256').update(spki).digest('hex').slice(0, 16);
  }
}
