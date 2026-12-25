import { warnApiCall } from '../../../shell/desktop-shell/runtime/shared/debug.js';
import { fetchSiteMetadata, formatBackendMetadataFailure, formatMetadataFailure } from '../site-metadata.js';
import { normalizeUrl } from '../site-text.js';
import {
  CAPABILITY_TIMEOUT_MS,
  SITE_METADATA_TIMEOUT_MS,
  buildCsrfHeaders,
  buildLinkApplicationPayload,
  buildPluginLinkPayload,
  copyText,
  formatCreateFailure,
  readErrorMessage,
  readableHost,
  statusError,
  throwIfAborted,
  withTimeout
} from './shared.js';
import { submitFormViewMethods } from './submit-form-view.js';

export function createLinkSubmitFormComponent({
  linkApplicationApi,
  linkCoreApi,
  resolveLinkCapabilities,
  fetchOfficialLinkDetail
}) {
  return () => ({
    form: {
      type: 'add',
      displayName: '',
      url: '',
      logo: '',
      email: '',
      description: '',
      updateDescription: '',
      groupName: '',
      rssUrl: ''
    },
    detail: {
      displayName: '',
      description: '',
      logo: '',
      platform: ''
    },
    submitGroups: [],
    capabilityStatus: 'idle',
    canManage: false,
    applicationEnabled: false,
    applicationUnavailable: false,
    captchaLoading: false,
    captchaImage: '',
    challengeId: '',
    captchaCode: '',
    captchaController: null,
    applicationSubmitController: null,
    capabilityController: null,
    capabilityPromise: null,
    submitting: false,
    submitted: false,
    formRevision: 0,
    opened: false,
    markdown: '',
    previewVisible: false,
    fetchingMeta: false,
    autofillController: null,
    autofillGeneration: 0,
    autofillSnapshot: null,
    destroyed: false,
    copied: false,
    _openHandler: null,
    _capabilitiesHandler: null,
    result: {
      show: false,
      success: false,
      warning: false,
      message: ''
    },
    ...submitFormViewMethods,
    init() {
      this.destroyed = false;
      this.applicationEnabled = this.$root.dataset.linkApplicationEnabled === 'true';
      this.$watch('form', () => this.onFormChange());
      this.submitGroups = Array.from(this.$root.querySelectorAll('[data-submit-group-option]'), (option) => ({
        groupName: option.value,
        displayName: option.textContent?.trim() || option.value
      })).filter((group) => group.groupName);
      this._openHandler = () => this.prepareOpen();
      this._capabilitiesHandler = (event) => this.applyCapabilitySnapshot(event.detail || {});
      window.addEventListener('links:submit-open', this._openHandler);
      window.addEventListener('links:capabilities', this._capabilitiesHandler);
      if (this.$root.closest('[data-links-initial-view]')?.dataset.linksInitialView === 'apply') {
        this.prepareOpen();
      }
    },
    destroy() {
      this.destroyed = true;
      this.cancelAutofill();
      this.capabilityController?.abort();
      this.captchaController?.abort();
      this.applicationSubmitController?.abort();
      this.capabilityController = null;
      this.capabilityPromise = null;
      if (this._openHandler)
        window.removeEventListener('links:submit-open', this._openHandler);
      if (this._capabilitiesHandler)
        window.removeEventListener('links:capabilities', this._capabilitiesHandler);
    },
    async prepareOpen() {
      this.opened = true;
      this.result.show = false;
      this.applicationUnavailable = false;
      await this.ensureCapability();
      await this.ensureApplicationCaptcha();
    },
    onFormChange() {
      if (this.destroyed)
        return;
      this.formRevision += 1;
      this.submitted = false;
      this.copied = false;
      if (this.result.success)
        this.result.show = false;
      return this.ensureApplicationCaptcha();
    },
    async ensureApplicationCaptcha() {
      if (this.destroyed || this.submitting || this.submitted || this.captchaLoading
        || this.challengeId || !this.isApplicationMode())
        return;
      await this.refreshCaptcha();
    },
    async refreshCaptcha() {
      if (this.destroyed || !this.isApplicationMode())
        return;
      this.captchaController?.abort();
      const controller = new AbortController();
      this.captchaController = controller;
      this.captchaLoading = true;
      this.challengeId = '';
      this.captchaImage = '';
      this.captchaCode = '';
      try {
        const response = await fetch(`${linkApplicationApi}/captcha`, {
          method: 'POST',
          credentials: 'omit',
          cache: 'no-store',
          headers: { Accept: 'application/json' },
          signal: controller.signal
        });
        if (!response.ok)
          throw statusError(response, await readErrorMessage(response));
        const payload = await response.json();
        if (!payload?.challengeId || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(payload.image || '')) {
          throw new Error('验证码响应格式不符合 PluginLinks 2.3.0 契约');
        }
        if (controller.signal.aborted || this.destroyed)
          return;
        this.challengeId = payload.challengeId;
        this.captchaImage = payload.image;
      }
      catch (error) {
        if (controller.signal.aborted || this.destroyed)
          return;
        this.applicationUnavailable = true;
        this.result = {
          show: true,
          success: false,
          warning: true,
          message: `友链申请验证码暂不可用（${error?.message || '网络错误'}），已切换为留言申请。`
        };
      }
      finally {
        if (this.captchaController === controller) {
          this.captchaController = null;
          this.captchaLoading = false;
        }
      }
    },
    applyCapabilitySnapshot(capabilities) {
      if (this.destroyed)
        return;
      this.canManage = capabilities?.canManage === true;
      this.capabilityStatus = !capabilities?.authenticated
        ? 'guest'
        : this.canManage ? 'manager' : capabilities?.error ? 'error' : 'denied';
      if (this.opened) {
        this.ensureApplicationCaptcha();
      }
    },
    async ensureCapability(force = false) {
      if (!force && this.capabilityPromise)
        return this.capabilityPromise;
      if (!force && ['manager', 'guest', 'denied'].includes(this.capabilityStatus))
        return this.canManage;
      this.capabilityController?.abort();
      const controller = new AbortController();
      const timeoutId = withTimeout(controller, CAPABILITY_TIMEOUT_MS);
      this.capabilityController = controller;
      this.capabilityStatus = 'checking';
      this.canManage = false;
      this.capabilityPromise = (async () => {
        try {
          const capabilities = await resolveLinkCapabilities(controller.signal);
          throwIfAborted(controller.signal);
          this.canManage = capabilities.canManage;
          this.capabilityStatus = !capabilities.authenticated
            ? 'guest'
            : capabilities.canManage ? 'manager' : 'denied';
          return this.canManage;
        }
        catch (error) {
          if (error?.name === 'AbortError')
            return false;
          const status = Number(error?.status || 0);
          this.canManage = false;
          this.capabilityStatus = status === 401 ? 'guest' : status === 403 ? 'denied' : 'error';
          this.result = {
            show: true,
            success: false,
            warning: true,
            message: status === 403
              ? `当前账号没有链接管理权限，${this.applicationEnabled ? '将使用官方访客申请。' : '已切换为留言申请。'}`
              : `官方权限检查失败（${status ? `HTTP ${status}` : '网络或服务异常'}），${this.applicationEnabled ? '将使用官方访客申请。' : '已切换为留言申请。'}`
          };
          return false;
        }
        finally {
          globalThis.clearTimeout(timeoutId);
          if (this.capabilityController === controller)
            this.capabilityController = null;
          this.capabilityPromise = null;
        }
      })();
      return this.capabilityPromise;
    },
    cancelAutofill() {
      this.autofillGeneration += 1;
      this.autofillController?.abort();
      this.autofillController = null;
      this.fetchingMeta = false;
    },
    async fillFromUrl() {
      this.cancelAutofill();
      const normalized = normalizeUrl(this.form.url);
      this.copied = false;
      this.submitted = false;
      if (!normalized) {
        this.result = { show: true, success: false, warning: false, message: '请先输入有效的 HTTP 或 HTTPS 网站地址。' };
        return;
      }
      this.clearStaleAutofill(normalized);
      this.previewVisible = true;
      this.applyManualDraft(normalized);
      this.result.show = false;
      await this.ensureApplicationCaptcha();
    },
    async autofillFromUrl() {
      this.cancelAutofill();
      const normalized = normalizeUrl(this.form.url);
      this.copied = false;
      this.submitted = false;
      if (!normalized) {
        this.result = { show: true, success: false, warning: false, message: '请先输入有效的 HTTP 或 HTTPS 网站地址。' };
        return;
      }
      await this.ensureCapability();
      if (this.destroyed)
        return;
      await this.ensureApplicationCaptcha();
      if (this.destroyed)
        return;
      this.clearStaleAutofill(normalized);
      this.fetchingMeta = true;
      this.previewVisible = true;
      this.result.show = false;
      const controller = new AbortController();
      const generation = ++this.autofillGeneration;
      const timeoutId = withTimeout(controller, SITE_METADATA_TIMEOUT_MS);
      this.autofillController = controller;
      const isLatest = () => !this.destroyed
        && generation === this.autofillGeneration
        && normalizeUrl(this.form.url) === normalized;
      let backendError = null;
      try {
        let metadata = null;
        if (this.canManage) {
          try {
            metadata = await fetchOfficialLinkDetail(normalized, controller.signal);
            if (metadata.discoveryError) {
              this.result = {
                show: true,
                success: false,
                warning: true,
                message: `${formatBackendMetadataFailure(metadata.discoveryError)}，站点基本信息已识别，RSS 请手动确认。`
              };
            }
          }
          catch (error) {
            backendError = error;
            const status = Number(error?.status || 0);
            if (status === 401 || status === 403) {
              this.canManage = false;
              this.capabilityStatus = status === 401 ? 'guest' : 'denied';
              await this.ensureApplicationCaptcha();
            }
          }
        }
        if (!metadata) {
          metadata = await fetchSiteMetadata(normalized, controller.signal);
          if (backendError) {
            this.result = {
              show: true,
              success: false,
              warning: true,
              message: `${formatBackendMetadataFailure(backendError)}，已改用浏览器识别。`
            };
          }
        }
        throwIfAborted(controller.signal);
        if (!isLatest())
          return;
        this.detail = {
          displayName: metadata?.title || readableHost(normalized) || '待确认站点',
          description: metadata?.description || '',
          logo: metadata?.logo || '',
          platform: metadata?.platform || ''
        };
        this.syncFormFromDetail(normalized, true);
        this.form.rssUrl = metadata?.rssUrl || this.form.rssUrl;
        this.autofillSnapshot = {
          url: normalized,
          displayName: this.form.displayName,
          description: this.form.description,
          logo: this.form.logo,
          rssUrl: this.form.rssUrl
        };
        this.markdown = this.buildMarkdown(normalized);
      }
      catch (error) {
        if (!isLatest())
          return;
        if (error?.name === 'AbortError' && controller.signal.reason?.name !== 'TimeoutError')
          return;
        if (controller.signal.reason?.name === 'TimeoutError')
          error.code = 'timeout';
        warnApiCall('links', '友链站点识别失败，已保留手动填写', {
          endpoint: normalized,
          message: error?.message || String(error || ''),
          action: 'generate-manual-draft',
          hint: '访客检查目标站 CORS；管理员检查 PluginLinks detail/discovery 权限与目标 URL。'
        });
        this.applyManualDraft(normalized);
        this.result = {
          show: true,
          success: false,
          warning: true,
          message: `${backendError ? `${formatBackendMetadataFailure(backendError)}；` : ''}${formatMetadataFailure(error)}。网址已保留，请手动填写。`
        };
      }
      finally {
        globalThis.clearTimeout(timeoutId);
        if (this.autofillController === controller) {
          this.autofillController = null;
          this.fetchingMeta = false;
        }
      }
    },
    applyManualDraft(url) {
      this.detail = {
        displayName: readableHost(url) || '待确认站点',
        description: '',
        logo: '',
        platform: ''
      };
      this.syncFormFromDetail(url, false);
      this.markdown = this.buildMarkdown(url);
    },
    clearStaleAutofill(url) {
      const snapshot = this.autofillSnapshot;
      if (!snapshot || snapshot.url === url)
        return;
      for (const field of ['displayName', 'description', 'logo', 'rssUrl']) {
        if (this.form[field] === snapshot[field])
          this.form[field] = '';
      }
      this.autofillSnapshot = null;
      this.detail = { displayName: '', description: '', logo: '', platform: '' };
    },
    syncFormFromDetail(url, preferDetail = true) {
      this.form.url = url;
      if (preferDetail) {
        this.form.displayName = this.detail.displayName || this.form.displayName;
        this.form.description = this.detail.description || this.form.description;
        this.form.logo = this.detail.logo || this.form.logo;
        return;
      }
      this.form.displayName = this.form.displayName || this.detail.displayName;
    },
    onTypeChange() {
      this.submitted = false;
      this.copied = false;
      this.markdown = this.buildMarkdown(this.form.url);
      return this.ensureApplicationCaptcha();
    },
    async submitApplication() {
      if (!this.canSubmitApplication())
        return;
      this.submitting = true;
      this.result.show = false;
      const controller = new AbortController();
      this.applicationSubmitController = controller;
      const formSnapshot = JSON.stringify(this.form);
      const formRevision = this.formRevision;
      try {
        const response = await fetch(linkApplicationApi, {
          method: 'POST',
          credentials: 'omit',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify(buildLinkApplicationPayload(this.form, this.challengeId, this.captchaCode)),
          signal: controller.signal
        });
        if (response.status !== 201)
          throw statusError(response, await readErrorMessage(response));
        if (controller.signal.aborted || this.destroyed)
          return;
        this.submitted = formRevision === this.formRevision && formSnapshot === JSON.stringify(this.form);
        this.challengeId = '';
        this.captchaImage = '';
        this.captchaCode = '';
        this.result = {
          show: true,
          success: true,
          warning: false,
          message: this.submitted
            ? '友链申请已提交，等待管理员审核。'
            : '上一份友链申请已提交，等待管理员审核；当前表单的修改尚未提交。'
        };
      }
      catch (error) {
        if (controller.signal.aborted || this.destroyed)
          return;
        this.result = {
          show: true,
          success: false,
          warning: false,
          message: `申请失败：${error?.message || '网络错误'}。请检查填写内容后重试。`
        };
        await this.refreshCaptcha();
      }
      finally {
        if (this.applicationSubmitController === controller) {
          this.applicationSubmitController = null;
          this.submitting = false;
          await this.ensureApplicationCaptcha();
        }
      }
    },
    async createLink() {
      if (!this.canCreateDirect())
        return;
      this.submitting = true;
      this.result.show = false;
      const payload = buildPluginLinkPayload(this.form);
      const formSnapshot = JSON.stringify(this.form);
      const formRevision = this.formRevision;
      const controller = new AbortController();
      this.applicationSubmitController = controller;
      try {
        const response = await fetch(linkCoreApi, {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            ...buildCsrfHeaders()
          },
          body: JSON.stringify(payload),
          signal: controller.signal
        });
        if (!response.ok)
          throw statusError(response, await readErrorMessage(response));
        if (controller.signal.aborted || this.destroyed)
          return;
        this.submitted = formRevision === this.formRevision && formSnapshot === JSON.stringify(this.form);
        this.result = {
          show: true,
          success: true,
          warning: false,
          message: this.submitted
            ? '友链已添加到 PluginLinks。'
            : '上一份友链已添加到 PluginLinks；当前表单的修改尚未提交。'
        };
      }
      catch (error) {
        if (controller.signal.aborted || this.destroyed)
          return;
        const status = Number(error?.status || 0);
        if (status === 401 || status === 403) {
          this.canManage = false;
          this.capabilityStatus = status === 401 ? 'guest' : 'denied';
        }
        warnApiCall('links', 'PluginLinks 官方创建接口失败', {
          endpoint: linkCoreApi,
          message: error?.message || String(error || ''),
          action: 'create-link',
          hint: '检查当前用户 links 资源权限与 LinkSpec/groupName/rss 字段。'
        });
        this.result = {
          show: true,
          success: false,
          warning: false,
          message: `${formatCreateFailure(error)}${status === 401 || status === 403 ? (this.applicationEnabled ? ' 可改用官方访客申请。' : ' 已切换为留言申请。') : ''}`
        };
      }
      finally {
        if (this.applicationSubmitController === controller) {
          this.applicationSubmitController = null;
          this.submitting = false;
          await this.ensureApplicationCaptcha();
        }
      }
    },
    async copyAndGotoBoard() {
      if (!this.canCopyDraft())
        return;
      const markdown = this.buildMarkdown(this.form.url);
      this.markdown = markdown;
      try {
        const copied = await copyText(markdown);
        this.copied = copied;
        this.result = {
          show: true,
          success: copied,
          warning: false,
          message: copied ? '申请内容已复制，请粘贴到留言板。' : '复制失败，请手动复制申请内容。'
        };
        if (copied) {
          window.setTimeout(() => {
            window.dispatchEvent(new CustomEvent('links:show-board'));
          }, 240);
        }
      }
      catch {
        this.result = { show: true, success: false, warning: false, message: '复制失败，请手动复制申请内容。' };
      }
    }
  });
}
