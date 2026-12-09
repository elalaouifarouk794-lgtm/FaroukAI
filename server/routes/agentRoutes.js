const express = require('express');
const { v4: uuidv4 } = require('uuid');
const dbService = require('../services/dbService');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();

// Get all available agents (System + User's Custom + Public Marketplace)
router.get('/', authenticateToken, (req, res) => {
  const agents = dbService.getAllAgentsForUser(req.user.id);
  res.json({ agents });
});

// Create Custom Agent
router.post('/', authenticateToken, (req, res) => {
  const { name, role, category, description, systemInstruction, icon, color, temperature, isPublic } = req.body;

  if (!name || !systemInstruction) {
    return res.status(400).json({ error: 'Agent name and system instructions are required.' });
  }

  const newAgent = {
    id: `custom-${uuidv4().slice(0, 8)}`,
    userId: req.user.id,
    name: name.trim(),
    role: (role || 'Custom AI Specialist').trim(),
    category: category || 'Custom',
    icon: icon || 'fa-robot',
    color: color || '#6366f1',
    temperature: temperature !== undefined ? parseFloat(temperature) : 0.7,
    isSystem: false,
    isPublic: Boolean(isPublic),
    downloads: 1,
    description: (description || 'Custom configured AI agent.').trim(),
    systemInstruction: systemInstruction.trim(),
    createdAt: new Date().toISOString()
  };

  dbService.createAgent(newAgent);
  res.status(201).json({ agent: newAgent });
});

// Clone an agent from Marketplace into My Agents
router.post('/:id/clone', authenticateToken, (req, res) => {
  const source = dbService.getAgentById(req.params.id);
  if (!source) {
    return res.status(404).json({ error: 'Source agent not found.' });
  }

  const cloned = {
    ...source,
    id: `custom-${uuidv4().slice(0, 8)}`,
    userId: req.user.id,
    name: `${source.name} (Copy)`,
    isSystem: false,
    isPublic: false,
    createdAt: new Date().toISOString()
  };

  dbService.createAgent(cloned);
  res.status(201).json({ agent: cloned });
});

// Delete Custom Agent
router.delete('/:id', authenticateToken, (req, res) => {
  const deleted = dbService.deleteAgent(req.params.id, req.user.id);
  if (!deleted) {
    return res.status(404).json({ error: 'Agent not found or cannot delete system agent.' });
  }
  res.json({ success: true });
});

module.exports = router;
