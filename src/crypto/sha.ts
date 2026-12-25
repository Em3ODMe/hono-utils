/** Bounds for raw random byte length in `generateSalt`. */
const MIN_SALT_BYTES = 16;
const MAX_SALT_BYTES = 1_024;

/**
 * Generates a cryptographically strong random salt encoded as Base64.
 *
 * @param {number} [length=16] - Number of random bytes to generate (must be an integer in [16, 1024]).
 * @returns {string} Base64-encoded random salt.
 * @throws {RangeError} If `length` is not an integer between 16 and 1,024.
 */
export function generateSalt(length: number = 16): string {
  if (
    !Number.isInteger(length) ||
    length < MIN_SALT_BYTES ||
    length > MAX_SALT_BYTES
  ) {
    throw new RangeError(
      `length must be an integer between ${MIN_SALT_BYTES} and ${MAX_SALT_BYTES}`
    );
  }

  const buffer = new Uint8Array(length);
  crypto.getRandomValues(buffer);

  let binary = '';
  for (let i = 0; i < buffer.length; i++) {
    binary += String.fromCharCode(buffer[i]);
  }
  return btoa(binary);
}

/**
 * Calculates the SHA hash of the given input string.
 *
 * ⚠️ Security notes:
 * - This is a fast, general-purpose digest. Do NOT use it for password
 *   storage — fast hashes are trivial to brute-force. Use `PBKDF2.hash`
 *   instead, which is deliberately slow.
 * - `pepper` is NOT a MAC. The construction `hash(pepper + input)` is
 *   vulnerable to length-extension attacks with SHA-256 (the default) and
 *   SHA-512: anyone who sees the digest can append data and compute a valid
 *   hash without knowing the pepper. For secret-keyed authenticity
 *   (signatures, tokens, webhook verification) use `HMAC.sha256Hex` instead.
 *
 * @param algorithm - The algorithm to be used for hashing. Defaults to 256.
 * @param pepper - An optional string to be prepended to the input before hashing. Not suitable as a secret authentication key (see above).
 * @param salt - An optional string to be appended to the input before hashing.
 * @returns A Promise that resolves to the hashed string.
 */
export async function hash({
  input,
  algorithm = 'SHA-256',
  pepper,
  salt,
}: {
  input: string;
  algorithm?: 'SHA-256' | 'SHA-384' | 'SHA-512';
  pepper?: string;
  salt?: string;
}): Promise<string> {
  const encoder = new TextEncoder();
  const hasPepper = Boolean(pepper);
  const hasSalt = Boolean(salt);

  let buffer: Uint8Array;
  if (!hasPepper && !hasSalt) {
    buffer = encoder.encode(input);
  } else {
    // Length-prefix each component (in UTF-8 bytes) to prevent canonicalization
    // boundary collisions such as hash({ pepper: "ab", input: "c" }) ===
    // hash({ pepper: "a", input: "bc" }).
    const pepperValue = pepper ?? '';
    const saltValue = salt ?? '';
    const pepperBytes = encoder.encode(pepperValue).byteLength;
    const inputBytes = encoder.encode(input).byteLength;
    const saltBytes = encoder.encode(saltValue).byteLength;
    buffer = encoder.encode(
      `${pepperBytes}:${pepperValue}:${inputBytes}:${input}:${saltBytes}:${saltValue}`
    );
  }

  const hashBuffer = await crypto.subtle.digest(
    algorithm,
    buffer as BufferSource
  );
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hashedString = hashArray
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');

  return hashedString;
}
