import { getJson } from '../compartido/services/api';
export interface Resumen {
  totals: { jobs: number; published: number; drafts: number; applications: number; pending: number; advances: number };
  recent_jobs: Array<{ id: string; title: string; area: string | null; status: string; applicant_count: number; published_at: string | null }>;
}
export const resumenApi = { read: () => getJson<Resumen>('recruiter/summary') };
