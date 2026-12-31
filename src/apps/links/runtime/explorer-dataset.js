import { normalizeUrl, sanitizePlainText } from '../site-text.js';
import { currentFilterKey } from './shared.js';

function normalizeAssetUrl(value) {
  const raw = String(value || '').trim();
  if (!raw || /[\u0000-\u001f\u007f]/.test(raw))
    return '';
  if (raw.startsWith('/') && !raw.startsWith('//')) {
    const base = typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost';
    try {
      const url = new URL(raw, base);
      if (url.protocol === 'http:' || url.protocol === 'https:')
        return `${url.pathname}${url.search}${url.hash}`;
    }
    catch {
      return '';
    }
  }
  return normalizeUrl(raw);
}

export function readExplorerDataset(explorer) {
  const groupNodes = Array.from(explorer.$root.querySelectorAll('[data-links-group]'));
  const linkNodes = Array.from(explorer.$root.querySelectorAll('[data-link-card]'));
  const feedGroupNodes = Array.from(explorer.$root.querySelectorAll('[data-feed-group]'));
  const feedSourceNodes = Array.from(explorer.$root.querySelectorAll('[data-feed-source]'));

  explorer.allLinksTitle = explorer.$root.dataset.linksAllTitle || '全部友链';
  explorer.siteTitle = sanitizePlainText(explorer.$root.dataset.linksSiteTitle || '');
  explorer.groups = groupNodes.map((node) => ({
    key: node.dataset.groupKey || '',
    label: node.dataset.groupLabel || '',
    synthetic: node.dataset.groupSynthetic === 'true'
  }));

  const groupLabelByKey = new Map(explorer.groups.map((group) => [group.key, group.label]));
  explorer.links = linkNodes.map((node) => {
    const descriptionNode = node.querySelector?.('.link-card-desc');
    const rawDescription = node.dataset.linkDescription !== undefined
      ? node.dataset.linkDescription
      : (node.dataset.hasDesc === '1' ? (descriptionNode?.textContent || '') : '');
    const description = sanitizePlainText(rawDescription);
    if (descriptionNode)
      descriptionNode.textContent = description || '这个站点还没有填写简介。';
    if (node.dataset.linkDescription !== undefined)
      node.dataset.linkDescription = description;
    const groupKey = node.dataset.groupKey || '';
    const rawGroupLabel = node.dataset.groupLabel || groupLabelByKey.get(groupKey) || '';
    const rawName = node.dataset.linkName || node.querySelector?.('.links-row-title')?.textContent || '';
    const rawLogo = node.dataset.linkLogo !== undefined
      ? node.dataset.linkLogo
      : (node.querySelector?.('.links-row-avatar img')?.getAttribute('src') || '');
    return {
      key: node.dataset.linkKey || '',
      groupKey,
      groupLabel: sanitizePlainText(rawGroupLabel),
      name: sanitizePlainText(rawName),
      description,
      url: node.dataset.linkUrl || '',
      logo: normalizeAssetUrl(rawLogo),
      priority: Number(node.dataset.linkPriority || 0),
      createdAt: node.dataset.linkCreated || ''
    };
  });

  explorer._linkByKey = new Map(explorer.links.map((link) => [link.key, link]));
  explorer._sortedCacheKey = '';
  explorer._orderByKey = new Map();
  explorer.feedGroups = feedGroupNodes.map((node) => ({
    key: node.dataset.feedGroupKey || '',
    label: node.dataset.feedGroupLabel || '',
    keys: node.dataset.feedGroupKeys ? node.dataset.feedGroupKeys.split(',').filter(Boolean) : []
  }));

  if (feedSourceNodes.length > 0) {
    explorer._feedSourcesHydrated = true;
    explorer.feedSources = feedSourceNodes.map((node) => {
      const descriptionNode = node.querySelector?.('.links-row-preview');
      const rawDescription = node.dataset.feedLinkDescription !== undefined
        ? node.dataset.feedLinkDescription
        : (node.dataset.hasDesc === '1' ? (descriptionNode?.textContent || '') : '');
      const description = sanitizePlainText(rawDescription);
      if (descriptionNode)
        descriptionNode.textContent = description || '查看该来源的 RSS 动态';
      if (node.dataset.feedLinkDescription !== undefined)
        node.dataset.feedLinkDescription = description;
      const key = node.dataset.feedLinkKey || '';
      const rawLabel = node.dataset.feedLinkLabel || node.querySelector?.('.links-row-title')?.textContent || '';
      const rawLogo = node.dataset.feedLinkLogo !== undefined
        ? node.dataset.feedLinkLogo
        : (node.querySelector?.('.links-row-avatar img')?.getAttribute('src') || '');
      return {
        key,
        label: sanitizePlainText(rawLabel),
        description,
        logo: normalizeAssetUrl(rawLogo),
        url: normalizeUrl(node.dataset.feedLinkUrl || '')
      };
    });
  }
  else {
    explorer._feedSourcesHydrated = false;
    const derivedSources = [];
    for (const group of explorer.feedGroups) {
      for (const key of group.keys) {
        const link = explorer._linkByKey.get(key);
        if (!link)
          continue;
        derivedSources.push({
          key: link.key,
          label: link.name,
          description: link.description,
          logo: link.logo,
          url: normalizeUrl(link.url)
        });
      }
    }
    explorer.feedSources = derivedSources;
  }

  explorer._feedSourceByKey = new Map(explorer.feedSources.map((source) => [source.key, source]));
  explorer.totalLinks = explorer.links.length;
  explorer.selectedLinkKey = explorer.$root.dataset.linksInitialLink || '';
  explorer.selectedLink = explorer._linkByKey.get(explorer.selectedLinkKey) || null;
  if (!explorer.selectedLink)
    explorer.selectedLinkKey = '';
  explorer.feedScope = ['all', 'unread', 'favorite', 'later'].includes(explorer.$root.dataset.linksInitialFeedScope)
    ? explorer.$root.dataset.linksInitialFeedScope
    : '';
  explorer.feedItemCount = Number(explorer.$root.dataset.feedInitialCount || 0);
  explorer.feedHasNext = explorer.$root.dataset.feedHasNext === 'true';
  explorer.feedNextPublishedAt = explorer.$root.dataset.feedNextPublishedAt || '';
  explorer.feedNextId = explorer.$root.dataset.feedNextId || '';
  explorer.feedLoadedKey = currentFilterKey(
    explorer.$root.dataset.linksInitialFeedGroup || '',
    explorer.$root.dataset.linksInitialFeedLink || '',
    explorer.feedScope,
    false
  );
  const hasPublicSources = explorer.$root.dataset.feedPublicSources === 'true';
  explorer.feedStatus = explorer.feedItemCount > 0 ? 'ready' : hasPublicSources ? 'unknown' : 'empty';
}

export function buildFeedSourceButtonContent(btn, source) {
  const avatar = document.createElement('span');
  avatar.className = 'links-row-avatar';
  avatar.setAttribute('aria-hidden', 'true');
  if (source.logo) {
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.src = source.logo;
    avatar.appendChild(img);
    const fallback = document.createElement('span');
    fallback.className = 'icon-[lucide--rss]';
    fallback.hidden = true;
    avatar.appendChild(fallback);
  }
  else {
    const icon = document.createElement('span');
    icon.className = 'icon-[lucide--rss]';
    avatar.appendChild(icon);
  }
  const copy = document.createElement('span');
  copy.className = 'links-row-copy';
  const top = document.createElement('span');
  top.className = 'links-row-topline';
  const title = document.createElement('strong');
  title.className = 'links-row-title';
  title.textContent = source.label || source.key;
  top.appendChild(title);
  const preview = document.createElement('span');
  preview.className = 'links-row-preview';
  preview.textContent = source.description || '查看该来源的 RSS 动态';
  copy.append(top, preview);
  btn.append(avatar, copy);
}
