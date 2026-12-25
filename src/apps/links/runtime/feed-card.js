import { formatFeedTime } from './shared.js';

export function iconNode(className) {
  const node = document.createElement('span');
  node.className = className;
  node.setAttribute('aria-hidden', 'true');
  return node;
}

export function externalAnchor(className, href, text = '') {
  const anchor = document.createElement('a');
  anchor.className = className;
  anchor.href = href;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  if (text)
    anchor.textContent = text;
  return anchor;
}

function feedOverflowAction({ field, icon, label, displayLabel = label, title = label, checked = false, onClick }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `links-feed-overflow-action${checked ? ' is-active' : ''}`;
  button.dataset.feedAction = field;
  button.title = title;
  button.setAttribute('aria-label', label);
  button.setAttribute('role', 'menuitemcheckbox');
  button.setAttribute('aria-checked', String(checked));
  const actionIcon = iconNode(icon);
  actionIcon.dataset.feedActionIcon = '';
  const actionLabel = document.createElement('span');
  actionLabel.className = 'links-feed-overflow-label';
  actionLabel.dataset.feedActionLabel = '';
  actionLabel.textContent = displayLabel;
  button.append(actionIcon, actionLabel);
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    onClick?.();
  });
  return button;
}

export function setFeedOverflowOpen(container, open, { focusFirst = false, restoreFocus = false } = {}) {
  if (!container)
    return;
  const trigger = container.querySelector('.links-feed-overflow-trigger');
  const menu = container.querySelector('.links-feed-overflow-menu');
  if (!trigger || !menu)
    return;
  container.classList.toggle('is-open', open);
  trigger.setAttribute('aria-expanded', String(open));
  menu.setAttribute('aria-hidden', String(!open));
  if (open && focusFirst) {
    requestAnimationFrame(() => menu.querySelector('.links-feed-overflow-action')?.focus({ preventScroll: true }));
  }
  else if (!open && restoreFocus) {
    trigger.focus({ preventScroll: true });
  }
}

export function closeFeedOverflowMenus(root, { except = null, restoreFocus = false } = {}) {
  if (!root)
    return;
  root.querySelectorAll('[data-feed-overflow].is-open').forEach((container) => {
    if (container === except)
      return;
    setFeedOverflowOpen(container, false, { restoreFocus });
  });
}

function syncFeedOverflowAction(article, field, { active = false, checked = false, icon, label, displayLabel = label, title = label }) {
  const button = article.querySelector(`[data-feed-action="${field}"]`);
  if (!button)
    return;
  button.classList.toggle('is-active', active);
  button.setAttribute('aria-checked', String(checked));
  button.setAttribute('aria-label', label);
  button.title = title;
  const actionIcon = button.querySelector('[data-feed-action-icon]');
  if (actionIcon && icon)
    actionIcon.className = icon;
  const actionLabel = button.querySelector('[data-feed-action-label]');
  if (actionLabel)
    actionLabel.textContent = displayLabel;
}

export function refreshFeedCardState(article, item, overflowConfig = {}) {
  const laterDisplayLabel = overflowConfig.later?.displayLabel || '稍后读';
  const readLabel = overflowConfig.read?.label || '未读';
  article.classList.toggle('is-unread', item.read !== true);
  syncFeedOverflowAction(article, 'favorite', {
    active: item.favorite === true,
    checked: item.favorite === true,
    icon: 'icon-[lucide--star]',
    label: '收藏',
    title: item.favorite ? '取消收藏' : '收藏'
  });
  syncFeedOverflowAction(article, 'later', {
    active: item.readLater === true,
    checked: item.readLater === true,
    icon: 'icon-[lucide--bookmark]',
    label: '稍后阅读',
    displayLabel: laterDisplayLabel,
    title: item.readLater ? '移出稍后阅读' : '稍后阅读'
  });
  syncFeedOverflowAction(article, 'read', {
    checked: item.read !== true,
    icon: item.read ? 'icon-[lucide--mail]' : 'icon-[lucide--mail-open]',
    label: readLabel,
    title: item.read ? '设为未读' : '设为已读'
  });
}

export function createFeedCard(
  item,
  {
    protectedMode = false,
    activeLinkName = '',
    overflowConfig = {},
    onSourceClick,
    onOpen,
    onToggleFavorite,
    onToggleLater,
    onToggleRead
  } = {}
) {
  const triggerIcon = overflowConfig.triggerIcon || 'icon-[lucide--ellipsis]';
  const laterDisplayLabel = overflowConfig.later?.displayLabel || '稍后读';
  const readLabel = overflowConfig.read?.label || '未读';

  const article = document.createElement('article');
  article.className = 'links-feed-card';
  article.dataset.feedItem = '';
  article.dataset.feedId = item.id;
  article.dataset.feedLinkName = item.linkName;

  const avatar = externalAnchor('links-feed-avatar', item.authorUrl || item.url);
  avatar.tabIndex = -1;
  avatar.setAttribute('aria-hidden', 'true');
  if (item.authorLogo) {
    const image = document.createElement('img');
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.src = item.authorLogo;
    avatar.appendChild(image);
  }
  else {
    avatar.classList.add('is-fallback');
    avatar.appendChild(iconNode('icon-[lucide--rss]'));
  }

  const copy = document.createElement('div');
  copy.className = 'links-feed-copy';
  const head = document.createElement('div');
  head.className = 'links-feed-head';
  head.appendChild(externalAnchor('links-feed-author', item.authorUrl || item.url, item.author || '未知来源'));
  if (item.publishedAt) {
    const time = document.createElement('time');
    time.className = 'links-feed-time';
    time.dateTime = item.publishedAt;
    time.textContent = formatFeedTime(item.publishedAt);
    head.appendChild(time);
  }
  copy.appendChild(head);

  const heading = document.createElement('h2');
  heading.className = 'links-feed-title';
  if (protectedMode) {
    const titleButton = document.createElement('button');
    titleButton.type = 'button';
    titleButton.className = 'links-feed-title-button';
    titleButton.textContent = item.title || '未命名动态';
    titleButton.addEventListener('click', () => onOpen?.(item.id));
    heading.appendChild(titleButton);
  }
  else {
    heading.appendChild(externalAnchor('', item.url, item.title || '未命名动态'));
  }
  copy.appendChild(heading);

  if (item.summary) {
    const summary = document.createElement('p');
    summary.className = 'links-feed-summary';
    summary.textContent = item.summary;
    copy.appendChild(summary);
  }

  const footer = document.createElement('div');
  footer.className = 'links-feed-footer';
  if (item.linkName && item.linkName !== activeLinkName) {
    const source = document.createElement('button');
    source.type = 'button';
    source.className = 'links-feed-source-action';
    const sourceLabel = document.createElement('span');
    sourceLabel.textContent = '只看此来源';
    source.append(sourceLabel, iconNode('icon-[lucide--chevron-right]'));
    source.addEventListener('click', () => onSourceClick?.(item.linkName));
    footer.appendChild(source);
  }

  const utilities = document.createElement('div');
  utilities.className = 'links-feed-utilities';
  const original = externalAnchor('links-feed-open', item.url);
  original.setAttribute('aria-label', '阅读原文');
  original.title = '阅读原文';
  original.appendChild(iconNode('icon-[lucide--arrow-up-right]'));
  utilities.appendChild(original);

  if (protectedMode) {
    const overflow = document.createElement('div');
    overflow.className = 'links-feed-overflow';
    overflow.dataset.feedOverflow = '';
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'links-feed-overflow-trigger';
    trigger.setAttribute('aria-label', '更多操作');
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.title = '更多操作';
    trigger.appendChild(iconNode(triggerIcon));

    const menu = document.createElement('div');
    menu.className = 'links-feed-overflow-menu';
    menu.id = `links-feed-menu-${String(item.id || 'item').replace(/[^a-zA-Z0-9_-]+/g, '-')}`;
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', '动态操作');
    menu.setAttribute('aria-hidden', 'true');
    trigger.setAttribute('aria-controls', menu.id);

    const closeAndRun = (callback) => {
      setFeedOverflowOpen(overflow, false);
      trigger.focus({ preventScroll: true });
      callback?.(item.id);
    };

    const favorite = feedOverflowAction({
      field: 'favorite',
      icon: 'icon-[lucide--star]',
      label: '收藏',
      title: item.favorite ? '取消收藏' : '收藏',
      checked: item.favorite,
      onClick: () => closeAndRun(onToggleFavorite)
    });
    const later = feedOverflowAction({
      field: 'later',
      icon: 'icon-[lucide--bookmark]',
      label: '稍后阅读',
      displayLabel: laterDisplayLabel,
      title: item.readLater ? '移出稍后阅读' : '稍后阅读',
      checked: item.readLater,
      onClick: () => closeAndRun(onToggleLater)
    });
    const read = feedOverflowAction({
      field: 'read',
      icon: item.read ? 'icon-[lucide--mail]' : 'icon-[lucide--mail-open]',
      label: readLabel,
      title: item.read ? '设为未读' : '设为已读',
      checked: item.read !== true,
      onClick: () => closeAndRun(onToggleRead)
    });
    menu.append(favorite, later, read);
    overflow.append(menu, trigger);

    trigger.addEventListener('click', (event) => {
      event.stopPropagation();
      const shouldOpen = !overflow.classList.contains('is-open');
      closeFeedOverflowMenus(article.closest('[data-feed-list]') || article);
      setFeedOverflowOpen(overflow, shouldOpen, { focusFirst: shouldOpen && event.detail === 0 });
    });
    menu.addEventListener('click', (event) => event.stopPropagation());
    menu.addEventListener('keydown', (event) => {
      const actions = Array.from(menu.querySelectorAll('.links-feed-overflow-action:not(:disabled)'));
      if (actions.length === 0)
        return;
      const currentIndex = actions.indexOf(document.activeElement);
      let targetIndex = -1;
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown')
        targetIndex = (currentIndex + 1) % actions.length;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowUp')
        targetIndex = (currentIndex - 1 + actions.length) % actions.length;
      if (event.key === 'Home')
        targetIndex = 0;
      if (event.key === 'End')
        targetIndex = actions.length - 1;
      if (targetIndex >= 0) {
        event.preventDefault();
        actions[targetIndex]?.focus({ preventScroll: true });
      }
      else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setFeedOverflowOpen(overflow, false, { restoreFocus: true });
      }
    });
    overflow.addEventListener('focusout', () => {
      requestAnimationFrame(() => {
        if (!overflow.contains(document.activeElement))
          setFeedOverflowOpen(overflow, false);
      });
    });
    utilities.appendChild(overflow);
  }

  footer.appendChild(utilities);
  copy.appendChild(footer);
  article.append(avatar, copy);
  refreshFeedCardState(article, item, overflowConfig);
  return article;
}
