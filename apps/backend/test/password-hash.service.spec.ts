import { PasswordHashService } from '../src/modules/auth/services/password-hash.service';

describe('PasswordHashService', () => {
  const service = new PasswordHashService();

  it('hashes passwords with Argon2id and verifies matching plaintext', async () => {
    const hash = await service.hash('StrongPass#2026');

    expect(hash.startsWith('$argon2id$')).toBe(true);
    await expect(service.verify(hash, 'StrongPass#2026')).resolves.toBe(true);
    await expect(service.verify(hash, 'WrongPass#2026')).resolves.toBe(false);
  });

  it('returns false for malformed hashes and safely executes verifyDummy', async () => {
    await expect(service.verify('not-a-valid-hash', 'secret')).resolves.toBe(
      false,
    );
    await expect(service.verifyDummy('candidate')).resolves.toBeUndefined();
  });
});
