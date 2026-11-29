(() => {
  'use strict';

  // Sem configuração de nuvem, o site usa apenas o armazenamento local de demonstração.
  const STORAGE_KEY = 'feito-por-aqui-cardapio-v1';
  const cloud = window.MENU_CONFIG || {};
  const cloudEnabled = Boolean(cloud.supabaseUrl && cloud.supabaseAnonKey && cloud.supabaseAnonKey !== 'SUA_PUBLISHABLE_KEY');
  const DEMO_LOGIN = { username: 'lojista', password: 'vitrine123' };
  const starter = {
    shopName: 'Sua Loja',
    shopDescription: 'Conheça nossos produtos e encontre o que procura.',
    whatsapp: '',
    categories: [],
    items: []
  };

  const $ = (selector) => document.querySelector(selector);
  const tabs = $('#category-tabs');
  const grid = $('#menu-grid');
  const loginDialog = $('#login-dialog');
  const adminDialog = $('#admin-dialog');
  const storeDialog = $('#store-dialog');
  const labelsDialog = $('#labels-dialog');
  const itemForm = $('#item-form');
  const settingsForm = $('#settings-form');
  const labelForm = $('#label-form');
  let data = structuredClone(starter);
  let isAdminMode = sessionStorage.getItem('feito-por-aqui-admin') === 'sim';
  let activeCategory = 'Todos';
  let pendingPhoto = '';
  let photoChanged = false;
  let toastTimer;

  function readLocalData() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved && Array.isArray(saved.items)) return { ...starter, ...saved, categories: Array.isArray(saved.categories) ? saved.categories : [] };
    } catch (error) {
      console.warn('Não foi possível ler o cardápio salvo.', error);
    }
    return structuredClone(starter);
  }

  async function loadData() {
    const local = readLocalData();
    if (!cloudEnabled) return local;
    try {
      const response = await fetch(`${cloud.supabaseUrl.replace(/\/$/, '')}/rest/v1/site_menu?id=eq.1&select=payload`, {
        headers: { apikey: cloud.supabaseAnonKey }
      });
      if (!response.ok) throw new Error('Não foi possível carregar a vitrine compartilhada.');
      const rows = await response.json();
      if (rows[0]?.payload && Array.isArray(rows[0].payload.items)) return { ...starter, ...rows[0].payload, categories: Array.isArray(rows[0].payload.categories) ? rows[0].payload.categories : [] };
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
    try {
      const response = await fetch(`${cloud.supabaseUrl.replace(/\/$/, '')}/rest/v1/site_menu?on_conflict=id`, {
        method: 'POST',
        headers: {
          apikey: cloud.supabaseAnonKey,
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

  function formatPhoneNumber(value) {
    const digits = String(value || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.startsWith('55') && digits.length >= 12) {
      const area = digits.slice(2, 4);
      const local = digits.slice(4);
      return `+55 (${area}) ${local.slice(0, -4)}-${local.slice(-4)}`;
    }
    return `+${digits}`;
  }

  function categoryNames() {
    const names = [...(data.categories || []), ...data.items.map((item) => item.category || '')]
      .map((name) => String(name).trim()).filter(Boolean);
    return names.filter((name, index) => names.findIndex((entry) => entry.toLocaleLowerCase() === name.toLocaleLowerCase()) === index);
  }

  function updateCategoryPicker(selected = itemForm.elements.category.value) {
    const picker = itemForm.elements.category;
    const categories = categoryNames();
    const placeholder = categories.length ? 'Selecione um rótulo' : 'Crie um rótulo primeiro';
    picker.innerHTML = `<option value="" disabled>${placeholder}</option>${categories.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('')}`;
    picker.value = categories.includes(selected) ? selected : '';
  }

  function render() {
    document.body.classList.toggle('admin-mode', isAdminMode);
    $('#add-product-fab').hidden = !isAdminMode;
    $('#edit-store-button').hidden = !isAdminMode;
    $('#manage-labels-button').hidden = !isAdminMode;
    $('#admin-entry').innerHTML = isAdminMode ? 'Sair da edição <span aria-hidden="true">↗</span>' : 'Área da loja <span aria-hidden="true">↗</span>';
    const shopName = data.shopName.trim() || starter.shopName;
    $('#shop-title').innerHTML = `${escapeHtml(shopName).replace(/\s+/, '<br><em>')}<\/em>`;
    if (!shopName.includes(' ')) $('#shop-title').textContent = shopName;
    $('#brand-name').textContent = shopName;
    document.title = `${shopName} | Vitrine de Produtos`;
    $('#shop-description').textContent = data.shopDescription || 'Conheça nossos produtos e encontre o que procura.';
    $('#footer-name').textContent = data.shopName;
    const whatsappDigits = (data.whatsapp || '').replace(/\D/g, '');
    const whatsappContact = $('#shop-whatsapp');
    whatsappContact.hidden = !whatsappDigits;
    if (whatsappDigits) {
      whatsappContact.href = `https://wa.me/${whatsappDigits}`;
      $('#shop-whatsapp-number').textContent = formatPhoneNumber(whatsappDigits);
    }
    const categories = categoryNames();
    if (!categories.includes(activeCategory)) activeCategory = 'Todos';
    const allTabs = ['Todos', ...categories];
    updateCategoryPicker();
    tabs.innerHTML = allTabs.map((category) => `<button class="category-tab${category === activeCategory ? ' active' : ''}" type="button" data-category="${escapeHtml(category)}" aria-pressed="${category === activeCategory}">${escapeHtml(category)}</button>`).join('');
    const visible = data.items.filter((item) => activeCategory === 'Todos' || (item.category || '').trim() === activeCategory);
    if (!visible.length) {
      grid.innerHTML = `<div class="empty-state"><span class="empty-icon">✳</span><h3>${data.items.length ? 'Ainda não há produtos por aqui' : 'A vitrine está sendo preparada'}</h3><p>${data.items.length ? 'Escolha outra categoria para ver mais.' : 'Volte em breve para conhecer os produtos da loja.'}</p></div>`;
      return;
    }
    grid.innerHTML = visible.map((item) => {
      const order = whatsappUrl(item);
      const productControls = isAdminMode ? `<div class="product-actions"><button class="product-edit" type="button" data-edit-product="${escapeHtml(item.id)}" aria-label="Editar ${escapeHtml(item.name)}" title="Editar produto"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 5 5 5M4 20l4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20Z"/></svg></button><button class="product-delete" type="button" data-delete-product="${escapeHtml(item.id)}" aria-label="Remover ${escapeHtml(item.name)}" title="Remover produto"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3"/></svg></button></div>` : '';
      const itemLabel = item.category ? `<span class="item-category">${escapeHtml(item.category)}</span>` : '';
      return `<article class="menu-card"><div class="item-photo">${item.photo ? `<img src="${item.photo}" alt="${escapeHtml(item.name)}" loading="lazy">` : '<span class="placeholder" aria-hidden="true">✳</span>'}${productControls}</div><div class="item-info"><div class="item-top"><h3>${escapeHtml(item.name)}</h3><span class="item-price">R$ ${priceValue(item.price)}</span></div><p class="item-description">${escapeHtml(item.description || 'Consulte detalhes e disponibilidade.')}</p>${itemLabel}${order ? `<a class="order-link" href="${order}" target="_blank" rel="noopener">Consultar pelo WhatsApp ↗</a>` : ''}</div></article>`;
    }).join('');
  }

  function renderAdmin() {
    settingsForm.elements.shopName.value = data.shopName;
    settingsForm.elements.shopDescription.value = data.shopDescription || '';
    settingsForm.elements.whatsapp.value = data.whatsapp || '';
    $('.admin-bottom > span').textContent = cloudEnabled ? 'As alterações são compartilhadas com os clientes.' : 'Os dados ficam neste dispositivo.';
    $('#item-count').textContent = `(${data.items.length})`;
    updateCategoryPicker();
    const labels = categoryNames();
    $('#label-list').innerHTML = labels.length ? labels.map((name) => `<span class="label-chip"><span>${escapeHtml(name)}</span><button class="label-delete" type="button" data-delete-label="${escapeHtml(name)}" aria-label="Remover rótulo ${escapeHtml(name)}" title="Remover rótulo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3"/></svg></button></span>`).join('') : '<span class="admin-empty">Nenhum rótulo criado ainda.</span>';
    const list = $('#admin-items');
    if (!data.items.length) {
      list.innerHTML = '<div class="admin-empty">Nenhum item cadastrado ainda.</div>';
      return;
    }
    list.innerHTML = data.items.map((item) => `<div class="admin-item"><div class="admin-thumb">${item.photo ? `<img src="${item.photo}" alt="">` : '✳'}</div><div class="admin-item-info"><strong>${escapeHtml(item.name)}</strong><span>${escapeHtml(item.category || 'Sem rótulo')} · R$ ${priceValue(item.price)}</span></div><div class="admin-item-actions"><button type="button" data-edit="${escapeHtml(item.id)}">Editar</button><button type="button" data-delete="${escapeHtml(item.id)}">Excluir</button></div></div>`).join('');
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

  function startProductEdit(id, openDialog = false) {
    const item = data.items.find((entry) => entry.id === id);
    if (!item) return;
    if (openDialog) {
      clearItemForm();
      renderAdmin();
      adminDialog.showModal();
    }
    itemForm.elements.id.value = item.id;
    itemForm.elements.name.value = item.name;
    itemForm.elements.price.value = item.price;
    itemForm.elements.description.value = item.description;
    updateCategoryPicker(item.category || '');
    pendingPhoto = item.photo || '';
    photoChanged = false;
    if (pendingPhoto) {
      $('#photo-preview').src = pendingPhoto;
      $('#photo-preview-wrap').hidden = false;
    } else {
      $('#photo-preview').removeAttribute('src');
      $('#photo-preview-wrap').hidden = true;
    }
    $('#item-form-title').textContent = 'Editar produto';
    $('#save-item').innerHTML = 'Salvar alterações <span>→</span>';
    $('#cancel-edit').hidden = false;
    itemForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
    if (isAdminMode) {
      isAdminMode = false;
      sessionStorage.removeItem('feito-por-aqui-admin');
      render();
    } else {
      $('#login-error').textContent = '';
      loginDialog.showModal();
    }
  });

  $('#login-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (form.elements.username.value === DEMO_LOGIN.username && form.elements.password.value === DEMO_LOGIN.password) {
      sessionStorage.setItem('feito-por-aqui-admin', 'sim');
      isAdminMode = true;
      form.reset();
      loginDialog.close();
      render();
    } else {
      $('#login-error').textContent = 'Usuário ou senha incorretos.';
    }
  });

  $('#add-product-fab').addEventListener('click', () => {
    clearItemForm();
    renderAdmin();
    adminDialog.showModal();
    itemForm.scrollIntoView({ block: 'start' });
  });

  $('#edit-store-button').addEventListener('click', () => {
    renderAdmin();
    storeDialog.showModal();
  });

  function openLabelsDialog() {
    renderAdmin();
    labelForm.reset();
    labelsDialog.showModal();
  }

  $('#manage-labels-button').addEventListener('click', openLabelsDialog);
  $('#create-label-from-product').addEventListener('click', openLabelsDialog);

  labelForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = labelForm.elements.labelName.value.trim();
    if (!name) return;
    if (categoryNames().some((label) => label.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      showToast('Esse rótulo já existe.');
      return;
    }
    const previousCategories = data.categories;
    data.categories = [...(data.categories || []), name];
    if (await persist()) {
      render();
      renderAdmin();
      updateCategoryPicker(name);
      labelForm.reset();
      labelsDialog.close();
      showToast('Rótulo criado!');
    } else {
      data.categories = previousCategories;
    }
  });

  $('#label-list').addEventListener('click', async (event) => {
    const button = event.target.closest('[data-delete-label]');
    if (!button) return;
    const name = button.dataset.deleteLabel;
    const assigned = data.items.filter((item) => (item.category || '').toLocaleLowerCase() === name.toLocaleLowerCase());
    const prompt = assigned.length
      ? `Remover o rótulo “${name}”? ${assigned.length} produto(s) ficarão sem rótulo.`
      : `Remover o rótulo “${name}”?`;
    if (!window.confirm(prompt)) return;
    const previousCategories = data.categories;
    const previousItems = data.items;
    data.categories = (data.categories || []).filter((label) => label.toLocaleLowerCase() !== name.toLocaleLowerCase());
    data.items = data.items.map((item) => (item.category || '').toLocaleLowerCase() === name.toLocaleLowerCase() ? { ...item, category: '' } : item);
    if (await persist()) {
      render();
      renderAdmin();
      showToast('Rótulo removido.');
    } else {
      data.categories = previousCategories;
      data.items = previousItems;
    }
  });

  document.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => {
    const dialog = document.getElementById(button.dataset.close);
    dialog.close();
    if (dialog === adminDialog) clearItemForm();
  }));

  document.querySelectorAll('.dialog').forEach((dialog) => dialog.addEventListener('click', (event) => {
    if (event.target === dialog && dialog === loginDialog) {
      dialog.close();
    }
  }));

  [adminDialog, storeDialog].forEach((dialog) => dialog.addEventListener('cancel', (event) => event.preventDefault()));

  tabs.addEventListener('click', (event) => {
    const button = event.target.closest('[data-category]');
    if (!button) return;
    activeCategory = button.dataset.category;
    render();
  });

  grid.addEventListener('click', async (event) => {
    const editButton = event.target.closest('[data-edit-product]');
    if (editButton && isAdminMode) {
      startProductEdit(editButton.dataset.editProduct, true);
      return;
    }
    const button = event.target.closest('[data-delete-product]');
    if (!button || !isAdminMode) return;
    const productId = button.dataset.deleteProduct;
    const product = data.items.find((item) => item.id === productId);
    if (!product || !window.confirm(`Remover “${product.name}” da vitrine?`)) return;
    const previousItems = data.items;
    data.items = data.items.filter((item) => item.id !== productId);
    if (await persist()) {
      render();
      renderAdmin();
      showToast('Produto removido.');
    } else {
      data.items = previousItems;
      render();
    }
  });

  settingsForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    data.shopName = settingsForm.elements.shopName.value.trim() || starter.shopName;
    data.shopDescription = settingsForm.elements.shopDescription.value.trim();
    data.whatsapp = settingsForm.elements.whatsapp.value.trim();
    if (await persist()) {
      render();
      storeDialog.close();
      showToast('Dados da loja atualizados!');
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
    const editButton = event.target.closest('[data-edit]');
    const deleteButton = event.target.closest('[data-delete]');
    const editId = editButton?.dataset.edit;
    const deleteId = deleteButton?.dataset.delete;
    if (editId) {
      startProductEdit(editId);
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
    isAdminMode = false;
    clearItemForm();
    adminDialog.close();
    render();
    showToast('Você saiu da área da loja.');
  });

  if (!cloudEnabled) $('#demo-banner').hidden = false;
  loadData().then((loaded) => { data = loaded; render(); });
})();
