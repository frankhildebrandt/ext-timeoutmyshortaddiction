const STORAGE_KEYS = {
  settings: 'settings',
  usage: 'usage'
};

const DEFAULT_SETTINGS = {
  dailyLimitMinutes: 30,
  whitelist: [],
  hideShortsImmediately: false
};

const DEFAULT_USAGE = {
  usageMs: 0,
  usageDayKey: '',
  updatedAt: 0
};

const HEARTBEAT_INTERVAL_MS = 15000;
const RESET_HOUR = 5;
const SHORTS_PAGE_PATH = '/shorts/';
