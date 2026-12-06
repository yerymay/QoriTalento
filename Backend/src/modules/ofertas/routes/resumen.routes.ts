import { Router } from 'express';
import type { AuthService } from '../../auth/services/auth.service.js';
import { requireRole } from '../../auth/routes/auth.routes.js';
import { ResumenController } from '../controllers/resumen.controller.js';
import { ResumenService } from '../services/resumen.service.js';
import type { ResumenRepository } from '../repositories/resumen.repository.js';

export function createResumenRoutes(repo: ResumenRepository, auth: AuthService) {
  const routes = Router();
  const controller = new ResumenController(new ResumenService(repo));
  routes.get('/recruiter/summary', requireRole(auth, 'RECRUITER'), controller.read);
  return routes;
}
