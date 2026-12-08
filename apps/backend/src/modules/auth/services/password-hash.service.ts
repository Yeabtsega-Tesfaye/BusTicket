import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';

// Precomputed Argon2id dummy hash used to equalize verification timing when no user matches.
const DUMMY_ARGON2ID_HASH =
  '$argon2id$v=19$m=65536,t=3,p=1$c2FsdHNhbHRzYWx0c2FsdA$K3bR4B5o8kX0P2x7K2G0r3w8oQ9vW6jL3m4x0dF2Z2Y';

/**
 * Provides Argon2id password hashing and constant-time verification (NFR-001).
 */
@Injectable()
export class PasswordHashService {
  /**
   * Hashes a plaintext password using Argon2id with per-user cryptographic salt.
   */
  async hash(plaintext: string): Promise<string> {
    return argon2.hash(plaintext, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });
  }

  /**
   * Verifies a plaintext candidate against a stored Argon2id hash.
   */
  async verify(storedHash: string, candidate: string): Promise<boolean> {
    try {
      return await argon2.verify(storedHash, candidate);
    } catch {
      return false;
    }
  }

  /**
   * Performs dummy Argon2id work to prevent user-enumeration timing side channels.
   */
  async verifyDummy(candidate: string): Promise<void> {
    await this.verify(DUMMY_ARGON2ID_HASH, candidate);
  }
}
