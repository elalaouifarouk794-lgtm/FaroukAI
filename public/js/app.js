const app = {
  state: {
    user: null,
    agents: [],
    chats: [],
    activeAgentId: 'agent-research',
    activeChatId: null,
    attachedFile: null,
    authMode: 'login',
    analyticsChart: null
  },

  async init() {
    this.bindEvents();
    const token = api.getToken();
    if (!token) {
      this.showAuth();
      return;
    }

    try {
      const { user } = await api.request('/auth/me');
      this.state.user = user;
      this.applyTheme(user.theme || 'dark');
      await this.loadWorkspaceData();
      this.showApp();
    } catch (err) {
      api.clearToken();
      this.showAuth();
    }
  },

  bindEvents() {
    // Auth Tabs
    document.getElementById('tab-login').onclick = () => this.switchAuthMode('login');
    document.getElementById('tab-register').onclick = () => this.switchAuthMode('register');

    // Auth Submit
    document.getElementById('auth-form').onsubmit = async (e) => {
      e.preventDefault();
      const email = document.getElementById('auth-email').value;
      const password = document.getElementById('auth-password').value;
      const name = document.getElementById('auth-name').value;
      const errBox = document.getElementById('auth-error');
      errBox.classList.add('hidden');

      try {
        const endpoint = this.state.authMode === 'login' ? '/auth/login' : '/auth/register';
        const body = this.state.authMode === 'login' ? { email, password } : { name, email, password };
        const { token, user } = await api.request(endpoint, {
          method: 'POST',
          body: JSON.stringify(body)
        });
        api.setToken(token);
        this.state.user = user;
        this.applyTheme(user.theme || 'dark');
        await this.loadWorkspaceData();
        this.showApp();
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    };

    // Sidebar Navigation
    document.querySelectorAll('.nav-item').forEach(btn => {
      btn.onclick = () => {
        this.navigate(btn.dataset.view);
        document.getElementById('sidebar').classList.remove('open');
      };
    });

    document.getElementById('mobile-menu-btn').onclick = () => {
      document.getElementById('sidebar').classList.toggle('open');
    };

    document.getElementById('new-chat-btn').onclick = () => {
      this.startNewChat(this.state.activeAgentId);
    };

    // Theme Toggles
    const toggleTheme = async () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      this.applyTheme(next);
      if (this.state.user) {
        await api.request('/auth/profile', {
          method: 'PUT',
          body: JSON.stringify({ theme: next })
        });
      }
    };
    document.getElementById('theme-toggle-btn').onclick = toggleTheme;
    document.getElementById('mobile-theme-btn').onclick = toggleTheme;

    // Chat Agent Selector
    document.getElementById('chat-agent-selector').onchange = (e) => {
      this.selectAgent(e.target.value);
    };

    document.getElementById('clear-chat-btn').onclick = () => {
      this.startNewChat(this.state.activeAgentId);
    };

    // File Upload
    document.getElementById('chat-file-input').onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const formData = new FormData();
      formData.append('file', file);
      try {
        const uploaded = await api.request('/chat/upload', {
          method: 'POST',
          body: formData
        });
        this.state.attachedFile = uploaded;
        document.getElementById('attached-file-name').textContent = uploaded.filename;
        document.getElementById('attached-file-pill').classList.remove('hidden');
      } catch (err) {
        alert('File upload error: ' + err.message);
      }
    };

    document.getElementById('clear-file-btn').onclick = () => {
      this.state.attachedFile = null;
      document.getElementById('chat-file-input').value = '';
      document.getElementById('attached-file-pill').classList.add('hidden');
    };

    // Chat Input Enter Key & Submit
    const chatInput = document.getElementById('chat-input');
    chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        document.getElementById('chat-form').requestSubmit();
      }
    });

    document.getElementById('chat-form').onsubmit = async (e) => {
      e.preventDefault();
      await this.handleSendMessage();
    };

    // Explore Search
    document.getElementById('explore-search').oninput = (e) => {
      this.renderExploreAgents(e.target.value);
    };

    // Custom Agent Builder
    document.getElementById('ca-temp').oninput = (e) => {
      document.getElementById('temp-val').textContent = e.target.value;
    };

    document.getElementById('create-agent-form').onsubmit = async (e) => {
      e.preventDefault();
      const payload = {
        name: document.getElementById('ca-name').value,
        role: document.getElementById('ca-role').value,
        category: document.getElementById('ca-category').value,
        icon: document.getElementById('ca-icon').value,
        temperature: document.getElementById('ca-temp').value,
        description: document.getElementById('ca-desc').value,
        systemInstruction: document.getElementById('ca-instructions').value,
        isPublic: document.getElementById('ca-public').checked
      };

      try {
        const { agent } = await api.request('/agents', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        e.target.reset();
        await this.loadWorkspaceData();
        this.startNewChat(agent.id);
      } catch (err) {
        alert(err.message);
      }
    };

    // Multi-Agent Collaboration
    document.getElementById('run-collab-btn').onclick = async () => {
      await this.runMultiAgentPipeline();
    };

    // Settings Form
    document.getElementById('settings-form').onsubmit = async (e) => {
      e.preventDefault();
      const name = document.getElementById('set-name').value;
      const theme = document.getElementById('set-theme').value;
      const { user } = await api.request('/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ name, theme })
      });
      this.state.user = user;
      this.applyTheme(theme);
      this.updateUserUI();
      alert('Settings updated.');
    };

    document.getElementById('logout-btn').onclick = () => {
      api.clearToken();
      location.reload();
    };
  },

  switchAuthMode(mode) {
    this.state.authMode = mode;
    document.getElementById('tab-login').classList.toggle('active', mode === 'login');
    document.getElementById('tab-register').classList.toggle('active', mode === 'register');
    document.getElementById('register-name-group').classList.toggle('hidden', mode === 'login');
    document.getElementById('auth-submit-btn').querySelector('span').textContent =
      mode === 'login' ? 'Access Neural Workspace' : 'Initialize Account';
  },

  showAuth() {
    document.getElementById('auth-screen').classList.remove('hidden');
    document.getElementById('app-shell').classList.add('hidden');
  },

  showApp() {
    document.getElementById('auth-screen').classList.add('hidden');
    document.getElementById('app-shell').classList.remove('hidden');
  },

  applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
  },

  async loadWorkspaceData() {
    const [agentRes, chatRes, userRes] = await Promise.all([
      api.request('/agents'),
      api.request('/chat/history'),
      api.request('/auth/me')
    ]);

    this.state.agents = agentRes.agents;
    this.state.chats = chatRes.chats;
    this.state.user = userRes.user;

    this.updateUserUI();
    this.renderDashboard();
    this.renderAgentSelector();
    this.renderExploreAgents();
    this.renderMyAgents();
    this.renderCollabSquadSelector();
    this.renderHistory();
    this.renderAnalytics();
  },

  updateUserUI() {
    const u = this.state.user;
    if (!u) return;
    document.getElementById('sidebar-username').textContent = u.name;
    document.getElementById('sidebar-avatar').textContent = u.name.slice(0, 2).toUpperCase();
    document.getElementById('welcome-heading').textContent = `Welcome back, ${u.name}`;
    document.getElementById('set-name').value = u.name;
    document.getElementById('set-email').value = u.email;
    document.getElementById('set-theme').value = u.theme || 'dark';
  },

  navigate(viewId) {
    document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === viewId));
    document.querySelectorAll('.view-section').forEach(s => s.classList.remove('active'));
    const target = document.getElementById(`view-${viewId}`);
    if (target) target.classList.add('active');
    if (viewId === 'analytics') this.renderAnalytics();
  },

  createAgentCardHTML(agent, options = {}) {
    return `
      <div class="agent-card glass-panel">
        <div>
          <div class="agent-card-top">
            <div class="agent-badge" style="background:${agent.color || '#6366f1'}">
              <i class="fa-solid ${agent.icon || 'fa-robot'}"></i>
            </div>
            <div>
              <h3>${agent.name}</h3>
              <div class="agent-role-tag">${agent.role}</div>
            </div>
          </div>
          <p class="agent-desc">${agent.description}</p>
        </div>
        <div class="agent-card-actions">
          <button class="btn-primary small" onclick="app.startNewChat('${agent.id}')">
            <i class="fa-solid fa-terminal"></i> Launch Chat
          </button>
          ${options.showClone && agent.isSystem ? `
            <button class="btn-secondary small" onclick="app.cloneAgent('${agent.id}')">
              <i class="fa-solid fa-copy"></i> Clone
            </button>` : ''}
          ${options.showDelete && !agent.isSystem ? `
            <button class="btn-danger small" onclick="app.deleteAgent('${agent.id}')">
              <i class="fa-solid fa-trash"></i>
            </button>` : ''}
        </div>
      </div>
    `;
  },

  renderDashboard() {
    document.getElementById('stat-total-agents').textContent = this.state.agents.length;
    document.getElementById('stat-total-chats').textContent = this.state.chats.length;
    document.getElementById('stat-total-requests').textContent = this.state.user.requestsCount || 0;
    document.getElementById('stat-total-tokens').textContent = (this.state.user.tokensUsed || 0).toLocaleString();

    const coreAgents = this.state.agents.filter(a => a.isSystem);
    document.getElementById('home-agents-grid').innerHTML = coreAgents
      .map(a => this.createAgentCardHTML(a))
      .join('');
  },

  renderExploreAgents(filter = '') {
    const q = filter.toLowerCase();
    const filtered = this.state.agents.filter(a =>
      a.name.toLowerCase().includes(q) ||
      a.role.toLowerCase().includes(q) ||
      a.description.toLowerCase().includes(q)
    );
    document.getElementById('explore-agents-grid').innerHTML = filtered
      .map(a => this.createAgentCardHTML(a, { showClone: true }))
      .join('');
  },

  renderMyAgents() {
    const mine = this.state.agents.filter(a => !a.isSystem && a.userId === this.state.user.id);
    const container = document.getElementById('my-agents-grid');
    if (!mine.length) {
      container.innerHTML = `<div class="glass-panel" style="padding:2rem;">No custom agents yet. Click "Create New Agent" to build one.</div>`;
      return;
    }
    container.innerHTML = mine.map(a => this.createAgentCardHTML(a, { showDelete: true })).join('');
  },

  async cloneAgent(id) {
    await api.request(`/agents/${id}/clone`, { method: 'POST' });
    await this.loadWorkspaceData();
    this.navigate('my-agents');
  },

  async deleteAgent(id) {
    if (!confirm('Delete this custom agent?')) return;
    await api.request(`/agents/${id}`, { method: 'DELETE' });
    await this.loadWorkspaceData();
  },

  renderAgentSelector() {
    const select = document.getElementById('chat-agent-selector');
    select.innerHTML = this.state.agents
      .map(a => `<option value="${a.id}">${a.name} — ${a.role}</option>`)
      .join('');
    this.selectAgent(this.state.activeAgentId);
  },

  selectAgent(agentId) {
    this.state.activeAgentId = agentId;
    const agent = this.state.agents.find(a => a.id === agentId) || this.state.agents[0];
    if (!agent) return;
    document.getElementById('chat-agent-selector').value = agent.id;
    document.getElementById('chat-agent-role').textContent = agent.role;
    const badge = document.getElementById('chat-agent-icon');
    badge.style.background = agent.color || '#6366f1';
    badge.innerHTML = `<i class="fa-solid ${agent.icon || 'fa-robot'}"></i>`;
  },

  startNewChat(agentId) {
    this.state.activeChatId = null;
    this.selectAgent(agentId);
    document.getElementById('chat-messages').innerHTML = `
      <div class="empty-chat-state">
        <div class="logo-orb"><i class="fa-solid fa-sparkles"></i></div>
        <h3>Connected to ${this.state.agents.find(a => a.id === agentId)?.name || 'Agent'}</h3>
        <p>Enter your prompt or attach a file below to start streaming.</p>
      </div>
    `;
    this.navigate('workspace');
  },

  appendMessageBubble(role, senderName, initialText = '') {
    const container = document.getElementById('chat-messages');
    const empty = container.querySelector('.empty-chat-state');
    if (empty) empty.remove();

    const bubble = document.createElement('div');
    bubble.className = `message-bubble ${role}`;
    bubble.innerHTML = `
      <div class="message-meta">${senderName}</div>
      <div class="message-content">${role === 'user' ? this.escapeHtml(initialText) : marked.parse(initialText)}</div>
    `;
    container.appendChild(bubble);
    container.scrollTop = container.scrollHeight;
    return bubble.querySelector('.message-content');
  },

  async handleSendMessage() {
    const input = document.getElementById('chat-input');
    const message = input.value.trim();
    if (!message) return;

    const agent = this.state.agents.find(a => a.id === this.state.activeAgentId);
    input.value = '';
    const sendBtn = document.getElementById('chat-send-btn');
    sendBtn.disabled = true;

    const fileDisplay = this.state.attachedFile ? `\n[Attached: ${this.state.attachedFile.filename}]` : '';
    this.appendMessageBubble('user', this.state.user.name, message + fileDisplay);

    const assistantContentEl = this.appendMessageBubble('assistant', agent.name, 'Thinking...');
    let accumulatedMarkdown = '';

    try {
      await api.streamPost('/chat/stream', {
        chatId: this.state.activeChatId,
        agentId: agent.id,
        message,
        fileContext: this.state.attachedFile?.content || '',
        fileName: this.state.attachedFile?.filename || null
      }, (event) => {
        if (event.type === 'meta') {
          this.state.activeChatId = event.chatId;
        } else if (event.type === 'chunk') {
          accumulatedMarkdown += event.text;
          assistantContentEl.innerHTML = this.renderMarkdownWithCharts(accumulatedMarkdown);
          const container = document.getElementById('chat-messages');
          container.scrollTop = container.scrollHeight;
        } else if (event.type === 'done') {
          this.hydrateCharts(assistantContentEl);
          this.loadWorkspaceData();
        } else if (event.type === 'error') {
          assistantContentEl.innerHTML = `<span style="color:#f87171;">Error: ${event.error}</span>`;
        }
      });
    } catch (err) {
      assistantContentEl.innerHTML = `<span style="color:#f87171;">Stream Error: ${err.message}</span>`;
    } finally {
      sendBtn.disabled = false;
      document.getElementById('clear-file-btn').click();
    }
  },

  // Supports Data Analyst Agent ```chart {...} ``` blocks
  renderMarkdownWithCharts(mdText) {
    const chartRegex = /```chart\s*([\s\S]*?)```/g;
    let idx = 0;
    const processed = mdText.replace(chartRegex, (_, jsonStr) => {
      const encoded = encodeURIComponent(jsonStr.trim());
      return `<div class="analyst-chart-wrapper" data-chart="${encoded}" id="chart-node-${Date.now()}-${idx++}"><canvas></canvas></div>`;
    });
    return marked.parse(processed);
  },

  hydrateCharts(containerEl) {
    containerEl.querySelectorAll('.analyst-chart-wrapper').forEach(wrapper => {
      try {
        const cfg = JSON.parse(decodeURIComponent(wrapper.dataset.chart));
        const canvas = wrapper.querySelector('canvas');
        new Chart(canvas, {
          type: cfg.type || 'bar',
          data: {
            labels: cfg.labels || [],
            datasets: [{
              label: cfg.title || 'Dataset Analysis',
              data: cfg.values || [],
              backgroundColor: 'rgba(99, 102, 241, 0.65)',
              borderColor: '#3b82f6',
              borderWidth: 2
            }]
          },
          options: { responsive: true }
        });
      } catch (e) {
        console.warn('Invalid chart JSON block:', e);
      }
    });
  },

  // Multi-Agent Collaboration
  renderCollabSquadSelector() {
    const container = document.getElementById('collab-agent-checkboxes');
    container.innerHTML = this.state.agents.map(a => `
      <label class="squad-item">
        <input type="checkbox" value="${a.id}" class="collab-agent-cb" />
        <i class="fa-solid ${a.icon}" style="color:${a.color}"></i>
        <span><strong>${a.name}</strong> <small style="opacity:0.7;">(${a.category})</small></span>
      </label>
    `).join('');
  },

  async runMultiAgentPipeline() {
    const selectedIds = Array.from(document.querySelectorAll('.collab-agent-cb:checked')).map(cb => cb.value);
    const objective = document.getElementById('collab-objective').value.trim();

    if (selectedIds.length < 2 || !objective) {
      alert('Please select at least 2 agents and enter a mission objective.');
      return;
    }

    const feed = document.getElementById('collab-output-feed');
    const statusBadge = document.getElementById('collab-status-badge');
    const runBtn = document.getElementById('run-collab-btn');

    feed.innerHTML = '';
    statusBadge.textContent = 'EXECUTING PIPELINE...';
    runBtn.disabled = true;

    const stepBuffers = {};

    try {
      await api.streamPost('/chat/collaborate', {
        agentIds: selectedIds,
        objective
      }, (event) => {
        if (event.type === 'agent_start') {
          stepBuffers[event.agentId] = '';
          const card = document.createElement('div');
          card.className = 'collab-step-card';
          card.id = `collab-step-${event.agentId}`;
          card.innerHTML = `
            <div style="font-weight:700; color:var(--accent-cyan); margin-bottom:0.5rem;">
              STEP ${event.step}/${event.total}: ${event.agentName}
            </div>
            <div class="message-content" id="collab-body-${event.agentId}">Initializing...</div>
          `;
          feed.appendChild(card);
        } else if (event.type === 'agent_chunk') {
          stepBuffers[event.agentId] += event.text;
          const bodyEl = document.getElementById(`collab-body-${event.agentId}`);
          if (bodyEl) bodyEl.innerHTML = marked.parse(stepBuffers[event.agentId]);
          feed.scrollTop = feed.scrollHeight;
        } else if (event.type === 'collab_complete') {
          statusBadge.textContent = 'MISSION COMPLETE';
          this.loadWorkspaceData();
        } else if (event.type === 'error') {
          statusBadge.textContent = 'ERROR';
          feed.innerHTML += `<div class="error-banner">${event.error}</div>`;
        }
      });
    } catch (err) {
      statusBadge.textContent = 'FAILED';
      feed.innerHTML += `<div class="error-banner">${err.message}</div>`;
    } finally {
      runBtn.disabled = false;
    }
  },

  // History
  renderHistory() {
    const list = document.getElementById('history-list');
    if (!this.state.chats.length) {
      list.innerHTML = `<div class="glass-panel" style="padding:1.5rem;">No saved conversations yet.</div>`;
      return;
    }
    list.innerHTML = this.state.chats.map(c => `
      <div class="history-item glass-panel">
        <div>
          <strong>${this.escapeHtml(c.title)}</strong>
          <div class="sub-text">${c.agentName} • ${new Date(c.updatedAt).toLocaleString()}</div>
        </div>
        <div style="display:flex; gap:0.5rem;">
          <button class="btn-secondary small" onclick="app.openSavedChat('${c.id}')">Open</button>
          <button class="btn-danger small" onclick="app.deleteSavedChat('${c.id}')"><i class="fa-solid fa-trash"></i></button>
        </div>
      </div>
    `).join('');
  },

  openSavedChat(chatId) {
    const chat = this.state.chats.find(c => c.id === chatId);
    if (!chat) return;
    this.state.activeChatId = chat.id;
    if (chat.agentId !== 'multi-agent') {
      this.selectAgent(chat.agentId);
    }
    const container = document.getElementById('chat-messages');
    container.innerHTML = '';
    chat.messages.forEach(m => {
      const el = this.appendMessageBubble(
        m.role,
        m.role === 'user' ? this.state.user.name : (m.agentName || chat.agentName),
        m.content
      );
      if (m.role === 'assistant') {
        el.innerHTML = this.renderMarkdownWithCharts(m.content);
        this.hydrateCharts(el);
      }
    });
    this.navigate('workspace');
  },

  async deleteSavedChat(chatId) {
    await api.request(`/chat/history/${chatId}`, { method: 'DELETE' });
    await this.loadWorkspaceData();
  },

  // Analytics
  renderAnalytics() {
    const counts = {};
    this.state.chats.forEach(c => {
      counts[c.agentName] = (counts[c.agentName] || 0) + 1;
    });

    const labels = Object.keys(counts).length ? Object.keys(counts) : ['No Sessions Yet'];
    const data = Object.keys(counts).length ? Object.values(counts) : [1];

    const ctx = document.getElementById('usage-pie-chart');
    if (this.state.analyticsChart) {
      this.state.analyticsChart.destroy();
    }
    this.state.analyticsChart = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [{
          data,
          backgroundColor: ['#3b82f6', '#8b5cf6', '#06b6d4', '#10b981', '#f59e0b', '#ec4899']
        }]
      },
      options: { responsive: true }
    });

    document.getElementById('analytics-summary-list').innerHTML = `
      <div class="metric-row"><span>Total Tokens Processed</span><strong>${(this.state.user.tokensUsed || 0).toLocaleString()}</strong></div>
      <div class="metric-row"><span>Total Agent Executions</span><strong>${this.state.user.requestsCount || 0}</strong></div>
      <div class="metric-row"><span>Saved Memory Threads</span><strong>${this.state.chats.length}</strong></div>
      <div class="metric-row"><span>Active LLM Backend</span><strong>Google Gemini 2.5 Flash</strong></div>
    `;
  },

  escapeHtml(str) {
    return str.replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }
};

window.addEventListener('DOMContentLoaded', () => app.init());
