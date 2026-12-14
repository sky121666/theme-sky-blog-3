import { buildWidgetExternalLink, buildWidgetPjaxLink } from '../../shared/link.js';

function stripText(value) {
  return String(value || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

function isRedundantSummary(summary, title) {
  const normalize = value => value.replace(/[.。!！?？…]+$/g, '').trimEnd().toLowerCase();
  const headline = normalize(title);
  const body = normalize(summary);
  if (headline === body) return true;
  // Some feeds synthesize the headline by clipping the opening sentence.
  return /(?:\.{3}|…)$/.test(title) && headline.length >= 8 && body.startsWith(headline);
}

function normalizeLinkFeedPost(item) {
  const title = stripText(item?.title);
  const summary = stripText(item?.summary);
  const displayTitle = title || summary;
  return {
    title: displayTitle,
    description: summary && !isRedundantSummary(summary, displayTitle) ? summary : '',
    author: stripText(item?.author),
    logo: String(item?.authorLogo || '').trim(),
    href: String(item?.url || '').trim(),
    publishedAt: item?.publishedAt
  };
}

function renderAvatar(item, escapeHtml, className = 'wg-friends-avatar') {
  if (!item.author) return '';
  const initial = String.fromCodePoint(item.author.codePointAt(0));
  if (item.logo) {
    return `
      <span class="${className}" data-fallback-initial="${escapeHtml(initial)}">
        <img src="${escapeHtml(item.logo)}" alt="" loading="lazy" decoding="async" fetchpriority="low">
      </span>
    `;
  }

  return `
    <span class="${className} is-fallback">
      <span>${escapeHtml(initial)}</span>
    </span>
  `;
}

function renderTime(item) {
  const date = item.publishedAt ? new Date(item.publishedAt) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  const pad = value => String(value).padStart(2, '0');
  return `<time datetime="${date.toISOString()}">${pad(date.getMonth() + 1)}.${pad(date.getDate())}</time>`;
}

function titleRepeatsAuthor({ title, author }) {
  return title.startsWith(author) && /^(?:$|\s*[:：]|\s+对[《「])/.test(title.slice(author.length));
}

function renderAuthor(item, escapeHtml) {
  if (!item.author) return '';
  const name = titleRepeatsAuthor(item)
    ? ''
    : `<b>${escapeHtml(item.author)}</b>`;
  return `
    <span class="wg-friends-author">
      ${renderAvatar(item, escapeHtml)}
      ${name}
    </span>
  `;
}

function renderFoot(className, item, escapeHtml) {
  const author = renderAuthor(item, escapeHtml);
  const time = renderTime(item);
  if (!author && !time) return '';
  const date = time ? `<span class="wg-friends-date">${time}</span>` : '';
  return `<span class="${className}${author ? '' : ' is-date-only'}">${author}${date}</span>`;
}

function renderBackground(item, escapeHtml, index = 0) {
  if (!item?.logo) {
    return `<span class="wg-friends-bg is-fallback" data-bg-index="${index}"></span>`;
  }

  return `
    <img
      class="wg-friends-bg"
      data-bg-index="${index}"
      data-bg-fallback="true"
      src="${escapeHtml(item.logo)}"
      alt=""
      loading="lazy"
      decoding="async"
      fetchpriority="low"
    >
  `;
}

function renderFriendPostLink({ item, className, escapeHtml, mode, innerHtml }) {
  if (!item.href || mode === 'preview') {
    return `<span class="${className}">${innerHtml}</span>`;
  }

  return buildWidgetExternalLink({
    href: escapeHtml(item.href),
    className,
    attrs: `aria-label="${escapeHtml(`打开 ${item.title}`)}"`,
    innerHtml
  });
}

function renderFriendItem({ item, escapeHtml, mode, index }) {
  return renderFriendPostLink({
    item,
    escapeHtml,
    mode,
    className: 'wg-friends-item',
    innerHtml: `
      <span class="wg-friends-item-hit" data-bg-index="${index}">
        ${renderAvatar(item, escapeHtml, 'wg-friends-avatar is-square')}
        <span class="wg-friends-copy">
          <span class="wg-friends-title">${escapeHtml(item.title)}</span>
          ${item.description ? `<span class="wg-friends-description">${escapeHtml(item.description)}</span>` : ''}
        </span>
        ${renderTime(item)}
      </span>
    `
  });
}

function renderSmall({ item, escapeHtml, mode }) {
  const time = renderTime(item);
  const avatar = renderAvatar(item, escapeHtml);
  const foot = time || avatar
    ? `<span class="wg-friends-small-foot">${time}${avatar}</span>`
    : '';
  return renderFriendPostLink({
    item,
    escapeHtml,
    mode,
    className: 'wg-friends wg-friends--small',
    innerHtml: `
      ${renderBackground(item, escapeHtml)}
      <span class="wg-friends-overlay"></span>
      <span class="wg-friends-small-content">
        <span class="wg-friends-small-title">${escapeHtml(item.title)}</span>
        ${foot}
      </span>
    `
  });
}

function renderMedium({ items, escapeHtml, mode }) {
  const item = items[0];
  return renderFriendPostLink({
    item,
    escapeHtml,
    mode,
    className: 'wg-friends wg-friends--medium',
    innerHtml: `
      ${renderBackground(item, escapeHtml)}
      <span class="wg-friends-overlay"></span>
      <span class="wg-friends-copy">
        <span class="wg-friends-medium-main">
          <strong>${escapeHtml(item.title)}</strong>
          ${item.description ? `<span>${escapeHtml(item.description)}</span>` : ''}
        </span>
        ${renderFoot('wg-friends-medium-foot', item, escapeHtml)}
      </span>
    `
  });
}

function renderOpenFriendsLink() {
  return buildWidgetPjaxLink({
    href: '/links?view=friends',
    app: 'links',
    className: 'wg-friends-more',
    attrs: 'aria-label="打开朋友圈"',
    innerHtml: `
      <span>打开</span>
      <span class="icon-[lucide--chevron-right]" aria-hidden="true"></span>
    `
  });
}

function renderEmpty({ mode, installed, hydrated = true }) {
  const title = !installed
    ? '朋友圈暂不可用'
    : hydrated ? '暂无朋友圈动态' : '朋友圈动态待同步';
  const hint = mode === 'preview' && !installed ? '<p>请启用链接管理插件</p>' : '';
  return `
    <div class="wg-friends wg-friends--empty">
      <span class="wg-friends-empty-icon">
        <span class="icon-[lucide--rss]" aria-hidden="true"></span>
      </span>
      <strong>${title}</strong>
      ${hint}
      ${installed && mode !== 'preview' ? renderOpenFriendsLink() : ''}
    </div>
  `;
}

function renderLarge({ items, escapeHtml, mode }) {
  const featured = items[0];
  const rest = items.slice(1);
  const soloClass = rest.length ? '' : ' is-solo';

  return `
    <div class="wg-friends wg-friends--large${soloClass}">
      ${items.map((item, index) => renderBackground(item, escapeHtml, index)).join('')}
      <span class="wg-friends-overlay"></span>
      ${renderFriendPostLink({
        item: featured,
        escapeHtml,
        mode,
        className: 'wg-friends-feature',
        innerHtml: `
          <span class="wg-friends-feature-main">
            <strong>${escapeHtml(featured.title)}</strong>
            ${featured.description ? `<span>${escapeHtml(featured.description)}</span>` : ''}
          </span>
          ${renderFoot('wg-friends-feature-copy', featured, escapeHtml)}
        `
      })}
      ${rest.length ? `
        <span class="wg-friends-divider"></span>
        <span class="wg-friends-list" aria-label="${escapeHtml('最近朋友圈动态')}">
          ${rest.map((item, index) => renderFriendItem({ item, escapeHtml, mode, index: index + 1 })).join('')}
        </span>
      ` : ''}
    </div>
  `;
}

export function renderWidget({ sources, escapeHtml, mode }, widget) {
  if (!sources.friendsAvailable) {
    return renderEmpty({ mode, installed: false });
  }

  if (!sources.hydrated) {
    return renderEmpty({ mode, installed: true, hydrated: false });
  }

  const size = widget?.size || 'medium';
  const limit = size === 'large' ? 4 : 1;
  const sourceItems = Array.isArray(sources.recentFriends)
    ? sources.recentFriends
    : Array.isArray(sources.recentFriends?.items)
      ? sources.recentFriends.items
      : [];
  const items = [];
  for (const source of sourceItems) {
    const item = normalizeLinkFeedPost(source);
    if (item.title) items.push(item);
    if (items.length === limit) break;
  }

  if (!items.length) {
    return renderEmpty({ mode, installed: true });
  }

  if (size === 'large') {
    return renderLarge({ items, escapeHtml, mode });
  }

  if (size === 'small') {
    return renderSmall({ item: items[0], escapeHtml, mode });
  }

  return renderMedium({ items, escapeHtml, mode });
}
