import { isAxiosError } from 'axios';
import type { ApiErrorBody, ApiErrorResponse } from '../contracts/common/api-error';

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

export function getApiError(error: unknown): ApiErrorBody | null {
  if (isAxiosError<ApiErrorResponse>(error)) {
    const body = error.response?.data;
    if (body && body.success === false && body.error) {
      return body.error;
    }
  }
  return null;
}

export function getApiErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const apiError = getApiError(error);
  if (apiError) {
    return apiError.details?.[0]?.message ?? apiError.message;
  }
  if (isAxiosError(error) && !error.response) {
    return 'Unable to reach the server. Check your connection and try again.';
  }
  return fallback;
}

export function getHttpStatus(error: unknown): number | undefined {
  return isAxiosError(error) ? error.response?.status : undefined;
}
