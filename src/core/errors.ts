/** An error whose message is safe and useful to show to the person or agent making the call. "plan" means the plan doesn't cover it. */
export class AppError extends Error {
  constructor(
    public code: "invalid" | "not_found" | "conflict" | "unauthorized" | "forbidden" | "plan" | "too_many" | "unavailable",
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}
export const HTTP_STATUS: Record<AppError["code"], number> = {
  invalid: 400, unauthorized: 401, plan: 402, forbidden: 403, not_found: 404, conflict: 409, too_many: 429, unavailable: 503,
};

/**
 * Why a platform call failed, which decides what happens next:
 * - temporary / rate_limit: retried automatically
 * - auth: the account must be reconnected
 * - invalid: the platform rejected the content or setup; retrying won't help
 * - uncertain: the publish request was sent but no answer came back. Never retried automatically,
 *   because the post may already be live.
 */
export class PlatformError extends Error {
  constructor(
    public kind: "temporary" | "rate_limit" | "auth" | "invalid" | "uncertain",
    message: string,
    public retryAfterMs?: number,
  ) {
    super(message);
  }
}

/** The account that pays a network for its posts is empty. Only whoever owns that account can do something about it. */
export class OutOfCredit extends PlatformError {
  constructor(platform: string) { super("invalid", `${platform} refused this, because the account it goes through is out of credit there. Try again later.`); }
}

/** Thrown while a platform is still processing media. The job continues later without using up a retry. */
export class StillProcessing extends Error {
  constructor(public delayMs: number, what = "media") {
    super(`The platform is still processing the ${what}.`);
  }
}
