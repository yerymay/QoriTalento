export type VistaSkeleton = 'ofertas-propias' | 'ofertas' | 'oferta' | 'oferta-nueva' | 'oferta-editar'
  | 'postulacion' | 'postulantes' | 'cv-reclutador' | 'cv-postulante' | 'perfil-curricular'
  | 'evaluacion' | 'resultados' | 'ficha' | 'postulaciones' | 'historial' | 'pruebas' | 'pruebas-propias'
  | 'prueba-editor' | 'prueba' | 'perfil' | 'configuracion';

const vistas: Record<string, VistaSkeleton> = {
  '/reclutador/ofertas': 'ofertas-propias', '/postulante/ofertas': 'ofertas',
  '/postulante/oferta': 'oferta', '/reclutador/nueva-oferta': 'oferta-nueva',
  '/reclutador/editar-oferta': 'oferta-editar', '/postulante/postular': 'postulacion',
  '/reclutador/postulantes': 'postulantes', '/reclutador/cv': 'cv-reclutador',
  '/postulante/cv': 'cv-postulante', '/reclutador/evaluacion': 'evaluacion',
  '/reclutador/resultados': 'resultados', '/postulante/postulaciones': 'postulaciones',
  '/reclutador/examenes': 'pruebas-propias', '/postulante/examenes': 'pruebas',
  '/reclutador/examen': 'prueba-editor', '/postulante/examen': 'prueba',
  '/perfil': 'perfil', '/configuracion': 'configuracion',
};
export const skeletonDeRuta = (path: string): VistaSkeleton => vistas[path.replace(/\/$/, '')] ?? 'perfil';
