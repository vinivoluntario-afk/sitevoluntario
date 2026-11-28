(() => {
  'use strict';

  // Sem configuração de nuvem, o site usa apenas o armazenamento local de demonstração.
  const STORAGE_KEY = 'feito-por-aqui-cardapio-v1';
  const AUTH_KEY = 'feito-por-aqui-auth';
  const cloud = window.MENU_CONFIG || {};
  const cloudEnabled = Boolean(cloud.supabaseUrl && cloud.supabaseAnonKey);
  const DEMO_LOGIN = { username: 'lojista', password: 'vitrine123' };
  const starter = {
    shopName: 'Sua Loja',
    shopDescription: 'Conheça nossos produtos e encontre o que procura.',
    whatsapp: '',
    items: []
  };

  const $ = (selector) => document.querySelector(selector);
  const tabs = $('#category-tabs');
  const grid = $('#menu-grid');
  const loginDialog = $('#login-dialog');
  const adminDialog = $('#admin-dialog');
  const itemForm = $('#item-form');
  const settingsForm = $('#settings-form');
  let data = structuredClone(starter);
  let activeCategory = 'Todos';
  let pendingPhoto = '';
  let photoChanged = false;
  let toastTimer;

  function readLocalData() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved && Array.isArray(saved.items)) return { ...starter, ...saved };
    } catch (error) {
      console.warn('Não foi possível ler o cardápio salvo.', error);
    }
    return structuredClone(starter);
  }

  function authSession() {
    try { return JSON.parse(sessionStorage.getItem(AUTH_KEY) || 'null'); }
    catch { return null; }
  }

  async function loadData() {
    const local = readLocalData();
    if (!cloudEnabled) return local;
    try {
      const response = await fetch(`${cloud.supabaseUrl.replace(/\/$/, '')}/rest/v1/site_menu?id=eq.1&select=payload`, {
        headers: { apikey: cloud.supabaseAnonKey, Authorization: `Bearer ${cloud.supabaseAnonKey}` }
      });
      if (!response.ok) throw new Error('Não foi possível carregar a vitrine compartilhada.');
      const rows = await response.json();
      if (rows[0]?.payload && Array.isArray(rows[0].payload.items)) return { ...starter, ...rows[0].payload };
      return starter;
    } catch (error) {
      $('#demo-banner').hidden = false;
      $('#demo-banner').textContent = 'Não foi possível carregar a vitrine agora. Verifique a conexão e tente novamente.';
      console.error(error);
      return starter;
    }
  }

  async function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (error) {
      showToast('Não há espaço para salvar. Tente uma foto menor.');
      return false;
    }
    if (!cloudEnabled) return true;
    let session = authSession();
    if (!session?.access_token) {
      showToast('Entre novamente na área do vendedor para salvar.');
      return false;
    }
    try {
      if (session.refresh_token && session.expires_at && session.expires_at * 1000 < Date.now() + 60000) {
        const refreshed = await fetch(`${cloud.supabaseUrl.replace(/\/$/, '')}/auth/v1/token?grant_type=refresh_token`, {
          method: 'POST',
          headers: { apikey: cloud.supabaseAnonKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: session.refresh_token })
        });
        if (!refreshed.ok) throw new Error('Sua sessão expirou. Saia e entre novamente.');
        session = await refreshed.json();
        sessionStorage.setItem(AUTH_KEY, JSON.stringify(session));
      }
      const response = await fetch(`${cloud.supabaseUrl.replace(/\/$/, '')}/rest/v1/site_menu?on_conflict=id`, {
        method: 'POST',
        headers: {
          apikey: cloud.supabaseAnonKey,
          Authorization: `Bearer ${session.access_token}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal'
        },
        body: JSON.stringify({ id: 1, payload: data })
      });
      if (!response.ok) throw new Error('O banco recusou a alteração. Confira o acesso administrativo e as políticas RLS.');
      return true;
    } catch (error) {
      console.error(error);
      showToast(error.message || 'Falha ao salvar no banco compartilhado.');
      return false;
    }
  }

  function escapeHtml(value = '') {
    return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  }

  function priceValue(value) {
    return Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function whatsappUrl(item) {
    const number = (data.whatsapp || '').replace(/\D/g, '');
    if (!number) return '';
    const text = encodeURIComponent(`Oi! Quero pedir ${item.name} (R$ ${priceValue(item.price)}).`);
    return `https://wa.me/${number}?text=${text}`;
  }

  function render() {
    const shopName = data.shopName.trim() || starter.shopName;
    $('#shop-title').innerHTML = `${escapeHtml(shopName).replace(/\s+/, '<br><em>')}<\/em>`;
    if (!shopName.includes(' ')) $('#shop-title').innerHTML = `${escapeHtml(shopName)}<br><em>Vitrine</em>`;
    $('#brand-name').textContent = shopName;
    document.title = `${shopName} | Vitrine de Produtos`;
    $('#shop-description').textContent = data.shopDescription || 'Conheça nossos produtos e encontre o que procura.';
    $('#footer-name').textContent = data.shopName;
    const categories = [...new Set(data.items.map((item) => item.category.trim()).filter(Boolean))];
    if (!categories.includes(activeCategory)) activeCategory = 'Todos';
    const allTabs = ['Todos', ...categories];
    tabs.innerHTML = allTabs.map((category) => `<button class="category-tab${category === activeCategory ? ' active' : ''}" type="button" data-category="${escapeHtml(category)}" aria-pressed="${category === activeCategory}">${escapeHtml(category)}</button>`).join('');
    const visible = data.items.filter((item) => activeCategory === 'Todos' || item.category.trim() === activeCategory);
    if (!visible.length) {
      grid.innerHTML = `<div class="empty-state"><span class="empty-icon">✳</span><h3>${data.items.length ? 'Ainda não há produtos por aqui' : 'A vitrine está sendo preparada'}</h3><p>${data.items.length ? 'Escolha outra categoria para ver mais.' : 'Volte em breve para conhecer os produtos da loja.'}</p></div>`;
      return;
    }
    grid.innerHTML = visible.map((item) => {
      const order = whatsappUrl(item);
      return `<article class="menu-card"><div class="item-photo">${item.photo ? `<img src="${item.photo}" alt="${escapeHtml(item.name)}" loading="lazy">` : '<span class="placeholder" aria-hidden="true">✳</span>'}</div><div class="item-info"><div class="item-top"><h3>${escapeHtml(item.name)}</h3><span class="item-price">R$ ${priceValue(item.price)}</span></div><p class="item-description">${escapeHtml(item.description || 'Consulte detalhes e disponibilidade.')}</p><span class="item-category">${escapeHtml(item.category)}</span>${order ? `<a class="order-link" href="${order}" target="_blank" rel="noopener">Consultar pelo WhatsApp ↗</a>` : ''}</div></article>`;
    }).join('');
  }

  function renderAdmin() {
    settingsForm.elements.shopName.value = data.shopName;
    settingsForm.elements.shopDescription.value = data.shopDescription;
    settingsForm.elements.whatsapp.value = data.whatsapp;
    $('#item-count').textContent = `(${data.items.length})`;
    const list = $('#admin-items');
    if (!data.items.length) {
      list.innerHTML = '<div class="admin-empty">Nenhum item cadastrado ainda.</div>';
      return;
    }
    list.innerHTML = data.items.map((item) => `<div class="admin-item"><div class="admin-thumb">${item.photo ? `<img src="${item.photo}" alt="">` : '✳'}</div><div class="admin-item-info"><strong>${escapeHtml(item.name)}</strong><span>${escapeHtml(item.category)} · R$ ${priceValue(item.price)}</span></div><div class="admin-item-actions"><button type="button" data-edit="${escapeHtml(item.id)}">Editar</button><button type="button" data-delete="${escapeHtml(item.id)}">Excluir</button></div></div>`).join('');
  }

  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2500);
  }

  function clearItemForm() {
    itemForm.reset();
    itemForm.elements.id.value = '';
    pendingPhoto = '';
    photoChanged = false;
    $('#photo-preview-wrap').hidden = true;
    $('#photo-preview').removeAttribute('src');
    $('#item-form-title').textContent = 'Adicionar produto';
    $('#save-item').innerHTML = 'Adicionar produto <span>→</span>';
    $('#cancel-edit').hidden = true;
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Não foi possível ler essa imagem.'));
      reader.onload = () => {
        const image = new Image();
        image.onerror = () => reject(new Error('Esse arquivo não parece ser uma imagem válida.'));
        image.onload = () => {
          const maxSide = 900;
          const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(image.width * scale);
          canvas.height = Math.round(image.height * scale);
          canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.78));
        };
        image.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  $('#admin-entry').addEventListener('click', () => {
    if (cloudEnabled ? Boolean(authSession()?.access_token) : sessionStorage.getItem('feito-por-aqui-admin') === 'sim') {
      renderAdmin();
      adminDialog.showModal();
    } else {
      $('#login-error').textContent = '';
      loginDialog.showModal();
    }
  });

  $('#login-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    let loggedIn = false;
    if (cloudEnabled) {
      try {
        const response = await fetch(`${cloud.supabaseUrl.replace(/\/$/, '')}/auth/v1/token?grant_type=password`, {
          method: 'POST',
          headers: { apikey: cloud.supabaseAnonKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: form.elements.username.value.trim(), password: form.elements.password.value })
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.msg || result.message || 'E-mail ou senha incorretos.');
        sessionStorage.setItem(AUTH_KEY, JSON.stringify(result));
        loggedIn = true;
      } catch (error) {
        $('#login-error').textContent = error.message;
      }
    } else if (form.elements.username.value === DEMO_LOGIN.username && form.elements.password.value === DEMO_LOGIN.password) {
      sessionStorage.setItem('feito-por-aqui-admin', 'sim');
      loggedIn = true;
    }
    if (loggedIn) {
      form.reset();
      loginDialog.close();
      renderAdmin();
      adminDialog.showModal();
    } else {
      $('#login-error').textContent = 'Usuário ou senha incorretos.';
    }
  });

  document.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => {
    const dialog = document.getElementById(button.dataset.close);
    dialog.close();
    if (dialog === adminDialog) clearItemForm();
  }));

  document.querySelectorAll('.dialog').forEach((dialog) => dialog.addEventListener('click', (event) => {
    if (event.target === dialog) {
      dialog.close();
      if (dialog === adminDialog) clearItemForm();
    }
  }));

  tabs.addEventListener('click', (event) => {
    const button = event.target.closest('[data-category]');
    if (!button) return;
    activeCategory = button.dataset.category;
    render();
  });

  settingsForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    data.shopName = settingsForm.elements.shopName.value.trim() || starter.shopName;
    data.shopDescription = settingsForm.elements.shopDescription.value.trim();
    data.whatsapp = settingsForm.elements.whatsapp.value.trim();
    if (await persist()) {
      render();
      showToast('Apresentação atualizada!');
    }
  });

  itemForm.elements.photo.addEventListener('change', async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Escolha um arquivo de imagem.');
      event.target.value = '';
      return;
    }
    try {
      pendingPhoto = await fileToDataUrl(file);
      photoChanged = true;
      $('#photo-preview').src = pendingPhoto;
      $('#photo-preview-wrap').hidden = false;
    } catch (error) {
      showToast(error.message);
    }
  });

  $('#remove-photo').addEventListener('click', () => {
    pendingPhoto = '';
    photoChanged = true;
    itemForm.elements.photo.value = '';
    $('#photo-preview').removeAttribute('src');
    $('#photo-preview-wrap').hidden = true;
  });

  itemForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = itemForm;
    const id = form.elements.id.value;
    const existing = data.items.find((item) => item.id === id);
    const item = {
      id: id || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())),
      name: form.elements.name.value.trim(),
      price: Number(form.elements.price.value),
      description: form.elements.description.value.trim(),
      category: form.elements.category.value.trim(),
      photo: photoChanged ? pendingPhoto : (existing ? existing.photo : '')
    };
    if (existing) data.items = data.items.map((current) => current.id === id ? item : current);
    else data.items.push(item);
    if (!(await persist())) return;
    clearItemForm();
    render();
    renderAdmin();
    showToast(existing ? 'Produto atualizado!' : 'Produto adicionado!');
  });

  $('#cancel-edit').addEventListener('click', clearItemForm);
  $('#admin-items').addEventListener('click', async (event) => {
    const editId = event.target.dataset.edit;
    const deleteId = event.target.dataset.delete;
    if (editId) {
      const item = data.items.find((entry) => entry.id === editId);
      if (!item) return;
      itemForm.elements.id.value = item.id;
      itemForm.elements.name.value = item.name;
      itemForm.elements.price.value = item.price;
      itemForm.elements.description.value = item.description;
      itemForm.elements.category.value = item.category;
      pendingPhoto = item.photo || '';
      photoChanged = false;
      if (pendingPhoto) {
        $('#photo-preview').src = pendingPhoto;
        $('#photo-preview-wrap').hidden = false;
      }
      $('#item-form-title').textContent = 'Editar item';
      $('#save-item').innerHTML = 'Salvar alterações <span>→</span>';
      $('#cancel-edit').hidden = false;
      itemForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (deleteId) {
      const item = data.items.find((entry) => entry.id === deleteId);
      if (!item || !window.confirm(`Excluir “${item.name}” da vitrine?`)) return;
      data.items = data.items.filter((entry) => entry.id !== deleteId);
      if (await persist()) {
        render();
        renderAdmin();
        showToast('Produto removido.');
      }
    }
  });

  $('#logout-button').addEventListener('click', () => {
    sessionStorage.removeItem('feito-por-aqui-admin');
    sessionStorage.removeItem(AUTH_KEY);
    clearItemForm();
    adminDialog.close();
    showToast('Você saiu da área do vendedor.');
  });

  if (cloudEnabled) {
    $('.demo-note').hidden = true;
    $('.security-note').textContent = 'Acesso administrativo protegido pela autenticação do Supabase.';
    $('.dialog label').firstChild.textContent = 'E-mail do administrador';
    $('#login-form [name="username"]').type = 'email';
    $('#login-form [name="username"]').autocomplete = 'email';
  } else {
    $('#demo-banner').hidden = false;
  }
  loadData().then((loaded) => { data = loaded; render(); });
})();
