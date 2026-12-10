import { boot } from './viz-core.js';
import type { VizEngine, VizModule } from './viz-core.js';

declare global {
  interface Window {
    vizLoad?: (name?: string) => Promise<VizModule>;
    vizP?: Promise<VizModule> | null;
    vizPName?: string | null;
  }
}

function placeHomeCta(): void {
  const content = document.querySelector('.home-content');
  const cta = document.querySelector('.home-page .contact-cta');
  if (!content || !cta) {return;}
  const mobileLayout = window.matchMedia(
    '(max-width: 768px), (max-width: 940px) and (orientation: landscape)'
  );
  if (mobileLayout.matches && cta.nextElementSibling !== content) {
    content.parentNode?.insertBefore(cta, content);
  } else if (!mobileLayout.matches && content.nextElementSibling !== cta) {
    content.parentNode?.insertBefore(cta, content.nextSibling);
  }
}

function loadVizModule(name?: string): Promise<VizModule> | null {
  if (!window.vizLoad) {return null;}
  if (!name) {
    const existing = window.vizP;
    if (existing && !window.vizPName) {
      window.vizP = null;
      return existing;
    }
    return window.vizLoad();
  }
  if (window.vizP && window.vizPName === name) {
    const existing = window.vizP;
    window.vizP = null;
    window.vizPName = null;
    return existing;
  }
  return window.vizLoad(name);
}

function mountViz(): void {
  placeHomeCta();
  const canvas = document.querySelector<HTMLCanvasElement>('#sslogocanvas');
  if (!canvas || !window.vizLoad) {
    window.addEventListener('resize', placeHomeCta);
    return;
  }

  let cancelled = false;
  let engine: VizEngine | null = null;
  let inView = true;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const moduleP = loadVizModule(canvas.dataset.vizName);
  if (!moduleP) {return;}

  canvas.dataset.viz = '1';

  const update = (): void => {
    placeHomeCta();
    if (!engine) {return;}
    if (!inView || document.hidden || canvas.clientWidth < 1 || canvas.clientHeight < 1) {
      engine.stop();
      return;
    }
    engine.resize();
    engine.start(reduced.matches);
  };

  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.target === canvas) {
        inView = entry.isIntersecting;
        update();
      }
    }
  });
  observer.observe(canvas);

  let raf1: number | null = null;
  let raf2: number | null = null;

  const startBoot = (): void => {
    void boot(
      canvas,
      moduleP,
      () => {
        canvas.style.opacity = '1';
      },
      () => !cancelled
    )
      .then((inst) => {
        if (cancelled || !inst) {
          if (inst) {
            if (inst.destroy) {inst.destroy();}
            else {inst.stop();}
          }
          return;
        }
        engine = inst;
        update();
      })
      .catch(() => {});
  };

  raf1 = window.requestAnimationFrame(() => {
    raf1 = null;
    if (cancelled) {return;}
    raf2 = window.requestAnimationFrame(() => {
      raf2 = null;
      if (!cancelled) {startBoot();}
    });
  });

  const cleanup = (): void => {
    cancelled = true;
    if (raf1 !== null) {window.cancelAnimationFrame(raf1);}
    if (raf2 !== null) {window.cancelAnimationFrame(raf2);}
    observer.disconnect();
    reduced.removeEventListener?.('change', update);
    document.removeEventListener('visibilitychange', update);
    window.removeEventListener('resize', update);
    if (engine) {
      if (engine.destroy) {engine.destroy();}
      else {engine.stop();}
      engine = null;
    }
  };

  reduced.addEventListener?.('change', update);
  document.addEventListener('visibilitychange', update);
  window.addEventListener('resize', update);
  window.addEventListener('pagehide', cleanup);
}

mountViz();
