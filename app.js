async function api(path, opts = {}) {
  const res = await fetch(path, Object.assign({ credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } }, opts));
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) return res.json();
  return res.text();
}

async function getMe() { try { const r = await api('/api/me'); return r.user; } catch(e) { return null; } }

document.addEventListener('DOMContentLoaded', () => {
  const loginForm = document.querySelector('#login-form');
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(loginForm);
      const username = fd.get('username');
      const password = fd.get('password');
      const r = await api('/api/login', { method: 'POST', body: JSON.stringify({ username, password }) });
      if (r.error) return alert(r.error);
      window.location.href = '/';
    });
  }

  const regForm = document.querySelector('#register-form');
  if (regForm) {
    regForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(regForm);
      const username = fd.get('username');
      const password = fd.get('password');
      const r = await api('/api/register', { method: 'POST', body: JSON.stringify({ username, password }) });
      if (r.error) return alert(r.error);
      window.location.href = '/';
    });
  }

  const logoutBtn = document.querySelector('#logout');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => { await api('/api/logout', { method: 'POST' }); window.location.href = '/'; });
  }

  const topicsList = document.querySelector('#topics-list');
  if (topicsList) {
    loadTopics();
    const createForm = document.querySelector('#create-topic');
    if (createForm) {
      createForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(createForm);
        const title = fd.get('title');
        const content = fd.get('content');
        const r = await api('/api/topics', { method: 'POST', body: JSON.stringify({ title, content }) });
        if (r.error) return alert(r.error);
        loadTopics();
        createForm.reset();
      });
    }
  }

  const postsContainer = document.querySelector('#posts');
  if (postsContainer) {
    const params = new URLSearchParams(location.search);
    const id = params.get('id');
    loadTopic(id);
    startTopicPolling(id);
    const postForm = document.querySelector('#post-form');
    if (postForm) {
      postForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(postForm);
        const content = fd.get('content');
        const r = await api(`/api/topics/${id}/posts`, { method: 'POST', body: JSON.stringify({ content }) });
        if (r.error) return alert(r.error);
        loadTopic(id);
        postForm.reset();
      });
      const textarea = postForm.querySelector('textarea');
      if (textarea) {
        textarea.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' && !ev.shiftKey) {
            ev.preventDefault();
            if (typeof postForm.requestSubmit === 'function') postForm.requestSubmit();
            else postForm.dispatchEvent(new Event('submit', { cancelable: true }));
          }
        });
      }
    }
  }
  (async function renderHotbarAvatar() {
    try {
      const me = await api('/api/me');
      const user = me && me.user;
      if (!user) return;
      window.USERNAME = user.username;
      const hotbar = document.querySelector('.hotbar-actions');
      if (!hotbar) return;
      const existing = document.querySelector('.hotbar-avatar');
      if (existing) existing.remove();
      const avatar = document.createElement('div');
      avatar.className = 'hotbar-avatar small';
      avatar.title = user.username;
      const displayName = user.display_name || user.username;
      avatar.textContent = displayName.slice(0,2).toUpperCase();
      const nameLabel = document.createElement('span');
      nameLabel.className = 'hotbar-display';
      nameLabel.textContent = displayName;
      avatar.addEventListener('click', (e) => { e.preventDefault(); showProfile(user.username); });
      hotbar.appendChild(avatar);
      hotbar.appendChild(nameLabel);
    } catch (e) {
      
    }
  })();
  // Messages link active handling: nothing complex here, messages page has its own script
  document.addEventListener('click', (e) => {
    const t = e.target;
    if (t.matches('.profile-link')) {
      e.preventDefault();
      const username = t.dataset.username;
      showProfile(username);
    }
  });

  // Notifications panel: open/close and load inbox messages
  const notifBtn = document.getElementById('notificationsBtn');
  let notifPanel = null;
  async function loadNotifications() {
    try {
      const rows = await api('/api/messages/inbox');
      return rows;
    } catch (e) { return []; }
  }
  async function renderNotifications() {
    const items = await loadNotifications();
    // update badge
    const badge = document.getElementById('notifBadge');
    if (badge) {
      const unread = (items || []).filter(i => !i.is_read).length;
      if (unread > 0) { badge.style.display = 'inline-block'; badge.textContent = unread; } else { badge.style.display = 'none'; }
    }
    if (!notifPanel) return;
    const list = notifPanel.querySelector('.list');
    list.innerHTML = '';
    if (!items || items.length === 0) { list.innerHTML = '<div style="padding:12px;opacity:0.8">Нет уведомлений</div>'; return; }
    items.forEach(it => {
      const row = document.createElement('div'); row.className = 'item';
      const av = document.createElement('div'); av.className = 'avatar'; av.textContent = (it.sender_display||it.sender||'??').slice(0,2).toUpperCase();
      const body = document.createElement('div'); body.style.flex = '1 1 auto';
      const title = document.createElement('div'); title.className = 'title'; title.textContent = it.sender_display ? (it.sender_display + ' — сообщение') : (it.sender + ' — сообщение');
      const content = document.createElement('div'); content.textContent = it.content; content.style.marginTop = '6px'; content.style.color = 'rgba(255,255,255,0.9)';
      const meta = document.createElement('div'); meta.className = 'meta'; meta.textContent = it.created_at;
      body.appendChild(title); body.appendChild(content); body.appendChild(meta);
      row.appendChild(av); row.appendChild(body);
      row.addEventListener('click', async () => {
        // Mark thread as read first, then refresh notifications and open chat
        try { await api('/api/messages/thread/'+encodeURIComponent(it.sender)+'/read', { method: 'POST' }); } catch(e) {}
        try { if (typeof window.renderNotifications === 'function') await window.renderNotifications(); } catch(e) {}
        if (notifPanel) { notifPanel.remove(); notifPanel = null; }
        openChatWith(it.sender, it.sender_display || it.sender);
      });
      list.appendChild(row);
    });
  }
  // expose for other modules (openChatWith) to refresh badge
  window.renderNotifications = renderNotifications;
  function closeNotif() { if (notifPanel) { notifPanel.remove(); notifPanel = null; } }
  if (notifBtn) {
    notifBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (notifPanel) { closeNotif(); return; }
      notifPanel = document.createElement('div'); notifPanel.className = 'notifications-panel';
      const head = document.createElement('div'); head.className = 'panel-head'; head.textContent = 'Переписки';
      const list = document.createElement('div'); list.className = 'list';
      const footer = document.createElement('div'); footer.className = 'panel-footer';
      const showAll = document.createElement('a'); showAll.href = '/messages.html'; showAll.textContent = 'Показать все'; showAll.className = 'hotbar-button';
      const write = document.createElement('a'); write.href = '/messages.html'; write.textContent = 'Написать'; write.className = 'hotbar-button';
      footer.appendChild(showAll); footer.appendChild(write);
      notifPanel.appendChild(head); notifPanel.appendChild(list); notifPanel.appendChild(footer);
      document.body.appendChild(notifPanel);
      // position under button
      const rect = notifBtn.getBoundingClientRect();
      notifPanel.style.top = (rect.bottom + 8) + 'px';
      notifPanel.style.left = Math.max(8, rect.right - notifPanel.offsetWidth) + 'px';
      await renderNotifications();
    });
    // update badge initially
    (async ()=>{ await renderNotifications(); })();
  }
  // close on outside click
  document.addEventListener('click', (e)=>{ if (!e.target.closest('.notifications-panel') && !e.target.closest('#notificationsBtn')) closeNotif(); });
});

async function loadTopics() {
  const r = await api('/api/topics');
  const el = document.querySelector('#topics-list');
  el.innerHTML = '';
  r.forEach(t => {
    const item = document.createElement('div');
    const a = document.createElement('a');
    a.href = `/topic.html?id=${t.id}`;
    a.textContent = t.title;
    a.className = 'hotbar-button';
    const meta = document.createElement('span');
    meta.style.marginLeft = '8px';
    const author = document.createElement('a');
    author.href = '#';
    const display = t.display_name || t.author;
    author.textContent = `by ${display}`;
    author.className = 'profile-link';
    author.dataset.username = t.author;
    const replies = document.createElement('span');
    replies.style.marginLeft = '8px';
    replies.textContent = `(${t.replies} replies)`;
    meta.appendChild(author);
    meta.appendChild(replies);
    item.appendChild(a);
    item.appendChild(meta);
    el.appendChild(item);
  });
}

async function loadTopic(id) {
  const r = await api(`/api/topics/${id}`);
  document.querySelector('#topic-title').textContent = r.topic.title;
  const container = document.querySelector('#posts');
  const shouldScroll = (container.scrollTop + container.clientHeight) >= (container.scrollHeight - 80);
  container.innerHTML = '';
  r.posts.forEach(p => {
    const d = document.createElement('div');
    d.className = 'message';
    const avatar = document.createElement('div');
    avatar.className = 'avatar';
    const authorDisplay = p.display_name || p.author;
    avatar.textContent = authorDisplay.slice(0,2).toUpperCase();
    const bubble = document.createElement('div');
    bubble.className = 'bubble' + (p.author === (window.USERNAME || '') ? ' me' : '');
    const authorLine = document.createElement('div');
    authorLine.className = 'post-author';
    const authorLink = document.createElement('a');
    authorLink.href = '#';
    authorLink.className = 'profile-link';
    authorLink.dataset.username = p.author;
    authorLink.textContent = authorDisplay;
    authorLine.appendChild(authorLink);
    const contentDiv = document.createElement('div');
    contentDiv.className = 'post-content';
    contentDiv.textContent = p.content;
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = p.created_at;
    bubble.appendChild(authorLine);
    bubble.appendChild(contentDiv);
    bubble.appendChild(meta);
    d.appendChild(avatar);
    d.appendChild(bubble);
    container.appendChild(d);
  });
  if (shouldScroll) container.scrollTop = container.scrollHeight;
}

function startTopicPolling(id) {
  stopTopicPolling();
  window.topicPoll = setInterval(() => { loadTopic(id).catch(()=>{}); }, 3000);
}

function stopTopicPolling() {
  if (window.topicPoll) { clearInterval(window.topicPoll); window.topicPoll = null; }
}

async function showProfile(username) {
  try {
    const info = await api(`/api/users/${encodeURIComponent(username)}`);
    let modal = document.querySelector('.profile-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.className = 'profile-modal';
      modal.innerHTML = `
        <div class="modal-overlay"></div>
        <div class="modal-content">
          <button class="modal-close">×</button>
          <div class="modal-body"></div>
        </div>`;
      document.body.appendChild(modal);
      modal.querySelector('.modal-close').addEventListener('click', () => { modal.remove(); });
      modal.querySelector('.modal-overlay').addEventListener('click', () => { modal.remove(); });
    }
    const isMe = window.USERNAME && window.USERNAME === info.username;
    const body = modal.querySelector('.modal-body');
    body.innerHTML = '';
    const title = document.createElement('h3'); title.textContent = info.display_name || info.username; body.appendChild(title);
    const created = document.createElement('p'); created.textContent = `Зарегистрирован: ${info.created_at}`; body.appendChild(created);
    const stats = document.createElement('p'); stats.textContent = `Тем: ${info.topics} · Постов: ${info.posts}`; body.appendChild(stats);
    const bio = document.createElement('p'); bio.textContent = info.bio || ''; body.appendChild(bio);

    if (isMe) {
      const hr = document.createElement('hr'); body.appendChild(hr);
      const form = document.createElement('form');
      form.innerHTML = `
        <label style="display:block;margin:8px 0 4px">Логин (не редактируется)</label>
        <input name="username" value="${escapeHtml(info.username)}" style="width:100%;padding:8px;border-radius:6px;margin-bottom:6px" disabled>
        <label style="display:block;margin:8px 0 4px">Отображаемое имя</label>
        <input name="display_name" maxlength="25" value="${escapeHtml(info.display_name||'')}" style="width:100%;padding:8px;border-radius:6px;margin-bottom:6px">
        <label style="display:block;margin:8px 0 4px">Описание</label>
        <textarea name="bio" style="width:100%;min-height:80px;padding:8px;border-radius:6px">${escapeHtml(info.bio||'')}</textarea>
        <div style="display:flex;gap:8px;margin-top:8px">
          <button class="hotbar-button" type="submit">Сохранить</button>
          <button class="hotbar-button" id="modal-logout" type="button">Выйти</button>
        </div>`;
      body.appendChild(form);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const displayNameNew = fd.get('display_name');
        const bioNew = fd.get('bio');
        if (displayNameNew && displayNameNew.length > 25) return alert('Отображаемое имя не должно быть длиннее 25 символов');
        const r = await api('/api/users/me', { method: 'PUT', body: JSON.stringify({ display_name: displayNameNew, bio: bioNew }) });
        if (r && r.error) return alert(r.error);
        if (r && r.user) {
          window.USERNAME = r.user.username;
          const avatar = document.querySelector('.hotbar-avatar');
          if (avatar) avatar.textContent = (r.user.display_name || window.USERNAME).slice(0,2).toUpperCase();
          title.textContent = r.user.display_name || r.user.username;
          bio.textContent = r.user.bio || '';
          alert('Профиль обновлён');
        }
      });
      const bioTa = form.querySelector('textarea[name="bio"]');
      if (bioTa) {
        function autosize(el){ el.style.height = 'auto'; el.style.height = (el.scrollHeight) + 'px'; }
        autosize(bioTa);
        bioTa.addEventListener('input', () => autosize(bioTa));
      }
      const logoutBtn = form.querySelector('#modal-logout');
      logoutBtn.addEventListener('click', async () => {
        await api('/api/logout', { method: 'POST' });
        window.location.href = '/';
      });
    } else {
      const actions = document.createElement('div'); actions.style.marginTop = '8px';
      const msgBtn = document.createElement('button');
      msgBtn.className = 'hotbar-button';
      msgBtn.textContent = 'Написать сообщение';
      msgBtn.addEventListener('click', (e) => { e.preventDefault(); openChatWith(info.username, info.display_name || info.username); });
      actions.appendChild(msgBtn);
      body.appendChild(actions);
    }
  } catch (e) {
    alert('Не удалось загрузить профиль');
  }
}

function escapeHtml(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

// Open chat modal with a user
async function openChatWith(username, displayName) {
  let modal = document.querySelector('.chat-modal');
  if (modal) modal.remove();
  modal = document.createElement('div');
  modal.className = 'profile-modal chat-modal';
  modal.innerHTML = `
    <div class="modal-overlay"></div>
    <div class="modal-content" style="width:560px; max-width:95%;">
      <button class="modal-close">×</button>
      <div class="modal-body" style="padding:0">
        <div style="padding:16px; border-bottom:1px solid rgba(255,255,255,0.04)">
          <h3 style="margin:0">${escapeHtml(displayName||username)}</h3>
        </div>
        <div class="chat-messages" style="max-height:360px; overflow:auto; padding:12px; display:flex; flex-direction:column; gap:8px;"></div>
        <div style="padding:12px; border-top:1px solid rgba(255,255,255,0.04)">
          <form id="chat-form">
            <textarea name="content" required style="width:100%; min-height:60px; padding:8px; border-radius:6px"></textarea>
            <div style="margin-top:8px; display:flex; gap:8px; justify-content:flex-end">
              <button class="hotbar-button" type="submit">Отправить</button>
            </div>
          </form>
        </div>
      </div>
    </div>`;
  document.body.appendChild(modal);
  modal.querySelector('.modal-close').addEventListener('click', () => { modal.remove(); });
  modal.querySelector('.modal-overlay').addEventListener('click', () => { modal.remove(); });

  const messagesEl = modal.querySelector('.chat-messages');
  async function loadThread(){
    const r = await api('/api/messages/thread/'+encodeURIComponent(username));
    messagesEl.innerHTML = '';
    if (!Array.isArray(r) || r.length === 0) messagesEl.innerHTML = '<p style="opacity:0.8">Пусто</p>';
    (r||[]).forEach(m => {
      const el = document.createElement('div');
      el.style.alignSelf = (m.sender === (window.USERNAME||'')) ? 'flex-end' : 'flex-start';
      el.style.maxWidth = '80%';
      el.style.background = (m.sender === (window.USERNAME||'')) ? 'linear-gradient(180deg, rgba(255,255,255,0.06), rgba(255,255,255,0.03))' : 'rgba(255,255,255,0.03)';
      el.style.padding = '8px';
      el.style.borderRadius = '10px';
      const who = document.createElement('div'); who.style.fontWeight='600'; who.textContent = m.sender === (window.USERNAME||'') ? 'Вы' : (m.sender);
      const content = document.createElement('div'); content.textContent = m.content; content.style.marginTop='6px';
      const meta = document.createElement('div'); meta.className='meta'; meta.textContent = m.created_at;
      el.appendChild(who); el.appendChild(content); el.appendChild(meta);
      messagesEl.appendChild(el);
    });
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }
  await loadThread();
  // mark thread messages as read (messages sent TO current user by this other user)
  try {
    await api('/api/messages/thread/'+encodeURIComponent(username)+'/read', { method: 'POST' });
    if (typeof window.renderNotifications === 'function') await window.renderNotifications();
  } catch (e) { }
  const form = modal.querySelector('#chat-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const content = fd.get('content');
    if (!content) return;
    const s = await api('/api/messages/send', { method: 'POST', body: JSON.stringify({ to: username, content }) });
    if (s && s.error) return alert(s.error);
    form.reset();
    await loadThread();
  });
}
