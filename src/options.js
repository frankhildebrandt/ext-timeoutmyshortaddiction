const form = document.getElementById('settings-form');
const dailyLimitInput = document.getElementById('dailyLimitMinutes');
const homepageSessionLimitInput = document.getElementById('homepageSessionLimitMinutes');
const youtubeBlockMinutesInput = document.getElementById('youtubeBlockMinutes');
const whitelistInput = document.getElementById('whitelist');
const dndInput = document.getElementById('hideShortsImmediately');
const statusNode = document.getElementById('save-status');

function whitelistToText(whitelist) {
  return (whitelist || []).join('\n');
}

function parseWhitelist(text) {
  return Array.from(
    new Set(
      String(text || '')
        .split('\n')
        .map((value) => normalizeChannelInput(value))
        .filter(Boolean)
    )
  );
}

async function render() {
  const settings = await loadSettings();
  dailyLimitInput.value = String(settings.dailyLimitMinutes);
  homepageSessionLimitInput.value = String(settings.homepageSessionLimitMinutes);
  youtubeBlockMinutesInput.value = String(settings.youtubeBlockMinutes);
  whitelistInput.value = whitelistToText(settings.whitelist);
  dndInput.checked = Boolean(settings.hideShortsImmediately);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  statusNode.textContent = 'Saving...';

  await saveSettings({
    dailyLimitMinutes: Number(dailyLimitInput.value),
    homepageSessionLimitMinutes: Number(homepageSessionLimitInput.value),
    youtubeBlockMinutes: Number(youtubeBlockMinutesInput.value),
    hideShortsImmediately: dndInput.checked,
    whitelist: parseWhitelist(whitelistInput.value)
  });

  statusNode.textContent = 'Saved.';
  window.setTimeout(() => {
    statusNode.textContent = '';
  }, 2000);
});

void render();
