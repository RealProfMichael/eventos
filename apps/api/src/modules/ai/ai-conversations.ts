import { ConflictException, Injectable, NotFoundException, HttpException, HttpStatus } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { HistoryMessage } from '@eventos/ai-core';

interface Conversation {
  userId: string;
  history: HistoryMessage[];
  evidence: Record<string, unknown>;
  expiresAt: number;
  busy: boolean;
}

/** Bounded, single-instance, ephemeral history. Only complete successful turns are retained. */
@Injectable()
export class AiConversations {
  private readonly records = new Map<string, Conversation>();

  acquire(userId: string, id: string | undefined, maxConcurrent: number, now = Date.now()) {
    for (const [key, record] of this.records)
      if (!record.busy && record.expiresAt <= now) this.records.delete(key);
    const existing = id ? this.records.get(id) : undefined;
    if (id && (!existing || existing.userId !== userId))
      throw new NotFoundException('Konverzace není dostupná.');
    if (existing?.busy) throw new ConflictException('Předchozí odpověď ještě probíhá.');
    const busy = [...this.records.values()].filter((record) => record.busy);
    if (busy.length >= maxConcurrent || busy.some((record) => record.userId === userId))
      throw new HttpException('Asistent je nyní vytížený. Zkuste to později.', HttpStatus.TOO_MANY_REQUESTS);
    if (!existing) {
      const own = [...this.records.entries()].filter(([, record]) => record.userId === userId);
      if (own.length >= 10 || this.records.size >= 100) {
        const oldest = own
          .filter(([, record]) => !record.busy)
          .sort((a, b) => a[1].expiresAt - b[1].expiresAt)[0];
        if (!oldest)
          throw new HttpException(
            'Kapacita konverzací je naplněná. Zkuste to později.',
            HttpStatus.TOO_MANY_REQUESTS,
          );
        this.records.delete(oldest[0]);
      }
    }
    const conversationId = id ?? randomUUID();
    const record: Conversation = existing ?? {
      userId,
      history: [],
      evidence: {},
      expiresAt: now + 600_000,
      busy: false,
    };
    record.busy = true;
    this.records.set(conversationId, record);
    let released = false;
    return {
      conversationId,
      history: [...record.history],
      evidence: { ...record.evidence },
      release: (turn?: { message: string; answer: string; evidence?: Record<string, unknown> }) => {
        if (released) return;
        released = true;
        if (turn) {
          if (turn.evidence) record.evidence = turn.evidence;
          record.history.push({ role: 'user', text: turn.message }, { role: 'model', text: turn.answer });
          while (record.history.length > 24 || Buffer.byteLength(JSON.stringify(record.history)) > 32 * 1024)
            record.history.splice(0, 2);
        }
        record.busy = false;
        record.expiresAt = Date.now() + 600_000;
      },
    };
  }
}
