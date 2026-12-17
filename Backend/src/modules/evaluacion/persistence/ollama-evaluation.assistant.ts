import { AppError } from '../../../shared/errors.js';
import type { Criterion, EvaluationAssistant, Source } from '../repositories/evaluacion.repository.js';

import { evaluationPrompt, evaluationSchema } from './evaluation-prompt.js';

export class OllamaEvaluationAssistant implements EvaluationAssistant {
  private active = 0;
  readonly model = 'qwen2.5:7b-instruct';
  constructor(private request: typeof fetch = fetch) {}
  async suggest(requirements: Criterion[], sources: Source[]): Promise<unknown> {
    const data = JSON.stringify({ requirements, sources });
    if (Buffer.byteLength(data, 'utf8') > 24000) throw new AppError(422, 'AI_INPUT_TOO_LARGE', 'El perfil y los requisitos exceden la capacidad de esta comparación. Revisa manualmente; no se recortará evidencia.');
    if (this.active >= 2) throw new AppError(429, 'OLLAMA_BUSY', 'Ollama está ocupado. Espera a que termine una comparación e intenta de nuevo.');
    this.active++;
    try {
      const response = await this.request('http://127.0.0.1:11434/api/chat', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(120000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: this.model, stream: false, format: evaluationSchema,
          options: { temperature: 0, num_ctx: 16384, num_predict: 6000 },
          messages: [
            { role: 'system', content: evaluationPrompt },
            { role: 'user', content: data },
          ] }),
      });
      if (!response.ok || !response.body) throw new Error();
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = []; let size = 0;
      try {
        while (true) {
          const next = await reader.read(); if (next.done) break;
          size += next.value.byteLength;
          if (size > 128000) { await reader.cancel(); throw new Error(); }
          chunks.push(next.value);
        }
      } finally { reader.releaseLock(); }
      const envelope = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (envelope.done !== true || typeof envelope.message?.content !== 'string') throw new Error();
      return JSON.parse(envelope.message.content);
    } catch { throw new AppError(503, 'OLLAMA_UNAVAILABLE', 'No se pudo obtener una sugerencia válida de Ollama local. Reintenta o continúa con la revisión manual.'); } finally { this.active--; }
  }
}
