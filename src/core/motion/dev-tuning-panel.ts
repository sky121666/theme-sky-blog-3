export function mountDevMotionTuningPanel(): HTMLElement | null {
  if (typeof document === 'undefined')
    return null;
  const existing = document.getElementById('sky-dev-motion-panel');
  if (existing) {
    existing.remove();
    return null;
  }
  const panel = document.createElement('aside');
  panel.id = 'sky-dev-motion-panel';
  panel.className = 'surface-liquid-glass';
  panel.setAttribute('aria-label', 'macOS 27 材质与物理调参器');
  panel.style.cssText =
    'position:fixed;right:16px;bottom:96px;z-index:9999;width:280px;padding:14px;border-radius:12px;font-size:12px;color:var(--sky-canvas-ink);display:grid;gap:10px;';
  const rootStyle = document.documentElement.style;
  const currentClarity = Math.round((Number(rootStyle.getPropertyValue('--sky-glass-clarity')) || 0.5) * 100);
  const currentDuration = Number.parseInt(rootStyle.getPropertyValue('--duration-spring') || '420', 10) || 420;
  panel.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;font-weight:600">
      <span>macOS 27 实时调参器</span>
      <button type="button" data-dev-close style="cursor:pointer;opacity:.7">✕</button>
    </div>
    <label style="display:grid;gap:4px">
      <span>液态玻璃透明度 (<b data-clarity-val>${currentClarity}%</b>)</span>
      <input type="range" min="0" max="100" value="${currentClarity}" data-clarity-input />
    </label>
    <label style="display:grid;gap:4px">
      <span>弹簧周期 (<b data-spring-val>${currentDuration}ms</b>)</span>
      <input type="range" min="160" max="800" step="10" value="${currentDuration}" data-spring-input />
    </label>
    <button type="button" class="sky-btn" data-copy-tokens>复制 CSS 变量</button>
  `;
  panel.querySelector('[data-dev-close]')?.addEventListener('click', () => panel.remove());
  panel.querySelector('[data-clarity-input]')?.addEventListener('input', (e) => {
    const val = Number((e.target as HTMLInputElement).value);
    rootStyle.setProperty('--sky-glass-clarity', String((val / 100).toFixed(2)));
    const out = panel.querySelector('[data-clarity-val]');
    if (out)
      out.textContent = `${val}%`;
  });
  panel.querySelector('[data-spring-input]')?.addEventListener('input', (e) => {
    const val = Number((e.target as HTMLInputElement).value);
    rootStyle.setProperty('--duration-spring', `${val}ms`);
    const out = panel.querySelector('[data-spring-val]');
    if (out)
      out.textContent = `${val}ms`;
  });
  panel.querySelector('[data-copy-tokens]')?.addEventListener('click', () => {
    const css = `--sky-glass-clarity: ${rootStyle.getPropertyValue('--sky-glass-clarity') || '0.5'}; --duration-spring: ${rootStyle.getPropertyValue('--duration-spring') || '420ms'};`;
    navigator.clipboard?.writeText?.(css);
  });
  document.body.appendChild(panel);
  return panel;
}
