const popupApi = typeof browser !== 'undefined' ? browser : chrome;
const usageNode = document.getElementById('usageMinutes');
const limitNode = document.getElementById('dailyLimit');
const homepageLimitNode = document.getElementById('homepageLimit');
const youtubeBlockDurationNode = document.getElementById('youtubeBlockDuration');
const blockStatusNode = document.getElementById('blockStatus');
const popupDnd = document.getElementById('popupDnd');
const openOptionsButton = document.getElementById('openOptions');

function formatMinutes(ms) {
  return Math.max(1, Math.ceil((ms || 0) / 60000));
}

async function renderPopup() {
  const response = await popupApi.runtime.sendMessage({ type: 'get-state' });
  usageNode.textContent = `${response.usageMinutes} min`;
  limitNode.textContent = `${response.settings.dailyLimitMinutes} min`;
  homepageLimitNode.textContent = `${response.settings.homepageSessionLimitMinutes} min`;
  youtubeBlockDurationNode.textContent = `${response.settings.youtubeBlockMinutes} min`;
  popupDnd.checked = Boolean(response.settings.hideShortsImmediately);

  if (response.doomscroll?.blocked) {
    blockStatusNode.textContent = `YouTube is blocked for about ${formatMinutes(response.doomscroll.remainingBlockMs)} more minute(s).`;
    return;
  }

  blockStatusNode.textContent = 'YouTube is currently available.';
}

popupDnd.addEventListener('change', async () => {
  const settings = await loadSettings();
  await saveSettings({
    ...settings,
    hideShortsImmediately: popupDnd.checked
  });
  await renderPopup();
});

openOptionsButton.addEventListener('click', () => {
  popupApi.runtime.openOptionsPage();
});

void renderPopup();
