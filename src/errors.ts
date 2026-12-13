/** Any error from PiShift Live. `code` is the API's stable code (e.g. "room_full"). */
export class PiShiftLiveError extends Error {
    readonly code: string;
    /** HTTP status; 0 when no response came back. */
    readonly status: number;
    /** Validation errors per field. */
    readonly fields: Record<string, string[]>;

    constructor(message: string, code = 'error', status = 0, fields: Record<string, string[]> = {}, options?: { cause?: unknown }) {
        super(message, options);
        this.name = new.target.name;
        this.code = code;
        this.status = status;
        this.fields = fields;
    }
}

/** 401: the API key is missing, wrong or revoked, or the project is inactive. */
export class AuthenticationError extends PiShiftLiveError {}
/** 402: no minutes left on the plan, or no active subscription. */
export class QuotaError extends PiShiftLiveError {}
/** 403: not allowed, e.g. the service is switched off for the project. */
export class ForbiddenError extends PiShiftLiveError {}
/** 404: not found, or not this project's. */
export class NotFoundError extends PiShiftLiveError {}
/** 409: conflicts with the current state. */
export class ConflictError extends PiShiftLiveError {}
/** 422: the request was invalid; see `fields`. */
export class ValidationError extends PiShiftLiveError {}
/** 429: too many requests, a full room or too many live rooms. */
export class RateLimitError extends PiShiftLiveError {}
/** 5xx: PiShift Live or its media server failed; retry later. */
export class ServerError extends PiShiftLiveError {}
/** No response: network error or timeout. */
export class ConnectionError extends PiShiftLiveError {}
/** A webhook's signature or timestamp is not valid. */
export class InvalidSignatureError extends PiShiftLiveError {}

export function errorForStatus(status: number): typeof PiShiftLiveError {
    if (status === 401) return AuthenticationError;
    if (status === 402) return QuotaError;
    if (status === 403) return ForbiddenError;
    if (status === 404) return NotFoundError;
    if (status === 409) return ConflictError;
    if (status === 422) return ValidationError;
    if (status === 429) return RateLimitError;
    if (status >= 500) return ServerError;
    return PiShiftLiveError;
}
