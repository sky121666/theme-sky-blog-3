import './styles.css';
import './hydrate.js';
import { registerFloatingScrollbarSelectors } from '../../../shared/floating-scrollbar-registry.js';

registerFloatingScrollbarSelectors([
  '.tags-sidebar-nav',
  '.tags-preview-scroll',
  '.tag-posts-scroll',
  '.tag-preview-scroll'
]);

if (typeof window !== 'undefined') {
  window.__THEME_APP_EXPLORER_TAGS_LOADED__ = true;
}
