// Side Panel Core Logic — Pega-Oferta Painel Lateral Pro

let config = {
  geminiApiKey: '',
  profiles: [],
  activeProfileId: 'default',
  categories: [],
  historyLog: [],
  centralModeEnabled: true,
  centralServerUrl: 'http://localhost:3000',
  centralServerToken: '',
  marcaId: ''
};

let activeProfile = null;
let currentScrapedData = null;
let selectedImage = null;
let finalAffiliateUrl = '';
let telegramChannels = [];
let whatsappChannels = [];
let syncedIdentity = null;
let canvasImagesCache = {};

// DOM Elements
const tabBtns = document.querySelectorAll('.tab-btn');
const tabPanels = document.querySelectorAll('.tab-panel');
const profileSelect = document.getElementById('profileSelect');
const categorySelect = document.getElementById('categorySelect');

const inputUrl = document.getElementById('prodUrl');
const inputTitle = document.getElementById('prodTitle');
const inputPriceOriginal = document.getElementById('priceOriginal');
const inputPricePromo = document.getElementById('pricePromo');
const inputCouponCode = document.getElementById('couponCode');
const inputInstallments = document.getElementById('installments');
const inputShipping = document.getElementById('shipping');
const inputExtraInfo = document.getElementById('extraInfo');
const checkboxLowestPrice = document.getElementById('lowestPriceHistory');
const btnExclusiveCoupon = document.getElementById('btnExclusiveCoupon');
const discountBadge = document.getElementById('discountPercent');
const customImageUrl = document.getElementById('customImageUrl');
const imageGallery = document.getElementById('imageGallery');
const promoTextPreview = document.getElementById('promoTextPreview');

const couponDetectedBanner = document.getElementById('couponDetectedBanner');
const couponDetectedTitle = document.getElementById('couponDetectedTitle');
const couponDetectedSubtitle = document.getElementById('couponDetectedSubtitle');
const btnToggleCouponPrice = document.getElementById('btnToggleCouponPrice');

const selectBannerTheme = document.getElementById('bannerTheme');
const checkboxShowBadge = document.getElementById('showBadge');
const selectBannerLogoSource = document.getElementById('bannerLogoSource');
const selectBannerPlatformSelect = document.getElementById('bannerPlatformSelect');
const divBadgeConfigSection = document.getElementById('badgeConfigSection');
const divPlatformSelectGroup = document.getElementById('platformSelectGroup');
const bannerCanvas = document.getElementById('bannerCanvas');
const bannerImgPreview = document.getElementById('bannerImgPreview');

// Initialization
document.addEventListener('DOMContentLoaded', async () => {
  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-tab');
      tabBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');

      tabPanels.forEach((p) => {
        p.classList.toggle('active', p.id === `tab-${target}`);
      });

      if (target === 'banner') {
        void renderBanner();
      } else if (target === 'history') {
        renderHistory();
      }
    });
  });

  await loadConfig();
  await scrapeActiveTab(false);
  setupEventListeners();

  chrome.tabs.onActivated.addListener(() => {
    void scrapeActiveTab(false);
  });

  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.status === 'complete') {
      void scrapeActiveTab(false);
    }
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && (changes.profiles || changes.geminiApiKey || changes.categories || changes.activeProfileId)) {
      void loadConfig();
    }
  });
});

async function loadConfig() {
  const result = await chrome.storage.local.get([
    'geminiApiKey',
    'profiles',
    'activeProfileId',
    'categories',
    'historyLog',
    'servidor',
    'token'
  ]);

  config.geminiApiKey = result.geminiApiKey || '';
  config.profiles = Array.isArray(result.profiles) ? result.profiles : [];
  config.activeProfileId = result.activeProfileId || 'default';
  config.categories = Array.isArray(result.categories)
    ? result.categories
    : ['Tecnologia', 'Casa & Cozinha', 'Beleza', 'Moda'];
  config.historyLog = Array.isArray(result.historyLog) ? result.historyLog : [];

  if (config.profiles.length === 0) {
    config.profiles = [
      {
        id: 'default',
        name: 'Perfil Padrão',
        marcaId: '',
        amazonTag: '',
        amazonCookie: '',
        mlTag: '',
        mlCookie: '',
        mlCsrf: '',
        telegramToken: '',
        telegramChatId: '',
        whatsappChatId: '',
        centralModeEnabled: true,
        centralServerUrl: result.servidor || 'http://localhost:3000',
        centralServerToken: result.token || '',
        template:
          '🔥 *{title}*\n\n❌ De: ~R$ {price_original}~\n✅ Por apenas: *R$ {price_promo}*\n{coupon_info}\n\n🛒 Compre aqui: {link}',
        defaultTheme: 'neon-orange',
        defaultLogoSource: 'brand',
        defaultPlatformSelect: 'auto'
      }
    ];
    await chrome.storage.local.set({ profiles: config.profiles, activeProfileId: 'default' });
  }

  activeProfile = config.profiles.find((p) => p.id === config.activeProfileId) || config.profiles[0];

  if (activeProfile) {
    config.centralModeEnabled = Boolean(activeProfile.centralModeEnabled);
    config.centralServerUrl = (activeProfile.centralServerUrl || '').replace(/\/+$/, '');
    config.centralServerToken = activeProfile.centralServerToken || '';
    config.marcaId = activeProfile.marcaId || '';
  }

  populateProfileSelect();
  populateCategorySelect();
  applyProfileDefaults();
  await loadServerChannelsAndIdentity();
}

async function loadServerChannelsAndIdentity() {
  const tgSelect = document.getElementById('selectTelegramChannel');
  const waSelect = document.getElementById('selectWhatsAppChannel');
  if (!tgSelect || !waSelect) return;

  tgSelect.innerHTML = '<option value="">Canal Padrão</option>';
  waSelect.innerHTML = '<option value="">Grupo/Canal Padrão</option>';
  tgSelect.classList.add('hidden');
  waSelect.classList.add('hidden');
  telegramChannels = [];
  whatsappChannels = [];
  syncedIdentity = null;

  if (!config.centralModeEnabled || !config.centralServerUrl || !config.centralServerToken) {
    return;
  }

  try {
    const res = await fetch(`${config.centralServerUrl}/api/v1/extensao/config`, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.centralServerToken}`
      }
    });
    if (!res.ok) return;

    const data = await res.json();
    if (data.identidade) {
      syncedIdentity = data.identidade;
    }

    if (Array.isArray(data.telegram_canais) && data.telegram_canais.length > 0) {
      telegramChannels = data.telegram_canais;
      telegramChannels.forEach((chan) => {
        const opt = document.createElement('option');
        opt.value = chan.chat_id;
        opt.textContent = chan.nome || chan.chat_id;
        tgSelect.appendChild(opt);
      });
      tgSelect.classList.remove('hidden');
    }

    if (Array.isArray(data.whatsapp_canais) && data.whatsapp_canais.length > 0) {
      whatsappChannels = data.whatsapp_canais;
      whatsappChannels.forEach((chan) => {
        const opt = document.createElement('option');
        opt.value = chan.chat_id;
        opt.textContent = chan.nome || chan.chat_id;
        waSelect.appendChild(opt);
      });
      waSelect.classList.remove('hidden');
    }
  } catch (e) {
    console.warn('[SidePanel] Servidor Pega-Oferta indisponível ao carregar canais:', e.message);
  }
}

function populateProfileSelect() {
  profileSelect.innerHTML = '';
  config.profiles.forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name;
    if (p.id === config.activeProfileId) opt.selected = true;
    profileSelect.appendChild(opt);
  });
}

function populateCategorySelect() {
  categorySelect.innerHTML = '<option value="">Nenhuma Categoria</option>';
  config.categories.forEach((c) => {
    const opt = document.createElement('option');
    opt.value = c.toLowerCase();
    opt.textContent = c;
    categorySelect.appendChild(opt);
  });
}

function applyProfileDefaults() {
  if (!activeProfile) return;
  selectBannerTheme.value = activeProfile.defaultTheme || 'neon-orange';
  selectBannerLogoSource.value = activeProfile.defaultLogoSource || 'brand';
  selectBannerPlatformSelect.value = activeProfile.defaultPlatformSelect || 'auto';
  divPlatformSelectGroup.classList.toggle('hidden', selectBannerLogoSource.value !== 'platform');
  recalculatePromoText();
}

function updateSyncBanner(url) {
  const syncBanner = document.getElementById('credentialsSyncBanner');
  if (!syncBanner) return;

  const lowercaseUrl = (url || '').toLowerCase();
  const isML = lowercaseUrl.includes('mercadolivre.com.br');
  const isAmazon = lowercaseUrl.includes('amazon.com.br');

  if (isML) {
    document.getElementById('syncPlatformIcon').textContent = '🤝';
    document.getElementById('syncPlatformText').textContent = 'Sincronizar cookies/CSRF do Mercado Livre';
    syncBanner.classList.remove('hidden');
  } else if (isAmazon) {
    document.getElementById('syncPlatformIcon').textContent = '📦';
    document.getElementById('syncPlatformText').textContent = 'Sincronizar cookies da Amazon';
    syncBanner.classList.remove('hidden');
  } else {
    syncBanner.classList.add('hidden');
  }
}

function updateCouponBanner(data) {
  if (!couponDetectedBanner) return;
  if (data && data.couponApplied && data.price) {
    const priceFmt = formatBRL(parseFloat(data.price));
    const beforeFmt = data.priceBeforeCoupon ? formatBRL(parseFloat(data.priceBeforeCoupon)) : '';
    couponDetectedTitle.textContent = `Valor com cupom: R$ ${priceFmt}`;
    couponDetectedSubtitle.textContent =
      (data.couponDiscountLabel || 'Cupom detectado na página') +
      (beforeFmt ? ` (sem cupom: R$ ${beforeFmt})` : '');
    btnToggleCouponPrice.setAttribute('data-applied', 'true');
    btnToggleCouponPrice.textContent = 'Usar sem cupom';
    btnToggleCouponPrice.classList.toggle('hidden', !data.priceBeforeCoupon);
    couponDetectedBanner.classList.remove('hidden');
  } else {
    couponDetectedBanner.classList.add('hidden');
  }
}

async function scrapeActiveTab(isManual = false) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    updateSyncBanner(tab ? tab.url : null);

    const store = await chrome.storage.local.get('autoUpdateEnabled');
    const autoUpdateEnabled = store.autoUpdateEnabled !== false;
    if (!isManual && !autoUpdateEnabled) return;

    if (!tab || !tab.id || !tab.url) return;

    const lowercaseUrl = tab.url.toLowerCase();
    const isSupported =
      lowercaseUrl.includes('amazon.com') ||
      lowercaseUrl.includes('mercadolivre.com') ||
      lowercaseUrl.includes('shopee.com') ||
      lowercaseUrl.includes('aliexpress.com') ||
      lowercaseUrl.includes('shein.com') ||
      lowercaseUrl.includes('magazineluiza.com') ||
      lowercaseUrl.includes('magazinevoce.com') ||
      lowercaseUrl.includes('magalu.me') ||
      lowercaseUrl.includes('mgl.li');

    if (!isSupported) {
      document.getElementById('statusText').textContent =
        'Aba ativa não é um e-commerce parceiro. Cole o link manualmente.';
      return;
    }

    document.getElementById('statusText').textContent = 'Detectando dados do produto...';

    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js']
      });
    } catch {
      /* content script pode já estar injetado */
    }

    try {
      const response = await chrome.tabs.sendMessage(tab.id, { action: 'scrapePage' });
      if (response && response.success) {
        currentScrapedData = response;
        fillFormWithScrapedData(response);
        const couponSuffix = response.couponApplied ? ' (com cupom!)' : '';
        document.getElementById('statusText').textContent =
          `Conectado a ${response.platform.toUpperCase()} — Dados capturados${couponSuffix}`;
      } else {
        document.getElementById('statusText').textContent = 'Falha ao raspar a página. Tente recarregar.';
      }
    } catch {
      document.getElementById('statusText').textContent = 'Erro ao conectar. Recarregue a página do produto.';
    }
  } catch (err) {
    console.error('[SidePanel] scrapeActiveTab falhou:', err);
  }
}

function fillFormWithScrapedData(data) {
  inputUrl.value = data.url || '';
  inputTitle.value = data.title || '';
  inputPriceOriginal.value = data.originalPrice || '';
  inputPricePromo.value = data.price || '';
  inputCouponCode.value = data.couponCode || '';
  inputInstallments.value = data.installments || '';
  inputShipping.value = data.shipping || '';
  inputExtraInfo.value = data.couponApplied && data.couponDiscountLabel && !data.couponCode
    ? data.couponDiscountLabel
    : '';

  if (btnExclusiveCoupon) {
    const isExc = Boolean(data.exclusiveCoupon);
    btnExclusiveCoupon.classList.toggle('active', isExc);
    btnExclusiveCoupon.setAttribute('data-active', isExc ? 'true' : 'false');
  }

  updateCouponBanner(data);
  renderGallery(data.images, data.image);
  updateDiscountBadge();
  void generateAffiliateLinkAndPromoText();
  void renderBanner();
}

function renderGallery(imagesList, selectedImg) {
  imageGallery.innerHTML = '';
  selectedImage = selectedImg || '';
  customImageUrl.value = '';

  if (!imagesList || imagesList.length === 0) {
    imageGallery.innerHTML = '<div class="gallery-placeholder">Sem imagens na página.</div>';
    return;
  }

  imagesList.forEach((url) => {
    const thumb = document.createElement('div');
    thumb.className = 'thumb';
    if (url === selectedImg) thumb.classList.add('active');

    const img = document.createElement('img');
    img.src = url;
    thumb.appendChild(img);

    thumb.addEventListener('click', () => {
      document.querySelectorAll('.thumb').forEach((t) => t.classList.remove('active'));
      thumb.classList.add('active');
      selectedImage = url;
      customImageUrl.value = '';
      void renderBanner();
    });

    imageGallery.appendChild(thumb);
  });
}

function updateDiscountBadge() {
  const orig = parseFloat(inputPriceOriginal.value) || 0;
  const promo = parseFloat(inputPricePromo.value) || 0;

  if (orig > 0 && promo > 0 && orig > promo) {
    const pct = Math.round(((orig - promo) / orig) * 100);
    discountBadge.textContent = `${pct}% OFF`;
  } else {
    discountBadge.textContent = '0% OFF';
  }
}

function setupEventListeners() {
  const chkAutoUpdate = document.getElementById('chkAutoUpdate');
  if (chkAutoUpdate) {
    void (async () => {
      const store = await chrome.storage.local.get('autoUpdateEnabled');
      chkAutoUpdate.checked = store.autoUpdateEnabled !== false;
    })();
    chkAutoUpdate.addEventListener('change', async (e) => {
      await chrome.storage.local.set({ autoUpdateEnabled: e.target.checked });
    });
  }

  document.getElementById('btnOptions').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  // Alternar preço com cupom vs sem cupom
  if (btnToggleCouponPrice) {
    btnToggleCouponPrice.addEventListener('click', () => {
      if (!currentScrapedData || !currentScrapedData.priceBeforeCoupon) return;
      const isApplied = btnToggleCouponPrice.getAttribute('data-applied') === 'true';
      if (isApplied) {
        inputPricePromo.value = currentScrapedData.priceBeforeCoupon;
        btnToggleCouponPrice.setAttribute('data-applied', 'false');
        btnToggleCouponPrice.textContent = 'Aplicar cupom';
        couponDetectedTitle.textContent = 'Usando preço sem cupom';
      } else {
        inputPricePromo.value = currentScrapedData.price;
        btnToggleCouponPrice.setAttribute('data-applied', 'true');
        btnToggleCouponPrice.textContent = 'Usar sem cupom';
        couponDetectedTitle.textContent = `Valor com cupom: R$ ${formatBRL(parseFloat(currentScrapedData.price))}`;
      }
      updateDiscountBadge();
      recalculatePromoText();
      void renderBanner();
    });
  }

  // Sincronizar cookies/CSRF com o servidor Pega-Oferta
  const btnSyncCredentials = document.getElementById('btnSyncCredentials');
  if (btnSyncCredentials) {
    btnSyncCredentials.addEventListener('click', async () => {
      const originalText = btnSyncCredentials.textContent;
      btnSyncCredentials.disabled = true;
      btnSyncCredentials.textContent = 'Sincronizando...';

      try {
        if (!config.centralModeEnabled || !config.centralServerUrl || !config.centralServerToken) {
          throw new Error('Configure a URL do Pega-Oferta e o Token de API nas Configurações da extensão.');
        }

        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab || !tab.url) throw new Error('Nenhuma aba ativa encontrada.');

        const lowercaseUrl = tab.url.toLowerCase();
        const isML = lowercaseUrl.includes('mercadolivre.com.br');
        const isAmazon = lowercaseUrl.includes('amazon.com.br');
        if (!isML && !isAmazon) throw new Error('Aba atual não suporta sincronização de sessão.');

        const domainFilter = isML ? 'mercadolivre.com.br' : 'amazon.com.br';
        const targetUrl = isML ? 'https://www.mercadolivre.com.br' : 'https://www.amazon.com.br';

        const [domainCookies, urlCookies] = await Promise.all([
          chrome.cookies.getAll({ domain: domainFilter }),
          chrome.cookies.getAll({ url: targetUrl })
        ]);

        const cookieMap = new Map();
        for (const c of [...(domainCookies || []), ...(urlCookies || [])]) {
          if (c && c.name && c.value !== undefined) cookieMap.set(c.name, c.value);
        }

        if (cookieMap.size === 0) {
          throw new Error(`Nenhum cookie encontrado para ${domainFilter}. Faça login primeiro.`);
        }

        const cookieString = Array.from(cookieMap.entries())
          .map(([k, v]) => `${k}=${v}`)
          .join('; ');

        let csrfToken = '';
        if (isML) {
          const results = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: () => {
              const meta = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content');
              if (meta) return meta;
              const input = document.querySelector('input[name="_csrf"]')?.value;
              if (input) return input;
              for (const script of document.querySelectorAll('script')) {
                const match = script.textContent.match(/"csrfToken"\s*:\s*["']([^"']+)["']/);
                if (match) return match[1];
              }
              return '';
            }
          });
          csrfToken = results?.[0]?.result || '';
        }

        const payload = {
          ...(config.marcaId ? { marca_id: config.marcaId } : {}),
          ...(isAmazon ? { amazon_cookie: cookieString } : {}),
          ...(isML ? { mercado_livre_cookie: cookieString } : {}),
          ...(csrfToken ? { mercado_livre_csrf: csrfToken } : {}),
          user_agent: navigator.userAgent
        };

        const res = await fetch(`${config.centralServerUrl}/api/v1/cookies`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${config.centralServerToken}`
          },
          body: JSON.stringify(payload)
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.erro || `Erro HTTP ${res.status}`);

        showToast(data.mensagem || 'Cookies sincronizados!');
        btnSyncCredentials.textContent = 'Sincronizado!';
      } catch (err) {
        alert(`Erro ao sincronizar: ${err.message}`);
        btnSyncCredentials.textContent = 'Falhou';
      } finally {
        setTimeout(() => {
          btnSyncCredentials.textContent = originalText;
          btnSyncCredentials.disabled = false;
        }, 2500);
      }
    });
  }

  // Troca de perfil
  profileSelect.addEventListener('change', async (e) => {
    const id = e.target.value;
    config.activeProfileId = id;
    activeProfile = config.profiles.find((p) => p.id === id) || config.profiles[0];

    if (activeProfile) {
      config.centralModeEnabled = Boolean(activeProfile.centralModeEnabled);
      config.centralServerUrl = (activeProfile.centralServerUrl || '').replace(/\/+$/, '');
      config.centralServerToken = activeProfile.centralServerToken || '';
      config.marcaId = activeProfile.marcaId || '';
    }

    await chrome.storage.local.set({ activeProfileId: id });
    await loadServerChannelsAndIdentity();

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    updateSyncBanner(tab ? tab.url : null);
    applyProfileDefaults();
    void generateAffiliateLinkAndPromoText();
  });

  // Colar link
  document.getElementById('btnPasteLink').addEventListener('click', async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text || !text.startsWith('http')) {
        alert('Área de transferência não contém uma URL válida.');
        return;
      }
      inputUrl.value = text;
      document.getElementById('statusText').textContent = 'Expandindo link inserido...';
      const response = await chrome.runtime.sendMessage({ action: 'expandUrl', url: text });
      const expanded = response?.expandedUrl || text;
      inputUrl.value = expanded;
      await fetchAndScrapeUrl(expanded);
    } catch {
      alert('Permissão para ler área de transferência negada.');
    }
  });

  [inputPriceOriginal, inputPricePromo].forEach((el) => {
    el.addEventListener('input', () => {
      updateDiscountBadge();
      recalculatePromoText();
      void renderBanner();
    });
  });

  [inputTitle, inputCouponCode, inputInstallments, inputShipping, inputExtraInfo].forEach((el) => {
    el.addEventListener('input', () => {
      recalculatePromoText();
      void renderBanner();
    });
  });

  checkboxLowestPrice.addEventListener('change', () => {
    recalculatePromoText();
    void renderBanner();
  });

  inputUrl.addEventListener('change', () => {
    void generateAffiliateLinkAndPromoText();
  });

  btnExclusiveCoupon.addEventListener('click', () => {
    const isActive = btnExclusiveCoupon.classList.toggle('active');
    btnExclusiveCoupon.setAttribute('data-active', isActive ? 'true' : 'false');
    recalculatePromoText();
    void renderBanner();
  });

  customImageUrl.addEventListener('input', (e) => {
    const val = e.target.value.trim();
    if (val && val.startsWith('http')) {
      selectedImage = val;
      document.querySelectorAll('.thumb').forEach((t) => t.classList.remove('active'));
      void renderBanner();
    }
  });

  document.getElementById('btnManualScrape').addEventListener('click', () => {
    void scrapeActiveTab(true);
  });

  document.getElementById('btnCopyText').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(promoTextPreview.value);
      showToast('Texto copiado!');
      await saveToHistory({});
    } catch {
      alert('Não foi possível copiar o texto.');
    }
  });

  // Banner Controls
  selectBannerTheme.addEventListener('change', () => void renderBanner());
  checkboxShowBadge.addEventListener('change', (e) => {
    divBadgeConfigSection.classList.toggle('hidden', !e.target.checked);
    void renderBanner();
  });
  selectBannerLogoSource.addEventListener('change', (e) => {
    divPlatformSelectGroup.classList.toggle('hidden', e.target.value !== 'platform');
    void renderBanner();
  });
  selectBannerPlatformSelect.addEventListener('change', () => void renderBanner());
  document.getElementById('btnRedraw').addEventListener('click', () => void renderBanner());

  document.getElementById('btnDownloadBanner').addEventListener('click', downloadBanner);
  document.getElementById('btnCopyBanner').addEventListener('click', copyBannerImage);

  // Envios
  document.getElementById('btnSendTelegram').addEventListener('click', () => void sendToTelegram());
  document.getElementById('btnSendWhatsApp').addEventListener('click', () => void sendToWhatsApp());
  document.getElementById('btnSaveCatalog').addEventListener('click', () => void saveToPegaOfertaCatalog(false));
  document.getElementById('btnSaveAndDispatch').addEventListener('click', () => void saveToPegaOfertaCatalog(true));

  // IA Gemini
  document.getElementById('btnAiGenerate').addEventListener('click', () => void generateDescriptionWithIA());

  // Histórico
  document.getElementById('historySearch').addEventListener('input', renderHistory);
  document.getElementById('btnClearHistory').addEventListener('click', async () => {
    if (confirm('Tem certeza que deseja limpar o histórico local?')) {
      config.historyLog = [];
      await chrome.storage.local.set({ historyLog: [] });
      renderHistory();
    }
  });
}

// ==========================================
// SCRAPE VIA FETCH (QUANDO COLA LINK)
// ==========================================

async function fetchAndScrapeUrl(url) {
  try {
    let platform = detectPlatform(url);

    if (platform === 'aliexpress') {
      let title = 'AliExpress Produto';
      try {
        const urlObj = new URL(url);
        const match =
          urlObj.pathname.match(/\/item\/(\d+)\.html/i) ||
          urlObj.pathname.match(/\/i\/(\d+)\.html/i) ||
          urlObj.pathname.match(/_(\d+)\.html/i);
        if (match) title = `AliExpress Produto - ${match[1]}`;
      } catch {
        /* ignora */
      }

      currentScrapedData = {
        platform,
        title,
        price: '',
        originalPrice: '',
        image: '',
        images: [],
        url,
        success: true
      };
      fillFormWithScrapedData(currentScrapedData);
      document.getElementById('statusText').textContent = 'Conectado a ALIEXPRESS — Link processado!';
      return;
    }

    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const finalUrl = response.url || url;
    const html = await response.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');

    platform = detectPlatform(finalUrl);
    let title = doc.querySelector('meta[property="og:title"]')?.content || doc.title || '';
    title = title.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();

    let price = '';
    let originalPrice = '';
    let priceBeforeCoupon = '';
    let couponApplied = false;
    let couponDiscountLabel = '';
    const images = [];

    if (platform === 'amazon') {
      const titleEl = doc.querySelector('#productTitle');
      if (titleEl) title = titleEl.textContent.trim();
      title = title.split('|')[0].replace(/Amazon\.com\.br\s*:/i, '').trim();

      const pEl = doc.querySelector('.apexPriceToPay .a-offscreen, .priceToPay .a-offscreen, .a-price:not(.a-text-price) .a-offscreen');
      if (pEl) price = cleanPriceString(pEl.textContent);
      const oEl = doc.querySelector('.basisPrice .a-offscreen, .a-price.a-text-price .a-offscreen');
      if (oEl) originalPrice = cleanPriceString(oEl.textContent);

      // Cupom na Amazon via HTML
      const amzCouponEl = doc.querySelector(
        '.couponBadge, #applicable_coupon_message, .applicable-coupon-label, span.promoPriceBlockMessage, .coupon-badge-container'
      );
      if (amzCouponEl && price) {
        const cText = (amzCouponEl.textContent || '').replace(/\s+/g, ' ').trim();
        const promoFloat = parseFloat(price);
        const pctMatch = cText.match(/(\d{1,2})\s*%/);
        const valMatch = cText.match(/R\$\s*([\d.,]+)/i);
        if (pctMatch) {
          const pct = parseFloat(pctMatch[1]);
          if (pct > 0 && pct < 95) {
            priceBeforeCoupon = price;
            if (!originalPrice || promoFloat > parseFloat(originalPrice)) originalPrice = price;
            price = (promoFloat * (1 - pct / 100)).toFixed(2);
            couponApplied = true;
            couponDiscountLabel = `Cupom ${pct}% OFF`;
          }
        } else if (valMatch) {
          const val = parseFloat(cleanPriceString(valMatch[1]));
          if (!isNaN(val) && val > 0 && val < promoFloat) {
            priceBeforeCoupon = price;
            if (!originalPrice || promoFloat > parseFloat(originalPrice)) originalPrice = price;
            price = (promoFloat - val).toFixed(2);
            couponApplied = true;
            couponDiscountLabel = `Cupom R$ ${val.toFixed(2).replace('.', ',')} OFF`;
          }
        }
      }

      const mainImg = doc.querySelector('#landingImage');
      if (mainImg) {
        const src = mainImg.getAttribute('data-old-hires') || mainImg.getAttribute('src');
        if (src) images.push(src);
      }
    } else if (platform === 'mercadolivre') {
      const titleEl = doc.querySelector('.ui-pdp-title');
      if (titleEl) title = titleEl.textContent.trim();

      const promoPart = doc.querySelector('.ui-pdp-price__second-line .andes-money-amount');
      if (promoPart) {
        const frac = promoPart.querySelector('.andes-money-amount__fraction')?.textContent.replace(/\./g, '') || '';
        const cents = promoPart.querySelector('.andes-money-amount__cents')?.textContent || '';
        if (frac) price = cents ? `${frac}.${cents}` : `${frac}.00`;
      }

      const origPart = doc.querySelector('.ui-pdp-price__original-value .andes-money-amount, del .andes-money-amount');
      if (origPart) {
        const frac = origPart.querySelector('.andes-money-amount__fraction')?.textContent.replace(/\./g, '') || '';
        const cents = origPart.querySelector('.andes-money-amount__cents')?.textContent || '';
        if (frac) originalPrice = cents ? `${frac}.${cents}` : `${frac}.00`;
      }

      // Cupom no ML via HTML
      const mlCouponEl = doc.querySelector(
        '.ui-vpp-coupons__pills-container, .ui-vpp-coupons__pill, .ui-pdp-promotions-pill-label, .ui-vpp-coupons-badge'
      );
      if (mlCouponEl) {
        const cText = (mlCouponEl.textContent || '').replace(/\s+/g, ' ').trim();
        const directMatch = cText.match(/R\$\s*([\d.,]+)\s*com\s*cupo/i);
        if (directMatch) {
          const parsed = parseFloat(cleanPriceString(directMatch[1]));
          if (!isNaN(parsed) && parsed >= 1) {
            priceBeforeCoupon = price;
            if (price && (!originalPrice || parseFloat(price) > parseFloat(originalPrice))) {
              originalPrice = price;
            }
            price = parsed.toFixed(2);
            couponApplied = true;
            couponDiscountLabel = 'Preço com cupom ML';
          }
        } else if (price) {
          const promoFloat = parseFloat(price);
          const valMatch = cText.match(/R\$\s*([\d.,]+)\s*OFF/i);
          const pctMatch = cText.match(/(\d{1,2})\s*%\s*(?:OFF|com\s*cupo)/i);
          if (valMatch) {
            const val = parseFloat(cleanPriceString(valMatch[1]));
            if (!isNaN(val) && val > 0 && val < promoFloat) {
              priceBeforeCoupon = price;
              if (!originalPrice || promoFloat > parseFloat(originalPrice)) originalPrice = price;
              price = (promoFloat - val).toFixed(2);
              couponApplied = true;
              couponDiscountLabel = `Cupom R$ ${val.toFixed(2).replace('.', ',')} OFF`;
            }
          } else if (pctMatch) {
            const pct = parseFloat(pctMatch[1]);
            if (pct > 0 && pct < 95) {
              priceBeforeCoupon = price;
              if (!originalPrice || promoFloat > parseFloat(originalPrice)) originalPrice = price;
              price = (promoFloat * (1 - pct / 100)).toFixed(2);
              couponApplied = true;
              couponDiscountLabel = `Cupom ${pct}% OFF`;
            }
          }
        }
      }
    } else if (platform === 'shein') {
      const titleEl = doc.querySelector('.goods-detail-name, .product-intro__title-text');
      if (titleEl) title = titleEl.textContent.trim();
      const pEl = doc.querySelector('.goods-price-amount, .product-intro__head-mainprice, .goods-price-now');
      if (pEl) price = cleanPriceString(pEl.textContent);
      const oEl = doc.querySelector('.goods-price-origin, .product-intro__head-delprice, .del-price');
      if (oEl) originalPrice = cleanPriceString(oEl.textContent);
    } else if (platform === 'magazineluiza') {
      const titleEl = doc.querySelector('[data-testid="heading-product-title"], h1[class*="Title"], h1[class*="ProductTitle"]');
      if (titleEl) title = titleEl.textContent.trim();
      const pEl = doc.querySelector('[data-testid="price-value"], [class*="PriceValue"]');
      if (pEl) price = cleanPriceString(pEl.textContent);
      const oEl = doc.querySelector('[data-testid="price-original"], [class*="PriceOriginal"], del, s');
      if (oEl) originalPrice = cleanPriceString(oEl.textContent);
    }

    if (images.length === 0) {
      const ogImg = doc.querySelector('meta[property="og:image"]')?.content;
      if (ogImg) images.push(ogImg);
    }

    currentScrapedData = {
      platform,
      title,
      price,
      originalPrice,
      priceBeforeCoupon,
      couponApplied,
      couponDiscountLabel,
      image: images[0] || '',
      images,
      url: finalUrl,
      success: title !== ''
    };

    fillFormWithScrapedData(currentScrapedData);
    document.getElementById('statusText').textContent = `Conectado a ${platform.toUpperCase()} — Link processado!`;
  } catch (err) {
    document.getElementById('statusText').textContent = 'Falha ao ler dados da página. Insira manualmente.';
    console.error('[SidePanel] fetchAndScrapeUrl falhou:', err);
  }
}

function cleanPriceString(val) {
  if (!val) return '';
  let cleaned = String(val).replace(/[^\d.,]/g, '').trim();
  if (!cleaned) return '';
  if (/,\d{1,2}$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(?:\.\d{3})+$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '');
  } else if (cleaned.includes(',') && !cleaned.includes('.')) {
    cleaned = cleaned.replace(',', '.');
  } else if (cleaned.includes('.') && cleaned.includes(',')) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  }
  const floatVal = parseFloat(cleaned);
  return isNaN(floatVal) ? '' : floatVal.toFixed(2);
}

function formatBRL(v) {
  if (!v || isNaN(v) || v <= 0) return '';
  return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ==========================================
// CONVERSÃO DE AFILIADO & TEXTO PROMOCIONAL
// ==========================================

async function generateAffiliateLinkAndPromoText() {
  const url = inputUrl.value.trim();
  if (!url) return;

  const platform = detectPlatform(url);
  document.getElementById('statusText').textContent = 'Gerando link de afiliado...';

  try {
    finalAffiliateUrl = await convertToAffiliate(url, platform);
  } catch (e) {
    finalAffiliateUrl = url;
    console.error('[SidePanel] Erro na conversão de afiliado:', e);
  }

  document.getElementById('statusText').textContent = 'Link de afiliado pronto!';
  recalculatePromoText();
}

function recalculatePromoText() {
  if (!activeProfile) return;

  const title = inputTitle.value.trim();
  const original = parseFloat(inputPriceOriginal.value) || 0;
  const promo = parseFloat(inputPricePromo.value) || 0;
  const coupon = inputCouponCode.value.trim();
  const installments = inputInstallments.value.trim();
  const shipping = inputShipping.value.trim();
  const extra = inputExtraInfo.value.trim();

  const isExclusiveCoupon = btnExclusiveCoupon && btnExclusiveCoupon.classList.contains('active');
  const exclusiveTag = '👑 *CUPOM EXCLUSIVO PARA ASSINANTES PRIME/MELI +*';

  let couponInfoText = '';
  if (coupon) {
    couponInfoText = `🎟️ Cupom: \`${coupon.toUpperCase()}\``;
    if (isExclusiveCoupon) couponInfoText += `\n${exclusiveTag}`;
  } else if (isExclusiveCoupon) {
    couponInfoText = exclusiveTag;
  }

  let text =
    activeProfile.template ||
    '🔥 *{title}*\n\n❌ De: ~R$ {price_original}~\n✅ Por apenas: *R$ {price_promo}*\n{coupon_info}\n\n🛒 Compre aqui: {link}';

  if (original <= 0 || original <= promo) {
    text = text.replace(/.*De:\s*~?r\$\s*\{price_original\}~?\n?/gi, '');
  }

  const lowestPriceText = checkboxLowestPrice?.checked ? '✨ *MENOR PREÇO HISTÓRICO*' : '';
  const exclusiveCouponText = isExclusiveCoupon ? exclusiveTag : '';

  text = text
    .replace(/{title}/g, title || 'Produto')
    .replace(/{price_original}/g, formatBRL(original))
    .replace(/{price_promo}/g, formatBRL(promo))
    .replace(/{final_price}/g, formatBRL(promo))
    .replace(/{coupon_code}/g, coupon.toUpperCase())
    .replace(/{coupon_info}/g, couponInfoText)
    .replace(/{lowest_price_history}/g, lowestPriceText)
    .replace(/{exclusive_coupon}/g, exclusiveCouponText)
    .replace(/{link}/g, finalAffiliateUrl || inputUrl.value);

  const extraDetails = [];
  if (installments && !text.includes(installments)) extraDetails.push(`💳 *${installments}*`);
  if (shipping && !text.includes(shipping)) extraDetails.push(`📦 *${shipping}*`);
  if (extra && !text.includes(extra)) extraDetails.push(`✨ *${extra}*`);
  if (lowestPriceText && !text.includes('MENOR PREÇO HISTÓRICO')) extraDetails.push(lowestPriceText);
  if (isExclusiveCoupon && !text.includes('CUPOM EXCLUSIVO PARA ASSINANTES PRIME/MELI +')) {
    extraDetails.push(exclusiveTag);
  }

  if (extraDetails.length > 0) {
    const linkIndex = text.indexOf('🛒');
    if (linkIndex > -1) {
      text = text.slice(0, linkIndex) + extraDetails.join('\n') + '\n\n' + text.slice(linkIndex);
    } else {
      text += '\n\n' + extraDetails.join('\n');
    }
  }

  text = text.replace(/\n{3,}/g, '\n\n').trim();
  promoTextPreview.value = text;
}

function detectPlatform(url) {
  const lurl = (url || '').toLowerCase();
  if (lurl.includes('amazon.com.br') || lurl.includes('amazon.com') || lurl.includes('amzn.to') || /(?:^|:\/\/|www\.|\b)a\.co(?:\/|$|\?|#)/i.test(lurl)) return 'amazon';
  if (lurl.includes('mercadolivre.com') || lurl.includes('mlb.link') || lurl.includes('meli.la')) return 'mercadolivre';
  if (lurl.includes('shopee.com') || lurl.includes('shp.ee') || lurl.includes('shope.ee')) return 'shopee';
  if (lurl.includes('aliexpress.com') || lurl.includes('s.click.aliexpress.com') || lurl.includes('aliexpi.com')) return 'aliexpress';
  if (lurl.includes('shein.com') || lurl.includes('shein.com.br')) return 'shein';
  if (lurl.includes('magazineluiza.com') || lurl.includes('magalu.me') || lurl.includes('mgl.li') || lurl.includes('magazinevoce.com.br')) return 'magazineluiza';
  return 'unknown';
}

async function setBrowserCookies(cookieString, domainUrl) {
  if (!cookieString) return;
  const cookies = cookieString.split(';');
  const domain = new URL(domainUrl).hostname;
  for (const cookie of cookies) {
    const parts = cookie.split('=');
    if (parts.length >= 2) {
      const name = parts[0].trim();
      const value = parts.slice(1).join('=').trim();
      try {
        await chrome.cookies.set({ url: domainUrl, name, value, domain });
      } catch {
        /* ignora cookie protegido */
      }
    }
  }
}

async function convertToAffiliate(url, platform) {
  if (!activeProfile) return url;
  let finalUrl = url;

  // 1. Modo Servidor Centralizado Pega-Oferta
  if (config.centralModeEnabled && config.centralServerUrl && config.centralServerToken) {
    try {
      const res = await fetch(`${config.centralServerUrl}/api/v1/extensao/converter`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.centralServerToken}`
        },
        body: JSON.stringify({
          url,
          ...(config.marcaId ? { marca_id: config.marcaId } : {})
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.url_afiliado) return data.url_afiliado;
      }
    } catch (e) {
      console.warn('[SidePanel] Conversão via servidor falhou, usando modo local:', e.message);
    }
  }

  // 2. Fallback: Conversão Local
  const tinyShorten = async (longUrl) => {
    try {
      const r = await fetch(`https://tinyurl.com/api-create.php?url=${encodeURIComponent(longUrl)}`);
      if (r.ok) {
        const txt = (await r.text()).trim();
        if (txt.startsWith('http')) return txt;
      }
    } catch {
      /* ignora */
    }
    return longUrl;
  };

  switch (platform) {
    case 'amazon': {
      if (finalUrl.includes('amzn.to') || /(?:^|:\/\/|www\.|\b)a\.co(?:\/|$|\?|#)/i.test(finalUrl)) {
        try {
          const r = await fetch(finalUrl, { method: 'GET', redirect: 'follow' });
          if (r?.url) finalUrl = r.url;
        } catch {
          /* ignora */
        }
      }
      if (activeProfile.amazonTag) {
        const urlObj = new URL(finalUrl);
        urlObj.searchParams.set('tag', activeProfile.amazonTag);
        ['psc', 'qid', 'sr', 'ref_', 'crid', 'sprefix', 'linkCode', 'linkId', 'ref'].forEach((k) =>
          urlObj.searchParams.delete(k)
        );
        finalUrl = urlObj.toString();

        if (activeProfile.amazonCookie) {
          try {
            await setBrowserCookies(activeProfile.amazonCookie, 'https://www.amazon.com.br');
            const stripeUrl = await shortenAmazonSiteStripe(finalUrl);
            if (stripeUrl && stripeUrl.startsWith('http')) return stripeUrl;
          } catch {
            /* fallback url com tag */
          }
        }
      }
      return finalUrl;
    }

    case 'mercadolivre': {
      if (activeProfile.mlCookie) {
        try {
          await setBrowserCookies(activeProfile.mlCookie, 'https://www.mercadolivre.com.br');
          const mlUrl = await convertMLCookie(finalUrl, activeProfile.mlTag, activeProfile.mlCsrf);
          if (mlUrl) return mlUrl;
        } catch {
          /* fallback */
        }
      }
      if (activeProfile.mlAccessToken) {
        try {
          const mlUrl = await convertMLApi(finalUrl, activeProfile.mlAccessToken);
          if (mlUrl) return mlUrl;
        } catch {
          /* fallback */
        }
      }
      return await tinyShorten(finalUrl);
    }

    case 'shopee': {
      if (activeProfile.shopeeAppId && activeProfile.shopeeSecret) {
        try {
          const shopeeUrl = await convertShopeeApi(finalUrl, activeProfile.shopeeAppId, activeProfile.shopeeSecret);
          if (shopeeUrl) return shopeeUrl;
        } catch {
          /* fallback */
        }
      }
      return finalUrl;
    }

    case 'aliexpress': {
      if (activeProfile.aliAppKey && activeProfile.aliSecret && activeProfile.aliTrackingId) {
        try {
          const aliUrl = await convertAliExpressApi(
            finalUrl,
            activeProfile.aliAppKey,
            activeProfile.aliSecret,
            activeProfile.aliTrackingId
          );
          if (aliUrl) return aliUrl;
        } catch {
          /* fallback */
        }
      }
      return finalUrl;
    }

    case 'shein': {
      if (activeProfile.sheinUid && activeProfile.sheinToken) {
        try {
          const sheinUrl = await convertSheinLocal(finalUrl, activeProfile.sheinUid, activeProfile.sheinToken);
          if (sheinUrl && sheinUrl !== finalUrl) return sheinUrl;
        } catch {
          /* fallback */
        }
      }
      return finalUrl;
    }

    case 'magazineluiza': {
      if (activeProfile.magaluPromoterId) {
        try {
          const urlObj = new URL(finalUrl);
          if (urlObj.pathname.includes('/p/')) {
            urlObj.pathname = urlObj.pathname.replace(/\/p\/(\d+)/, '/divulgador/oferta/$1');
            urlObj.searchParams.set('promoter_id', activeProfile.magaluPromoterId);
            urlObj.searchParams.set('partner_id', '3440');
            return urlObj.toString();
          }
        } catch {
          /* fallback */
        }
      }
      return finalUrl;
    }

    default:
      return finalUrl;
  }
}

async function shortenAmazonSiteStripe(longUrl) {
  const urlObj = new URL('https://www.amazon.com.br/associates/sitestripe/getShortUrl');
  urlObj.searchParams.set('longUrl', longUrl);
  urlObj.searchParams.set('marketplaceId', '526970');
  const res = await fetch(urlObj.toString(), {
    headers: {
      Accept: 'application/json, text/javascript, */*; q=0.01',
      Referer: 'https://www.amazon.com.br/',
      'X-Requested-With': 'XMLHttpRequest'
    },
    credentials: 'include'
  });
  if (!res.ok) throw new Error('SiteStripe error');
  const data = await res.json();
  return data.shortUrl || data.short_url || longUrl;
}

async function convertMLApi(longUrl, token) {
  const res = await fetch('https://api.mercadolibre.com/affiliate/links', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ links: [longUrl] })
  });
  if (!res.ok) throw new Error('ML API error');
  const data = await res.json();
  return data?.[0]?.destination || longUrl;
}

async function convertMLCookie(longUrl, tag, manualCsrf) {
  let csrfToken = manualCsrf || '';
  if (!csrfToken) {
    const builderRes = await fetch('https://www.mercadolivre.com.br/afiliados/linkbuilder', {
      headers: { Referer: 'https://www.mercadolivre.com.br/' },
      credentials: 'include'
    });
    if (!builderRes.ok) throw new Error('ML builder error');
    const html = await builderRes.text();
    const csrfMatch =
      html.match(/"csrfToken"\s*:\s*["']([^"']+)["']/) ||
      html.match(/content=["']([^"']+)["'][^>]*name=["']csrf-token["']/);
    csrfToken = csrfMatch ? csrfMatch[1] : '';
  }

  const res = await fetch('https://www.mercadolivre.com.br/affiliate-program/api/v2/affiliates/createLink', {
    method: 'POST',
    headers: {
      Accept: 'application/json, text/plain, */*',
      'Content-Type': 'application/json',
      Origin: 'https://www.mercadolivre.com.br',
      Referer: 'https://www.mercadolivre.com.br/afiliados/linkbuilder',
      'x-csrf-token': csrfToken
    },
    body: JSON.stringify({ urls: [longUrl], tag: tag || '' }),
    credentials: 'include'
  });
  if (!res.ok) throw new Error('ML cookie API error');
  const data = await res.json();
  return (
    data?.urls?.[0]?.short_url ||
    data?.urls?.[0]?.shortenedUrl ||
    data?.urls?.[0]?.url ||
    data?.[0]?.shortenedUrl ||
    data?.links?.[0]?.shortenedUrl ||
    data?.shortenedUrl ||
    longUrl
  );
}

async function convertShopeeApi(longUrl, appId, secret) {
  const query = `mutation { generateShortLink(input: { originUrl: "${longUrl}" }) { shortLink } }`;
  const timestamp = Math.floor(Date.now() / 1000);
  const payload = JSON.stringify({ query });
  const signature = await sha256(appId + timestamp + payload + secret);

  const res = await fetch('https://open-api.affiliate.shopee.com.br/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `SHA256 Credential=${appId}, Signature=${signature}, Timestamp=${timestamp}`
    },
    body: payload
  });
  if (!res.ok) throw new Error('Shopee GraphQL error');
  const data = await res.json();
  return data?.data?.generateShortLink?.shortLink || longUrl;
}

async function convertAliExpressApi(longUrl, appKey, secret, trackingId) {
  const timestamp = new Date().toISOString().replace(/T/, ' ').replace(/\..+/, '');
  const params = {
    method: 'aliexpress.affiliate.link.generate',
    app_key: appKey,
    timestamp,
    format: 'json',
    v: '2.0',
    sign_method: 'md5',
    tracking_id: trackingId,
    source_values: longUrl,
    promotion_link_type: '0'
  };

  let queryStr = '';
  Object.keys(params)
    .sort()
    .forEach((key) => {
      queryStr += key + params[key];
    });

  const signature = md5(secret + queryStr + secret).toUpperCase();
  const searchParams = new URLSearchParams({ ...params, sign: signature });
  const res = await fetch('https://api-sg.aliexpress.com/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: searchParams.toString()
  });
  if (!res.ok) throw new Error('AliExpress API error');
  const data = await res.json();
  return (
    data?.aliexpress_affiliate_link_generate_response?.resp_result?.result?.promotion_links?.promotion_link?.[0]
      ?.promotion_link || longUrl
  );
}

async function convertSheinLocal(url, uid, token) {
  const runFetchInTab = async (tabId, urlToConvert) => {
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId },
        func: async (targetUrl, targetUid, targetToken) => {
          const randomHex = () => Math.random().toString(16).substring(2, 10);
          const res = await fetch('https://m.shein.com/br/affiliate/api/share/link/from/url', {
            method: 'POST',
            headers: {
              accept: 'application/json',
              'content-type': 'application/json; charset=utf-8',
              'x-requested-with': 'XMLHttpRequest',
              siteuid: 'mbr',
              token: targetToken,
              mi: targetUid,
              'x-cs-random': `${randomHex()}${randomHex()}${randomHex()}${randomHex()}`
            },
            body: JSON.stringify({ url: targetUrl, language: 'pt-br', uid: targetUid })
          });
          if (!res.ok) return null;
          const data = await res.json();
          return data.code === '0' && data.info?.oneLink ? data.info.oneLink : null;
        },
        args: [urlToConvert, uid, token]
      });
      return results?.[0]?.result || null;
    } catch {
      return null;
    }
  };

  const tabs = await chrome.tabs.query({});
  const sheinTab = tabs.find((t) => t.url && (t.url.includes('shein.com') || t.url.includes('shein.com.br')));
  if (sheinTab) {
    const converted = await runFetchInTab(sheinTab.id, url);
    if (converted) return converted;
  }
  return url;
}

async function sha256(message) {
  const msgBuffer = new TextEncoder().encode(message);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// ==========================================
// BANNER GENERATOR (HTML5 CANVAS 1080x1080)
// ==========================================

async function renderBanner() {
  const canvas = bannerCanvas;
  const ctx = canvas.getContext('2d');

  const theme = selectBannerTheme.value;
  const showBadge = checkboxShowBadge.checked;
  const logoSource = selectBannerLogoSource.value;
  const platformSelect = selectBannerPlatformSelect.value;

  let platform = platformSelect;
  if (platform === 'auto') {
    platform = detectPlatform(inputUrl.value || '');
  }

  canvas.width = 1080;
  canvas.height = 1080;
  const headerHeight = 160;

  // 1. Header Gradient
  const headerGrad = ctx.createLinearGradient(0, 0, 1080, 0);
  if (theme === 'radial-indigo') {
    headerGrad.addColorStop(0, '#7c3aed');
    headerGrad.addColorStop(1, '#5b21b6');
  } else if (theme === 'slate-minimal') {
    headerGrad.addColorStop(0, '#334155');
    headerGrad.addColorStop(1, '#1e293b');
  } else if (theme === 'sunset-crimson') {
    headerGrad.addColorStop(0, '#e11d48');
    headerGrad.addColorStop(1, '#be123c');
  } else {
    headerGrad.addColorStop(0, '#f95c1f');
    headerGrad.addColorStop(1, '#c2410c');
  }
  ctx.fillStyle = headerGrad;
  ctx.fillRect(0, 0, 1080, headerHeight);

  // 2. White Body
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, headerHeight, 1080, 1080 - headerHeight);

  // 3. Product Image
  if (selectedImage) {
    try {
      const img = await loadCanvasImage(selectedImage);
      if (img) {
        ctx.save();
        const maxW = 980;
        const maxH = 860;
        const bodyCenterY = headerHeight + (1080 - headerHeight) / 2;
        const ratio = img.width / img.height;
        let dw = maxW;
        let dh = maxH;
        if (ratio > maxW / maxH) {
          dh = maxW / ratio;
        } else {
          dw = maxH * ratio;
        }
        ctx.drawImage(img, 540 - dw / 2, bodyCenterY - dh / 2, dw, dh);
        ctx.restore();
      }
    } catch (e) {
      console.warn('[Banner] Falha ao carregar imagem do produto:', e);
    }
  }

  // 4. Header Branding / Store Seal
  if (showBadge) {
    let logoLoaded = false;
    const isPlatformLogo = logoSource === 'platform';

    if (!isPlatformLogo && syncedIdentity?.logo_data_url) {
      try {
        const logoImg = await loadCanvasImage(syncedIdentity.logo_data_url);
        if (logoImg) {
          ctx.save();
          const maxLw = 320;
          const maxLh = 90;
          const ratio = logoImg.width / logoImg.height;
          let drawLw = maxLw;
          let drawLh = maxLh;
          if (ratio > maxLw / maxLh) drawLh = maxLw / ratio;
          else drawLw = maxLh * ratio;
          ctx.drawImage(logoImg, 50, (headerHeight - drawLh) / 2, drawLw, drawLh);
          ctx.restore();
          logoLoaded = true;
        }
      } catch {
        /* fallback texto */
      }
    } else if (isPlatformLogo && platform && platform !== 'unknown') {
      ctx.save();
      let badgeText = platform.toUpperCase();
      if (platform === 'mercadolivre') badgeText = 'MERCADO LIVRE';
      else if (platform === 'magazineluiza') badgeText = 'MAGAZINE LUIZA';
      else if (platform === 'tiktokshop') badgeText = 'TIKTOK SHOP';

      ctx.font = 'bold 30px sans-serif';
      const textWidth = ctx.measureText(badgeText).width;
      const badgeW = textWidth + 44;
      const badgeH = 56;
      const badgeX = 50;
      const badgeY = (headerHeight - badgeH) / 2;

      const colors = {
        amazon: ['#ff9900', '#ffffff'],
        mercadolivre: ['#ffe600', '#000000'],
        shopee: ['#ee4d2d', '#ffffff'],
        aliexpress: ['#e60036', '#ffffff'],
        shein: ['#000000', '#ffffff'],
        magazineluiza: ['#0086ff', '#ffffff'],
        awin: ['#0066cc', '#ffffff'],
        tiktokshop: ['#fe2c55', '#ffffff']
      };
      const [bg, fg] = colors[platform] || ['#94a3b8', '#ffffff'];

      ctx.beginPath();
      roundRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 12);
      ctx.fillStyle = bg;
      ctx.fill();

      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, badgeX + badgeW / 2, badgeY + badgeH / 2 + 2);
      ctx.restore();
      logoLoaded = true;
    }

    if (!logoLoaded) {
      ctx.save();
      ctx.font = 'bold 38px sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const brandName = syncedIdentity?.nome_vitrine || activeProfile?.name || 'PEGA-OFERTA';
      ctx.fillText(brandName.toUpperCase(), 50, headerHeight / 2);
      ctx.restore();
    }
  }

  // 5. Arroba / Marca à direita do Header
  if (syncedIdentity?.arroba_marca) {
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(syncedIdentity.arroba_marca, 1030, headerHeight / 2);
    ctx.restore();
  }

  bannerImgPreview.src = canvas.toDataURL('image/jpeg', 0.85);
}

async function loadCanvasImage(url) {
  if (canvasImagesCache[url]) return canvasImagesCache[url];

  try {
    const res = await fetch(url);
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objUrl;
    });
    canvasImagesCache[url] = img;
    return img;
  } catch {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    canvasImagesCache[url] = img;
    return img;
  }
}

function roundRectPath(ctx, x, y, width, height, radius) {
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function downloadBanner() {
  const a = document.createElement('a');
  a.download = `banner-oferta-${Date.now()}.jpg`;
  a.href = bannerCanvas.toDataURL('image/jpeg', 0.9);
  document.body.appendChild(a);
  a.click();
  a.remove();
  void saveToHistory({});
}

function copyBannerImage() {
  bannerCanvas.toBlob(async (blob) => {
    if (!blob) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      showToast('Banner copiado!');
      await saveToHistory({});
    } catch {
      alert('Seu navegador não permitiu copiar a imagem diretamente.');
    }
  }, 'image/png');
}

// ==========================================
// DISPAROS (TELEGRAM, WHATSAPP, PEGA-OFERTA)
// ==========================================

async function sendToTelegram() {
  const statusDiv = document.getElementById('sendStatus');
  statusDiv.className = 'send-status-msg';
  statusDiv.textContent = 'Enviando post para o Telegram...';

  await renderBanner();

  const selectedChatIdVal = document.getElementById('selectTelegramChannel')?.value || '';
  const chatId = selectedChatIdVal || activeProfile?.telegramChatId || '';

  if (config.centralModeEnabled && config.centralServerUrl && config.centralServerToken) {
    try {
      const base64Image = bannerCanvas.toDataURL('image/jpeg', 0.85);
      const res = await fetch(`${config.centralServerUrl}/api/v1/extensao/postar`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.centralServerToken}`
        },
        body: JSON.stringify({
          canal: 'telegram',
          destino: chatId || undefined,
          texto: promoTextPreview.value,
          imagem_base64: base64Image
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.erro || `HTTP ${res.status}`);

      statusDiv.className = 'send-status-msg success';
      statusDiv.textContent = data.mensagem || 'Sucesso! Promoção postada no Telegram.';
      await saveToHistory({ telegramSent: true });
      return;
    } catch (err) {
      statusDiv.className = 'send-status-msg error';
      statusDiv.textContent = `Erro Telegram (Servidor): ${err.message}`;
      return;
    }
  }

  // Fallback local via Telegram Bot API
  const token = activeProfile?.telegramToken || '';
  if (!token || !chatId) {
    statusDiv.className = 'send-status-msg error';
    statusDiv.textContent = 'Configure o servidor Pega-Oferta ou o Token + Chat ID do Telegram nas Opções.';
    return;
  }

  const caption = convertMarkdownToHtml(promoTextPreview.value);
  const blob = await new Promise((resolve) => bannerCanvas.toBlob(resolve, 'image/jpeg', 0.85));
  const formData = new FormData();
  formData.append('chat_id', chatId);
  formData.append('photo', blob, 'banner.jpg');
  formData.append('caption', caption);
  formData.append('parse_mode', 'HTML');

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
      method: 'POST',
      body: formData
    });
    const resData = await res.json();
    if (!resData.ok) throw new Error(resData.description || 'Erro na API do Telegram');
    statusDiv.className = 'send-status-msg success';
    statusDiv.textContent = 'Sucesso! Promoção postada no Telegram (Local).';
    await saveToHistory({ telegramSent: true });
  } catch (err) {
    statusDiv.className = 'send-status-msg error';
    statusDiv.textContent = `Erro Telegram (Local): ${err.message}`;
  }
}

async function sendToWhatsApp() {
  const statusDiv = document.getElementById('sendStatus');
  statusDiv.className = 'send-status-msg';
  statusDiv.textContent = 'Enviando post para o WhatsApp...';

  await renderBanner();

  if (!config.centralModeEnabled || !config.centralServerUrl || !config.centralServerToken) {
    statusDiv.className = 'send-status-msg error';
    statusDiv.textContent = 'Habilite o Servidor Pega-Oferta e cole o Token de API nas Configurações.';
    return;
  }

  const selectedChatId = document.getElementById('selectWhatsAppChannel')?.value || activeProfile?.whatsappChatId || '';
  const selectedChan = whatsappChannels.find((c) => c.chat_id === selectedChatId);
  const base64Image = bannerCanvas.toDataURL('image/jpeg', 0.85);

  try {
    const res = await fetch(`${config.centralServerUrl}/api/v1/extensao/postar`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.centralServerToken}`
      },
      body: JSON.stringify({
        canal: 'whatsapp',
        destino: selectedChatId || undefined,
        instancia: selectedChan?.instancia || undefined,
        texto: promoTextPreview.value,
        imagem_base64: base64Image
      })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.erro || `HTTP ${res.status}`);

    statusDiv.className = 'send-status-msg success';
    statusDiv.textContent = data.mensagem || 'Sucesso! Promoção enviada para o WhatsApp.';
    await saveToHistory({ whatsappSent: true });
  } catch (err) {
    statusDiv.className = 'send-status-msg error';
    statusDiv.textContent = `Erro WhatsApp: ${err.message}`;
  }
}

async function saveToPegaOfertaCatalog(disparar) {
  const statusDiv = document.getElementById('sendStatus');
  statusDiv.className = 'send-status-msg';

  if (!config.centralServerUrl || !config.centralServerToken) {
    statusDiv.className = 'send-status-msg error';
    statusDiv.textContent = 'Configure a URL e o Token de API do Pega-Oferta nas Configurações.';
    return;
  }

  const titulo = inputTitle.value.trim();
  const orig = parseFloat(inputPriceOriginal.value) || 0;
  const promo = parseFloat(inputPricePromo.value) || 0;
  const cupom = inputCouponCode.value.trim().toUpperCase();
  const url = inputUrl.value.trim();

  if (!titulo && !url) {
    statusDiv.className = 'send-status-msg error';
    statusDiv.textContent = 'Informe ao menos o título ou link do produto.';
    return;
  }

  const partes = [titulo || 'Oferta'];
  if (orig > promo && promo > 0) {
    partes.push(`De R$ ${formatBRL(orig)} por R$ ${formatBRL(promo)}`);
  } else if (promo > 0) {
    partes.push(`Por R$ ${formatBRL(promo)}`);
  }
  if (cupom) partes.push(`Cupom: ${cupom}`);
  if (url) partes.push(url);

  statusDiv.textContent = disparar ? 'Salvando e disparando no Pega-Oferta...' : 'Salvando no catálogo...';

  try {
    const res = await fetch(`${config.centralServerUrl}/api/v1/ofertas`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.centralServerToken}`
      },
      body: JSON.stringify({
        texto: partes.join('\n'),
        disparar,
        ...(config.marcaId ? { marca_id: config.marcaId } : {}),
        ...(selectedImage ? { imagem_url: selectedImage } : {})
      })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.duplicada ? 'Oferta já cadastrada recentemente.' : data.erro || `HTTP ${res.status}`);
    }

    statusDiv.className = 'send-status-msg success';
    statusDiv.textContent = disparar
      ? 'Salvo e disparado com sua tag no Pega-Oferta!'
      : 'Salvo no catálogo do Pega-Oferta!';
    await saveToHistory({ catalogSaved: true });
  } catch (err) {
    statusDiv.className = 'send-status-msg error';
    statusDiv.textContent = `Erro Pega-Oferta: ${err.message}`;
  }
}

// ==========================================
// GOOGLE GEMINI AI COPYWRITER
// ==========================================

async function generateDescriptionWithIA() {
  const apiBtn = document.getElementById('btnAiGenerate');
  const originalText = apiBtn.textContent;
  apiBtn.textContent = 'Gerando...';
  apiBtn.disabled = true;

  if (!config.geminiApiKey) {
    alert('Cadastre sua chave de API do Google Gemini em Configurações → Geral.');
    apiBtn.textContent = originalText;
    apiBtn.disabled = false;
    return;
  }

  const title = inputTitle.value.trim();
  const promoPrice = inputPricePromo.value.trim();
  const coupon = inputCouponCode.value.trim().toUpperCase();
  const extra = inputExtraInfo.value.trim();

  const promptText = `Você é um copywriter de marketing profissional para grupos de ofertas no Telegram e WhatsApp.
Crie uma chamada comercial persuasiva, atraente e curta em português (PT-BR) para o produto abaixo.
Use gatilhos de escassez, emojis estratégicos e destaque o preço${coupon ? ` e o cupom ${coupon}` : ''}.

Produto: ${title}
Preço Promocional: R$ ${promoPrice}
${coupon ? `Cupom: ${coupon}` : ''}
${extra ? `Informações extras: ${extra}` : ''}

Retorne unicamente a descrição pronta em formato limpo, sem introduções.`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptText }] }]
        })
      }
    );

    if (!res.ok) throw new Error(`Gemini API HTTP ${res.status}`);
    const data = await res.json();
    const generatedText = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!generatedText) throw new Error('Resposta vazia da IA');

    const linkSection = `\n\n🛒 Compre aqui: ${finalAffiliateUrl || inputUrl.value}`;
    promoTextPreview.value = generatedText + linkSection;
    showToast('Copy com IA gerada!');
  } catch (err) {
    alert(`Erro ao gerar com IA: ${err.message}`);
  } finally {
    apiBtn.textContent = originalText;
    apiBtn.disabled = false;
  }
}

// ==========================================
// HISTÓRICO LOCAL
// ==========================================

async function saveToHistory(flags = {}) {
  const title = inputTitle.value.trim();
  if (!title) return;

  const promo = parseFloat(inputPricePromo.value) || 0;
  const original = parseFloat(inputPriceOriginal.value) || 0;
  const now = Date.now();

  const isDuplicate = config.historyLog.some((h) => Math.abs(h.timestamp - now) < 2000 && h.title === title);
  if (isDuplicate) return;

  config.historyLog.push({
    timestamp: now,
    title,
    platform: detectPlatform(inputUrl.value),
    originalPrice: original,
    promoPrice: promo,
    couponCode: inputCouponCode.value.trim().toUpperCase() || null,
    exclusiveCoupon: Boolean(btnExclusiveCoupon && btnExclusiveCoupon.classList.contains('active')),
    affiliateUrl: finalAffiliateUrl || inputUrl.value,
    image: selectedImage || 'icons/icon128.png',
    telegramSent: Boolean(flags.telegramSent),
    whatsappSent: Boolean(flags.whatsappSent),
    catalogSaved: Boolean(flags.catalogSaved)
  });

  if (config.historyLog.length > 100) {
    config.historyLog.sort((a, b) => b.timestamp - a.timestamp);
    config.historyLog = config.historyLog.slice(0, 100);
  }

  await chrome.storage.local.set({ historyLog: config.historyLog });
  renderHistory();
}

function renderHistory() {
  const query = document.getElementById('historySearch').value.toLowerCase().trim();
  const container = document.getElementById('historyList');
  container.innerHTML = '';

  const filtered = config.historyLog
    .filter(
      (item) =>
        (item.title || '').toLowerCase().includes(query) ||
        (item.couponCode || '').toLowerCase().includes(query)
    )
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  if (filtered.length === 0) {
    container.innerHTML = '<div class="history-placeholder">Nenhuma promoção correspondente.</div>';
    return;
  }

  filtered.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'history-item';

    const thumbWrap = document.createElement('div');
    thumbWrap.className = 'history-thumb';
    const img = document.createElement('img');
    img.src = item.image || 'icons/icon128.png';
    img.addEventListener('error', () => {
      img.src = 'icons/icon128.png';
    });
    thumbWrap.appendChild(img);

    const info = document.createElement('div');
    info.className = 'history-info';

    const titleEl = document.createElement('div');
    titleEl.className = 'history-title';
    titleEl.textContent = item.title || '';

    const meta = document.createElement('div');
    meta.className = 'history-meta';

    const platBadge = document.createElement('span');
    platBadge.className = `history-platform-badge ${item.platform || ''}`;
    platBadge.textContent = item.platform || 'outra';

    const priceEl = document.createElement('span');
    priceEl.className = 'history-price';
    priceEl.textContent = `R$ ${parseFloat(item.promoPrice || 0).toLocaleString('pt-BR', {
      minimumFractionDigits: 2
    })}`;

    meta.appendChild(platBadge);
    meta.appendChild(priceEl);
    info.appendChild(titleEl);
    info.appendChild(meta);

    row.appendChild(thumbWrap);
    row.appendChild(info);

    row.addEventListener('click', () => {
      inputUrl.value = item.affiliateUrl || '';
      inputTitle.value = item.title || '';
      inputPriceOriginal.value = item.originalPrice || '';
      inputPricePromo.value = item.promoPrice || '';
      inputCouponCode.value = item.couponCode || '';
      if (btnExclusiveCoupon) {
        const isExc = Boolean(item.exclusiveCoupon);
        btnExclusiveCoupon.classList.toggle('active', isExc);
        btnExclusiveCoupon.setAttribute('data-active', isExc ? 'true' : 'false');
      }
      selectedImage = item.image;
      couponDetectedBanner.classList.add('hidden');
      renderGallery([item.image], item.image);
      updateDiscountBadge();
      recalculatePromoText();
      document.querySelector('.tab-btn[data-tab="editor"]').click();
    });

    container.appendChild(row);
  });
}

function showToast(msg) {
  const toast = document.createElement('div');
  toast.className = 'toast-notification';
  toast.textContent = msg;
  document.body.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 2600);
}

function convertMarkdownToHtml(mdText) {
  if (!mdText) return '';
  let html = mdText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  html = html.replace(/\*([^*]+)\*/g, '<b>$1</b>');
  html = html.replace(/~([^~]+)~/g, '<s>$1</s>');
  html = html.replace(/(^|\s)_([^_]+)_(\s|$)/g, '$1<i>$2</i>$3');
  return html;
}
