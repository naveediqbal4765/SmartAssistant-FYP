// Module: Adaptive Assistance | Role-aware voice command registry & parser

const nav = (id, label, route, keywords, examples, roles) => ({ id, label, type: 'navigate', route, keywords, examples, roles });
const act = (id, label, action, patterns, examples, roles) => ({ id, label, type: 'action', action, patterns, examples, roles });

const ALL = ['senior', 'volunteer', 'caregiver'];

// Navigation: every keyword group must match (each group = list of synonyms).
const NAVIGATION_COMMANDS = [
  nav('dashboard', 'Dashboard', '/dashboard', [['dashboard', 'home', 'main screen', 'start screen']], ['go home', 'open dashboard'], ALL),
  nav('profile', 'My profile', '/profile', [['profile', 'my account', 'my details']], ['open my profile'], ALL),
  nav('chat', 'Messages', '/chat', [['message', 'messages', 'chat', 'chats', 'inbox']], ['open messages'], ALL),
  nav('calls', 'Calls', '/calls', [['calls', 'call history', 'phone']], ['open calls'], ALL),
  nav('groups', 'Groups', '/groups', [['group', 'groups']], ['open groups'], ALL),
  nav('community', 'Community', '/community', [['community', 'forum', 'forums', 'events', 'announcements']], ['open community'], ALL),
  nav('connect', 'Care Connect', '/communication', [['care connect', 'communication', 'connect']], ['open care connect'], ALL),
  nav('reminders', 'Call reminders', '/reminders', [['reminder', 'reminders']], ['open reminders'], ALL),
  nav('emergencyGuide', 'Emergency guide', '/emergency/guide', [['emergency guide', 'tactical checklist', 'first aid', 'incident report']], ['open emergency guide'], ALL),
  nav('adaptive', 'Adaptive assistance', '/adaptive', [['adaptive', 'assistance', 'accessibility hub', 'assistive']], ['open adaptive assistance'], ALL),
  nav('a11y', 'Accessibility settings', '/adaptive/accessibility', [['accessibility', 'display settings', 'text size settings', 'screen settings']], ['open accessibility settings'], ALL),
  nav('voicePage', 'Voice commands', '/adaptive/voice', [['voice commands', 'voice settings', 'voice control']], ['open voice commands'], ALL),
  nav('readerPage', 'Screen reader settings', '/adaptive/reader', [['reader settings', 'screen reader', 'reading settings']], ['open screen reader settings'], ALL),
  nav('gesturePage', 'Gesture control', '/adaptive/gestures', [['gesture', 'gestures', 'motion control', 'tilt']], ['open gesture control'], ALL),
  nav('vision', 'Object identifier', '/adaptive/vision', [['object identifier', 'camera', 'identify', 'what is in front', 'what\'s in front', 'what do you see', 'what am i holding', 'object']], ['what is in front of me'], ALL),

  // Senior
  nav('tasks', 'Task requests', '/task-requests', [['task', 'tasks', 'request help', 'ask for help', 'volunteer help']], ['open my task requests'], ['senior']),
  nav('meds', 'Medications', '/health/medications', [['medication', 'medications', 'medicine', 'medicines', 'pills', 'tablets']], ['open my medicines'], ['senior', 'caregiver']),
  nav('appts', 'Appointments', '/health/appointments', [['appointment', 'appointments', 'doctor', 'checkup']], ['open appointments'], ['senior', 'caregiver']),
  nav('vault', 'Health vault', '__vault__', [['vault', 'documents', 'reports', 'records']], ['open my health vault'], ['senior', 'caregiver']),
  nav('interactions', 'Drug interaction checker', '/health/interactions', [['interaction', 'interactions', 'drug check']], ['open drug interaction checker'], ['senior']),
  nav('wellness', 'Wellness & rehab', '/wellness', [['wellness', 'exercise', 'exercises', 'rehab', 'workout']], ['open exercises'], ['senior', 'caregiver']),
  nav('nutrition', 'Nutrition', '/wellness/nutrition', [['nutrition', 'food', 'meal', 'meals', 'diet']], ['open nutrition'], ['senior']),
  nav('travel', 'Travel assistance', '/travel', [['travel', 'journey', 'trip', 'directions']], ['open travel assistance'], ['senior']),
  nav('vitals', 'Health telemetry', '/health/telemetry', [['vitals', 'telemetry', 'heart rate', 'blood pressure', 'health status']], ['show my vitals'], ['senior', 'caregiver']),

  // Volunteer
  nav('available', 'Available tasks', '/task-requests?view=available', [['available', 'new tasks', 'open tasks', 'nearby tasks']], ['show available tasks'], ['volunteer']),
  nav('mytasks', 'My tasks', '/task-requests?view=my', [['my tasks', 'my task', 'assigned', 'accepted tasks']], ['open my tasks'], ['volunteer']),
  nav('completed', 'Completed tasks', '/task-requests?view=completed', [['completed', 'finished', 'done tasks']], ['show completed tasks'], ['volunteer']),
  nav('rewards', 'My rewards', '/task-requests?view=rewards', [['reward', 'rewards', 'points', 'badges']], ['show my rewards'], ['volunteer']),
  nav('briefings', 'Senior assist briefings', '/adaptive/briefings', [['briefing', 'briefings', 'senior needs', 'how to help']], ['open assist briefings'], ['volunteer']),
  nav('helpSeniors', 'Help seniors', '/volunteer/help-seniors', [['help seniors', 'seniors needing help', 'nearby seniors']], ['open help seniors'], ['volunteer']),
  nav('impactStats', 'Impact stats', '/volunteer/impact', [['impact', 'stats', 'statistics', 'my impact']], ['show my impact stats'], ['volunteer']),

  // Caregiver
  nav('journey', 'Journey tracker', '/caregiver/journey', [['journey', 'travel', 'tracker', 'where is']], ['track the journey'], ['caregiver']),
  nav('caregiverTasks', 'Senior task requests', '/task-requests', [['task', 'tasks', 'requests']], ['open task requests'], ['caregiver']),
  nav('manageSenior', 'Manage senior assistance', '/adaptive/caregiver', [['manage', 'senior settings', 'senior accessibility', 'adaptive settings for']], ['manage senior accessibility'], ['caregiver'])
];

// Actions are matched by regular expressions against the normalized transcript.
const ACTION_COMMANDS = [
  act('click', 'Press a button by name', 'clickByText', [/^(?:click|press|tap|select|choose|open button)\s+(?:on\s+|the\s+)?(.+)$/], ['press save', 'click accept'], ALL),
  act('back', 'Go back', 'back', [/^(?:go\s+)?back$/, /\bgo back\b/, /\bprevious page\b/], ['go back'], ALL),
  act('forward', 'Go forward', 'forward', [/\bgo forward\b/, /^forward$/, /\bnext page\b/], ['go forward'], ALL),
  act('scrollDown', 'Scroll down', 'scrollDown', [/\bscroll down\b/, /^down$/, /\bmove down\b/, /\bshow more\b/], ['scroll down'], ALL),
  act('scrollUp', 'Scroll up', 'scrollUp', [/\bscroll up\b/, /^up$/, /\bmove up\b/], ['scroll up'], ALL),
  act('top', 'Go to top', 'scrollTop', [/\b(?:go to|scroll to) (?:the )?top\b/], ['go to top'], ALL),
  act('readPage', 'Read the page aloud', 'readPage', [/\bread (?:this |the |my )?(?:page|screen|everything|it)(?: aloud| out loud)?\b/, /^read$/, /\bread aloud\b/], ['read this page'], ALL),
  act('stop', 'Stop reading / cancel', 'stopReading', [/^(?:stop|quiet|silence|be quiet|shut up|cancel|enough)\b/, /\bstop reading\b/], ['stop'], ALL),
  act('pause', 'Pause reading', 'pauseReading', [/^pause\b/], ['pause'], ALL),
  act('resume', 'Continue reading', 'resumeReading', [/^(?:resume|continue)\b/], ['continue'], ALL),
  act('bigger', 'Make text bigger', 'textBigger', [/\b(?:bigger|larger|increase)\b.*\b(?:text|font|letters|writing)?/, /\bzoom in\b/], ['make text bigger'], ALL),
  act('smaller', 'Make text smaller', 'textSmaller', [/\b(?:smaller|decrease|reduce)\b.*\b(?:text|font|letters|writing)?/, /\bzoom out\b/], ['make text smaller'], ALL),
  act('contrastOn', 'High contrast on', 'contrastOn', [/\b(?:high )?contrast on\b/, /\bturn on (?:high )?contrast\b/, /\bdark(?:er)? text\b/], ['turn on high contrast'], ALL),
  act('contrastOff', 'High contrast off', 'contrastOff', [/\b(?:high )?contrast off\b/, /\bturn off (?:high )?contrast\b/], ['turn off high contrast'], ALL),
  act('time', 'Tell the time', 'tellTime', [/\bwhat(?:'s| is) the time\b/, /\bwhat time\b/, /\btell (?:me )?the time\b/], ['what time is it'], ALL),
  act('date', 'Tell the date', 'tellDate', [/\bwhat(?:'s| is) (?:the |today'?s )?date\b/, /\bwhat day is (?:it|today)\b/], ['what day is it'], ALL),
  act('help', 'List what I can say', 'showHelp', [/\bwhat can i say\b/, /^(?:help|commands)$/, /\bshow commands\b/, /\bvoice help\b/], ['what can I say'], ALL),
  act('sos', 'Emergency SOS (with countdown)', 'sos', [/\b(?:help me|emergency|sos|i fell|i have fallen|call for help|i need help|call my caregiver)\b/], ['help me', 'emergency'], ['senior'])
];

export const normalizeTranscript = (text) => String(text || '')
  .toLowerCase()
  .replace(/[.,!?;:"]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

export const getCommandsForRole = (role) => {
  const normalized = role === 'elder' ? 'senior' : role;
  return {
    actions: ACTION_COMMANDS.filter((command) => command.roles.includes(normalized)),
    navigation: NAVIGATION_COMMANDS.filter((command) => command.roles.includes(normalized))
  };
};

const stripNavigationVerbs = (text) => text
  .replace(/^(?:please\s+)?(?:can you\s+)?(?:open|go to|show(?: me)?|take me to|navigate to|launch|start|view|see)\s+/, '')
  .replace(/\s+please$/, '')
  .replace(/^(?:the|my)\s+/, '');

/**
 * Returns { command, args, score } or null.
 * Action patterns win over navigation unless the phrase starts with a navigation verb.
 */
export const matchVoiceCommand = (transcript, role) => {
  const text = normalizeTranscript(transcript);
  if (!text) return null;
  const { actions, navigation } = getCommandsForRole(role);
  const hasNavVerb = /^(?:please\s+)?(?:open|go to|show|take me to|navigate to|launch|view)\b/.test(text);

  // "click X" is always an action, even though "open button" could look like nav.
  const clickCommand = actions.find((command) => command.action === 'clickByText');
  const clickMatch = clickCommand?.patterns[0].exec(text);
  if (clickMatch) return { command: clickCommand, args: clickMatch[1].trim(), score: 1 };

  if (!hasNavVerb) {
    for (const command of actions) {
      if (command.action === 'clickByText') continue;
      if (command.patterns.some((pattern) => pattern.test(text))) {
        return { command, args: null, score: 1 };
      }
    }
  }

  const target = stripNavigationVerbs(text);
  let best = null;
  navigation.forEach((command) => {
    const matched = command.keywords.every((group) => group.some((word) => target.includes(word)));
    if (!matched) return;
    // Longer matched synonym = more specific (e.g. "my tasks" beats "tasks").
    const specificity = command.keywords.reduce((sum, group) => (
      sum + Math.max(...group.filter((word) => target.includes(word)).map((word) => word.length))
    ), 0);
    if (!best || specificity > best.score) best = { command, args: null, score: specificity };
  });

  if (best) return best;

  if (hasNavVerb) {
    for (const command of actions) {
      if (command.action === 'clickByText') continue;
      if (command.patterns.some((pattern) => pattern.test(text))) {
        return { command, args: null, score: 1 };
      }
    }
  }

  return null;
};

/** Finds the best visible clickable element whose label contains the spoken text. */
export const findClickableByText = (spoken) => {
  const query = normalizeTranscript(spoken).replace(/^(?:the|a|an)\s+/, '').replace(/\s+button$/, '');
  if (!query) return null;

  const candidates = Array.from(document.querySelectorAll('button, a[href], [role="button"], [role="tab"], [role="switch"], summary'))
    .filter((el) => !el.closest('[data-reader-ignore]') && el.getClientRects().length && !el.disabled);

  let best = null;
  candidates.forEach((el) => {
    const label = normalizeTranscript(el.getAttribute('aria-label') || el.innerText || el.textContent || '');
    if (!label) return;
    let score = 0;
    if (label === query) score = 100;
    else if (label.startsWith(query)) score = 80;
    else if (label.includes(query)) score = 60;
    else {
      const words = query.split(' ').filter((word) => word.length > 2);
      const hits = words.filter((word) => label.includes(word)).length;
      if (words.length && hits === words.length) score = 40;
    }
    if (score && (!best || score > best.score || (score === best.score && label.length < best.label.length))) {
      best = { el, score, label };
    }
  });

  return best?.el || null;
};
