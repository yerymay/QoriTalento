import { AppError } from '../../../shared/errors.js';
import type { ResumenRepository } from '../repositories/resumen.repository.js';

export class ResumenService {
  constructor(private repo: ResumenRepository) {}
  async read(actor: { id: string; role: string }, query: Record<string, unknown>) {
    if (actor.role !== 'RECRUITER') throw new AppError(403, 'FORBIDDEN', 'Esta vista es solo para reclutadores.');
    if (Object.keys(query).length) throw new AppError(400, 'INVALID_QUERY', 'El resumen no admite filtros.');
    return this.repo.read(actor.id);
  }
}
