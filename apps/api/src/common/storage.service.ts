import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';

/**
 * Stockage privé des pièces jointes.
 *
 * Aucun objet n'est public : le client n'obtient jamais qu'une URL signée de
 * quelques minutes, et le fichier transite directement entre l'app et le
 * stockage sans passer par l'API — inutile de faire remonter 20 Mo dans un
 * process Node pour les redescendre ensuite.
 */
@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(private readonly config: ConfigService) {
    const endpoint = this.config.get<string>('S3_ENDPOINT', 'http://localhost:4803');
    this.bucket = this.config.get<string>('S3_BUCKET', 'paps-media');
    this.client = new S3Client({
      endpoint,
      region: 'us-east-1',
      // MinIO ne gère pas les buckets en sous-domaine.
      forcePathStyle: true,
      credentials: {
        accessKeyId: this.config.get<string>('S3_ACCESS_KEY', 'paps'),
        secretAccessKey: this.config.get<string>('S3_SECRET_KEY', 'paps_dev_password'),
      },
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch {
      try {
        await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
        this.logger.log(`Bucket « ${this.bucket} » créé`);
      } catch (error) {
        // Le stockage indisponible ne doit pas empêcher l'API de démarrer :
        // seules les pièces jointes en dépendent.
        this.logger.warn(
          `Stockage injoignable (${(error as Error).message}) — les pièces jointes seront indisponibles`,
        );
      }
    }
  }

  /**
   * Clé d'objet. Le nom du fichier fourni par l'utilisateur n'entre jamais dans
   * le chemin : seul un identifiant tiré au sort, avec l'extension conservée
   * pour la lisibilité. Le vrai nom est stocké en base, pas dans le chemin.
   */
  buildKey(conversationId: string, filename: string): string {
    const extension = filename.includes('.') ? filename.split('.').pop()?.slice(0, 10) : undefined;
    const suffix = extension ? `.${extension.replace(/[^a-zA-Z0-9]/g, '')}` : '';
    return `conversations/${conversationId}/${randomUUID()}${suffix}`;
  }

  presignUpload(key: string, contentType: string, ttlSeconds: number): Promise<string> {
    return getSignedUrl(
      this.client,
      new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: contentType }),
      { expiresIn: ttlSeconds },
    );
  }

  presignDownload(key: string, filename: string, ttlSeconds: number): Promise<string> {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        // Le navigateur propose le vrai nom, pas l'identifiant de stockage.
        ResponseContentDisposition: `attachment; filename="${filename.replace(/"/g, '')}"`,
      }),
      { expiresIn: ttlSeconds },
    );
  }

  /** Récupère un objet en mémoire — usage réservé aux fichiers bornés (20 Mo). */
  async getObject(key: string): Promise<Buffer> {
    const result = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    const chunks: Buffer[] = [];
    for await (const chunk of result.Body as AsyncIterable<Uint8Array>) {
      chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }

  async putObject(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }),
    );
  }

  /** Emplacement temporaire : le client y dépose en clair, l'API y reprend. */
  buildStagingKey(conversationId: string, filename: string): string {
    return `staging/${this.buildKey(conversationId, filename)}`;
  }

  /** Emplacement définitif, qui ne contient que du chiffré. */
  toSealedKey(stagingKey: string): string {
    return stagingKey.replace(/^staging\//, 'sealed/');
  }

  async remove(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}
