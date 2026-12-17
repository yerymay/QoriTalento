import { AppError } from '../../../shared/errors.js';
import type { Criterion, EvaluationAssistant, Source } from '../repositories/evaluacion.repository.js';
import { evaluationPrompt, evaluationSchema } from './evaluation-prompt.js';

export class GroqEvaluationAssistant implements EvaluationAssistant {
  private active = 0;
  readonly model: string;
  constructor(private apiKey: string, model: string, private request: typeof fetch = fetch) {
    this.model = model;
  }

  async suggest(requirements: Criterion[], sources: Source[]): Promise<unknown> {
    // Lista explícita: no enviar documentos, identidades ni metadatos del expediente.
    const data = JSON.stringify({
      requirements: requirements.map(({ id, text }) => ({ id, text })),
      sources: sources.map(({ ref, text }) => ({ ref, text })),
    });
    if (Buffer.byteLength(data, 'utf8') > 24000) throw new AppError(422, 'AI_INPUT_TOO_LARGE', 'El perfil y los requisitos exceden la capacidad de esta comparación. Revisa manualmente; no se recortará evidencia.');
    if (!this.apiKey.trim()) throw new AppError(503, 'AI_NOT_CONFIGURED', 'La asistencia de IA no está configurada. Continúa con la revisión manual.');
    if (this.active >= 2) throw new AppError(429, 'AI_BUSY', 'La asistencia de IA está ocupada. Espera a que termine una comparación e intenta de nuevo.');
    this.active++;
    try {
      const response = await this.request('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(120000),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({
          model: this.model, stream: false, temperature: 0, max_completion_tokens: 6000,
          response_format: { type: 'json_schema', json_schema: { name: 'evaluation', strict: true, schema: evaluationSchema } },
          messages: [{ role: 'system', content: evaluationPrompt }, { role: 'user', content: data }],
        }),
      });
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 429) throw new AppError(429, 'AI_RATE_LIMITED', 'Se alcanzó el límite temporal del servicio de IA. Espera y reintenta o continúa con la revisión manual.');
        throw new Error();
      }
      if (!response.body) throw new Error();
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
      const choice = envelope.choices?.[0];
      if (choice?.finish_reason !== 'stop' || choice.message?.refusal || typeof choice.message?.content !== 'string') throw new Error();
      return JSON.parse(choice.message.content);
    } catch (error) {
      if (error instanceof AppError && error.code === 'AI_RATE_LIMITED') throw error;
      // No propagar mensajes del proveedor ni excepciones que puedan contener la clave.
      throw new AppError(503, 'AI_UNAVAILABLE', 'No se pudo obtener una sugerencia válida del servicio de IA. Reintenta o continúa con la revisión manual.');
    } finally { this.active--; }
  }
}
