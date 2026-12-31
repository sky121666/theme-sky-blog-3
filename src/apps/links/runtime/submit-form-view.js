import { normalizeUrl } from '../site-text.js';

export const submitFormViewMethods = {
  capabilityIcon() {
    if (this.capabilityStatus === 'checking')
      return 'icon-[lucide--loader-circle] is-spinning';
    if (this.canManage && this.form.type === 'add')
      return 'icon-[lucide--shield-check]';
    if (this.capabilityStatus === 'denied' || this.capabilityStatus === 'error')
      return 'icon-[lucide--shield-alert]';
    return 'icon-[lucide--message-circle]';
  },
  capabilityLabel() {
    if (this.capabilityStatus === 'checking')
      return '正在确认提交方式';
    if (this.canManage && this.form.type === 'add')
      return '管理员添加';
    if (this.canManage)
      return '申请修改';
    if (this.isApplicationMode())
      return '访客申请';
    if (this.capabilityStatus === 'denied')
      return '已登录 · 无链接管理权限';
    if (this.capabilityStatus === 'error')
      return '暂时无法确认权限';
    return '留言申请';
  },
  capabilityDescription() {
    if (this.capabilityStatus === 'checking')
      return '';
    if (this.canManage && this.form.type === 'add')
      return '确认后直接加入友链。';
    if (this.canManage)
      return '复制到留言板，等待确认。';
    if (this.isApplicationMode())
      return '审核通过后显示。';
    if (this.capabilityStatus === 'denied' || this.capabilityStatus === 'error')
      return '可复制申请到留言板。';
    return '复制申请，在留言板粘贴并发送。';
  },
  isUpdateMode() {
    return this.form.type === 'update';
  },
  isDirectCreateMode() {
    return this.canManage && !this.isUpdateMode();
  },
  isApplicationMode() {
    return this.applicationEnabled && !this.applicationUnavailable
      && !this.canManage && !this.isUpdateMode();
  },
  isMessageMode() {
    return !this.isDirectCreateMode() && !this.isApplicationMode();
  },
  canSubmitApplication() {
    return !this.submitting && !this.submitted && !this.fetchingMeta
      && this.isApplicationMode() && Boolean(this.challengeId)
      && this.formValidationMessage() === '';
  },
  canCreateDirect() {
    if (this.submitting || this.submitted || this.fetchingMeta || !this.isDirectCreateMode())
      return false;
    if (!normalizeUrl(this.form.url))
      return false;
    if (!String(this.form.displayName || '').trim())
      return false;
    if (!String(this.form.description || '').trim())
      return false;
    if (this.form.logo && !normalizeUrl(this.form.logo))
      return false;
    if (this.form.rssUrl && !normalizeUrl(this.form.rssUrl))
      return false;
    return true;
  },
  canCopyDraft() {
    if (this.fetchingMeta || !this.isMessageMode())
      return false;
    if (!normalizeUrl(this.form.url))
      return false;
    if (!String(this.form.displayName || '').trim())
      return false;
    if (!String(this.form.description || '').trim())
      return false;
    if (this.form.logo && !normalizeUrl(this.form.logo))
      return false;
    if (this.form.rssUrl && !normalizeUrl(this.form.rssUrl))
      return false;
    if (this.isUpdateMode() && !String(this.form.updateDescription || '').trim())
      return false;
    return true;
  },
  formValidationMessage() {
    if (this.fetchingMeta)
      return '正在识别网站信息，请稍候。';
    if (this.submitting)
      return '正在提交，请勿重复操作。';
    if (this.submitted)
      return '';
    if (!normalizeUrl(this.form.url))
      return '请填写有效的 HTTP 或 HTTPS 网站地址。';
    if (!String(this.form.displayName || '').trim())
      return '请填写网站名称。';
    if (!this.isApplicationMode() && !String(this.form.description || '').trim())
      return '请填写网站描述。';
    if (this.form.logo && !normalizeUrl(this.form.logo))
      return 'Logo 必须是有效的 HTTP 或 HTTPS 地址。';
    if (this.form.rssUrl && !normalizeUrl(this.form.rssUrl))
      return 'RSS 必须是有效的 HTTP 或 HTTPS 地址。';
    if (this.isUpdateMode() && !String(this.form.updateDescription || '').trim())
      return '修改申请需要填写修改说明。';
    if (this.isApplicationMode() && !this.challengeId)
      return '正在获取申请验证码。';
    if (this.isApplicationMode() && this.captchaCode.trim().length !== 5)
      return '请输入图片中的五位验证码。';
    return '';
  },
  primaryActionLabel() {
    if (this.isDirectCreateMode()) {
      if (this.submitted)
        return '已添加';
      if (this.submitting)
        return '正在添加…';
      return '添加到链接管理';
    }
    if (this.isApplicationMode())
      return this.submitted ? '已提交审核' : this.submitting ? '正在提交…' : '提交友链申请';
    if (this.isUpdateMode())
      return this.copied ? '已复制' : '复制修改申请到留言板';
    return this.copied ? '已复制' : '复制并前往留言板';
  },
  primaryActionNote() {
    if (this.isDirectCreateMode())
      return this.submitted ? '刷新后可见。' : '直接添加，无需审核。';
    if (this.isApplicationMode())
      return '提交后等待审核。';
    if (this.isUpdateMode())
      return '修改申请不会直接覆盖现有链接，由管理员确认后处理。';
    return '复制后还需在留言板发送。';
  },
  buildMarkdown(url = this.form.url) {
    const normalized = normalizeUrl(url) || String(url || '').trim();
    const lines = [
      this.form.type === 'update' ? '申请修改友链：' : '申请交换友链：',
      `- 网站名称：${this.form.displayName || this.detail.displayName || '请补充网站名称'}`,
      `- 网站地址：${normalized || '请补充网站地址'}`,
      `- Logo：${this.form.logo || this.detail.logo || '请补充 Logo 地址'}`,
      `- 网站描述：${this.form.description || this.detail.description || '请补充一句话简介'}`
    ];
    if (this.form.email)
      lines.push(`- 联系邮箱：${this.form.email}`);
    if (this.form.groupName) {
      const group = this.submitGroups.find((item) => item.groupName === this.form.groupName);
      lines.push(`- 申请分组：${group?.displayName || this.form.groupName}`);
    }
    if (this.form.rssUrl)
      lines.push(`- RSS 链接：${this.form.rssUrl}`);
    if (this.form.type === 'update' && this.form.updateDescription)
      lines.push(`- 修改说明：${this.form.updateDescription}`);
    return lines.join('\n');
  }
};
