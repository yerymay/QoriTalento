import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { Resumen, ResumenRepository } from '../repositories/resumen.repository.js';

export class MySqlResumenRepository implements ResumenRepository {
  constructor(private pool: Pool) {}
  async read(ownerId: string): Promise<Resumen> {
    const connection = await this.pool.getConnection();
    try {
      // Un mismo snapshot para que las métricas y las filas no discrepen entre consultas.
      await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      await connection.beginTransaction();
      const [jobs] = await connection.execute<RowDataPacket[]>(
        `SELECT COUNT(*) jobs, COALESCE(SUM(status='PUBLISHED'),0) published,
          COALESCE(SUM(status='DRAFT'),0) drafts FROM jobs WHERE owner_user_id=?`, [ownerId]);
      const [applications] = await connection.execute<RowDataPacket[]>(
        `SELECT COUNT(*) applications, COALESCE(SUM(a.status='PENDING'),0) pending,
          COALESCE(SUM(a.status='ADVANCES'),0) advances
          FROM applications a JOIN jobs j ON j.id=a.job_id WHERE j.owner_user_id=?`, [ownerId]);
      const [recent] = await connection.execute<RowDataPacket[]>(
        `SELECT CAST(j.id AS CHAR) id,j.title,j.area,j.status,j.published_at,
          (SELECT COUNT(DISTINCT a.candidate_user_id) FROM applications a WHERE a.job_id=j.id) applicant_count
          FROM jobs j WHERE j.owner_user_id=? ORDER BY j.created_at DESC,j.id DESC LIMIT 3`, [ownerId]);
      await connection.commit();
      return {
        totals: {
          jobs: Number(jobs[0]!.jobs), published: Number(jobs[0]!.published), drafts: Number(jobs[0]!.drafts),
          applications: Number(applications[0]!.applications), pending: Number(applications[0]!.pending), advances: Number(applications[0]!.advances),
        },
        recent_jobs: recent.map(row => ({
          id: row.id, title: row.title, area: row.area, status: row.status,
          applicant_count: Number(row.applicant_count), published_at: row.published_at ? new Date(row.published_at).toISOString() : null,
        })),
      };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally { connection.release(); }
  }
}
