import './styles/index.css';
import './hydrate.js';
import { registerFloatingScrollbarSelectors } from '../../shared/floating-scrollbar-registry.js';

registerFloatingScrollbarSelectors([
  '.photos-sidebar',
  '.photos-albums-view',
  '.photos-grid-scroll'
]);

if (typeof window !== 'undefined') {
  window.__THEME_APP_PHOTOS_LOADED__ = true;
}
