import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { ZodError } from 'zod';
import { DomainError } from '@rj/core';

@Catch(DomainError, ZodError)
export class DomainErrorFilter implements ExceptionFilter {
  catch(err: DomainError | ZodError, host: ArgumentsHost) {
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    if (err instanceof ZodError) {
      return reply.status(400).send({ error: 'invalid_input', issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
    }
    return reply.status(err.status).send({ error: err.code, message: err.message });
  }
}
