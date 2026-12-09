const fs = require('fs');
const path = require('path');
const DEFAULT_AGENTS = require('../config/defaultAgents');

const DATA_DIR = path.join(__dirname, '../../data');
const FILES = {
  users: path.join(DATA_DIR, 'users.json'),
  agents: path.join(DATA_DIR, 'agents.json'),
  chats: path.join(DATA_DIR, 'chats.json')
};

function readJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, JSON.stringify(fallback, null, 2));
      return fallback;
    }
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch (err) {
    console.error(`Error reading ${filePath}:`, err);
    return fallback;
  }
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

const dbService = {
  init() {
    readJson(FILES.users, []);
    readJson(FILES.agents, []);
    readJson(FILES.chats, []);
  },

  // Users
  getUsers() {
    return readJson(FILES.users, []);
  },
  findUserByEmail(email) {
    return this.getUsers().find(u => u.email.toLowerCase() === email.toLowerCase());
  },
  findUserById(id) {
    return this.getUsers().find(u => u.id === id);
  },
  createUser(user) {
    const users = this.getUsers();
    users.push(user);
    writeJson(FILES.users, users);
    return user;
  },
  updateUser(id, updates) {
    const users = this.getUsers();
    const idx = users.findIndex(u => u.id === id);
    if (idx === -1) return null;
    users[idx] = { ...users[idx], ...updates };
    writeJson(FILES.users, users);
    return users[idx];
  },

  // Agents
  getCustomAgents() {
    return readJson(FILES.agents, []);
  },
  getAllAgentsForUser(userId) {
    const custom = this.getCustomAgents().filter(a => a.userId === userId || a.isPublic);
    return [...DEFAULT_AGENTS, ...custom];
  },
  getAgentById(agentId) {
    const sys = DEFAULT_AGENTS.find(a => a.id === agentId);
    if (sys) return sys;
    return this.getCustomAgents().find(a => a.id === agentId);
  },
  createAgent(agent) {
    const agents = this.getCustomAgents();
    agents.push(agent);
    writeJson(FILES.agents, agents);
    return agent;
  },
  deleteAgent(agentId, userId) {
    const agents = this.getCustomAgents();
    const filtered = agents.filter(a => !(a.id === agentId && a.userId === userId));
    if (filtered.length === agents.length) return false;
    writeJson(FILES.agents, filtered);
    return true;
  },

  // Chats & Analytics
  getUserChats(userId) {
    return readJson(FILES.chats, [])
      .filter(c => c.userId === userId)
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  },
  getChatById(chatId, userId) {
    return readJson(FILES.chats, []).find(c => c.id === chatId && c.userId === userId);
  },
  saveChat(chat) {
    const chats = readJson(FILES.chats, []);
    const idx = chats.findIndex(c => c.id === chat.id);
    if (idx >= 0) {
      chats[idx] = chat;
    } else {
      chats.push(chat);
    }
    writeJson(FILES.chats, chats);
    return chat;
  },
  deleteChat(chatId, userId) {
    const chats = readJson(FILES.chats, []);
    const filtered = chats.filter(c => !(c.id === chatId && c.userId === userId));
    writeJson(FILES.chats, filtered);
    return filtered.length !== chats.length;
  }
};

module.exports = dbService;
