/**
 * ML-KEM (FIPS 203) est disponible dans Node 24 via OpenSSL 3.5, mais les
 * définitions @types/node embarquées par le workspace sont en retard — React
 * Native les épingle en version 22. Plutôt que de forcer une montée globale
 * qui toucherait l'app mobile, on décrit ici la seule surface utilisée.
 *
 * À retirer le jour où @types/node >= 24 remonte dans le workspace.
 */
declare module 'node:crypto' {
  interface EncapsulateResult {
    sharedKey: Buffer;
    ciphertext: Buffer;
  }

  /** Encapsule un secret partagé de 32 octets vers une clé publique ML-KEM. */
  function encapsulate(publicKey: KeyObject): EncapsulateResult;

  /** Retrouve ce secret à partir de la clé privée et de l'encapsulation. */
  function decapsulate(privateKey: KeyObject, ciphertext: Uint8Array): Buffer;

  function generateKeyPairSync(
    type: 'ml-kem-512' | 'ml-kem-768' | 'ml-kem-1024',
  ): { publicKey: KeyObject; privateKey: KeyObject };
}
