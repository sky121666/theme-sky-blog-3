/* @halo-contract plugin=plugin-ncm surface=js-api,color-scheme contract=1.0.12 */
import { openOverlay } from '../../../../core/overlay/index.ts';

const SAFE_COVER_URL_RE = /^(?:https?:\/\/|\/(?!\/))/i;
const LOOP_ORDER = ['off', 'all', 'one'];
const MOBILE_BREAKPOINT = 640;
const PREVIEW_NOTE = '当前账号仅可试听此歌曲';
const MEMBER_NOTE = /^(?:(?:网易云|QQ|酷狗|酷我|咪咕)(?:\s*音乐)?\s*)?需要会员才能播放$/;
const FAILURE_NOTES = {
  'auth-required': '需要登录或绑定账号',
  unavailable: '当前曲目暂不可播放',
  'rate-limited': '请求过于频繁，请稍后再试',
  network: '网络连接异常'
};

export function formatPlayerTime(seconds) {
  const num = Number(seconds);
  if (!Number.isFinite(num) || num <= 0) return '0:00';
  const total = Math.floor(num);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function nextLoopMode(current) {
  const idx = LOOP_ORDER.indexOf(current);
  return LOOP_ORDER[(idx + 1) % LOOP_ORDER.length];
}

export function normalizeNcmSnapshot(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const track = (raw.track || raw.currentTrack) && typeof (raw.track || raw.currentTrack) === 'object'
    ? (raw.track || raw.currentTrack)
    : null;
  const rawCover = String(track?.cover || '').trim();
  const cover = SAFE_COVER_URL_RE.test(rawCover) ? rawCover : '';
  const duration = Number.isFinite(Number(raw.duration)) && Number(raw.duration) > 0 ? Number(raw.duration) : 0;
  const position = Number.isFinite(Number(raw.position)) && Number(raw.position) >= 0
    ? Math.min(duration > 0 ? duration : Number(raw.position), Number(raw.position))
    : 0;
  const phase = String(raw.phase || (raw.playing === true ? 'playing' : 'idle'));
  const loopMode = LOOP_ORDER.includes(raw.loopMode) ? raw.loopMode : 'off';
  const note = String(raw.note || FAILURE_NOTES[raw.failureReason] || '').trim();
  const size = raw.size !== undefined && raw.size !== null && raw.size !== '' && Number.isFinite(Number(raw.size))
    ? Math.max(0, Number(raw.size))
    : (Array.isArray(raw.queue) ? raw.queue.length : 0);
  return {
    trackId: String(track?.id || ''),
    title: String(track?.title || '').trim(),
    artist: String(track?.artist || '').trim(),
    cover,
    phase,
    isPlaying: phase === 'playing',
    isLoading: phase === 'loading' || phase === 'buffering',
    position,
    duration,
    size,
    trial: raw.trial === true,
    note,
    playingElsewhere: raw.playingElsewhere === true,
    needsUserGesture: raw.needsUserGesture === true,
    bindingRequired: raw.bindingRequired === true || raw.failureReason === 'auth-required',
    loopMode,
    liked: typeof raw.liked === 'boolean' ? raw.liked : null,
    canToggle: raw.canToggle !== false,
    canStep: raw.canStep === undefined ? size > 1 : raw.canStep === true,
    canSeek: raw.canSeek === true,
    canSetLoopMode: raw.canSetLoopMode === true,
    canLike: raw.canLike === true
  };
}

export function registerNcmMenubarPlayer(Alpine) {
  Alpine.data('ncmMenubarPlayer', () => ({
    ready: false,
    open: false,
    trackId: '',
    trackIndex: null,
    title: '',
    artist: '',
    cover: '',
    coverBroken: false,
    phase: 'idle',
    isPlaying: false,
    isLoading: false,
    position: 0,
    duration: 0,
    size: 0,
    trial: false,
    note: '',
    playingElsewhere: false,
    needsUserGesture: false,
    bindingRequired: false,
    loopMode: 'off',
    liked: null,
    canToggle: false,
    canStep: false,
    canSeek: false,
    canSetLoopMode: false,
    canLike: false,
    isScrubbing: false,
    scrubValue: 0,
    _scrubCancelled: false,
    _subscription: 0,
    popoverStyle: {},
    _player: null,
    _unsubscribe: null,
    _overlayHandle: null,
    _onReady: null,
    _onMenubarClose: null,
    _onDocPointerDown: null,
    _onKeydown: null,
    _onResize: null,

    init() {
      this._onReady = (event) => {
        const api = event?.detail || window.NcmThemePlayer || window.MusicPlayer;
        if (api) this.attachPlayer(api);
      };
      this._onMenubarClose = () => this.closePopover({ restoreFocus: false });
      this._onKeydown = (event) => {
        if (this.open && event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault();
          this.closePopover({ restoreFocus: true });
        }
      };
      this._onDocPointerDown = (event) => {
        if (!this.open) return;
        const target = event.target;
        const panel = document.getElementById('menubar-ncm-popover');
        if (this.$el?.contains?.(target) || panel?.contains?.(target)) return;
        this.closePopover({ restoreFocus: false });
      };
      this._onResize = () => {
        if (this.open) this.syncPopoverPosition();
      };

      window.addEventListener('ncm:theme-player-ready', this._onReady);
      window.addEventListener('theme-menubar-close', this._onMenubarClose);
      window.addEventListener('keydown', this._onKeydown);
      window.addEventListener('resize', this._onResize);
      document.addEventListener('pointerdown', this._onDocPointerDown, true);

      const initialApi = window.NcmThemePlayer || window.MusicPlayer;
      if (initialApi) {
        this.attachPlayer(initialApi);
      }
    },

    destroy() {
      this._subscription++;
      this.closePopover();
      if (this._onReady) window.removeEventListener('ncm:theme-player-ready', this._onReady);
      if (this._onMenubarClose) window.removeEventListener('theme-menubar-close', this._onMenubarClose);
      if (this._onKeydown) window.removeEventListener('keydown', this._onKeydown);
      if (this._onResize) window.removeEventListener('resize', this._onResize);
      if (this._onDocPointerDown) document.removeEventListener('pointerdown', this._onDocPointerDown, true);
      try {
        this._unsubscribe?.();
      } catch {
        // Ignore plugin unsubscribe errors during teardown.
      }
      this._unsubscribe = null;
      this._player = null;
      this.ready = false;
    },

    attachPlayer(api) {
      if (!api || typeof api !== 'object' || this._player === api) return;
      const subscription = ++this._subscription;
      this.cancelScrub();
      try {
        this._unsubscribe?.();
      } catch {
        // Ignore stale unsubscribe errors.
      }
      this._unsubscribe = null;
      this._player = api;

      const readState = typeof api.getSnapshot === 'function'
        ? () => api.getSnapshot()
        : (typeof api.getState === 'function' ? () => api.getState() : null);
      if (readState) {
        try {
          this.applySnapshot(readState());
        } catch {
          // Wait for next subscription emission.
        }
      }
      if (typeof api.subscribe === 'function') {
        try {
          const unsub = api.subscribe((snap) => {
            if (this._subscription === subscription) this.applySnapshot(snap);
          });
          this._unsubscribe = typeof unsub === 'function' ? unsub : null;
        } catch {
          this._unsubscribe = null;
        }
      }
    },

    applySnapshot(raw) {
      const snap = normalizeNcmSnapshot(raw);
      if (!snap) return;
      const index = raw.index ?? null;
      if (this.trackId !== snap.trackId || this.trackIndex !== index || !snap.canSeek || !snap.duration) {
        this.cancelScrub();
      }
      this.trackId = snap.trackId;
      this.trackIndex = index;
      const prevCover = this.cover;
      this.ready = Boolean(snap.title || snap.size > 0 || snap.bindingRequired);
      this.title = snap.title || '音乐';
      this.artist = snap.artist;
      this.cover = snap.cover;
      if (prevCover !== snap.cover) {
        this.coverBroken = false;
      }
      this.phase = snap.phase;
      this.isPlaying = snap.isPlaying;
      this.isLoading = snap.isLoading;
      this.position = snap.position;
      this.duration = snap.duration;
      this.size = snap.size;
      this.trial = snap.trial;
      this.note = snap.note;
      this.playingElsewhere = snap.playingElsewhere;
      this.needsUserGesture = snap.needsUserGesture;
      this.bindingRequired = snap.bindingRequired;
      this.loopMode = snap.loopMode;
      this.liked = snap.liked;
      this.canToggle = snap.canToggle;
      this.canStep = snap.canStep;
      this.canSeek = snap.canSeek;
      this.canSetLoopMode = snap.canSetLoopMode;
      this.canLike = snap.canLike;
      if (!this.isScrubbing) {
        this.scrubValue = snap.position;
      }
    },

    get displayPosition() {
      return this.isScrubbing ? this.scrubValue : this.position;
    },

    get formattedPosition() {
      return formatPlayerTime(this.displayPosition);
    },

    get formattedDuration() {
      return formatPlayerTime(this.duration);
    },

    get progressPercent() {
      if (this.duration <= 0) return 0;
      return Math.max(0, Math.min(100, (this.displayPosition / this.duration) * 100));
    },

    get capsuleLabel() {
      if (this.playingElsewhere) return `${this.title}（其他标签页播放中）`;
      if (this.isPlaying) return `正在播放：${this.title}`;
      return this.title ? `音乐：${this.title}` : '音乐播放器';
    },

    get loopTitle() {
      if (this.loopMode === 'one') return '单曲循环';
      if (this.loopMode === 'all') return '列表循环';
      return '关闭循环';
    },

    get trialHint() {
      if (this.note === PREVIEW_NOTE || /^试听\s*\d+\s*秒$/.test(this.note)) return this.note;
      return this.trial ? PREVIEW_NOTE : '';
    },

    get memberHint() {
      return MEMBER_NOTE.test(this.note) ? this.note : '';
    },

    get visibleNote() {
      const note = this.note;
      if (!note || note === this.trialHint || note === this.memberHint || note === this.statusHint) return '';
      if (this.playingElsewhere && note === '正在其他页面播放') return '';
      if (this.needsUserGesture && this.statusHint && note === '点击播放') return '';
      if (this.bindingRequired && (note === '前往绑定账号' || note === '请先在音乐页绑定账号')) return '';
      return note;
    },

    get statusHint() {
      if (this.playingElsewhere) return '其他标签页正在播放';
      if (this.needsUserGesture && !this.isPlaying) return '点按播放以启用声音';
      return '';
    },

    syncPopoverPosition() {
      const vw = window.innerWidth || 1280;
      if (vw <= MOBILE_BREAKPOINT) {
        this.popoverStyle = {
          top: '50px',
          left: '10px',
          right: '10px',
          width: 'auto',
          '--popover-origin': '50% 0%'
        };
        return;
      }
      const triggerRect = this.$refs.trigger?.getBoundingClientRect?.();
      const rightOffset = triggerRect
        ? Math.max(10, Math.round(vw - triggerRect.right))
        : 12;
      const topOffset = triggerRect
        ? Math.max(34, Math.round(triggerRect.bottom + 6))
        : 34;
      this.popoverStyle = {
        top: `${topOffset}px`,
        right: `${rightOffset}px`,
        left: 'auto',
        '--popover-origin': '88% 0%'
      };
    },

    toggleOpen() {
      if (this.open) {
        this.closePopover({ restoreFocus: false });
      } else {
        this.openPopover();
      }
    },

    openPopover() {
      if (!this.ready) return;
      window.dispatchEvent(new CustomEvent('theme-menubar-close'));
      this.syncPopoverPosition();
      this.open = true;
      this.$nextTick(() => {
        if (!this.open) return;
        const panel = document.getElementById('menubar-ncm-popover');
        if (!panel || !this.ready) return this.closePopover();
        this.syncPopoverPosition();
        if (!this._overlayHandle?.isOpen?.()) {
          this._overlayHandle = openOverlay({
            id: 'ncm-menubar-player',
            triggerEl: this.$refs.trigger || null,
            panelEl: panel,
            restoreFocus: true,
            onClose: () => {
              if (this.open) this.closePopover({ restoreFocus: false });
            }
          });
        }
      });
    },

    closePopover({ restoreFocus = false } = {}) {
      this.cancelScrub();
      if (!this.open && !this._overlayHandle) return;
      this.open = false;
      const handle = this._overlayHandle;
      this._overlayHandle = null;
      handle?.close?.({ restoreFocus });
    },

    handlePlayToggle() {
      if (!this._player || !this.canToggle) return;
      if (this.needsUserGesture && !this.isPlaying && typeof this._player.play === 'function') {
        void Promise.resolve(this._player.play()).catch(() => {});
        return;
      }
      if (typeof this._player.toggle === 'function') {
        void Promise.resolve(this._player.toggle()).catch(() => {});
      }
    },

    handleStep(delta) {
      if (!this._player || !this.canStep) return;
      if (typeof this._player.step === 'function') {
        void Promise.resolve(this._player.step(delta)).catch(() => {});
        return;
      }
      const fn = delta < 0 ? this._player.prev : this._player.next;
      if (typeof fn === 'function') void Promise.resolve(fn.call(this._player)).catch(() => {});
    },

    cancelScrub() {
      if (!this.isScrubbing) return;
      this._scrubCancelled = true;
      this.restoreScrub();
    },

    restoreScrub(event) {
      this.isScrubbing = false;
      this.scrubValue = this.position;
      // A cancelled drag may still move the native thumb without a reactive state change.
      if (event?.currentTarget) event.currentTarget.value = String(this.position);
    },

    handleScrubInput(event) {
      if (this._scrubCancelled || !this.canSeek || this.duration <= 0) return this.restoreScrub(event);
      const next = Number(event?.target?.value);
      if (!Number.isFinite(next)) return;
      this.isScrubbing = true;
      this.scrubValue = Math.max(0, Math.min(this.duration, next));
    },

    handleScrubCommit(event) {
      this._scrubCancelled = false;
      if (!this.isScrubbing || !this._player || !this.canSeek || this.duration <= 0) {
        return this.restoreScrub(event);
      }
      const next = Number(event?.target?.value ?? this.scrubValue);
      if (!Number.isFinite(next) || typeof this._player.seek !== 'function') return this.restoreScrub(event);
      this.isScrubbing = false;
      const clamped = Math.max(0, Math.min(this.duration, next));
      this.position = clamped;
      void Promise.resolve(this._player.seek(clamped)).catch(() => {});
    },

    handleCycleLoop() {
      if (!this._player || !this.canSetLoopMode || typeof this._player.setLoopMode !== 'function') return;
      void Promise.resolve(this._player.setLoopMode(nextLoopMode(this.loopMode))).catch(() => {});
    },

    handleToggleLike() {
      if (!this._player || !this.canLike || typeof this._player.setLiked !== 'function') return;
      void Promise.resolve(this._player.setLiked(this.liked !== true)).catch(() => {});
    }
  }));
}
