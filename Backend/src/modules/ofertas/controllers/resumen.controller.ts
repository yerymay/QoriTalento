import { asyncHandler } from '../../../shared/errors.js';
import type { ResumenService } from '../services/resumen.service.js';

export class ResumenController {
  constructor(private service: ResumenService) {}
  read = asyncHandler(async (req, res) => {
    res.json(await this.service.read(res.locals.session.user, req.query));
  });
}
