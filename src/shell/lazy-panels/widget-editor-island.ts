import '../desktop-shell/styles/widgets/editor.css';
export function mountWidgetEditorStyles(): HTMLElement | null {
  if (typeof document === 'undefined')
    return null; return document.querySelector<HTMLElement>('.desktop-widget-center');
}
