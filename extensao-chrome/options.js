// Options Page Logic — Pega-Oferta Painel Lateral Pro

let profiles = [];
let activeProfileId = 'default';
let categories = [];
let historyLog = [];

const panels = {
  general: document.getElementById('panel-general'),
  profiles: document.getElementById('panel-profiles'),
  history: document.getElementById('panel-history'),
  categories: document.getElementById('panel-categories')
};

const menuItems = document.querySelectorAll('.menu-item');
const toastEl = document.getElementById('toast');

function createDefaultProfile(overrides = {}) {
  return {
    id: 'default',
    name: 'Perfil Padrão',
    marcaId: '',
    amazonTag: '',
    amazonCookie: '',
    mlTag: '',
    mlCookie: '',
    mlCsrf: '',
    mlClientId: '',
    mlClientSecret: '',
    mlAccessToken: '',
    mlRefreshToken: '',
    shopeeAppId: '',
    shopeeSecret: '',
    aliAppKey: '',
    aliSecret: '',
    aliTrackingId: '',
    sheinUid: '',
    sheinToken: '',
    magaluPromoterId: '',
    telegramToken: '',
    telegramChatId: '',
    whatsappChatId: '',
    centralModeEnabled: true,
    centralServerUrl: 'http://localhost:3000',
    centralServerToken: '',
    template:
      '🔥 *{title}*\n\n❌ De: ~R$ {price_original}~\n✅ Por apenas: *R$ {price_promo}*\n{coupon_info}\n\n🛒 Compre aqui: {link}',
    defaultTheme: 'neon-orange',
    defaultLogoSource: 'brand',
    defaultPlatformSelect: 'auto',
    ...overrides
  };
}

document.addEventListener('DOMContentLoaded', async () => {
  menuItems.forEach((item) => {
    item.addEventListener('click', () => {
      const targetTab = item.getAttribute('data-tab');
      menuItems.forEach((mi) => mi.classList.remove('active'));
      item.classList.add('active');

      Object.keys(panels).forEach((key) => {
        panels[key].classList.toggle('active', key === targetTab);
      });

      if (targetTab === 'history') {
        loadHistoryTable();
      } else if (targetTab === 'categories') {
        loadCategoriesList();
      }
    });
  });

  setupAccordions();
  await loadAllData();
  renderProfilesGrid();
  setupEventListeners();
});

async function loadAllData() {
  const result = await chrome.storage.local.get([
    'geminiApiKey',
    'profiles',
    'activeProfileId',
    'categories',
    'historyLog',
    'servidor',
    'token'
  ]);

  if (result.geminiApiKey) {
    document.getElementById('geminiApiKey').value = result.geminiApiKey;
  }

  if (Array.isArray(result.profiles) && result.profiles.length > 0) {
    profiles = result.profiles;
  } else {
    // Migra servidor/token da v1.2 caso existam
    profiles = [
      createDefaultProfile({
        centralServerUrl: result.servidor || 'http://localhost:3000',
        centralServerToken: result.token || ''
      })
    ];
    await chrome.storage.local.set({ profiles, activeProfileId: 'default' });
  }

  activeProfileId = result.activeProfileId || profiles[0].id;
  categories = Array.isArray(result.categories)
    ? result.categories
    : ['Tecnologia', 'Casa & Cozinha', 'Beleza', 'Moda'];
  if (!result.categories) {
    await chrome.storage.local.set({ categories });
  }

  historyLog = Array.isArray(result.historyLog) ? result.historyLog : [];
}

function setupAccordions() {
  document.querySelectorAll('.accordion-header').forEach((header) => {
    header.addEventListener('click', () => {
      const item = header.parentElement;
      const isOpen = item.classList.contains('open');
      header
        .closest('.form-accordion')
        .querySelectorAll('.accordion-item')
        .forEach((accItem) => accItem.classList.remove('open'));
      if (!isOpen) item.classList.add('open');
    });
  });
}

function renderProfilesGrid() {
  const container = document.getElementById('profilesList');
  container.innerHTML = '';

  profiles.forEach((profile) => {
    const isActive = profile.id === activeProfileId;
    const card = document.createElement('div');
    card.className = `profile-card ${isActive ? 'active' : ''}`;
    card.setAttribute('data-id', profile.id);

    const platformCount = [
      profile.amazonTag,
      profile.mlTag || profile.mlCookie,
      profile.shopeeAppId,
      profile.aliAppKey,
      profile.sheinUid,
      profile.magaluPromoterId
    ].filter(Boolean).length;

    const titleEl = document.createElement('h4');
    titleEl.textContent = profile.name;

    const pServer = document.createElement('p');
    pServer.textContent = profile.centralModeEnabled
      ? `Servidor: ${profile.centralServerUrl || 'Não definido'}`
      : 'Modo Local';

    const pPlatforms = document.createElement('p');
    pPlatforms.textContent = `${platformCount} loja(s) local · Telegram: ${profile.telegramChatId ? 'Sim' : 'Padrão'}`;

    card.appendChild(titleEl);
    card.appendChild(pServer);
    card.appendChild(pPlatforms);

    card.addEventListener('click', () => openProfileEditor(profile));
    container.appendChild(card);
  });
}

function openProfileEditor(profile) {
  const editorCard = document.getElementById('profileEditorCard');
  editorCard.classList.remove('hidden');

  document.getElementById('editorTitle').textContent = `Editando: ${profile.name}`;
  document.getElementById('profileId').value = profile.id;
  document.getElementById('profileName').value = profile.name || '';
  document.getElementById('profileMarcaId').value = profile.marcaId || '';

  document.getElementById('amazonTag').value = profile.amazonTag || '';
  document.getElementById('amazonCookie').value = profile.amazonCookie || '';

  document.getElementById('mlTag').value = profile.mlTag || '';
  document.getElementById('mlCookie').value = profile.mlCookie || '';
  document.getElementById('mlCsrf').value = profile.mlCsrf || '';
  document.getElementById('mlClientId').value = profile.mlClientId || '';
  document.getElementById('mlClientSecret').value = profile.mlClientSecret || '';
  document.getElementById('mlAccessToken').value = profile.mlAccessToken || '';
  document.getElementById('mlRefreshToken').value = profile.mlRefreshToken || '';

  document.getElementById('shopeeAppId').value = profile.shopeeAppId || '';
  document.getElementById('shopeeSecret').value = profile.shopeeSecret || '';

  document.getElementById('aliAppKey').value = profile.aliAppKey || '';
  document.getElementById('aliSecret').value = profile.aliSecret || '';
  document.getElementById('aliTrackingId').value = profile.aliTrackingId || '';

  document.getElementById('sheinUid').value = profile.sheinUid || '';
  document.getElementById('sheinToken').value = profile.sheinToken || '';
  document.getElementById('magaluPromoterId').value = profile.magaluPromoterId || '';

  document.getElementById('telegramToken').value = profile.telegramToken || '';
  document.getElementById('telegramChatId').value = profile.telegramChatId || '';
  document.getElementById('whatsappChatId').value = profile.whatsappChatId || '';

  document.getElementById('profileCentralModeEnabled').checked = Boolean(profile.centralModeEnabled);
  document.getElementById('profileCentralServerUrl').value = profile.centralServerUrl || 'http://localhost:3000';
  document.getElementById('profileCentralServerToken').value = profile.centralServerToken || '';

  document.getElementById('profileTemplate').value = profile.template || '';
  document.getElementById('defaultTheme').value = profile.defaultTheme || 'neon-orange';
  document.getElementById('defaultLogoSource').value = profile.defaultLogoSource || 'brand';
  document.getElementById('defaultPlatformSelect').value = profile.defaultPlatformSelect || 'auto';

  editorCard.scrollIntoView({ behavior: 'smooth' });
}

function setupEventListeners() {
  // Importar do painel Pega-Oferta
  document.getElementById('btnSyncFromSite').addEventListener('click', async () => {
    const serverUrl = document.getElementById('profileCentralServerUrl').value.trim().replace(/\/+$/, '');
    const serverToken = document.getElementById('profileCentralServerToken').value.trim();

    if (!serverUrl || !serverToken) {
      alert('Preencha a URL do Servidor Pega-Oferta e o Token de API (po_live_...) primeiro.');
      return;
    }

    try {
      const res = await fetch(`${serverUrl}/api/v1/extensao/config`, {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${serverToken}`
        }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.erro || `Servidor retornou HTTP ${res.status}`);
      }

      const primeiraMarca = Array.isArray(data.marcas) ? data.marcas[0] : null;
      if (primeiraMarca) {
        document.getElementById('profileMarcaId').value = primeiraMarca.id || '';
        if (primeiraMarca.amazon_tag && !document.getElementById('amazonTag').value) {
          document.getElementById('amazonTag').value = primeiraMarca.amazon_tag;
        }
        if (primeiraMarca.mercadolivre_tag && !document.getElementById('mlTag').value) {
          document.getElementById('mlTag').value = primeiraMarca.mercadolivre_tag;
        }
      }

      const primeiroTg = Array.isArray(data.telegram_canais) ? data.telegram_canais[0] : null;
      if (primeiroTg && !document.getElementById('telegramChatId').value) {
        document.getElementById('telegramChatId').value = primeiroTg.chat_id || '';
      }

      const primeiroWa = Array.isArray(data.whatsapp_canais) ? data.whatsapp_canais[0] : null;
      if (primeiroWa && !document.getElementById('whatsappChatId').value) {
        document.getElementById('whatsappChatId').value = primeiroWa.chat_id || '';
      }

      showToast(
        `Importado! ${data.marcas?.length || 0} marca(s), ${data.telegram_canais?.length || 0} Telegram, ${data.whatsapp_canais?.length || 0} WhatsApp. Clique em Salvar Perfil.`
      );
    } catch (err) {
      alert(`Erro ao importar do painel Pega-Oferta: ${err.message}`);
    }
  });

  // Salvar Geral
  document.getElementById('btnSaveGeneral').addEventListener('click', async () => {
    const geminiApiKey = document.getElementById('geminiApiKey').value.trim();
    await chrome.storage.local.set({ geminiApiKey });
    showToast('Configurações gerais salvas!');
  });

  // Novo Perfil
  document.getElementById('btnNewProfile').addEventListener('click', () => {
    const newProfile = createDefaultProfile({
      id: `profile_${Date.now()}`,
      name: 'Novo Perfil'
    });
    openProfileEditor(newProfile);
  });

  // Cancelar edição
  document.getElementById('btnCancelEdit').addEventListener('click', () => {
    document.getElementById('profileEditorCard').classList.add('hidden');
  });

  // Salvar Perfil
  document.getElementById('profileForm').addEventListener('submit', async (e) => {
    e.preventDefault();

    const id = document.getElementById('profileId').value;
    const updatedProfile = {
      id,
      name: document.getElementById('profileName').value.trim() || 'Perfil',
      marcaId: document.getElementById('profileMarcaId').value.trim(),
      amazonTag: document.getElementById('amazonTag').value.trim(),
      amazonCookie: document.getElementById('amazonCookie').value.trim(),
      mlTag: document.getElementById('mlTag').value.trim(),
      mlCookie: document.getElementById('mlCookie').value.trim(),
      mlCsrf: document.getElementById('mlCsrf').value.trim(),
      mlClientId: document.getElementById('mlClientId').value.trim(),
      mlClientSecret: document.getElementById('mlClientSecret').value.trim(),
      mlAccessToken: document.getElementById('mlAccessToken').value.trim(),
      mlRefreshToken: document.getElementById('mlRefreshToken').value.trim(),
      shopeeAppId: document.getElementById('shopeeAppId').value.trim(),
      shopeeSecret: document.getElementById('shopeeSecret').value.trim(),
      aliAppKey: document.getElementById('aliAppKey').value.trim(),
      aliSecret: document.getElementById('aliSecret').value.trim(),
      aliTrackingId: document.getElementById('aliTrackingId').value.trim(),
      sheinUid: document.getElementById('sheinUid').value.trim(),
      sheinToken: document.getElementById('sheinToken').value.trim(),
      magaluPromoterId: document.getElementById('magaluPromoterId').value.trim(),
      telegramToken: document.getElementById('telegramToken').value.trim(),
      telegramChatId: document.getElementById('telegramChatId').value.trim(),
      whatsappChatId: document.getElementById('whatsappChatId').value.trim(),
      centralModeEnabled: document.getElementById('profileCentralModeEnabled').checked,
      centralServerUrl: document.getElementById('profileCentralServerUrl').value.trim().replace(/\/+$/, ''),
      centralServerToken: document.getElementById('profileCentralServerToken').value.trim(),
      template: document.getElementById('profileTemplate').value,
      defaultTheme: document.getElementById('defaultTheme').value,
      defaultLogoSource: document.getElementById('defaultLogoSource').value,
      defaultPlatformSelect: document.getElementById('defaultPlatformSelect').value
    };

    const index = profiles.findIndex((p) => p.id === id);
    if (index > -1) {
      profiles[index] = updatedProfile;
    } else {
      profiles.push(updatedProfile);
      if (profiles.length === 1) activeProfileId = id;
    }

    await chrome.storage.local.set({ profiles, activeProfileId });
    renderProfilesGrid();
    document.getElementById('profileEditorCard').classList.add('hidden');
    showToast('Perfil salvo com sucesso!');
  });

  // Deletar Perfil
  document.getElementById('btnDeleteProfile').addEventListener('click', async () => {
    const id = document.getElementById('profileId').value;
    if (profiles.length <= 1) {
      alert('Você precisa manter pelo menos um perfil configurado.');
      return;
    }

    if (confirm('Tem certeza que deseja excluir este perfil?')) {
      profiles = profiles.filter((p) => p.id !== id);
      if (activeProfileId === id) activeProfileId = profiles[0].id;
      await chrome.storage.local.set({ profiles, activeProfileId });
      renderProfilesGrid();
      document.getElementById('profileEditorCard').classList.add('hidden');
      showToast('Perfil excluído.');
    }
  });

  // Histórico filtros
  document.getElementById('optionsSearch').addEventListener('input', loadHistoryTable);
  document.getElementById('filterPlatform').addEventListener('change', loadHistoryTable);

  document.getElementById('btnClearHistory').addEventListener('click', async () => {
    if (confirm('Deseja realmente limpar todo o histórico?')) {
      historyLog = [];
      await chrome.storage.local.set({ historyLog: [] });
      loadHistoryTable();
      showToast('Histórico limpo.');
    }
  });

  // Exportar JSON
  document.getElementById('btnExportJson').addEventListener('click', () => {
    if (historyLog.length === 0) {
      alert('Histórico vazio para exportar.');
      return;
    }
    const blob = new Blob([JSON.stringify(historyLog, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pega_oferta_historico_${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  // Exportar CSV
  document.getElementById('btnExportCsv').addEventListener('click', () => {
    if (historyLog.length === 0) {
      alert('Histórico vazio para exportar.');
      return;
    }
    const lines = ['Data,Titulo,Loja,PrecoOriginal,PrecoPromo,Cupom,LinkAfiliado,Enviado'];
    historyLog.forEach((row) => {
      const date = row.timestamp ? new Date(row.timestamp).toLocaleString('pt-BR') : '';
      const cleanTitle = (row.title || '').replace(/"/g, '""');
      const sent = row.telegramSent || row.whatsappSent || row.catalogSaved ? 'Sim' : 'Não';
      lines.push(
        `"${date}","${cleanTitle}","${row.platform || ''}","${row.originalPrice || ''}","${row.promoPrice || ''}","${row.couponCode || ''}","${row.affiliateUrl || ''}","${sent}"`
      );
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pega_oferta_historico_${Date.now()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  // Categorias
  document.getElementById('btnAddCategory').addEventListener('click', async () => {
    const input = document.getElementById('newCategoryName');
    const name = input.value.trim();
    if (!name) return;
    if (categories.includes(name)) {
      alert('Esta categoria já existe.');
      return;
    }
    categories.push(name);
    await chrome.storage.local.set({ categories });
    input.value = '';
    loadCategoriesList();
    showToast('Categoria adicionada!');
  });
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  setTimeout(() => {
    toastEl.classList.remove('show');
  }, 3000);
}

function loadHistoryTable() {
  const query = document.getElementById('optionsSearch').value.toLowerCase().trim();
  const platformFilter = document.getElementById('filterPlatform').value;
  const tbody = document.getElementById('historyTableBody');
  tbody.innerHTML = '';

  const filteredLog = historyLog
    .filter((item) => {
      const matchesSearch =
        (item.title || '').toLowerCase().includes(query) ||
        (item.couponCode || '').toLowerCase().includes(query);
      const matchesPlatform = !platformFilter || item.platform === platformFilter;
      return matchesSearch && matchesPlatform;
    })
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  if (filteredLog.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="table-empty">Nenhuma promoção encontrada no histórico.</td></tr>';
    return;
  }

  filteredLog.forEach((item) => {
    const tr = document.createElement('tr');
    const formattedDate = item.timestamp
      ? new Date(item.timestamp).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
      : '';

    let statusClass = 'error';
    let statusText = 'Copiado';
    if (item.telegramSent) {
      statusClass = 'sent';
      statusText = 'Telegram';
    } else if (item.whatsappSent) {
      statusClass = 'sent';
      statusText = 'WhatsApp';
    } else if (item.catalogSaved) {
      statusClass = 'sent';
      statusText = 'Catálogo';
    }

    const tdDate = document.createElement('td');
    tdDate.textContent = formattedDate;

    const tdProd = document.createElement('td');
    const cell = document.createElement('div');
    cell.className = 'product-cell';
    const img = document.createElement('img');
    img.src = item.image || 'icons/icon128.png';
    img.addEventListener('error', () => {
      img.src = 'icons/icon128.png';
    });
    const spanTitle = document.createElement('span');
    spanTitle.textContent = item.title || '';
    cell.appendChild(img);
    cell.appendChild(spanTitle);
    tdProd.appendChild(cell);

    const tdPlat = document.createElement('td');
    const badgePlat = document.createElement('span');
    badgePlat.className = `platform-badge ${item.platform || ''}`;
    badgePlat.textContent = item.platform || 'outra';
    tdPlat.appendChild(badgePlat);

    const tdPrice = document.createElement('td');
    const strongPrice = document.createElement('strong');
    strongPrice.textContent = `R$ ${parseFloat(item.promoPrice || 0).toLocaleString('pt-BR', {
      minimumFractionDigits: 2
    })}`;
    tdPrice.appendChild(strongPrice);

    const tdStatus = document.createElement('td');
    const badgeStatus = document.createElement('span');
    badgeStatus.className = `status-badge ${statusClass}`;
    badgeStatus.textContent = statusText;
    tdStatus.appendChild(badgeStatus);

    const tdAct = document.createElement('td');
    const btnDel = document.createElement('button');
    btnDel.className = 'btn-secondary btn-small';
    btnDel.textContent = 'Excluir';
    btnDel.addEventListener('click', async () => {
      if (confirm('Remover esta promoção do histórico?')) {
        historyLog = historyLog.filter((h) => h.timestamp !== item.timestamp);
        await chrome.storage.local.set({ historyLog });
        loadHistoryTable();
        showToast('Registro excluído.');
      }
    });
    tdAct.appendChild(btnDel);

    tr.appendChild(tdDate);
    tr.appendChild(tdProd);
    tr.appendChild(tdPlat);
    tr.appendChild(tdPrice);
    tr.appendChild(tdStatus);
    tr.appendChild(tdAct);
    tbody.appendChild(tr);
  });
}

function loadCategoriesList() {
  const list = document.getElementById('categoriesList');
  list.innerHTML = '';

  if (categories.length === 0) {
    list.innerHTML = '<li class="category-empty">Nenhuma categoria cadastrada.</li>';
    return;
  }

  categories.forEach((category) => {
    const li = document.createElement('li');
    const span = document.createElement('span');
    span.textContent = category;

    const btn = document.createElement('button');
    btn.className = 'btn-danger-action btn-small';
    btn.textContent = 'Excluir';
    btn.addEventListener('click', async () => {
      if (confirm(`Remover categoria "${category}"?`)) {
        categories = categories.filter((c) => c !== category);
        await chrome.storage.local.set({ categories });
        loadCategoriesList();
        showToast('Categoria removida.');
      }
    });

    li.appendChild(span);
    li.appendChild(btn);
    list.appendChild(li);
  });
}
