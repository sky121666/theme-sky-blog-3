import { formatCompactNumber } from '../../shared/format.js';

export function renderWidget({ sources, escapeHtml }, widget) {
  const stats = sources.siteStats;
  if (!stats) {
    return '<div class="desktop-widget-empty">站点统计当前不可用。</div>';
  }

  const count = (value) => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : 0;
  const svgTrend = `<span class="icon-[lucide--trending-up]" aria-hidden="true"></span>`;
  const svgUsers = `<span class="icon-[lucide--users]" aria-hidden="true"></span>`;
  const svgPosts = `<span class="icon-[lucide--file-text]" aria-hidden="true"></span>`;
  const svgComments = `<span class="icon-[lucide--message-circle]" aria-hidden="true"></span>`;
  const svgChartBar = `<span class="icon-[lucide--chart-column]" aria-hidden="true"></span>`;

  if (widget.size === 'medium') {
    return `
      <div class="wg-stat-micro">
        <div class="wg-stat-micro-label">
          ${svgChartBar} 总访问量
        </div>
        <div class="wg-stat-micro-value glow-text-emerald">${escapeHtml(formatCompactNumber(stats.visit ?? 0))}</div>
      </div>
    `;
  }

  if (widget.size === 'large') {
    const postCount = count(stats.post);
    const commentCount = count(stats.comment);
    const total = postCount + commentCount;
    const posts = total ? 100 * postCount / total : 0;
    const comments = total ? 100 - posts : 0;

    return `
      <div class="wg-stat-ring">
        <div class="wg-stat-ring-chart-wrap">
          <svg viewBox="0 0 100 100" class="wg-stat-ring-svg" aria-hidden="true" fill="none" stroke-width="12">
            <circle cx="50" cy="50" r="42" class="wg-stat-ring-bg-circle" />
            <circle cx="50" cy="50" r="42" pathLength="100" stroke="var(--stat-post)" stroke-dasharray="${posts} 100" />
            <circle cx="50" cy="50" r="42" pathLength="100" stroke="var(--stat-comment)" stroke-dasharray="${comments} 100" stroke-dashoffset="-${posts}" />
          </svg>
          <div class="wg-stat-ring-center">
            <span class="wg-stat-ring-total">${escapeHtml(formatCompactNumber(total))}</span>
            <span class="wg-stat-ring-title">内容总量</span>
          </div>
        </div>
        <div class="wg-stat-ring-legend">
          <span class="wg-stat-legend-item">${svgPosts}文章 ${escapeHtml(formatCompactNumber(postCount))}</span>
          <span class="wg-stat-legend-item">${svgComments}评论 ${escapeHtml(formatCompactNumber(commentCount))}</span>
        </div>
      </div>
    `;
  }

  if (widget.size === 'extra-large') {
    const visits = count(stats.visit);
    const displayVisits = visits < 1000000 ? visits.toLocaleString('zh-CN') : formatCompactNumber(visits);
    return `
      <div class="wg-stat-hero-solo">
        <div class="wg-stat-hero-solo-top">
          <div class="wg-stat-hero-solo-icon">${svgChartBar}</div>
          ${stats.upvote != null ? `<span class="wg-stat-hero-solo-badge"><span class="icon-[lucide--heart]" aria-hidden="true"></span>获赞 ${escapeHtml(formatCompactNumber(count(stats.upvote)))}</span>` : ''}
        </div>
        <div class="wg-stat-hero-solo-bottom">
          <h3>总访问量</h3>
          <div class="wg-stat-hero-solo-value">${escapeHtml(displayVisits)}</div>
        </div>
      </div>
    `;
  }

  return `
    <div class="wg-stat-hero-list">
      <div class="wg-stat-hero">
        <div class="wg-stat-hero-bg-icon">${svgTrend}</div>
        <div class="wg-stat-hero-head">
          <div class="wg-stat-hero-icon">${svgUsers}</div>
          <span>总访问量</span>
        </div>
        <div class="wg-stat-hero-value glow-text-emerald">${escapeHtml(formatCompactNumber(stats.visit ?? 0))}</div>
      </div>
      <div class="wg-stat-list">
        <div class="wg-stat-list-item">
          <div class="wg-stat-list-label"><span class="wg-stat-list-icon color-blue">${svgPosts}</span><span>文章总数</span></div>
          <span class="wg-stat-list-value">${escapeHtml(formatCompactNumber(stats.post ?? 0))}</span>
        </div>
        <div class="wg-stat-list-item">
          <div class="wg-stat-list-label"><span class="wg-stat-list-icon color-rose">${svgComments}</span><span>评论互动</span></div>
          <span class="wg-stat-list-value">${escapeHtml(formatCompactNumber(stats.comment ?? 0))}</span>
        </div>
      </div>
    </div>
  `;
}
