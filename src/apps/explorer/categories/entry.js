import './styles.css';
import './hydrate.js';
import { registerFloatingScrollbarSelectors } from '../../../shared/floating-scrollbar-registry.js';

registerFloatingScrollbarSelectors([
  '.categories-sidebar-nav',
  '.categories-preview-scroll',
  '.category-posts-scroll',
  '.category-preview-scroll'
]);

if (typeof window !== 'undefined') {
  window.__THEME_APP_EXPLORER_CATEGORIES_LOADED__ = true;
}
