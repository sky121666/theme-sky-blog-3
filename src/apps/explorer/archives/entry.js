import './styles.css';
import './hydrate.js';
import { registerFloatingScrollbarSelectors } from '../../../shared/floating-scrollbar-registry.js';

registerFloatingScrollbarSelectors([
  '.archive-sidebar-nav',
  '.archive-pane-scroll'
]);

if (typeof window !== 'undefined') {
  window.__THEME_APP_EXPLORER_ARCHIVES_LOADED__ = true;
}
