export function evaluationConfig(values: Record<string, string | undefined>) {
  const groqApiKey = values.GROQ_API_KEY?.trim() ?? '';
  const provider = values.AI_PROVIDER?.trim() || (groqApiKey ? 'groq' : 'ollama');
  if (provider !== 'groq' && provider !== 'ollama') {
    throw new Error('AI_PROVIDER debe ser groq u ollama');
  }
  if (provider === 'groq' && !groqApiKey) throw new Error('Configura GROQ_API_KEY para usar Groq');
  if (groqApiKey && /[\r\n]/.test(groqApiKey)) throw new Error('GROQ_API_KEY contiene caracteres no válidos');
  const groqModel = values.GROQ_MODEL?.trim() || 'openai/gpt-oss-20b';
  if (!/^[a-zA-Z0-9][a-zA-Z0-9/._:-]{0,119}$/.test(groqModel)) {
    throw new Error('GROQ_MODEL debe ser un identificador de modelo válido de hasta 120 caracteres');
  }
  return { provider, groqApiKey, groqModel };
}
