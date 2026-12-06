/** Los popovers nativos salen del recorte de los paneles sin sacar las fuentes del formulario. */
export function bindEvidencePopovers(form: HTMLFormElement) {
  const disposers: Array<()=>void> = [];
  const details = [...form.querySelectorAll<HTMLDetailsElement>('.evaluation-evidence')];
  for (const detail of details) {
    const popup = detail.querySelector<HTMLElement>('[popover]')!, summary = detail.querySelector<HTMLElement>('summary')!;
    if (typeof popup.showPopover !== 'function') { popup.removeAttribute('popover'); continue; }
    const position = () => {
      if (!popup.matches(':popover-open')) return;
      const anchor = summary.getBoundingClientRect(), width = Math.min(544,innerWidth-24);
      const spaceBelow = innerHeight-anchor.bottom-12, spaceAbove = anchor.top-12;
      const below = spaceBelow >= Math.min(320,spaceAbove);
      const max = Math.max(160,Math.min(460,(below?spaceBelow:spaceAbove)));
      popup.style.width=width+'px';popup.style.maxHeight=Math.min(max,innerHeight-24)+'px';
      popup.style.left=Math.max(12,Math.min(anchor.left,innerWidth-width-12))+'px';
      popup.style.top=Math.max(12,below?Math.min(anchor.bottom+6,innerHeight-popup.offsetHeight-12):anchor.top-popup.offsetHeight-6)+'px';
    };
    const onDetail = () => {
      if (detail.open && !popup.matches(':popover-open')) { popup.showPopover(); position(); }
      else if (!detail.open && popup.matches(':popover-open')) popup.hidePopover();
    };
    const onPopup = () => { if (!popup.matches(':popover-open') && detail.open) detail.open=false; };
    const close = () => { if (popup.matches(':popover-open')) popup.hidePopover(); detail.open=false;summary.focus({preventScroll:true}); };
    detail.addEventListener('toggle',onDetail);popup.addEventListener('toggle',onPopup);
    popup.querySelector('[data-evidence-close]')!.addEventListener('click',close);
    window.addEventListener('resize',position);document.addEventListener('scroll',position,true);
    disposers.push(()=>{detail.removeEventListener('toggle',onDetail);popup.removeEventListener('toggle',onPopup);window.removeEventListener('resize',position);document.removeEventListener('scroll',position,true);if(popup.matches(':popover-open'))popup.hidePopover();});
  }
  return () => disposers.forEach(dispose=>dispose());
}
