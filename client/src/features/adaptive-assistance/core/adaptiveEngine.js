// Module: Adaptive Assistance | Adaptive UI engine
// Watches interaction signals and proposes accessibility adaptations the user can accept.

const INTERACTIVE_SELECTOR = 'button, a[href], input, select, textarea, label, summary, [role="button"], [role="switch"], [role="tab"], [tabindex]:not([tabindex="-1"])';
const MISS_PROBE_RADIUS = 22;

export const SUGGESTIONS = {
  largeTargets: {
    id: 'largeTargets',
    title: 'Make buttons bigger?',
    message: 'A few taps landed just next to a button. Bigger buttons are easier to hit.',
    applies: (profile) => !profile.display.largeTargets,
    patch: () => ({ display: { largeTargets: true } })
  },
  biggerText: {
    id: 'biggerText',
    title: 'Make text larger?',
    message: 'It looks like you zoomed in. We can make all text larger for you permanently.',
    applies: (profile) => profile.display.textScale < 1.6,
    patch: (profile) => ({ display: { textScale: Math.min(2, Math.round((profile.display.textScale + 0.2) * 100) / 100) } })
  },
  systemContrast: {
    id: 'systemContrast',
    title: 'Turn on high contrast?',
    message: 'Your device asks for more contrast. We can match it here.',
    applies: (profile) => !profile.display.highContrast,
    patch: () => ({ display: { highContrast: true } })
  },
  systemMotion: {
    id: 'systemMotion',
    title: 'Reduce animations?',
    message: 'Your device prefers less motion. We can turn animations off.',
    applies: (profile) => !profile.display.reduceMotion,
    patch: () => ({ display: { reduceMotion: true } })
  },
  voiceHelp: {
    id: 'voiceHelp',
    title: 'Need help with voice commands?',
    message: 'Some voice commands were not understood. See the list of things you can say.',
    applies: () => true,
    route: '/adaptive/voice'
  },
  tapToRead: {
    id: 'tapToRead',
    title: 'Turn on tap-to-read?',
    message: 'You use read-aloud often. With tap-to-read, any text you tap is read to you.',
    applies: (profile) => !profile.reader.tapToRead,
    patch: () => ({ reader: { tapToRead: true } })
  }
};

// Signal counts needed before a suggestion is shown.
export const SIGNAL_THRESHOLDS = {
  tapMiss: 4,
  zoom: 2,
  voiceUnrecognized: 3,
  pageRead: 3
};

export const SIGNAL_TO_SUGGESTION = {
  tapMiss: 'largeTargets',
  zoom: 'biggerText',
  voiceUnrecognized: 'voiceHelp',
  pageRead: 'tapToRead',
  systemContrast: 'systemContrast',
  systemMotion: 'systemMotion'
};

const isInteractive = (el) => Boolean(el?.closest?.(INTERACTIVE_SELECTOR));

/**
 * Attaches DOM listeners that report raw signals via onSignal(name).
 * Returns a cleanup function.
 */
export const attachSignalTracker = (onSignal) => {
  const handlePointerDown = (event) => {
    if (event.button > 0) return;
    const target = event.target;
    if (!target || isInteractive(target) || target.closest?.('[data-reader-ignore]')) return;

    // Probe around the pointer: an interactive element *very* close by means a near-miss.
    for (let i = 0; i < 8; i += 1) {
      const angle = (Math.PI / 4) * i;
      const x = event.clientX + Math.cos(angle) * MISS_PROBE_RADIUS;
      const y = event.clientY + Math.sin(angle) * MISS_PROBE_RADIUS;
      const probe = document.elementFromPoint(x, y);
      if (probe && isInteractive(probe) && !probe.closest('[data-reader-ignore]')) {
        onSignal('tapMiss');
        return;
      }
    }
  };

  const handleWheel = (event) => {
    if (event.ctrlKey && event.deltaY < 0) onSignal('zoom');
  };

  const handleKey = (event) => {
    if ((event.ctrlKey || event.metaKey) && (event.key === '+' || event.key === '=')) onSignal('zoom');
  };

  let lastScale = window.visualViewport?.scale || 1;
  const handleViewport = () => {
    const scale = window.visualViewport?.scale || 1;
    if (scale > 1.25 && scale > lastScale + 0.1) onSignal('zoom');
    lastScale = scale;
  };

  document.addEventListener('pointerdown', handlePointerDown, true);
  window.addEventListener('wheel', handleWheel, { passive: true });
  window.addEventListener('keydown', handleKey);
  window.visualViewport?.addEventListener('resize', handleViewport);

  // One-off OS preference signals.
  const timer = window.setTimeout(() => {
    if (window.matchMedia?.('(prefers-contrast: more)').matches) onSignal('systemContrast');
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) onSignal('systemMotion');
  }, 4000);

  return () => {
    window.clearTimeout(timer);
    document.removeEventListener('pointerdown', handlePointerDown, true);
    window.removeEventListener('wheel', handleWheel);
    window.removeEventListener('keydown', handleKey);
    window.visualViewport?.removeEventListener('resize', handleViewport);
  };
};
