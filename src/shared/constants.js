const STORAGE_KEYS = {
  settings: 'settings',
  usage: 'usage',
  doomscroll: 'doomscroll'
};

const DEFAULT_SETTINGS = {
  dailyLimitMinutes: 30,
  homepageSessionLimitMinutes: 10,
  youtubeBlockMinutes: 30,
  whitelist: [],
  hideShortsImmediately: false
};

const DEFAULT_USAGE = {
  usageMs: 0,
  usageDayKey: '',
  updatedAt: 0
};

const DEFAULT_DOOMSCROLL_STATE = {
  activeMs: 0,
  lastTickAt: 0,
  lastInteractionAt: 0,
  blockedAt: 0,
  blockExpiresAt: 0,
  messageIndex: -1
};

const HEARTBEAT_INTERVAL_MS = 15000;
const DOOMSCROLL_HEARTBEAT_INTERVAL_MS = 2000;
const INTERACTION_GRACE_PERIOD_MS = 10000;
const RESET_HOUR = 5;
const SHORTS_PAGE_PATH = '/shorts/';
const YOUTUBE_BLOCK_ALARM = 'youtube-block-expiry';

const MESSAGE_OPENERS = [
  'Hey, get a life.',
  'Breathe. Your real story is offline.',
  'This feed will still be here later.',
  'Your brain asked for novelty, not another hour.',
  'Pause. Your future self is watching.',
  'You are allowed to leave the algorithm.',
  'Tiny step idea: stand up right now.',
  'The next good moment is not on this homepage.',
  'A locked screen can be a fresh start.',
  'You do not need one more scroll to feel better.'
];

const MESSAGE_CLOSERS = [
  'Touch some grass!',
  'Drink some water and reset.',
  'Go text someone you like.',
  'Stretch your back and your neck.',
  'Take five deep breaths.',
  'Walk to a window and look outside.',
  'Write down one thing you actually want today.',
  'Do one push-up, then decide again.',
  'Put the phone down for a minute.',
  'Start something real for ten minutes.'
];

const INSPIRATIONAL_MESSAGES = MESSAGE_OPENERS.flatMap((opener) =>
  MESSAGE_CLOSERS.map((closer) => `${opener} ${closer}`)
);
