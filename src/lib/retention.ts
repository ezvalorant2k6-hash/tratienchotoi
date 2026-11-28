export const PROOF_RETENTION_DAYS = 7;
export const PROOF_RETENTION_MS = PROOF_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export function getProofExpiresAt(fundCreatedAt: string): Date {
  const createdMs = new Date(fundCreatedAt).getTime();
  const safeMs = Number.isFinite(createdMs) ? createdMs : Date.now();
  return new Date(safeMs + PROOF_RETENTION_MS);
}

export function isProofExpired(
  fundCreatedAt: string,
  now: Date = new Date()
): boolean {
  return now.getTime() >= getProofExpiresAt(fundCreatedAt).getTime();
}

export function formatProofRetentionRemaining(
  fundCreatedAt: string,
  now: Date = new Date()
): string {
  const remainingMs =
    getProofExpiresAt(fundCreatedAt).getTime() - now.getTime();
  if (remainingMs <= 0) {
    return `đã tự động xóa sau ${PROOF_RETENTION_DAYS} ngày`;
  }

  const totalHours = Math.ceil(remainingMs / (60 * 60 * 1000));
  if (totalHours < 24) {
    return `còn khoảng ${totalHours} giờ`;
  }

  const days = Math.ceil(totalHours / 24);
  return `còn ${days} ngày`;
}
