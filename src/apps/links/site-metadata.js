import { normalizeUrl, sanitizePlainText } from './site-text.js';

const SITE_METADATA_MAX_BYTES = 1500000;

export function resolveMetadataUrl(value, baseUrl) {
  try {
    const rawValue = String(value || '').trim();
    if (!rawValue)
      return '';
    const url = new URL(rawValue, baseUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:')
      return '';
    return url.toString();
  }
  catch {
    return '';
  }
}

function metadataContent(documentNode, selectors) {
  for (const selector of selectors) {
    const node = documentNode.querySelector(selector);
    const value = node?.getAttribute?.('content') || node?.getAttribute?.('href') || node?.textContent || '';
    const text = sanitizePlainText(value);
    if (text)
      return text;
  }
  return '';
}
function detectSitePlatform(generator) {
  const value = sanitizePlainText(generator).slice(0, 80);
  const normalized = value.toLowerCase();
  if (!normalized)
    return '';
  if (normalized.includes('halo'))
    return 'Halo';
  if (normalized.includes('wordpress'))
    return 'WordPress';
  if (normalized.includes('typecho'))
    return 'Typecho';
  if (normalized.includes('hexo'))
    return 'Hexo';
  if (normalized.includes('hugo'))
    return 'Hugo';
  if (normalized.includes('ghost'))
    return 'Ghost';
  return value;
}
export function parseSiteMetadata(html, baseUrl) {
  if (typeof DOMParser === 'undefined') {
    throw new Error('当前浏览器不支持 HTML 元数据解析');
  }
  const documentNode = new DOMParser().parseFromString(String(html || ''), 'text/html');
  const title = metadataContent(documentNode, ['meta[property="og:title"]', 'meta[name="twitter:title"]', 'title']).slice(0, 120);
  const description = metadataContent(documentNode, ['meta[property="og:description"]', 'meta[name="description"]', 'meta[name="twitter:description"]']).slice(0, 500);
  const logo = resolveMetadataUrl(metadataContent(documentNode, [
    'meta[property="og:image"]', 'meta[name="twitter:image"]', 'link[rel~="apple-touch-icon"]', 'link[rel~="icon"]'
  ]), baseUrl);
  const rssUrl = resolveMetadataUrl(metadataContent(documentNode, [
    'link[rel="alternate"][type="application/rss+xml"]', 'link[rel="alternate"][type="application/atom+xml"]'
  ]), baseUrl);
  const platform = detectSitePlatform(metadataContent(documentNode, ['meta[name="generator"]']));
  return { title, description, logo, rssUrl, platform };
}
export async function fetchSiteMetadata(url, signal) {
  const targetUrl = new URL(url);
  if (typeof window !== 'undefined'
    && window.location?.protocol === 'https:'
    && targetUrl.protocol === 'http:') {
    const error = new Error('mixed-content');
    error.code = 'mixed-content';
    throw error;
  }
  const response = await fetch(url, { method: 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store', redirect: 'follow', referrerPolicy: 'no-referrer', headers: { Accept: 'text/html,application/xhtml+xml' }, signal });
  if (!response.ok || response.type === 'opaque' || response.status === 0) {
    const error = new Error(`HTTP ${response.status || 'blocked'}`);
    error.code = 'request-failed';
    error.status = Number(response.status || 0);
    throw error;
  }
  const contentType = String(response.headers?.get?.('content-type') || '').toLowerCase();
  if (contentType && !contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
    const error = new Error(`unsupported-content-type:${contentType}`);
    error.code = 'not-html';
    throw error;
  }
  const contentLength = Number(response.headers?.get?.('content-length') || 0);
  if (contentLength > SITE_METADATA_MAX_BYTES) {
    const error = new Error('site-html-too-large');
    error.code = 'too-large';
    throw error;
  }
  const html = await response.text();
  if (!html.trim()) {
    const error = new Error('empty-site-html');
    error.code = 'empty';
    throw error;
  }
  if (new Blob([html]).size > SITE_METADATA_MAX_BYTES) {
    const error = new Error('site-html-too-large');
    error.code = 'too-large';
    throw error;
  }
  const resolvedUrl = normalizeUrl(response.url) || url;
  const metadata = parseSiteMetadata(html, resolvedUrl);
  if (!metadata.title && !metadata.description && !metadata.logo && !metadata.rssUrl && !metadata.platform) {
    const error = new Error('site-metadata-empty');
    error.code = 'empty';
    throw error;
  }
  return metadata;
}
export function formatMetadataFailure(error) {
  if (error?.code === 'mixed-content') {
    return '当前页面使用 HTTPS，浏览器会阻止读取 HTTP 站点';
  }
  if (error?.code === 'not-html') {
    return '目标地址没有返回可识别的网页';
  }
  if (error?.code === 'too-large') {
    return '目标网页内容过大，已停止自动识别';
  }
  if (error?.code === 'timeout' || error?.name === 'TimeoutError') {
    return '目标站点响应超时';
  }
  return '浏览器读取被目标站点的跨域策略或访问规则阻止';
}
export function formatBackendMetadataFailure(error) {
  const status = Number(error?.status || 0);
  if (status === 401)
    return '当前登录已失效，官方后台识别未执行';
  if (status === 403)
    return '当前账号没有链接管理权限，官方后台识别被拒绝';
  if (status === 400 || status === 422)
    return '目标网址未通过官方后台校验';
  if (status === 429)
    return '官方后台识别请求过于频繁';
  if (status >= 500)
    return '官方后台识别服务暂时异常';
  if (error?.name === 'TimeoutError')
    return '官方后台识别请求超时';
  return '官方后台识别请求失败';
}
