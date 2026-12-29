import type { SealedPayload } from '../common/crypto.service';

/**
 * Mise à plat d'un scellé en un seul tampon, pour tenir dans une colonne.
 *
 * `CryptoService.seal()` rend quatre morceaux distincts. Les stocker en quatre
 * colonnes exposerait la mécanique de chiffrement dans le schéma et obligerait
 * à la migrer à chaque évolution ; on les concatène donc, chacun précédé de sa
 * longueur sur quatre octets. Le format est interne au stockage du jeton.
 */
const HEADER = 4;

export function packSealed(sealed: SealedPayload): Buffer {
  const parts = [sealed.kemCiphertext, sealed.iv, sealed.authTag, sealed.ciphertext];
  const chunks: Buffer[] = [];
  for (const part of parts) {
    const length = Buffer.allocUnsafe(HEADER);
    length.writeUInt32BE(part.length, 0);
    chunks.push(length, part);
  }
  return Buffer.concat(chunks);
}

export function unpackSealed(packed: Buffer): Omit<SealedPayload, 'keyId'> {
  const parts: Buffer[] = [];
  let offset = 0;
  for (let i = 0; i < 4; i += 1) {
    if (offset + HEADER > packed.length) {
      throw new Error('Jeton scellé illisible : en-tête tronqué');
    }
    const length = packed.readUInt32BE(offset);
    offset += HEADER;
    if (offset + length > packed.length) {
      throw new Error('Jeton scellé illisible : contenu tronqué');
    }
    parts.push(packed.subarray(offset, offset + length));
    offset += length;
  }
  const [kemCiphertext, iv, authTag, ciphertext] = parts;
  if (!kemCiphertext || !iv || !authTag || !ciphertext) {
    throw new Error('Jeton scellé illisible : morceau manquant');
  }
  return { kemCiphertext, iv, authTag, ciphertext };
}
