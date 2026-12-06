import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { tokenHash } from '../src/modules/auth/services/password.js';
import type { AuthRepository, User } from '../src/modules/auth/repositories/auth.repository.js';
import type { Resumen, ResumenRepository } from '../src/modules/ofertas/repositories/resumen.repository.js';
import { ResumenService } from '../src/modules/ofertas/services/resumen.service.js';

const empty: Resumen = {totals:{jobs:0,published:0,drafts:0,applications:0,pending:0,advances:0},recent_jobs:[]};
const fixture: Resumen = {totals:{jobs:24,published:12,drafts:4,applications:53,pending:11,advances:8},recent_jobs:[
  {id:'30',title:'Diseñador/a de Producto',area:'Producto',status:'PUBLISHED',applicant_count:5,published_at:'2026-12-01T14:00:00.000Z'},
  {id:'29',title:'Desarrollador/a Frontend',area:null,status:'DRAFT',applicant_count:0,published_at:null},
  {id:'28',title:'Analista de Selección',area:'Personas',status:'CLOSED',applicant_count:2,published_at:'2026-11-01T14:00:00.000Z'},
]};
let app: ReturnType<typeof createApp>, repo: ResumenRepository;
const path='/api/v1/recruiter/summary';
const get=(actor=1,url=path)=>request(app).get(url).set('Cookie','qt_session='+String(actor).repeat(64));
beforeEach(()=>{
  repo={read:vi.fn(async owner=>structuredClone(owner==='1'?fixture:empty))};
  const unused=async():Promise<never>=>{throw new Error('No usado');};
  const auth:AuthRepository={findByEmail:unused,createUser:unused,createSession:unused,touchSession:unused,deleteSession:unused,updateProfile:unused,findSession:async hash=>{
    const id=[1,2,3].find(n=>tokenHash(String(n).repeat(64))===hash);
    return id?{user:{id:String(id),role:id===3?'CANDIDATE':'RECRUITER',account_state:'ACTIVE',kind:id===3?null:'COMPANY'} as User,expires_at:new Date(Date.now()+60000)}:null;
  }};
  app=createApp({checkConnection:async()=>{}},auth,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,repo);
});
describe('Resumen privado del reclutador',()=>{
  it('exige sesión y rol antes de leer datos',async()=>{
    expect((await request(app).get(path)).status).toBe(401);
    expect((await get(3)).status).toBe(403);
    expect(repo.read).not.toHaveBeenCalled();
  });
  it('devuelve totales completos independientes de las tres filas recientes',async()=>{
    const result=await get(); expect(result.status).toBe(200); expect(result.body).toEqual(fixture);
    expect(repo.read).toHaveBeenCalledExactlyOnceWith('1');
    expect(result.headers['cache-control']).toBe('no-store');
  });
  it('aísla otra cuenta y conserva ceros reales sin datos de ejemplo',async()=>{
    const result=await get(2); expect(result.status).toBe(200); expect(result.body).toEqual(empty);
    expect(repo.read).toHaveBeenCalledExactlyOnceWith('2');
  });
  it.each(['user_id=2','ownerId=2','status=PUBLISHED','page=2'])('rechaza identidad o filtros enviados: %s',async query=>{
    const result=await get(1,path+'?'+query); expect(result.status).toBe(400); expect(repo.read).not.toHaveBeenCalled();
    expect(result.body.error.request_id).toBe(result.headers['x-request-id']);
  });
  it('rechaza solicitudes de otro origen',async()=>{
    expect((await get().set('Sec-Fetch-Site','cross-site')).status).toBe(403); expect(repo.read).not.toHaveBeenCalled();
  });
  it('oculta detalles internos cuando falla persistencia y permite reintentar',async()=>{
    vi.mocked(repo.read).mockRejectedValueOnce(new Error('mysql DB_PASSWORD secreto'));
    const result=await get(); expect(result.status).toBe(503); expect(JSON.stringify(result.body)).not.toMatch(/mysql|DB_PASSWORD|secreto/);
    expect(result.body.error.request_id).toBe(result.headers['x-request-id']); expect((await get()).status).toBe(200);
  });
  it('no expone mutaciones y el servicio también exige rol',async()=>{
    expect((await request(app).post(path).set('X-Qori-Client','web').send({})).status).toBe(404);
    await expect(new ResumenService(repo).read({id:'3',role:'CANDIDATE'},{})).rejects.toMatchObject({status:403});
    expect(repo.read).not.toHaveBeenCalled();
  });
});
