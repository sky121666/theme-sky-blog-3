/**
 * macOS 26 Notification Center Motion Engine
 * Pure native Web Animations API (WAAPI) implementation.
 * Zero external dependencies, GPU-accelerated compositor-thread animations.
 */

const MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const DROP_POSE = 'scale(1.012) translateY(-2px)';
const CONTENT_SELECTOR = [
  '.notification-center-header',
  '.notification-center-status',
  '.notification-center-group',
  '[data-notification-widget-card]',
  '.notification-center-widget-dropzone',
  '.notification-center-widget-toolbar'
].join(', ');

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia(MOTION_QUERY).matches;
}

function queryContentItems(panel) {
  if (!panel) return [];
  return Array.from(panel.querySelectorAll(CONTENT_SELECTOR));
}

function queryBackdrop(panel) {
  if (!panel?.ownerDocument) return null;
  return panel.ownerDocument.querySelector('.notification-center-backdrop');
}

function animationPromise(animation, onFinish = null) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (completed = true) => {
      if (settled) return;
      settled = true;
      if (completed && typeof onFinish === 'function') onFinish();
      resolve();
    };
    const timing = animation.effect?.getTiming?.() || {};
    const duration = Number(timing.duration) || 0;
    const delay = Number(timing.delay) || 0;
    const fallbackTimer = window.setTimeout(finish, Math.max(80, duration + delay + 80));
    animation.onfinish = () => {
      window.clearTimeout(fallbackTimer);
      finish(true);
    };
    animation.oncancel = () => {
      window.clearTimeout(fallbackTimer);
      finish(false);
    };
  });
}

function readVisualState(target, fallback = { opacity: '1', transform: 'none' }) {
  if (!target || typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return { ...fallback };
  }
  const computed = window.getComputedStyle(target);
  return {
    opacity: computed.opacity || fallback.opacity,
    transform: computed.transform && computed.transform !== 'none'
      ? computed.transform
      : fallback.transform
  };
}

function applyVisualState(target, state) {
  if (!target || !state) return;
  target.style.opacity = state.opacity;
  target.style.transform = state.transform;
}

function clearMotionStyles(target, properties = ['opacity', 'transform', 'filter', 'clipPath']) {
  if (!target) return;
  properties.forEach((property) => {
    target.style[property] = '';
  });
}

function animateElement(target, keyframes, timing) {
  try {
    return typeof target?.animate === 'function' ? target.animate(keyframes, timing) : null;
  } catch (_e) {
    return null;
  }
}

export function createNotificationCenterMotion() {
  let activePanelAnimations = [];
  let activeContentAnimations = [];
  let activeDismissAnimations = [];
  let panelMotionToken = 0;
  let hasOpened = false;
  let drop = null;

  const clearAnimations = (animationList) => {
    animationList.forEach((anim) => {
      try {
        anim.cancel();
      } catch (_e) {}
    });
    animationList.length = 0;
  };

  // A completed batch may settle after its replacement has started.
  const releaseBatch = (active, completed) => {
    const remaining = active.filter((animation) => !completed.includes(animation));
    clearAnimations(completed);
    return remaining;
  };

  const cancelContentFor = (items) => {
    const replaced = activeContentAnimations.filter((animation) => items.includes(animation.effect?.target));
    activeContentAnimations = releaseBatch(activeContentAnimations, replaced);
  };

  const resetDrop = () => {
    if (!drop) return;
    clearAnimations(drop.animations);
    drop.targets.forEach((target, index) => {
      target.style.transform = drop.baselines[index];
    });
    drop = null;
  };

  const handleMotionPreferenceChange = (event) => {
    if (!event.matches) return;
    resetDrop();
    clearAnimations(activeDismissAnimations);
  };

  // One listener owns both drop and dismissal cleanup so turning on reduced
  // motion mid-flight cannot strand a held forwards fill.
  const motionQuery = globalThis.window?.matchMedia?.(MOTION_QUERY);
  motionQuery?.addEventListener?.('change', handleMotionPreferenceChange);
  globalThis.window?.addEventListener?.('blur', resetDrop);

  const collapseCard = (cardElement, height, delay = 0) => animateElement(cardElement, [
    {
      transform: 'translateX(0)',
      opacity: '1',
      height: `${height}px`,
      marginBottom: '12px',
      paddingTop: '12px',
      paddingBottom: '12px',
      overflow: 'hidden'
    },
    {
      transform: 'translateX(120%)',
      opacity: '0',
      height: '0px',
      marginBottom: '0px',
      paddingTop: '0px',
      paddingBottom: '0px',
      overflow: 'hidden'
    }
  ], {
    duration: 300,
    delay,
    easing: 'cubic-bezier(0.3, 0.85, 0.32, 1)',
    fill: 'forwards'
  });

  const dismissCards = (cardElements) => {
    const cards = Array.from(cardElements || []).filter(Boolean);
    if (!cards.length) return Promise.resolve();
    // Reduced motion settles straight to the business update. Hiding the card
    // here would strand it whenever that update fails or the card is reused.
    if (prefersReducedMotion()) return Promise.resolve();
    // Read every height before the first write so the cascade cannot shift
    // the measured baseline of the cards still waiting to animate.
    const heights = cards.map((cardElement) => cardElement.getBoundingClientRect().height);
    const animations = cards
      .map((cardElement, index) => collapseCard(cardElement, heights[index], index * 40))
      .filter(Boolean);
    if (!animations.length) return Promise.resolve();
    activeDismissAnimations.push(...animations);
    // Keep every forwards fill until the last card settles: releasing a card
    // the moment it finishes would pop it back while the batch still runs.
    return Promise.all(animations.map((animation) => animationPromise(animation))).then(() => {
      activeDismissAnimations = releaseBatch(activeDismissAnimations, animations);
    });
  };

  const settlePanel = (token, opening, panel, backdrop, content) => {
    const layers = [panel, backdrop].filter(Boolean);
    const pending = [...layers, ...content].map((animation) => animationPromise(animation, () => {
      const target = animation.effect?.target;
      if (token !== panelMotionToken || !target) return;
      // Keep the exit fill until the longer panel slide completes.
      if (!opening && !layers.includes(animation)) return;
      target.style.opacity = opening ? '1' : '0';
      if (!drop?.targets.includes(target)) {
        target.style.transform = !opening && animation === panel
          ? 'translateX(34px) translateY(-1px) scale(0.988)' : 'none';
      }
      if (animation === panel) {
        target.style.filter = 'none';
        target.style.clipPath = 'none';
      }
    }));
    return Promise.all(pending).then(() => {
      if (!opening && token === panelMotionToken) {
        content.forEach((animation) => clearMotionStyles(animation.effect?.target, ['opacity', 'transform']));
      }
      activePanelAnimations = releaseBatch(activePanelAnimations, layers);
      activeContentAnimations = releaseBatch(activeContentAnimations, content);
    });
  };

  const settleGroup = (animations, list) => {
    activeContentAnimations.push(...animations);
    return Promise.all(animations.map((animation) => animationPromise(animation))).then(() => {
      animations.forEach((animation) => {
        const target = animation.effect?.target;
        clearMotionStyles(target);
        if (list && target === list) target.style.overflow = '';
      });
      activeContentAnimations = releaseBatch(activeContentAnimations, animations);
    });
  };

  return {
    open(panel) {
      if (!panel) return Promise.resolve();

      const token = ++panelMotionToken;
      const firstOpen = !hasOpened;
      hasOpened = true;
      const backdrop = queryBackdrop(panel);
      const items = queryContentItems(panel).slice(0, 10)
        .filter((item) => !drop?.targets.includes(item));
      // A finished exit still holds its end frame until the longer panel exit
      // settles. Include it so reopening can continue from that visible pose.
      const interruptedItems = new Set(activeContentAnimations
        .map((animation) => animation.effect?.target));
      const panelState = readVisualState(panel, {
        opacity: '0',
        transform: 'translateX(38px) translateY(-2px) scale(0.986)'
      });
      const backdropState = readVisualState(backdrop, { opacity: '0', transform: 'none' });
      const itemStates = new Map(items.map((item) => [
        item,
        readVisualState(item, { opacity: '0.42', transform: 'translateX(9px) scale(0.994)' })
      ]));

      clearAnimations(activePanelAnimations);
      clearAnimations(activeContentAnimations);

      const reduced = prefersReducedMotion();

      if (reduced) {
        panel.style.opacity = '1';
        panel.style.transform = 'none';
        panel.style.filter = 'none';
        if (backdrop) {
          backdrop.style.opacity = '1';
          backdrop.style.transform = 'none';
        }
        items.forEach((item) => {
          item.style.opacity = '1';
          item.style.transform = 'none';
        });
        return Promise.resolve();
      }

      applyVisualState(panel, panelState);
      panel.style.filter = 'none';
      panel.style.clipPath = 'none';
      if (backdrop) {
        applyVisualState(backdrop, backdropState);
      }

      const panelKeyframes = [
        panelState,
        {
          opacity: 1,
          transform: 'translateX(0px) translateY(0px) scale(1)'
        }
      ];

      const panelTiming = {
        duration: firstOpen ? 410 : 220,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        fill: 'forwards'
      };

      const panelAnim = panel.animate(panelKeyframes, panelTiming);
      activePanelAnimations.push(panelAnim);
      let backdropAnim = null;
      if (backdrop) {
        backdropAnim = backdrop.animate([
          backdropState,
          { opacity: 1 }
        ], {
          duration: firstOpen ? 300 : 160,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
          fill: 'forwards'
        });
        activePanelAnimations.push(backdropAnim);
      }

      const contentAnimations = items.map((item, index) => {
        const current = itemStates.get(item);
        const isSettled = Number.parseFloat(current.opacity) > 0.98
          && (current.transform === 'none' || current.transform === 'matrix(1, 0, 0, 1, 0, 0)');
        // Settled cards stay readable on subsequent opens. Only an interrupted
        // content animation needs to return from its current visual state.
        if (!firstOpen && (!interruptedItems.has(item) || isSettled)) {
          clearMotionStyles(item, ['opacity', 'transform']);
          return null;
        }
        const from = firstOpen && isSettled
          ? { opacity: 0.44, transform: 'translateX(9px) scale(0.994)' }
          : current;
        // The first keyframe owns the stagger delay. Writing its transform as
        // an inline style would start the card's CSS transition in reverse.
        if (!firstOpen) applyVisualState(item, from);
        const animation = item.animate([
          from,
          { opacity: 1, transform: 'translateX(0px) scale(1)' }
        ], {
          duration: firstOpen ? 292 : 180,
          delay: firstOpen ? 44 + Math.min(index * 12, 84) : 0,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
          fill: 'both'
        });
        activeContentAnimations.push(animation);
        return animation;
      }).filter(Boolean);

      return settlePanel(token, true, panelAnim, backdropAnim, contentAnimations);
    },

    close(panel) {
      resetDrop();
      if (!panel) return Promise.resolve();

      const token = ++panelMotionToken;
      const backdrop = queryBackdrop(panel);
      const items = queryContentItems(panel).slice(0, 10);
      const panelState = readVisualState(panel, { opacity: '1', transform: 'none' });
      const backdropState = readVisualState(backdrop, { opacity: '1', transform: 'none' });
      const itemStates = new Map(items.map((item) => [
        item,
        readVisualState(item, { opacity: '1', transform: 'none' })
      ]));

      clearAnimations(activePanelAnimations);
      clearAnimations(activeContentAnimations);

      const reduced = prefersReducedMotion();

      if (reduced) {
        panel.style.opacity = '0';
        panel.style.transform = 'translateX(34px) scale(0.988)';
        if (backdrop) {
          backdrop.style.opacity = '0';
          backdrop.style.transform = 'none';
        }
        items.forEach((item) => clearMotionStyles(item, ['opacity', 'transform']));
        return Promise.resolve();
      }

      applyVisualState(panel, panelState);
      if (backdrop) applyVisualState(backdrop, backdropState);
      items.forEach((item) => applyVisualState(item, itemStates.get(item)));

      const panelKeyframes = [
        panelState,
        {
          opacity: 0,
          transform: 'translateX(34px) translateY(-1px) scale(0.988)'
        }
      ];

      const panelTiming = {
        duration: 286,
        easing: 'cubic-bezier(0.32, 0, 0.2, 1)',
        fill: 'forwards'
      };

      const panelAnim = panel.animate(panelKeyframes, panelTiming);
      activePanelAnimations.push(panelAnim);
      let backdropAnim = null;
      if (backdrop) {
        backdropAnim = backdrop.animate([
          backdropState,
          { opacity: 0 }
        ], {
          duration: 220,
          easing: 'cubic-bezier(0.32, 0, 0.2, 1)',
          fill: 'forwards'
        });
        activePanelAnimations.push(backdropAnim);
      }

      const contentAnimations = items.map((item, index) => {
        const animation = item.animate([
          itemStates.get(item),
          { opacity: 0.18, transform: 'translateX(7px) scale(0.996)' }
        ], {
          duration: 168,
          delay: Math.min((items.length - index - 1) * 5, 30),
          easing: 'cubic-bezier(0.32, 0, 0.2, 1)',
          fill: 'forwards'
        });
        activeContentAnimations.push(animation);
        return animation;
      });

      return settlePanel(token, false, panelAnim, backdropAnim, contentAnimations);
    },

    refreshContent(panel) {
      if (!panel || prefersReducedMotion()) return;

      // A notification reload changes the feed, not the persistent widget
      // cards, header or editing toolbar around it.
      const items = Array.from(panel.querySelectorAll('.notification-center-status, .notification-center-group'));
      if (!items.length) return;

      cancelContentFor(items);

      items.forEach((item, index) => {
        const keyframes = [
          { opacity: 0.8, transform: 'translateY(5px)' },
          { opacity: 1, transform: 'translateY(0px)' }
        ];

        const timing = {
          duration: 220,
          delay: index * 16,
          easing: 'cubic-bezier(0.25, 1, 0.5, 1)',
          fill: 'forwards'
        };

        const anim = item.animate(keyframes, timing);
        activeContentAnimations.push(anim);
        const prune = () => {
          const idx = activeContentAnimations.indexOf(anim);
          if (idx !== -1) activeContentAnimations.splice(idx, 1);
        };
        anim.oncancel = prune;
        anim.onfinish = () => {
          item.style.opacity = '1';
          item.style.transform = 'none';
          anim.cancel();
          prune();
        };
      });
    },

    expandStack(groupElement) {
      if (!groupElement || prefersReducedMotion()) return Promise.resolve();

      clearAnimations(activeContentAnimations);
      const stack = groupElement.querySelector('.notification-center-stack-card-wrapper');
      const card = groupElement.querySelector('.notification-center-stack-card-wrapper > .notification-center-card');
      const layerOne = groupElement.querySelector('.notification-center-stack-layer--1');
      const layerTwo = groupElement.querySelector('.notification-center-stack-layer--2');
      const animations = [];

      const animate = (target, keyframes, timing) => {
        if (!target) return;
        const animation = target.animate(keyframes, {
          duration: 170,
          easing: 'cubic-bezier(0.32, 0, 0.67, 0)',
          fill: 'forwards',
          ...timing
        });
        animations.push(animation);
      };

      animate(stack, [
        { opacity: 1, transform: 'translateY(0) scale(1)' },
        { opacity: 0.82, transform: 'translateY(-3px) scale(0.988)' }
      ]);
      animate(card, [
        { opacity: 1, transform: 'translateY(0) scale(1)' },
        { opacity: 0.94, transform: 'translateY(-2px) scale(0.994)' }
      ], { duration: 150 });
      animate(layerOne, [
        { opacity: 0.44, transform: 'translateY(5px) scale(0.982)' },
        { opacity: 0.08, transform: 'translateY(0) scale(0.994)' }
      ], { duration: 145 });
      animate(layerTwo, [
        { opacity: 0.22, transform: 'translateY(10px) scale(0.964)' },
        { opacity: 0, transform: 'translateY(2px) scale(0.982)' }
      ], { duration: 130 });

      return settleGroup(animations);
    },

    revealExpandedGroup(groupElement) {
      if (!groupElement || prefersReducedMotion()) return Promise.resolve();

      clearAnimations(activeContentAnimations);
      const header = groupElement.querySelector('.notification-center-group-header-wrapper');
      const list = groupElement.querySelector('.notification-center-list');
      const cards = Array.from(groupElement.querySelectorAll('.notification-center-list .notification-center-card'));
      const animations = [];

      if (header) {
        animations.push(header.animate([
          { opacity: 0, transform: 'translateY(-7px)' },
          { opacity: 1, transform: 'translateY(0)' }
        ], {
          duration: 240,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
          fill: 'forwards'
        }));
      }

      if (list) {
        const listHeight = list.getBoundingClientRect().height;
        const visibleStart = Math.min(68, listHeight);
        const clippedBottom = Math.max(0, Math.round(listHeight - visibleStart));
        list.style.overflow = 'clip';
        animations.push(list.animate([
          {
            opacity: 0.82,
            transform: 'translateY(-3px) scale(0.992)',
            clipPath: `inset(0 0 ${clippedBottom}px 0 round 18px)`
          },
          {
            opacity: 1,
            transform: 'translateY(0) scale(1)',
            clipPath: 'inset(0 0 0 0 round 18px)'
          }
        ], {
          duration: 430,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
          fill: 'forwards'
        }));
      }

      cards.slice(0, 12).forEach((card, index) => {
        const isLeadCard = index === 0;
        const offset = isLeadCard ? -6 : -Math.min(14 + (index * 2), 28);
        const animation = card.animate([
          {
            opacity: isLeadCard ? 0.88 : 0,
            transform: `translateY(${offset}px) scale(${isLeadCard ? 0.992 : 0.984})`
          },
          { opacity: 1, transform: 'translateY(0)' }
        ], {
          duration: isLeadCard ? 330 : 390,
          delay: isLeadCard ? 0 : Math.min(index * 18, 108),
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
          fill: 'forwards'
        });
        animations.push(animation);
      });

      return settleGroup(animations, list);
    },

    collapseExpandedGroup(groupElement) {
      if (!groupElement || prefersReducedMotion()) return Promise.resolve();

      clearAnimations(activeContentAnimations);
      const header = groupElement.querySelector('.notification-center-group-header-wrapper');
      const list = groupElement.querySelector('.notification-center-list');
      const cards = Array.from(groupElement.querySelectorAll('.notification-center-list .notification-center-card'));
      const animations = [];

      if (header) {
        animations.push(header.animate([
          { opacity: 1, transform: 'translateY(0)' },
          { opacity: 0, transform: 'translateY(-5px)' }
        ], {
          duration: 170,
          easing: 'cubic-bezier(0.32, 0, 0.67, 0)',
          fill: 'forwards'
        }));
      }

      if (list) {
        const listHeight = list.getBoundingClientRect().height;
        const visibleEnd = Math.min(68, listHeight);
        const clippedBottom = Math.max(0, Math.round(listHeight - visibleEnd));
        list.style.overflow = 'clip';
        animations.push(list.animate([
          {
            opacity: 1,
            transform: 'translateY(0) scale(1)',
            clipPath: 'inset(0 0 0 0 round 18px)'
          },
          {
            opacity: 0.82,
            transform: 'translateY(-3px) scale(0.992)',
            clipPath: `inset(0 0 ${clippedBottom}px 0 round 18px)`
          }
        ], {
          duration: 250,
          easing: 'cubic-bezier(0.32, 0, 0.67, 0)',
          fill: 'forwards'
        }));
      }

      cards.slice(0, 12).forEach((card, index) => {
        const isLeadCard = index === 0;
        const offset = isLeadCard ? -4 : -Math.min(10 + (index * 2), 24);
        const animation = card.animate([
          { opacity: 1, transform: 'translateY(0) scale(1)' },
          {
            opacity: isLeadCard ? 0.90 : 0,
            transform: `translateY(${offset}px) scale(${isLeadCard ? 0.994 : 0.986})`
          }
        ], {
          duration: isLeadCard ? 210 : 190,
          delay: Math.min((cards.length - index - 1) * 5, 28),
          easing: 'cubic-bezier(0.32, 0, 0.67, 0)',
          fill: 'forwards'
        });
        animations.push(animation);
      });

      return settleGroup(animations, list);
    },

    revealCollapsedGroup(groupElement) {
      if (!groupElement || prefersReducedMotion()) return Promise.resolve();

      clearAnimations(activeContentAnimations);
      const stack = groupElement.querySelector('.notification-center-stack-card-wrapper');
      const card = groupElement.querySelector('.notification-center-stack-card-wrapper > .notification-center-card');
      const layerOne = groupElement.querySelector('.notification-center-stack-layer--1');
      const layerTwo = groupElement.querySelector('.notification-center-stack-layer--2');
      const targets = [
        [stack, [
          { opacity: 0.74, transform: 'translateY(-5px) scale(0.982)' },
          { opacity: 1, transform: 'translateY(0) scale(1)' }
        ], 0],
        [card, [
          { opacity: 0.88, transform: 'translateY(-3px) scale(0.99)' },
          { opacity: 1, transform: 'translateY(0) scale(1)' }
        ], 0],
        [layerOne, [
          { opacity: 0.04, transform: 'translateY(0) scale(0.994)' },
          { opacity: 0.44, transform: 'translateY(5px) scale(0.982)' }
        ], 22],
        [layerTwo, [
          { opacity: 0, transform: 'translateY(2px) scale(0.982)' },
          { opacity: 0.22, transform: 'translateY(10px) scale(0.964)' }
        ], 42]
      ];

      const animations = [];
      targets.forEach(([target, keyframes, delay]) => {
        if (!target) return;
        const animation = target.animate(keyframes, {
          duration: 280,
          delay,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
          fill: 'forwards'
        });
        animations.push(animation);
      });

      return settleGroup(animations);
    },

    prepareFilterSwitch(panel) {
      clearAnimations(activeContentAnimations);
    },

    finishFilterSwitch(panel, direction = 'unread') {
      if (!panel || prefersReducedMotion()) return;

      const items = Array.from(panel.querySelectorAll([
        '.notification-center-status',
        '.notification-center-group',
        '.notification-center-empty'
      ].join(', ')));
      if (!items.length) return;

      clearAnimations(activeContentAnimations);
      const offsetX = direction === 'all' ? 3 : -3;

      items.forEach((item, index) => {
        const anim = item.animate([
          { opacity: 0.98, transform: `translateX(${offsetX}px)` },
          { opacity: 1, transform: 'translateX(0)' }
        ], {
          duration: 110,
          delay: Math.min(index * 6, 18),
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
          fill: 'forwards'
        });
        activeContentAnimations.push(anim);
        const prune = () => {
          const idx = activeContentAnimations.indexOf(anim);
          if (idx !== -1) activeContentAnimations.splice(idx, 1);
        };
        anim.oncancel = prune;
        anim.onfinish = () => {
          item.style.opacity = '1';
          item.style.transform = 'none';
          anim.cancel();
          prune();
        };
      });
    },

    commitWidgetCommand(target) {
      if (prefersReducedMotion()) return;

      const button = target?.closest?.('button');
      const card = target?.closest?.('[data-notification-widget-card]');

      // Click scale down & pop up bounce physical feedback
      if (button) {
        button.animate([
          { transform: 'scale(0.88)' },
          { transform: 'scale(1)' }
        ], {
          duration: 220,
          easing: 'cubic-bezier(0.175, 0.885, 0.32, 2)' // Heavy elastic bounce-out
        });
      }

      if (card) {
        card.animate([
          { transform: 'scale(1)' },
          { transform: 'scale(0.982)' },
          { transform: 'scale(1)' }
        ], {
          duration: 160,
          easing: 'cubic-bezier(0.25, 1, 0.5, 1)'
        });
      }
    },

    async setDropActive(panel, active) {
      if (!panel || (drop?.panel === panel && drop.active === active)) return;
      if (prefersReducedMotion() || (!active && drop?.panel !== panel)) {
        resetDrop();
        return;
      }

      const targets = [
        panel.querySelector('.notification-center-widgets'),
        panel.querySelector('.notification-center-widget-dropzone')
      ].filter(Boolean);
      // Sample both painted poses before releasing the previous drop or panel entry.
      const currents = targets.map((target) => readVisualState(target).transform);
      resetDrop();
      cancelContentFor(targets);
      const baselines = targets.map((target) => target.style.transform);
      const animations = [];
      const handoff = { panel, active, targets, baselines, animations };
      drop = handoff;

      targets.forEach((target, index) => {
        const end = active ? DROP_POSE : baselines[index];
        const animation = animateElement(target, [
          { transform: currents[index] },
          { transform: end || 'none' }
        ], {
          duration: active ? 240 : 180,
          easing: 'cubic-bezier(0.25, 1, 0.5, 1)',
          fill: 'forwards'
        });
        if (animation) animations.push(animation);
        else target.style.transform = end;
      });

      if (animations.length) await Promise.all(animations.map((animation) => animationPromise(animation)));
      if (drop !== handoff) return;
      if (!active) return resetDrop();
      clearAnimations(animations);
      targets.forEach((target) => { target.style.transform = DROP_POSE; });
    },

    dismissCard: (cardElement) => dismissCards([cardElement]),

    dismissCards,

    destroy() {
      resetDrop();
      motionQuery?.removeEventListener?.('change', handleMotionPreferenceChange);
      globalThis.window?.removeEventListener?.('blur', resetDrop);
      panelMotionToken += 1;
      clearAnimations(activePanelAnimations);
      clearAnimations(activeContentAnimations);
      clearAnimations(activeDismissAnimations);
      hasOpened = false;
    }
  };
}
