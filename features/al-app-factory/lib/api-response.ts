// features/al-app-factory/lib/api-response.ts
import { NextResponse } from "next/server";
import { ErrorCode, ApiResult } from "./errors";

const STATUS_FOR_CODE: Record<ErrorCode, number> = {
    UNAUTHORIZED:         401,
    FORBIDDEN:            403,
    NOT_FOUND:            404,
    VALIDATION_FAILED:    400,
    LLM_TIMEOUT:          504,
    LLM_RESPONSE_INVALID: 502,
    GITHUB_AUTH:          502,
    GITHUB_RATE_LIMIT:    503,
    TEMPLATE_NOT_FOUND:   404,
    BUILD_TIMEOUT:        504,
    BUILD_FAILED:         500,
    INTERNAL_ERROR:       500,
};

export function ok<T>(data: T): NextResponse<ApiResult<T>> {
    return NextResponse.json({ success: true, data });
}

export function fail(code: ErrorCode, message: string, details?: unknown): NextResponse<ApiResult<never>> {
    return NextResponse.json(
        { success: false, error: { code, message, details } },
        { status: STATUS_FOR_CODE[code] }
    );
}
