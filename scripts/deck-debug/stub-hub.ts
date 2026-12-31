export const loadHubLayout = (): unknown => {
  try { return JSON.parse(localStorage.getItem('aterre_hub_layout') || 'null'); } catch { return null; }
};
export const saveHubLayout = (layout: unknown) => {
  localStorage.setItem('aterre_hub_layout', JSON.stringify(layout));
};
