import crypto from 'crypto';

const INVITATION_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Menghasilkan hash SHA-256 hex dari input string
 */
export function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

/**
 * Menghasilkan token acak kriptografis (hex)
 */
export function generateSecureToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

/**
 * Menghasilkan kode OTP numerik 6 digit menggunakan CSPRNG (crypto.randomInt)
 */
export function generateSecureOtp(digits = 6) {
  const min = 10 ** (digits - 1);
  const max = 10 ** digits;
  return String(crypto.randomInt(min, max));
}

/**
 * Menghasilkan kode undangan unik yang mudah dibaca (format: RPL-XXXX-XXXX)
 */
export function generateInvitationCode() {
  const pick = (len) => {
    let out = '';
    for (let i = 0; i < len; i++) {
      out += INVITATION_ALPHABET[crypto.randomInt(0, INVITATION_ALPHABET.length)];
    }
    return out;
  };
  return `RPL-${pick(4)}-${pick(4)}`;
}

/**
 * Perbandingan hash constant-time untuk mencegah timing attack
 */
export function timingSafeEqualHex(hexA, hexB) {
  if (typeof hexA !== 'string' || typeof hexB !== 'string') return false;
  const bufA = Buffer.from(hexA, 'utf8');
  const bufB = Buffer.from(hexB, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
