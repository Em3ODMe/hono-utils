/**
 * Bounds for the PBKDF2 iteration count.
 * - `MIN_HASH_ITERATIONS` (1,000) enforces the NIST SP 800-132 minimum floor
 *   when creating new password hashes.
 * - `MIN_VERIFY_ITERATIONS` (1) allows verifying legacy records created with
 *   lower iteration counts while still rejecting invalid values (< 1).
 * - `MAX_ITERATIONS` (2,000,000) guards against CPU denial-of-service when
 *   the count is read from untrusted storage (e.g., a tampered DB record).
 */
const MIN_VERIFY_ITERATIONS = 1;
const MIN_HASH_ITERATIONS = 1_000;
const MAX_ITERATIONS = 2_000_000;

/** Salt and input byte-length bounds (after UTF-8 encoding). */
const MIN_SALT_BYTES = 16;
const MAX_SALT_BYTES = 1_024;
const MAX_INPUT_BYTES = 1_024;

/** Expected output length in bytes (256 bits = 32 bytes). */
const DERIVED_KEY_BYTES = 32;

/**
 * Internal helper to derive raw cryptographic bits using the PBKDF2 algorithm.
 * * @internal
 * @param {string} input - The plain-text string (password/key) to be hashed.
 * @param {Uint8Array} salt - A cryptographically random salt. Recommended minimum 16 bytes.
 * @param {number} iterations - The number of iterations to perform. (e.g., 600,000).
 * @param {number} [minIterations=MIN_VERIFY_ITERATIONS] - Minimum allowed iteration count.
 * @returns {Promise<Uint8Array>} A promise that resolves to the derived 256-bit key.
 * @throws {RangeError} If `iterations`, `input`, or `salt` is out of bounds.
 * @throws {Error} If the crypto operation fails or parameters are invalid.
 */
async function deriveRawKey(
  input: string,
  salt: Uint8Array,
  iterations: number,
  minIterations: number = MIN_VERIFY_ITERATIONS
): Promise<Uint8Array> {
  if (
    !Number.isInteger(iterations) ||
    iterations < minIterations ||
    iterations > MAX_ITERATIONS
  ) {
    throw new RangeError(
      `iterations must be an integer between ${minIterations} and ${MAX_ITERATIONS}`
    );
  }

  const encoder = new TextEncoder();
  const inputBuffer = encoder.encode(input);

  if (inputBuffer.byteLength > MAX_INPUT_BYTES) {
    throw new RangeError(
      `input must be at most ${MAX_INPUT_BYTES} bytes after UTF-8 encoding (got ${inputBuffer.byteLength})`
    );
  }

  if (salt.byteLength > MAX_SALT_BYTES) {
    throw new RangeError(
      `salt must be at most ${MAX_SALT_BYTES} bytes after UTF-8 encoding (got ${salt.byteLength})`
    );
  }

  const baseKey = await crypto.subtle.importKey(
    'raw',
    inputBuffer,
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      // Slice instead of using `.buffer` directly: if `salt` is a view over a
      // larger buffer, `.buffer` would silently include the extra bytes.
      salt: salt.buffer.slice(
        salt.byteOffset,
        salt.byteOffset + salt.byteLength
      ) as ArrayBuffer,
      iterations: iterations,
      hash: 'SHA-256',
    },
    baseKey,
    DERIVED_KEY_BYTES * 8
  );

  return new Uint8Array(derivedBits);
}

/**
 * Derives a secure hex-encoded hash from an input string using PBKDF2-HMAC-SHA256.
 * * @example
 * const passwordHash = await hash("myPassword123", "random-salt-string");
 * * @param {string} input - The plain-text string to hash (max 1,024 UTF-8 bytes).
 * @param {string} salt - The salt string used to randomize the hash. Must be 16–1,024 bytes after UTF-8 encoding — use `SHA.generateSalt()` to create one.
 * @param {number} [iterations=600000] - The CPU cost factor. Default is 600,000. Must be an integer in [1,000, 2,000,000].
 * @returns {Promise<string>} A hex-encoded string representing the derived key.
 * @throws {RangeError} If the salt, input, or `iterations` is out of bounds.
 */
export async function hash(
  input: string,
  salt: string,
  iterations: number = 600000
): Promise<string> {
  const encoder = new TextEncoder();
  const saltBuffer = encoder.encode(salt);

  if (saltBuffer.byteLength < MIN_SALT_BYTES) {
    throw new RangeError(
      `salt must be at least ${MIN_SALT_BYTES} bytes after UTF-8 encoding (got ${saltBuffer.byteLength})`
    );
  }

  const hashBuffer = await deriveRawKey(
    input,
    saltBuffer,
    iterations,
    MIN_HASH_ITERATIONS
  );

  return Array.from(hashBuffer)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Verifies if an input string matches a stored hash using a constant-time comparison.
 * This prevents timing attacks by ensuring the execution time does not reveal
 * how many characters of the hash were correct or whether the stored hash was malformed.
 * * @param {string} input - The plain-text string to verify.
 * @param {string} salt - The salt used during the original hashing. The 16-byte minimum is not enforced here so legacy records remain verifiable.
 * @param {string} storedHash - The hex-encoded hash previously stored in the database.
 * @param {number} iterations - The iteration count used for the original hash. Must be an integer in [1, 2,000,000]; out-of-range values throw rather than run, to block DoS via tampered records.
 * @returns {Promise<boolean>} Resolves to `true` if the input matches the hash, otherwise `false`.
 * @throws {RangeError} If `iterations`, `input`, or `salt` is out of bounds.
 */
export async function verify(
  input: string,
  salt: string,
  storedHash: string,
  iterations: number
): Promise<boolean> {
  const encoder = new TextEncoder();
  const saltBuffer = encoder.encode(salt);

  // Always derive the key first so malformed/dummy storedHash values cannot
  // leak user existence by returning before the PBKDF2 work completes.
  const generatedBuffer = await deriveRawKey(
    input,
    saltBuffer,
    iterations,
    MIN_VERIFY_ITERATIONS
  );

  const isValidHex =
    typeof storedHash === 'string' &&
    storedHash.length === DERIVED_KEY_BYTES * 2 &&
    /^[0-9a-fA-F]+$/.test(storedHash);

  const storedBuffer = new Uint8Array(DERIVED_KEY_BYTES);
  if (isValidHex) {
    for (let i = 0; i < DERIVED_KEY_BYTES; i++) {
      storedBuffer[i] = parseInt(storedHash.slice(i * 2, i * 2 + 2), 16);
    }
  }

  let result = isValidHex ? 0 : 1;
  for (let i = 0; i < generatedBuffer.length; i++) {
    result |= generatedBuffer[i] ^ storedBuffer[i];
  }

  return result === 0;
}
