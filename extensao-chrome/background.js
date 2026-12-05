// Service Worker (Manifest V3) — Pega-Oferta Painel Lateral Pro

const SYNC_ALARM_NAME = 'pegaoferta_cookie_sync_heartbeat';
const COOKIE_DEBOUNCE_ALARM = 'pegaoferta_cookie_change_sync';

async function configureSidePanelBehavior() {
  try {
    if (chrome.sidePanel && typeof chrome.sidePanel.setPanelBehavior === 'function') {
      await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
    }
  } catch (error) {
    console.error('[SW] Erro ao configurar sidePanel behavior:', error);
  }
}

async function setupHeartbeatAlarm() {
  try {
    if (chrome.alarms && typeof chrome.alarms.create === 'function') {
      await chrome.alarms.create(SYNC_ALARM_NAME, {
        periodInMinutes: 15,
        delayInMinutes: 1
      });
    }
  } catch (error) {
    console.error('[SW] Erro ao criar alarme de heartbeat:', error);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void configureSidePanelBehavior();
  void setupHeartbeatAlarm();
});

chrome.runtime.onStartup.addListener(() => {
  void configureSidePanelBehavior();
  void setupHeartbeatAlarm();
});

// Fallback caso setPanelBehavior não esteja ativo
if (chrome.action && chrome.action.onClicked) {
  chrome.action.onClicked.addListener(async (tab) => {
    try {
      if (chrome.sidePanel && typeof chrome.sidePanel.open === 'function' && tab?.windowId) {
        await chrome.sidePanel.open({ windowId: tab.windowId });
      }
    } catch (error) {
      console.error('[SW] Erro ao abrir sidePanel:', error);
    }
  });
}

// Listener de mensagens do sidepanel / options / content scripts
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request?.action === 'expandUrl') {
    (async () => {
      try {
        const expandedUrl = await expandUrl(request.url);
        sendResponse({ expandedUrl });
      } catch (error) {
        sendResponse({ error: error.message, expandedUrl: request.url });
      }
    })();
    return true;
  }

  if (request?.action === 'triggerCookieSync') {
    (async () => {
      try {
        const result = await performHeartbeatAndSync();
        sendResponse({ ok: true, result });
      } catch (error) {
        sendResponse({ ok: false, error: error.message });
      }
    })();
    return true;
  }

  return false;
});

// ==========================================
// EXPANSÃO DE LINKS CURTOS
// ==========================================

async function expandUrl(shortUrl) {
  if (!shortUrl) return shortUrl;

  if (shortUrl.includes('aliexpress.com') || shortUrl.includes('aliexpi.com')) {
    try {
      return await resolveAliExpressRedirect(shortUrl);
    } catch (e) {
      console.error('[expandUrl] AliExpress resolve falhou:', e);
    }
  }

  try {
    const response = await fetch(shortUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7'
      }
    });
    const expanded = response.url || shortUrl;

    // Resolve links sociais do Mercado Livre (/social/...)
    if (expanded.includes('/social/')) {
      const html = await response.text();
      const productIdMatch =
        html.match(/"product_id"\s*:\s*["'](MLB\d+)["']/i) ||
        html.match(/"item_id"\s*:\s*["'](MLB\d+)["']/i);
      if (productIdMatch && productIdMatch[1]) {
        return `https://www.mercadolivre.com.br/p/${productIdMatch[1]}`;
      }
      const urlMatch = html.match(/(?:www\.mercadolivre\.com\.br|produto\.mercadolivre\.com\.br)[^"'\s>]+(MLB[-_]?\d+)/i);
      if (urlMatch) {
        const cleanId = urlMatch[1].replace(/[-_]/g, '');
        return `https://www.mercadolivre.com.br/p/${cleanId}`;
      }
    }

    return expanded;
  } catch (error) {
    console.error(`[expandUrl] Falha ao expandir ${shortUrl}:`, error);
    return shortUrl;
  }
}

async function resolveAliExpressRedirect(url) {
  let currentUrl = url;
  const maxHops = 10;

  const isDirectProduct = (u) =>
    u.includes('aliexpress.com/item/') ||
    u.includes('aliexpress.com/i/') ||
    u.includes('aliexp.html') ||
    /\/item\/\d+\.html/i.test(u) ||
    /\/i\/\d+\.html/i.test(u);

  for (let hop = 0; hop < maxHops; hop++) {
    if (isDirectProduct(currentUrl)) {
      try {
        const urlObj = new URL(currentUrl);
        const match =
          urlObj.pathname.match(/\/item\/(\d+)\.html/i) ||
          urlObj.pathname.match(/\/i\/(\d+)\.html/i) ||
          urlObj.pathname.match(/_(\d+)\.html/i);
        if (match) {
          return `https://pt.aliexpress.com/item/${match[1]}.html`;
        }
      } catch {
        /* segue */
      }
      return currentUrl;
    }

    try {
      const urlObj = new URL(currentUrl);
      for (const [, val] of urlObj.searchParams.entries()) {
        if (val && (val.includes('aliexpress.com/item/') || val.includes('aliexpress.com/i/'))) {
          const match = val.match(/\/item\/(\d+)\.html/i) || val.match(/\/i\/(\d+)\.html/i);
          if (match) return `https://pt.aliexpress.com/item/${match[1]}.html`;
          return val;
        }
      }
    } catch {
      /* segue */
    }

    try {
      const response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7'
        }
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (location) {
          const nextUrl = new URL(location, currentUrl).toString();
          if (nextUrl === currentUrl) break;
          currentUrl = nextUrl;
          continue;
        }
      }

      if (response.status === 200) {
        const html = await response.text();
        const urlMatch =
          html.match(/window\.location\s*=\s*["']([^"']+)["']/i) ||
          html.match(/location\.href\s*=\s*["']([^"']+)["']/i) ||
          html.match(/meta\s+http-equiv=["']refresh["']\s+content=["']\d+;\s*url=([^"']+)["']/i);
        if (urlMatch && urlMatch[1]) {
          const nextUrl = new URL(urlMatch[1], currentUrl).toString();
          if (nextUrl !== currentUrl) {
            currentUrl = nextUrl;
            continue;
          }
        }
      }

      break;
    } catch (err) {
      console.error(`[AliExpress Redirect] Erro no hop ${hop}:`, err.message);
      break;
    }
  }

  return currentUrl;
}

// ==========================================
// KEEP-ALIVE & AUTO-SYNC DE COOKIES (MV3)
// ==========================================

if (chrome.alarms && chrome.alarms.onAlarm) {
  chrome.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name === SYNC_ALARM_NAME || alarm.name === COOKIE_DEBOUNCE_ALARM) {
      try {
        await performHeartbeatAndSync();
      } catch (err) {
        console.warn('[Auto-Sync] Falha na sincronização:', err.message);
      }
    }
  });
}

// Observa mudanças de cookies na Amazon e Mercado Livre e agenda sync em 0.5 min via chrome.alarms
if (chrome.cookies && chrome.cookies.onChanged) {
  chrome.cookies.onChanged.addListener((changeInfo) => {
    const domain = changeInfo.cookie?.domain || '';
    if (domain.includes('mercadolivre.com.br') || domain.includes('amazon.com.br')) {
      void chrome.alarms.create(COOKIE_DEBOUNCE_ALARM, { delayInMinutes: 0.5 });
    }
  });
}

async function getStoredSyncConfig() {
  const result = await chrome.storage.local.get([
    'centralModeEnabled',
    'centralServerUrl',
    'centralServerToken',
    'profiles',
    'activeProfileId'
  ]);

  let centralServerUrl = result.centralServerUrl || '';
  let centralServerToken = result.centralServerToken || '';
  let centralModeEnabled = result.centralModeEnabled || false;
  let marcaId = '';

  if (Array.isArray(result.profiles) && result.profiles.length > 0) {
    const activeProfile =
      result.profiles.find((p) => p.id === result.activeProfileId) || result.profiles[0];
    if (activeProfile) {
      if (activeProfile.centralServerUrl !== undefined) centralServerUrl = activeProfile.centralServerUrl;
      if (activeProfile.centralServerToken !== undefined) centralServerToken = activeProfile.centralServerToken;
      if (activeProfile.centralModeEnabled !== undefined) centralModeEnabled = activeProfile.centralModeEnabled;
      if (activeProfile.marcaId) marcaId = activeProfile.marcaId;
    }
  }

  return {
    centralModeEnabled,
    centralServerUrl: centralServerUrl ? centralServerUrl.replace(/\/+$/, '') : '',
    centralServerToken,
    marcaId
  };
}

async function getPlatformCookieString(domainFilter, targetUrl) {
  const [domainCookies, urlCookies] = await Promise.all([
    chrome.cookies.getAll({ domain: domainFilter }),
    chrome.cookies.getAll({ url: targetUrl })
  ]);

  const cookieMap = new Map();
  for (const c of [...(domainCookies || []), ...(urlCookies || [])]) {
    if (c && c.name && c.value !== undefined) {
      cookieMap.set(c.name, c.value);
    }
  }

  if (cookieMap.size === 0) return '';
  return Array.from(cookieMap.entries())
    .map(([name, val]) => `${name}=${val}`)
    .join('; ');
}

async function performHeartbeatAndSync() {
  const config = await getStoredSyncConfig();
  if (!config.centralModeEnabled || !config.centralServerUrl || !config.centralServerToken) {
    return { skipped: true };
  }

  const serverUrl = config.centralServerUrl;
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${config.centralServerToken}`
  };

  let mercado_livre_csrf = '';
  try {
    const mlHeartbeatRes = await fetch('https://www.mercadolivre.com.br/afiliados/linkbuilder', {
      method: 'GET',
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7'
      }
    });
    if (mlHeartbeatRes.ok) {
      const html = await mlHeartbeatRes.text();
      const metaMatch =
        html.match(/<meta[^>]*name=["']csrf-token["'][^>]*content=["']([^"']+)["']/i) ||
        html.match(/<meta[^>]*content=["']([^"']+)["'][^>]*name=["']csrf-token["']/i);
      if (metaMatch?.[1]) {
        mercado_livre_csrf = metaMatch[1];
      } else {
        const jsMatch = html.match(/"csrfToken"\s*:\s*["']([^"']+)["']/);
        if (jsMatch?.[1]) mercado_livre_csrf = jsMatch[1];
      }
    }
  } catch {
    /* keep-alive opcional */
  }

  try {
    await fetch('https://www.amazon.com.br/', {
      method: 'GET',
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7'
      }
    });
  } catch {
    /* keep-alive opcional */
  }

  const [mlCookie, amzCookie] = await Promise.all([
    getPlatformCookieString('mercadolivre.com.br', 'https://www.mercadolivre.com.br'),
    getPlatformCookieString('amazon.com.br', 'https://www.amazon.com.br')
  ]);

  const hasValidMl = Boolean(
    mlCookie && (mlCookie.includes('ssid') || mlCookie.includes('_d2id') || mlCookie.includes('org_user_id'))
  );
  const hasValidAmz = Boolean(
    amzCookie && (amzCookie.includes('session-id') || amzCookie.includes('at-acbbr') || amzCookie.includes('ubid-acbbr'))
  );

  if (!hasValidMl && !hasValidAmz) {
    return { skipped: true, reason: 'no_valid_session_cookies' };
  }

  const res = await fetch(`${serverUrl}/api/v1/cookies`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...(config.marcaId ? { marca_id: config.marcaId } : {}),
      ...(hasValidAmz ? { amazon_cookie: amzCookie } : {}),
      ...(hasValidMl ? { mercado_livre_cookie: mlCookie } : {}),
      ...(mercado_livre_csrf ? { mercado_livre_csrf } : {}),
      user_agent: navigator.userAgent
    })
  });

  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, ...data };
}

void setupHeartbeatAlarm();
