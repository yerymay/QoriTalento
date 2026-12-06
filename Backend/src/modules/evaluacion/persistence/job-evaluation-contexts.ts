import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import type { CvProfile } from '../../cv/repositories/cv.repository.js';
import type { Exam, Attempt } from '../../examenes/repositories/examenes.repository.js';
import type { Evaluation, EvaluationContext } from '../repositories/evaluacion.repository.js';
const parsed=<T>(value:unknown):T=>(typeof value==='string'?JSON.parse(value):value) as T;
const iso=(value:Date|string)=>new Date(value).toISOString();

/** Snapshot por oferta: consultas en lote, sin una lectura SQL por postulante. */
export async function jobEvaluationContexts(c:PoolConnection,owner:string,id:string):Promise<EvaluationContext[]|null>{
  const [jobs]=await c.execute<RowDataPacket[]>('SELECT CAST(id AS CHAR) id,title,experience_required,education_required FROM jobs WHERE id=? AND owner_user_id=?',[id,owner]);
  const job=jobs[0];if(!job)return null;
  const [requirements]=await c.execute<RowDataPacket[]>('SELECT CAST(id AS CHAR) id,description FROM job_requirements WHERE job_id=? ORDER BY sort_order,id',[id]);
  const [examRows]=await c.execute<RowDataPacket[]>("SELECT CAST(id AS CHAR) id,title,time_limit_seconds,version_number,status FROM exams WHERE job_id=? AND status='PUBLISHED' ORDER BY id",[id]);
  const [questions]=await c.execute<RowDataPacket[]>("SELECT CAST(q.id AS CHAR) id,CAST(q.exam_id AS CHAR) exam_id,q.question_text text FROM exam_questions q JOIN exams e ON e.id=q.exam_id WHERE e.job_id=? AND e.status='PUBLISHED' ORDER BY q.sort_order,q.id",[id]);
  const [options]=await c.execute<RowDataPacket[]>("SELECT CAST(o.id AS CHAR) id,CAST(o.question_id AS CHAR) question_id,o.option_text text,o.is_correct FROM exam_options o JOIN exam_questions q ON q.id=o.question_id JOIN exams e ON e.id=q.exam_id WHERE e.job_id=? AND e.status='PUBLISHED' ORDER BY o.sort_order,o.id",[id]);
  const [applications]=await c.execute<RowDataPacket[]>(`SELECT CAST(a.id AS CHAR) id,CAST(v.id AS CHAR) profile_id,v.data_json,r.document_json FROM applications a
    LEFT JOIN candidate_profile_versions v ON v.id=(SELECT MAX(v2.id) FROM application_profile_snapshots s JOIN candidate_profile_versions v2 ON v2.id=s.profile_version_id
      WHERE s.application_id=a.id AND v2.candidate_user_id=a.candidate_user_id AND v2.confirmed_at IS NOT NULL)
    LEFT JOIN m06_evaluation_revisions r ON r.application_id=a.id AND r.revision=(SELECT MAX(r2.revision) FROM m06_evaluation_revisions r2 WHERE r2.application_id=a.id)
    WHERE a.job_id=? ORDER BY a.id`,[id]);
  const [attemptRows]=await c.execute<RowDataPacket[]>(`SELECT CAST(t.id AS CHAR) id,CAST(t.exam_id AS CHAR) exam_id,CAST(t.application_id AS CHAR) application_id,
    t.status,t.started_at_utc,t.deadline_at_utc,t.finished_at_utc FROM exam_attempts t JOIN applications a ON a.id=t.application_id JOIN exams e ON e.id=t.exam_id AND e.job_id=a.job_id
    WHERE a.job_id=? AND e.status='PUBLISHED' ORDER BY t.id`,[id]);
  const [answerRows]=await c.execute<RowDataPacket[]>(`SELECT CAST(r.attempt_id AS CHAR) attempt_id,CAST(r.question_id AS CHAR) question_id,CAST(r.option_id AS CHAR) option_id,r.client_revision,r.accepted_at_utc
    FROM exam_answers r JOIN exam_attempts t ON t.id=r.attempt_id JOIN applications a ON a.id=t.application_id JOIN exams e ON e.id=t.exam_id AND e.job_id=a.job_id
    WHERE a.job_id=? AND e.status='PUBLISHED' ORDER BY r.question_id`,[id]);
  const optionsByQuestion=new Map<string,Exam['questions'][number]['options']>();
  for(const o of options){const group=optionsByQuestion.get(o.question_id)??[];group.push({id:o.id,text:o.text,is_correct:!!o.is_correct});optionsByQuestion.set(o.question_id,group);}
  const questionsByExam=new Map<string,Exam['questions']>();
  for(const q of questions){const group=questionsByExam.get(q.exam_id)??[];group.push({id:q.id,text:q.text,options:optionsByQuestion.get(q.id)??[]});questionsByExam.set(q.exam_id,group);}
  const exams:Exam[]=examRows.map(e=>({id:e.id,job_id:job.id,job_title:job.title,title:e.title,time_limit_seconds:e.time_limit_seconds,version_number:e.version_number,status:e.status,questions:questionsByExam.get(e.id)??[]}));
  const answersByAttempt=new Map<string,Attempt['answers']>();
  for(const a of answerRows){const group=answersByAttempt.get(a.attempt_id)??[];group.push({question_id:a.question_id,option_id:a.option_id,client_revision:a.client_revision,accepted_at_utc:iso(a.accepted_at_utc)});answersByAttempt.set(a.attempt_id,group);}
  const attemptsByApplicationExam=new Map<string,Attempt[]>();
  for(const t of attemptRows){const key=t.application_id+':'+t.exam_id,group=attemptsByApplicationExam.get(key)??[];group.push({id:t.id,exam_id:t.exam_id,application_id:t.application_id,status:t.status,started_at_utc:iso(t.started_at_utc),deadline_at_utc:iso(t.deadline_at_utc),finished_at_utc:t.finished_at_utc?iso(t.finished_at_utc):null,answers:answersByAttempt.get(t.id)??[]});attemptsByApplicationExam.set(key,group);}
  const criteria=[...requirements.map(r=>({id:'requirement:'+r.id,text:String(r.description)})),...(job.experience_required?.trim()?[{id:'experience_required',text:String(job.experience_required)}]:[]),...(job.education_required?.trim()?[{id:'education_required',text:String(job.education_required)}]:[])];
  return applications.map(a=>({application_id:a.id,job_id:job.id,job_title:job.title,confirmed:a.profile_id?{id:a.profile_id,profile:parsed<CvProfile>(a.data_json)}:null,requirements:criteria,exams:exams.map(exam=>({exam,attempts:attemptsByApplicationExam.get(a.id+':'+exam.id)??[]})),evaluation:a.document_json?parsed<Evaluation>(a.document_json):null}));
}
