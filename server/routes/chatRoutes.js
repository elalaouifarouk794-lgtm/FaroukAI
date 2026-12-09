const express = require('express');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const dbService = require('../services/dbService');
const geminiService = require('../services/geminiService');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 } // 5MB limit
});

// Get all chat sessions for user
router.get('/history', authenticateToken, (req, res) => {
  const chats = dbService.getUserChats(req.user.id);
  res.json({ chats });
});

// Delete a chat session
router.delete('/history/:id', authenticateToken, (req, res) => {
  const deleted = dbService.deleteChat(req.params.id, req.user.id);
  if (!deleted) return res.status(404).json({ error: 'Chat not found.' });
  res.json({ success: true });
});

// Upload & parse text/code/CSV/JSON file for context injection
router.post('/upload', authenticateToken, upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded.' });
  }
  const content = req.file.buffer.toString('utf-8');
  res.json({
    filename: req.file.originalname,
    size: req.file.size,
    content
  });
});

// Streaming Single-Agent Chat Endpoint (SSE)
router.post('/stream', authenticateToken, async (req, res) => {
  const { chatId, agentId, message, fileContext, fileName } = req.body;

  if (!agentId || !message) {
    return res.status(400).json({ error: 'agentId and message are required.' });
  }

  const agent = dbService.getAgentById(agentId);
  if (!agent) {
    return res.status(404).json({ error: 'Selected AI Agent not found.' });
  }

  // Configure SSE Headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  try {
    let chat = chatId ? dbService.getChatById(chatId, req.user.id) : null;
    if (!chat) {
      chat = {
        id: uuidv4(),
        userId: req.user.id,
        agentId: agent.id,
        agentName: agent.name,
        title: message.slice(0, 48) + (message.length > 48 ? '...' : ''),
        messages: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
    }

    const userMsg = {
      id: uuidv4(),
      role: 'user',
      content: message,
      fileName: fileName || null,
      timestamp: new Date().toISOString()
    };

    res.write(`data: ${JSON.stringify({ type: 'meta', chatId: chat.id, title: chat.title })}\n\n`);

    const assistantReply = await geminiService.streamAgentResponse({
      agent,
      history: chat.messages,
      prompt: message,
      fileContext,
      onChunk: (chunkText) => {
        res.write(`data: ${JSON.stringify({ type: 'chunk', text: chunkText })}\n\n`);
      }
    });

    const assistantMsg = {
      id: uuidv4(),
      role: 'assistant',
      agentId: agent.id,
      agentName: agent.name,
      content: assistantReply,
      timestamp: new Date().toISOString()
    };

    chat.messages.push(userMsg, assistantMsg);
    chat.updatedAt = new Date().toISOString();
    dbService.saveChat(chat);

    // Update User Usage Analytics
    const user = dbService.findUserById(req.user.id);
    if (user) {
      const estimatedTokens = Math.ceil((message.length + assistantReply.length) / 4);
      dbService.updateUser(user.id, {
        tokensUsed: (user.tokensUsed || 0) + estimatedTokens,
        requestsCount: (user.requestsCount || 0) + 1
      });
    }

    res.write(`data: ${JSON.stringify({ type: 'done', chatId: chat.id })}\n\n`);
    res.end();
  } catch (err) {
    console.error('[Stream Error]:', err);
    res.write(`data: ${JSON.stringify({ type: 'error', error: err.message })}\n\n`);
    res.end();
  }
});

// Multi-Agent Collaboration Streaming Endpoint (SSE)
router.post('/collaborate', authenticateToken, async (req, res) => {
  const { agentIds, objective, fileContext } = req.body;

  if (!Array.isArray(agentIds) || agentIds.length < 2 || !objective) {
    return res.status(400).json({ error: 'Select at least 2 agents and provide an objective.' });
  }

  const agents = agentIds.map(id => dbService.getAgentById(id)).filter(Boolean);
  if (agents.length < 2) {
    return res.status(404).json({ error: 'One or more selected agents could not be found.' });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  try {
    const combinedOutput = await geminiService.streamMultiAgentCollaboration({
      agents,
      objective,
      fileContext,
      onEvent: (eventObj) => {
        res.write(`data: ${JSON.stringify(eventObj)}\n\n`);
      }
    });

    // Save collaboration run into chat history
    const collabChat = {
      id: uuidv4(),
      userId: req.user.id,
      agentId: 'multi-agent',
      agentName: `Multi-Agent (${agents.map(a => a.name).join(' → ')})`,
      title: `[Collab] ${objective.slice(0, 40)}`,
      messages: [
        { id: uuidv4(), role: 'user', content: objective, timestamp: new Date().toISOString() },
        { id: uuidv4(), role: 'assistant', content: combinedOutput, timestamp: new Date().toISOString() }
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    dbService.saveChat(collabChat);

    // Update Usage Stats
    const user = dbService.findUserById(req.user.id);
    if (user) {
      const estimatedTokens = Math.ceil((objective.length + combinedOutput.length) / 4);
      dbService.updateUser(user.id, {
        tokensUsed: (user.tokensUsed || 0) + estimatedTokens,
        requestsCount: (user.requestsCount || 0) + agents.length
      });
    }

    res.write(`data: ${JSON.stringify({ type: 'collab_complete', chatId: collabChat.id })}\n\n`);
    res.end();
  } catch (err) {
    console.error('[Collaboration Error]:', err);
    res.write(`data: ${JSON.stringify({ type: 'error', error: err.message })}\n\n`);
    res.end();
  }
});

module.exports = router;
