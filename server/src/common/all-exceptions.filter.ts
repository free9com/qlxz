import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';
import { formatError } from './error-format';

/**
 * multer 原始英文提示 → 中文。
 * Nest 的 transformException 会把 multer 错误转成 HttpException，但只保留 message
 * （错误码被丢弃），因此只能按 message 回译。
 */
const MULTER_MESSAGE_ZH: Record<string, string> = {
  'File too large': '文件过大，超出上传限制',
  'Too many files': '文件数量超出限制',
  'Unexpected field': '上传字段名不正确',
  'Field name missing': '上传字段名缺失',
  'Too many parts': '表单分段数量超出限制',
};

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: string | undefined;
    let message = '服务器内部错误';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (typeof body === 'object' && body !== null) {
        const b = body as Record<string, unknown>;
        message = typeof b.message === 'string' ? b.message : message;
      }
      message = MULTER_MESSAGE_ZH[message] ?? message;
      code = this.codeForStatus(status);
    } else if (exception instanceof Error) {
      message = exception.message;
    }

    if (status >= 500) {
      this.logger.error(
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    response.status(status).json(formatError(code, message));
  }

  private codeForStatus(status: number): string | undefined {
    switch (status) {
      case HttpStatus.UNAUTHORIZED:
        return 'UNAUTHORIZED';
      case HttpStatus.FORBIDDEN:
        return 'FORBIDDEN';
      case HttpStatus.NOT_FOUND:
        return 'NOT_FOUND';
      case HttpStatus.BAD_REQUEST:
        return 'BAD_REQUEST';
      case HttpStatus.PAYLOAD_TOO_LARGE:
        // multer LIMIT_FILE_SIZE 经 Nest transformException 转成 413。
        return 'PAYLOAD_TOO_LARGE';
      default:
        return undefined;
    }
  }
}
