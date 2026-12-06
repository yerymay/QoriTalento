import type { Assessment, EvaluationView, Rating } from './evaluacion.service';

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const number = (value: number) => new Intl.NumberFormat('es-PE',{maximumFractionDigits:2}).format(value);
const ratings: Record<Rating,string> = {MEETS:'Cumple',PARTIAL:'Cumple parcialmente',DOES_NOT_MEET:'No cumple',INSUFFICIENT_EVIDENCE:'Sin evidencia suficiente'};
const fields: Record<string,string> = {summary:'Resumen',education:'Formación',experience:'Experiencia',skills:'Habilidades',languages:'Idiomas'};
const icon = (path: string) => `<svg class="ui-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="${path}" /></svg>`;
const badge = (text: string, tone = '') => `<span class="ui-badge"${tone ? ` data-tone="${tone}"` : ''}>${esc(text)}</span>`;

function evidence(assessment: Assessment, view: EvaluationView) {
  return assessment.source_refs.length ? assessment.source_refs.map(ref => {
    const source = view.evaluation?.sources.find(s => s.ref === ref);
    return `<li><span>${esc(fields[ref.split(':')[0]!] ?? 'Perfil')}</span><p>${esc(source?.text)}</p></li>`;
  }).join('') : '<li>No hay evidencia suficiente para este requisito.</li>';
}

function summary(v: EvaluationView) {
  const reviewed = v.evaluation?.criteria.some(c => c.review && c.review.rating !== 'INSUFFICIENT_EVIDENCE');
  return `<aside class="evaluation-summary ui-panel" aria-labelledby="evaluation-summary">
    <div class="evaluation-summary-heading"><h2 id="evaluation-summary">Resumen de evaluación</h2>${badge(v.total === null ? 'En revisión' : 'Revisado',v.total === null ? '' : 'success')}</div>
    <dl class="evaluation-scores">
      <div><dt>Perfil revisado <span>Hasta ${v.profile_max} puntos</span></dt><dd>${reviewed ? `${number(v.profile_points)} <span>/ ${v.profile_max}</span>` : 'Por revisar'}</dd></div>
      <div><dt>Examen <span>${v.exam_count ? 'Hasta 40 puntos' : 'Sin examen publicado'}</span></dt><dd>${v.exam_count ? (v.exam_points === null ? 'Pendiente' : `${number(v.exam_points)} <span>/ 40</span>`) : 'No corresponde'}</dd></div>
      <div class="evaluation-total"><dt>Total indicativo<span>Última revisión guardada</span></dt><dd data-evaluation-total>${v.total === null ? 'Pendiente de revisión' : `${number(v.total)} / 100`}</dd></div>
    </dl>
    ${v.pending.length ? `<div class="ui-alert evaluation-pending" data-tone="warning"><strong>Para completar el resultado</strong><ul>${v.pending.map(text => `<li>${esc(text)}</li>`).join('')}</ul></div>` : '<p class="evaluation-reviewed-note">Revisión guardada. Este resultado orienta la evaluación; la decisión de selección sigue en tus manos.</p>'}
    <section class="evaluation-exam" aria-labelledby="objective-title"><h3 id="objective-title">Calificación objetiva del examen</h3>
      ${v.grades.length ? `<ul>${v.grades.map(g => `<li><div><strong>${esc(g.title)}</strong><span>${number(g.percent)} %</span></div><p>${g.correct} de ${g.total} respuestas correctas · ${g.unanswered} sin respuesta válida.</p></li>`).join('')}</ul>` : `<p>${v.exam_count ? 'Aún no hay intentos finalizados. Las respuestas guardadas se califican al finalizar el intento.' : 'Esta oferta no tiene un examen publicado.'}</p>`}
    </section>
    <details class="evaluation-calculation"><summary>Cómo se calcula este resultado${icon('m9 6 6 6-6 6')}</summary><div>
      <p>${v.profile_max === 60 ? 'Con examen: perfil hasta 60 puntos y examen hasta 40.' : 'Sin examen publicado: perfil sobre 100 puntos.'} Las modalidades no son directamente equivalentes.</p>
      <p>Cumple aporta el 100 % del peso; cumple parcialmente, el 50 %; no cumple, el 0 %. Sin evidencia suficiente mantiene el total pendiente, incluso con peso cero.</p>
      <p>Las preguntas filtro son información de apoyo: no suman puntos ni descartan postulantes. La rúbrica aún requiere validación para uso real.</p>
      ${v.evaluation ? `<p>Perfil confirmado · versión ${esc(v.evaluation.profile_version_id)}. Los pesos de esta evaluación deben sumar ${v.profile_max} puntos.</p>` : ''}
    </div></details>
  </aside>`;
}

export function evaluationTemplate(v: EvaluationView) {
  const e = v.evaluation;
  const initials = v.candidate_name?.trim().split(/\s+/u).slice(0,2).map(word => Array.from(word)[0]).join('') ?? '';
  const identity = `<header class="evaluation-person"><span class="evaluation-avatar" aria-hidden="true">${esc(initials) || icon('M6 20v-2a6 6 0 0 1 12 0v2M9 8a3 3 0 1 0 6 0 3 3 0 0 0-6 0')}</span><div><h2>${esc(v.candidate_name ?? 'Perfil pendiente de confirmación')}</h2><p>${esc(v.job_title)}</p></div>${badge(v.confirmed ? 'Perfil confirmado' : 'Por confirmar',v.confirmed ? 'success' : 'warning')}</header>`;
  if (!e) return identity + `<div class="evaluation-workspace"><section class="evaluation-start ui-panel"><div class="evaluation-start-icon">${icon('M8 3h8l4 4v14H4V3h4Zm7 0v5h5M8 12h8m-8 4h5')}</div><h2>Revisión por requisito</h2><p>${!v.confirmed ? 'Espera a que el postulante confirme su perfil. Puedes consultar el expediente.' : !v.requirement_count ? 'Define los requisitos de la oferta antes de evaluar.' : 'Prepara el desglose con pesos iguales. Después puedes pedir sugerencias o revisar la evidencia manualmente.'}</p><button type="button" class="ui-button--primary" data-prepare ${!v.confirmed || !v.requirement_count ? 'disabled' : ''}>Preparar evaluación</button>${v.confirmed && v.requirement_count ? `<p class="evaluation-muted">${v.requirement_count} requisitos · perfil hasta ${v.profile_max} puntos</p>` : ''}</section>${summary(v)}</div>`;
  const complete = e.criteria.filter(c => c.review && c.review.rating !== 'INSUFFICIENT_EVIDENCE' && c.review.source_refs.length && c.review.explanation.trim()).length;
  return identity + `<form data-evaluation-form><fieldset data-evaluation-fields class="evaluation-fields" ${v.stale ? 'disabled' : ''}>
    ${v.stale ? '<div class="ui-alert evaluation-stale" data-tone="warning"><strong>Las fuentes cambiaron</strong><p>Esta revisión se conserva como referencia. No se puede modificar hasta resolver la actualización de las fuentes.</p></div>' : ''}
    <div class="evaluation-workspace"><div class="evaluation-review">
      <header class="evaluation-review-toolbar"><h2 class="sr-only">Revisión por requisito</h2><span data-criterion-position class="evaluation-position" aria-live="polite" aria-atomic="true">Requisito 1 de ${e.criteria.length}</span><nav class="evaluation-index" aria-label="Ir a un requisito">${e.criteria.map((c,i)=>`<a href="#criterion-title-${i}" data-criterion-jump="${i}" ${i===0?'aria-current="step"':''} aria-label="Requisito ${i+1}: ${esc(c.text)}">${i+1}</a>`).join('')}</nav><span data-review-progress class="evaluation-review-count" title="Requisitos con valoración y evidencia">${complete}/${e.criteria.length} revisados</span><button data-assist type="button" class="ui-button--ghost" aria-label="Solicitar sugerencias de Ollama" title="Solicitar sugerencias de Ollama">${icon('M12 3v4m0 10v4M3 12h4m10 0h4M5.5 5.5l2.8 2.8m7.4 7.4 2.8 2.8M5.5 18.5l2.8-2.8m7.4-7.4 2.8-2.8')}Sugerencias</button></header>
      <div class="evaluation-criteria" role="region" aria-label="Requisitos por revisar" tabindex="0">${e.criteria.map((c,i) => `<section data-criterion="${i}" class="evaluation-criterion ui-panel" aria-labelledby="criterion-title-${i}">
        <header class="evaluation-criterion-heading"><span class="evaluation-criterion-number" aria-hidden="true">${i+1}</span><h3 id="criterion-title-${i}" tabindex="-1">${esc(c.text)}</h3><span data-criterion-status class="ui-badge" ${c.review ? `data-tone="${c.review.rating === 'INSUFFICIENT_EVIDENCE' ? 'warning' : 'success'}"` : ''}>${c.review ? c.review.rating === 'INSUFFICIENT_EVIDENCE' ? 'Sin evidencia' : 'Revisado' : 'Sin revisar'}</span></header>
        <div class="evaluation-criterion-body">
          ${c.suggestion ? `<section class="evaluation-suggestion" aria-label="Sugerencia para ${esc(c.text)}"><div class="evaluation-suggestion-heading"><h4>Sugerencia de Ollama</h4>${badge(ratings[c.suggestion.rating])}</div><p>${esc(c.suggestion.explanation)}</p><ul class="evaluation-citations">${evidence(c.suggestion,v)}</ul><button type="button" data-use="${i}" class="ui-button--secondary">Usar como borrador de revisión</button><p class="evaluation-muted">La sugerencia no sustituye tu valoración.</p></section>` : ''}
          <div class="evaluation-rating-row"><label for="criterion-rating-${i}"><span>Tu valoración</span><span class="evaluation-select"><select id="criterion-rating-${i}" data-rating class="q-input"><option value="">Sin revisar</option>${Object.entries(ratings).map(([key,label]) => `<option value="${key}" ${c.review?.rating === key ? 'selected' : ''}>${label}</option>`).join('')}</select>${icon('m6 9 6 6 6-6')}</span></label><label for="criterion-weight-${i}"><span>Peso en puntos</span><input id="criterion-weight-${i}" data-weight class="q-input" type="number" min="0" max="${e.profile_max}" step="0.01" required value="${esc(c.weight)}" /></label></div>
          <details class="evaluation-evidence"><summary aria-controls="evaluation-evidence-${i}">Elegir evidencia del perfil confirmado<span data-evidence-count>${c.review?.source_refs.length ?? 0} ${c.review?.source_refs.length === 1 ? 'seleccionada' : 'seleccionadas'}</span>${icon('m9 6 6 6-6 6')}</summary><div id="evaluation-evidence-${i}" popover="auto" class="evaluation-evidence-popup" role="region" aria-label="Evidencia del requisito ${i+1}"><header><div><strong>Evidencia del requisito ${i+1}</strong><p>Marca los fragmentos que sustentan tu valoración.</p></div><button type="button" data-evidence-close class="ui-button--icon" aria-label="Cerrar selección de evidencia">${icon('m6 6 12 12M6 18 18 6')}</button></header><div class="evaluation-source-list">
            ${e.sources.length ? e.sources.map(s => `<label><input type="checkbox" data-source value="${esc(s.ref)}" ${c.review?.source_refs.includes(s.ref) ? 'checked' : ''} class="h-5 w-5 shrink-0 rounded border-slate-400 text-sky-700 focus:ring-sky-600" /><span><strong>${esc(fields[s.ref.split(':')[0]!] ?? 'Perfil')}</strong><span>${esc(s.text)}</span></span></label>`).join('') : '<p>No hay información profesional confirmada. Mantén la valoración sin evidencia suficiente.</p>'}
          </div><footer><a data-evaluation-open-cv href="/reclutador/cv?application=${encodeURIComponent(v.application_id)}" class="q-link">Contrastar con el perfil y el PDF${icon('M14 3h7v7m0-7L10 14M10 3H3v18h18v-7')}</a></footer></div></details>
          <label class="evaluation-explanation" for="criterion-explanation-${i}"><span>Explicación de tu valoración</span><textarea id="criterion-explanation-${i}" data-explanation rows="3" maxlength="2000" class="q-input" placeholder="Explica cómo se relaciona la evidencia con el requisito.">${esc(c.review?.explanation ?? '')}</textarea></label>
        </div>
      </section>`).join('')}</div>
    </div>${summary(v)}</div>
    <footer class="evaluation-savebar ui-panel"><div class="evaluation-save-top"><p data-weight-total role="status"></p><p data-unsaved class="evaluation-muted">Los puntos mostrados corresponden a la última revisión guardada.</p></div><div class="evaluation-save-actions"><label><input data-human-confirm type="checkbox" required class="h-5 w-5 shrink-0 rounded text-sky-700 focus:ring-sky-600" /><span>He contrastado las valoraciones con la evidencia. Guardar esta revisión no selecciona ni descarta al postulante.</span></label><button type="submit" class="ui-button--primary">${icon('m5 12 4 4L19 6')}Guardar revisión</button></div></footer>
  </fieldset></form>`;
}
