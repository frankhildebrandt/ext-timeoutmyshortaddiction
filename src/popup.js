const popupApi = typeof browser !== 'undefined' ? browser : chrome;
const usageNode = document.getElementById('usageMinutes');
const limitNode = document.getElementById('dailyLimit');
const popupDnd = document.getElementById('popupDnd');
const openOptionsButton = document.getElementById('openOptions');

async function renderPopup() {
  const response = await popupApi.runtime.sendMessage({ type: 'get-state' });
  usageNode.textContent = `${response.usageMinutes} min`;
  limitNode.textContent = `${response.settings.dailyLimitMinutes} min`;
  popupDnd.checked = Boolean(response.settings.hideShortsImmediately);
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
