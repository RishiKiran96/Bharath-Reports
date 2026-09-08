// Synthetic gateway. Production ships with NullGateway (disabled).
// Tests inject CaptureGateway. No OTP is ever returned in HTTP or logs.
export interface OtpGateway {
  deliver(challengeId: string): Promise<void>;
}

export class NullGateway implements OtpGateway {
  async deliver(): Promise<void> {
    throw new Error('OTP transport disabled');
  }
}

export class CaptureGateway implements OtpGateway {
  delivered: string[] = [];
  codes = new Map<string, string>();
  async deliver(challengeId: string): Promise<void> {
    this.delivered.push(challengeId);
  }
  capture(challengeId: string, code: string): void {
    this.codes.set(challengeId, code);
  }
  take(challengeId: string): string | undefined {
    return this.codes.get(challengeId);
  }
}
