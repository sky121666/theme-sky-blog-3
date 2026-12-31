import { formatWidgetDate } from '../../shared/format.js';
import { buildWidgetPjaxLink } from '../../shared/link.js';
import { flattenCategoryTree, resolveWidgetCover } from '../../shared/data.js';

function renderCover(className, spec, fallbackCover, escapeHtml) {
  const cover = resolveWidgetCover(spec?.cover, fallbackCover);
  const thumb = spec?.thumbnail;
  const fallback = thumb && cover && thumb !== cover ? ` data-fallback-src="${escapeHtml(cover)}"` : '';
  const art = `<div class="${className} is-placeholder" aria-hidden="true"${cover ? ' style="display:none"' : ''}></div>`;
  if (!cover) return art;
  return `<img class="${className}" src="${escapeHtml(thumb || cover)}"${fallback} alt="" loading="lazy" decoding="async" fetchpriority="low" data-fallback-sibling="true" data-fallback-sibling-display="block">${art}`;
}

function defaultLimitForSize(size) {
  if (size === 'small') return 1;
  if (size === 'large') return 4;
  return 3;
}

function resolveCategoryFilter(sources, categoryName) {
  const requested = String(categoryName || '').trim();
  if (!requested) return null;
  const categories = flattenCategoryTree(sources?.categories || []);
  return categories.find((category) => category.key === requested) || null;
}

export function renderWidget({ sources, escapeHtml, mode }, widget, options = {}) {
  const size = widget?.size || 'medium';
  const meta = widget?.meta && typeof widget.meta === 'object' ? widget.meta : {};
  const limit = defaultLimitForSize(size);
  const categoryName = String(meta.categoryName || '').trim();
  const category = resolveCategoryFilter(sources, categoryName);

  if (categoryName) {
    const categoryState = sources.latestPostsCategory;
    if (categoryState?.name !== categoryName || categoryState.status === 'loading') {
      return '<div class="desktop-widget-empty" role="status" aria-busy="true">正在读取分类文章…</div>';
    }
    if (categoryState.status !== 'ready') {
      return '<div class="desktop-widget-empty" role="status">分类文章暂时无法加载，请刷新页面后重试。</div>';
    }
  }

  const sourcePosts = Array.isArray(sources.latestPosts) ? sources.latestPosts : [];
  const posts = sourcePosts.slice(0, limit);

  if (!posts.length) {
    return categoryName
      ? '<div class="desktop-widget-empty">该分类还没有可展示的文章。</div>'
      : '<div class="desktop-widget-empty">还没有可展示的文章。</div>';
  }

  let inner = '';

  if (size === 'small') {
    const post = posts[0];
    const title = escapeHtml(post?.spec?.title || '未命名文章');
    const date = escapeHtml(formatWidgetDate(post?.spec?.publishTime) || '');
    const coverMedia = renderCover('wg-news-sm-img', post?.spec, sources.fallbackCover, escapeHtml);
    inner = buildWidgetPjaxLink({
      href: escapeHtml(post?.status?.permalink || '#'),
      app: 'reader',
      className: 'wg-news-sm',
      disabled: mode === 'preview',
      innerHtml: `
        ${coverMedia}
        <div class="wg-news-sm-scrim"></div>
        <div class="wg-news-sm-top">
          <span class="wg-news-sm-label">最新</span>
        </div>
        <div class="wg-news-sm-bottom">
          <strong>${title}</strong>
          <span>${date}</span>
        </div>
      `
    });
  } else if (size === 'medium') {
    const post = posts[0];
    const title = escapeHtml(post?.spec?.title || '未命名文章');
    const coverImg = renderCover('wg-news-md-img', post?.spec, sources.fallbackCover, escapeHtml);

    const listPosts = posts.slice(1);
    const listHTML = listPosts.map((p) => {
      const t = escapeHtml(p?.spec?.title || '未命名文章');
      const d = escapeHtml(formatWidgetDate(p?.spec?.publishTime) || '');
      return buildWidgetPjaxLink({
        href: escapeHtml(p?.status?.permalink || '#'),
        app: 'reader',
        className: 'wg-news-md-row',
        disabled: mode === 'preview',
        innerHtml: `
          <span class="wg-news-md-row-title">${t}</span>
          <span class="wg-news-md-row-date">${d}</span>
        `
      });
    }).join('');

    inner = `
      ${buildWidgetPjaxLink({
        href: escapeHtml(post?.status?.permalink || '#'),
        app: 'reader',
        className: 'wg-news-md-cover',
        attrs: `aria-label="${title}"`,
        disabled: mode === 'preview',
        innerHtml: `
          ${coverImg}
          <div class="wg-news-md-cover-scrim"></div>
        `
      })}
      <div class="wg-news-md-body">
        <div class="wg-news-md-meta">
          <span class="wg-news-md-category">${escapeHtml(category?.name || (categoryName ? '分类文章' : '最新发布'))}</span>
          ${buildWidgetPjaxLink({
            href: escapeHtml(post?.status?.permalink || '#'),
            app: 'reader',
            className: 'wg-news-md-title',
            disabled: mode === 'preview',
            innerHtml: title
          })}
        </div>
        <div class="wg-news-md-list">${listHTML}</div>
      </div>
    `;
  } else {
    const heroPost = posts[0];
    const heroTitle = escapeHtml(heroPost?.spec?.title || '未命名文章');
    const coverImg = renderCover('wg-news-lg-cover-img', heroPost?.spec, sources.fallbackCover, escapeHtml);

    const listPosts = posts.slice(1);
    const listHTML = listPosts.map((p) => {
      const t = escapeHtml(p?.spec?.title || '未命名文章');
      const d = escapeHtml(formatWidgetDate(p?.spec?.publishTime) || '');
      return buildWidgetPjaxLink({
        href: escapeHtml(p?.status?.permalink || '#'),
        app: 'reader',
        className: 'wg-news-lg-item',
        disabled: mode === 'preview',
        innerHtml: `
          <span class="wg-news-lg-indicator"></span>
          <span class="wg-news-lg-item-title">${t}</span>
          <span class="wg-news-lg-item-date">${d}</span>
        `
      });
    }).join('');

    inner = `
      ${buildWidgetPjaxLink({
        href: escapeHtml(heroPost?.status?.permalink || '#'),
        app: 'reader',
        className: 'wg-news-lg-cover',
        disabled: mode === 'preview',
        innerHtml: `
          ${coverImg}
          <div class="wg-news-lg-cover-scrim"></div>
          <div class="wg-news-lg-cover-text">
            <span class="wg-news-lg-kicker">${escapeHtml(category?.name || (categoryName ? '分类文章' : '最新发布'))}</span>
            <strong>${heroTitle}</strong>
          </div>
        `
      })}
      <div class="wg-news-lg-list">
        ${listHTML}
        ${buildWidgetPjaxLink({
          href: escapeHtml(sources.archivesUrl || '/archives'),
          app: 'explorer-archives',
          className: 'wg-news-lg-viewall',
          disabled: mode === 'preview',
          innerHtml: '查看全部文章 →'
        })}
      </div>
    `;
  }

  return `<div class="desktop-widget-news-layout is-${size}">${inner}</div>`;
}
