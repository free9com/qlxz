export interface ApiErrorBody {
  code: string;
  message: string;
}

export function formatError(code: string | undefined, message: string): ApiErrorBody {
  return { code: code ?? 'INTERNAL', message };
}
