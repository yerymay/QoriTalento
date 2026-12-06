USE qori_talento;

DELIMITER $$

DROP PROCEDURE IF EXISTS sp_seed_qori_1000$$
CREATE PROCEDURE sp_seed_qori_1000()
BEGIN
  DECLARE i INT DEFAULT 1;
  DECLARE v_recruiter_id BIGINT UNSIGNED;
  DECLARE v_candidate_id BIGINT UNSIGNED;
  DECLARE v_job_id BIGINT UNSIGNED;
  DECLARE v_app_id BIGINT UNSIGNED;

  -- 1. 10 Organizaciones (Total acumulado: 10)
  SET i = 1;
  WHILE i <= 10 DO
    INSERT INTO organizations (legal_name, verified_domain)
    VALUES (
      CONCAT('Corporación Andina Tech ', i, ' S.A.C.'),
      CONCAT('empresa', i, '.qoritalento.pe')
    );
    SET i = i + 1;
  END WHILE;

  -- 2. 100 Usuarios: 20 Reclutadores y 80 Candidatos (Total acumulado: 110)
  SET i = 1;
  WHILE i <= 100 DO
    INSERT INTO users (full_name, dni, email_normalized, password_hash, role, account_state, phone, email_verified_at)
    VALUES (
      IF(i <= 20, CONCAT('Reclutador ', i, ' Quispe'), CONCAT('Candidato ', i, ' Mamani')),
      LPAD(70000000 + i, 8, '0'),
      CONCAT('usuario', i, '@qoritalento.pe'),
      '$2b$12$KIXQoriTalentoHashDemo12345678901234567890123456',
      IF(i <= 20, 'RECRUITER', 'CANDIDATE'),
      'ACTIVE',
      CONCAT('+51983', LPAD(i, 6, '0')),
      NOW(3)
    );
    SET i = i + 1;
  END WHILE;

  -- 3. 20 Perfiles de Reclutador (Total acumulado: 130)
  SET i = 1;
  WHILE i <= 20 DO
    INSERT INTO recruiter_profiles (user_id, recruiter_kind, organization_id, phone_verified_at)
    VALUES (i, 'COMPANY', ((i - 1) % 10) + 1, NOW(3));
    SET i = i + 1;
  END WHILE;

  -- 4. 50 Ofertas Laborales (Total acumulado: 180)
  SET i = 1;
  WHILE i <= 50 DO
    SET v_recruiter_id = ((i - 1) % 20) + 1;
    INSERT INTO jobs (
      owner_user_id, title, description, area, location, modality, work_schedule,
      responsibilities_json, benefits_json, experience_required, education_required, status, published_at
    ) VALUES (
      v_recruiter_id,
      CONCAT('Desarrollador Full Stack Nivel ', ((i - 1) % 3) + 1, ' - Ref #', i),
      'Buscamos talento técnico para desarrollo de plataformas escalables y servicios cloud.',
      ELT(((i - 1) % 4) + 1, 'Tecnología', 'Datos e IA', 'Producto Digital', 'Infraestructura'),
      ELT(((i - 1) % 4) + 1, 'Abancay, Apurímac', 'Lima, Perú', 'Cusco, Perú', 'Arequipa, Perú'),
      ELT(((i - 1) % 3) + 1, 'REMOTE', 'HYBRID', 'ONSITE'),
      'Lunes a Viernes 09:00 - 18:00',
      '["Desarrollar APIs REST","Revisar código en equipo","Optimizar consultas SQL"]',
      '["Seguro EPS","Capacitación continua","Bono por desempeño"]',
      '2 años de experiencia comprobada',
      'Bachiller o Titulado en Ingeniería de Sistemas o afines',
      'PUBLISHED',
      NOW(3)
    );
    SET i = i + 1;
  END WHILE;

  -- 5. 100 Requisitos de Ofertas (2 por cada job) (Total acumulado: 280)
  SET i = 1;
  WHILE i <= 100 DO
    SET v_job_id = ((i - 1) % 50) + 1;
    INSERT INTO job_requirements (job_id, description, requirement_kind, importance, sort_order)
    VALUES (
      v_job_id,
      IF(i % 2 = 1, 'Dominio de SQL y diseño relacional', 'Experiencia con Git y metodologías ágiles'),
      'TECHNICAL_SKILL',
      IF(i % 2 = 1, 'REQUIRED', 'PREFERRED'),
      (i % 2) + 1
    );
    SET i = i + 1;
  END WHILE;

  -- 6. 250 Postulaciones (Total acumulado: 530)
  SET i = 1;
  WHILE i <= 250 DO
    SET v_job_id = ((i - 1) % 50) + 1;
    SET v_candidate_id = 21 + ((i - 1) % 80);
    INSERT INTO applications (job_id, candidate_user_id, status, submitted_at)
    VALUES (
      v_job_id,
      v_candidate_id,
      ELT(((i - 1) % 4) + 1, 'SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'EVALUATED'),
      NOW(3)
    );
    SET i = i + 1;
  END WHILE;

  -- 7. 150 Documentos CV (Total acumulado: 680)
  SET i = 1;
  WHILE i <= 150 DO
    INSERT INTO cv_documents (application_id, storage_key, original_filename, sha256, mime_type, byte_size, scan_status)
    VALUES (
      i,
      CONCAT('private/cvs/2026/12/cv_app_', i, '.pdf'),
      CONCAT('Curriculum_Vitae_', i, '.pdf'),
      SHA2(CONCAT('qori_cv_', i), 256),
      'application/pdf',
      150000 + (i * 512),
      'CLEAN'
    );
    SET i = i + 1;
  END WHILE;

  -- 8. 150 Evaluaciones IA (Total acumulado: 830)
  SET i = 1;
  WHILE i <= 150 DO
    INSERT INTO ai_evaluations (
      application_id, model_tag, prompt_version, rubric_version, status, score, explanation, input_snapshot_json
    ) VALUES (
      i,
      'gemini-2.5-pro-eval',
      'v1.2.0',
      'rubric-mvp-01',
      'COMPLETED',
      ROUND(65 + (RAND() * 35), 2),
      'Perfil alineado con los requisitos técnicos principales de la vacante.',
      JSON_OBJECT('match_skills', 0.88, 'experience_years', 3)
    );
    SET i = i + 1;
  END WHILE;

  -- 9. 170 Eventos de Auditoría (Total exacto: 1,000 registros)
  SET i = 1;
  WHILE i <= 170 DO
    INSERT INTO audit_events (actor_user_id, resource_kind, resource_id, action, result, trace_id)
    VALUES (
      ((i - 1) % 100) + 1,
      'APPLICATION',
      ((i - 1) % 250) + 1,
      'SEED_INITIALIZATION',
      'SUCCESS',
      CONCAT('trace-seed-', LPAD(i, 5, '0'))
    );
    SET i = i + 1;
  END WHILE;

END$$

DELIMITER ;

CALL sp_seed_qori_1000();
DROP PROCEDURE IF EXISTS sp_seed_qori_1000;

-- Verificación de los 1,000 registros insertados
SELECT 
  (SELECT COUNT(*) FROM organizations) +
  (SELECT COUNT(*) FROM users) +
  (SELECT COUNT(*) FROM recruiter_profiles) +
  (SELECT COUNT(*) FROM jobs) +
  (SELECT COUNT(*) FROM job_requirements) +
  (SELECT COUNT(*) FROM applications) +
  (SELECT COUNT(*) FROM cv_documents) +
  (SELECT COUNT(*) FROM ai_evaluations) +
  (SELECT COUNT(*) FROM audit_events) AS total_registros_inyectados;