const SCREENS = ['projects', 'settings', 'script', 'characters', 'style', 'comic'];

export function parseHash(hash) {
  try {
    const parts = String(hash ?? '').replace(/^#\/?/, '').split('/').filter(Boolean);
    if (parts[0] === 'settings') return { screen: 'settings' };
    if (parts[0] === 'p' && parts[1] && SCREENS.includes(parts[2]) && parts[2] !== 'projects' && parts[2] !== 'settings') {
      return { screen: parts[2], projectId: decodeURIComponent(parts[1]) };
    }
  } catch { /* malformed escape: fall through */ }
  return { screen: 'projects' };
}
