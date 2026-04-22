// features/al-app-factory/lib/errors.ts
export const ErrorCode = {
    UNAUTHORIZED:         'UNAUTHORIZED',
    FORBIDDEN:            'FORBIDDEN',
    NOT_FOUND:            'NOT_FOUND',
    VALIDATION_FAILED:    'VALIDATION_FAILED',
    LLM_TIMEOUT:          'LLM_TIMEOUT',
    LLM_RESPONSE_INVALID: 'LLM_RESPONSE_INVALID',
    GITHUB_AUTH:          'GITHUB_AUTH',
    GITHUB_RATE_LIMIT:    'GITHUB_RATE_LIMIT',
    TEMPLATE_NOT_FOUND:   'TEMPLATE_NOT_FOUND',
    BUILD_TIMEOUT:        'BUILD_TIMEOUT',
    BUILD_FAILED:         'BUILD_FAILED',
    INTERNAL_ERROR:       'INTERNAL_ERROR',
} as const;

export type ErrorCode = typeof ErrorCode[keyof typeof ErrorCode];

export interface ApiFailure {
    success: false;
    error: { code: ErrorCode; message: string; details?: unknown };
}

export interface ApiSuccess<T> {
    success: true;
    data: T;
}

export type ApiResult<T> = ApiSuccess<T> | ApiFailure;
