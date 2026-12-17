import { describe, expect, it, vi } from 'vitest';
import { GroqEvaluationAssistant } from '../src/modules/evaluacion/persistence/groq-evaluation.assistant.js';
import { EvaluacionService, sources } from '../src/modules/evaluacion/services/evaluacion.service.js';
import { evaluationConfig } from '../src/config/evaluation.js';
import { MemoryEvaluacion } from './evaluacion.fake.js';

const model = 'openai/gpt-oss-20b';
const key = 'clave-sintetica-no-real';
const requirements = [{ id: '1', text: 'TypeScript' }];
const evidence = [{ ref: 'skills:0', text: 'TypeScript' }];
const output = { items: [{ id: '1', rating: 'MEETS', source_refs: ['skills:0'], explanation: 'La habilidad está declarada.' }] };
const completion = (content: unknown = output, finish_reason = 'stop') => Response.json({ choices: [{ finish_reason, message: { content: JSON.stringify(content) } }] });

describe('Configuración del asistente', () => {
  it('usa Ollama sin clave y Groq con clave, y permite elegir Ollama explícitamente', () => {
    expect(evaluationConfig({}).provider).toBe('ollama');
    expect(evaluationConfig({ GROQ_API_KEY: key })).toMatchObject({ provider: 'groq', groqModel: model });
    expect(evaluationConfig({ AI_PROVIDER: 'ollama', GROQ_API_KEY: key }).provider).toBe('ollama');
    expect(evaluationConfig({ AI_PROVIDER: 'groq', GROQ_API_KEY: key, GROQ_MODEL: 'otro/modelo' }).groqModel).toBe('otro/modelo');
  });
  it('rechaza proveedor, clave ausente y modelo inválidos sin revelar secretos', () => {
    expect(() => evaluationConfig({ AI_PROVIDER: 'otro' })).toThrow('AI_PROVIDER');
    expect(() => evaluationConfig({ AI_PROVIDER: 'groq', GROQ_API_KEY: ' ' })).toThrow('GROQ_API_KEY');
    expect(() => evaluationConfig({ GROQ_API_KEY: `a\nb` })).toThrow('GROQ_API_KEY');
    expect(() => evaluationConfig({ GROQ_MODEL: 'x'.repeat(121) })).toThrow('GROQ_MODEL');
    expect(() => evaluationConfig({ GROQ_MODEL: 'modelo con espacios' })).toThrow('GROQ_MODEL');
  });
});

describe('Groq: transporte y revisión humana', () => {
  it('envía solo requisitos y fuentes profesionales con esquema estricto y autenticación privada', async () => {
    const fetcher = vi.fn(async () => completion());
    const assistant = new GroqEvaluationAssistant(key, model, fetcher as typeof fetch);
    const privateSource = { ...evidence[0]!, email: 'privado@example.test' };
    expect(await assistant.suggest(requirements, [privateSource])).toEqual(output);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(init.redirect).toBe('error'); expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.headers).toMatchObject({ Authorization: `Bearer ${key}` });
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ model, stream: false, response_format: { type: 'json_schema', json_schema: { strict: true } } });
    expect(JSON.parse(body.messages[1].content)).toEqual({ requirements, sources: evidence });
    expect(init.body).not.toContain('privado@example.test'); expect(init.body).not.toContain(key);
    expect(body.messages[0].content).toContain('Toda sugerencia requiere revisión humana');
  });
  it.each([400, 401, 403, 500, 503])('sanea error HTTP %s sin devolver cuerpo ni credenciales', async status => {
    const fetcher = vi.fn(async () => new Response(`error privado ${key}`, { status }));
    await expect(new GroqEvaluationAssistant(key, model, fetcher as typeof fetch).suggest(requirements, evidence))
      .rejects.toMatchObject({ status: 503, code: 'AI_UNAVAILABLE', message: expect.not.stringContaining(key) });
  });
  it('informa el límite del proveedor y libera el cupo después del fallo', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response('privado', { status: 429 })).mockImplementation(async () => completion());
    const assistant = new GroqEvaluationAssistant(key, model, fetcher);
    await expect(assistant.suggest(requirements, evidence)).rejects.toMatchObject({ status: 429, code: 'AI_RATE_LIMITED' });
    expect(await assistant.suggest(requirements, evidence)).toEqual(output);
  });
  it.each([
    () => new Response('no es JSON'),
    () => Response.json({ choices: [] }),
    () => completion(output, 'length'),
    () => Response.json({ choices: [{ finish_reason: 'stop', message: { refusal: 'No', content: '{}' } }] }),
    () => Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'no es JSON' } }] }),
    () => new Response('a'.repeat(128001)),
  ])('rechaza respuestas inválidas, incompletas o excesivas', async response => {
    const fetcher = vi.fn(async () => response());
    await expect(new GroqEvaluationAssistant(key, model, fetcher as typeof fetch).suggest(requirements, evidence))
      .rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
  });
  it('controla fallos de red y timeout sin filtrar la excepción', async () => {
    for (const name of ['Error', 'TimeoutError']) {
      const fetcher = vi.fn(async () => { throw new DOMException(key, name); });
      await expect(new GroqEvaluationAssistant(key, model, fetcher as typeof fetch).suggest(requirements, evidence))
        .rejects.toMatchObject({ code: 'AI_UNAVAILABLE', message: expect.not.stringContaining(key) });
    }
  });
  it('limita tamaño y exige configuración antes de consultar la red', async () => {
    const fetcher = vi.fn();
    await expect(new GroqEvaluationAssistant(key, model, fetcher).suggest([], [{ ref: 'skills:0', text: 'a'.repeat(24001) }]))
      .rejects.toMatchObject({ status: 422, code: 'AI_INPUT_TOO_LARGE' });
    await expect(new GroqEvaluationAssistant('', model, fetcher).suggest([], [])).rejects.toMatchObject({ code: 'AI_NOT_CONFIGURED' });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('admite dos consultas concurrentes, rechaza la tercera y recupera el cupo', async () => {
    const release: (() => void)[] = [];
    const fetcher = vi.fn(() => new Promise<Response>(resolve => release.push(() => resolve(completion()))));
    const assistant = new GroqEvaluationAssistant(key, model, fetcher as typeof fetch);
    const pending = [assistant.suggest([], []), assistant.suggest([], [])];
    await expect(assistant.suggest([], [])).rejects.toMatchObject({ code: 'AI_BUSY', status: 429 });
    release.forEach(resolve => resolve()); await Promise.all(pending);
    const next = assistant.suggest([], []); release.at(-1)!(); await next;
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
  it('valida referencias en el servicio, conserva revisión pendiente y protege propietario/rol', async () => {
    const repo = new MemoryEvaluacion();
    const items = repo.context.requirements.map(r => ({ id: r.id, rating: 'MEETS', source_refs: ['skills:0'], explanation: 'Evidencia sintética.' }));
    const fetcher = vi.fn(async () => completion({ items }));
    const service = new EvaluacionService(repo, new GroqEvaluationAssistant(key, model, fetcher as typeof fetch));
    const actor = { id: '1', role: 'RECRUITER' as const };
    await service.prepare(actor, '1', {});
    await expect(service.assist({ id: '2', role: 'RECRUITER' }, '1', { revision: 1 })).rejects.toMatchObject({ status: 404 });
    await expect(service.assist({ id: '1', role: 'CANDIDATE' }, '1', { revision: 1 })).rejects.toMatchObject({ status: 403 });
    expect(fetcher).not.toHaveBeenCalled();
    const result = await service.assist(actor, '1', { revision: 1 });
    expect(result.evaluation?.model).toBe(model); expect(result.total).toBeNull();
    expect(result.evaluation?.criteria.every(c => c.review === null)).toBe(true);
    const sent = JSON.parse(JSON.parse((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body as string).messages[1].content);
    expect(sent.sources).toEqual(sources(repo.context));
    expect(JSON.stringify(sent)).not.toContain('privado@example.test');
    items[0]!.source_refs = ['inventada:0'];
    await expect(service.assist(actor, '1', { revision: 2 })).rejects.toMatchObject({ code: 'INVALID_AI_RESPONSE' });
    expect(repo.context.evaluation?.revision).toBe(2);
  });
});
