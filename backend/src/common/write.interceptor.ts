import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { defer, lastValueFrom, type Observable } from 'rxjs';
import { DataSource } from 'typeorm';
@Injectable()
export class WriteInterceptor implements NestInterceptor {
  private tail: Promise<unknown> = Promise.resolve();
  constructor(private readonly dataSource: DataSource) {}
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    // Guards run before interceptors, so the authenticated actor is already resolved.
    const actor = Number(context.switchToHttp().getRequest()?.user?.User_ID) || null;
    // All handlers share one SQLite connection. Queue reads too, so they cannot
    // observe another handler's uncommitted transaction. Guards only read identity.
    return defer(() => {
      const current = this.tail.then(async () => {
        // Queuing is what makes a single-row context safe: the next request cannot
        // overwrite the actor while this one runs, so audit triggers attribute correctly.
        const db = (this.dataSource.driver as any).databaseConnection;
        const setActor = db.prepare('UPDATE Audit_Context SET Actor_User_ID=?, Updated_At=? WHERE Context_ID=1');
        setActor.run(actor, new Date().toISOString());
        try {
          return await lastValueFrom(next.handle());
        } finally {
          // Clear the actor so later direct SQL writes are not blamed on the last caller.
          setActor.run(null, null);
        }
      });
      this.tail = current.catch(() => undefined);
      return current;
    });
  }
}
