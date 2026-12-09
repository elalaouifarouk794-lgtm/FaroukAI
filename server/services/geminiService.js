const { GoogleGenAI } = require('@google/genai');

function getClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({ apiKey });
}

/**
 * Streams a single agent response via SSE callback
 */
async function streamAgentResponse({ agent, history, prompt, fileContext, onChunk }) {
  const ai = getClient();

  const systemPrompt = `${agent.systemInstruction}

Platform Context: You are running inside AGENT X AI. Format responses using clean Markdown. Never break character.`;

  // Build conversation history for Gemini
  const contents = [];
  for (const msg of history.slice(-12)) {
    contents.push({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: msg.content }]
    });
  }

  let finalUserPrompt = prompt;
  if (fileContext && fileContext.trim()) {
    finalUserPrompt = `[ATTACHED FILE CONTENT START]\n${fileContext.slice(0, 30000)}\n[ATTACHED FILE CONTENT END]\n\nUser Request: ${prompt}`;
  }

  contents.push({
    role: 'user',
    parts: [{ text: finalUserPrompt }]
  });

  const responseStream = await ai.models.generateContentStream({
    model: 'gemini-2.5-flash',
    contents,
    config: {
      systemInstruction: systemPrompt,
      temperature: agent.temperature !== undefined ? Number(agent.temperature) : 0.7
    }
  });

  let fullText = '';
  for await (const chunk of responseStream) {
    const text = chunk.text || '';
    if (text) {
      fullText += text;
      onChunk(text);
    }
  }

  return fullText;
}

/**
 * Orchestrates multiple agents sequentially, passing context forward
 */
async function streamMultiAgentCollaboration({ agents, objective, fileContext, onEvent }) {
  const ai = getClient();
  let accumulatedFindings = '';

  for (let i = 0; i < agents.length; i++) {
    const agent = agents[i];
    onEvent({
      type: 'agent_start',
      agentId: agent.id,
      agentName: agent.name,
      step: i + 1,
      total: agents.length
    });

    const collaborationPrompt = `
MULTI-AGENT COLLABORATION OBJECTIVE:
"${objective}"

${fileContext ? `ATTACHED REFERENCE DATA:\n${fileContext.slice(0, 20000)}\n` : ''}
${accumulatedFindings ? `PREVIOUS AGENTS' CONTRIBUTIONS:\n${accumulatedFindings}\n` : 'You are the first agent in this pipeline.'}

YOUR TASK AS ${agent.name.toUpperCase()}:
Contribute your specialized expertise toward the objective. Build upon or critique previous agents' work without repeating it verbatim. Be thorough, structured, and actionable.`;

    const responseStream = await ai.models.generateContentStream({
      model: 'gemini-2.5-flash',
      contents: [{ role: 'user', parts: [{ text: collaborationPrompt }] }],
      config: {
        systemInstruction: agent.systemInstruction,
        temperature: 0.65
      }
    });

    let agentOutput = '';
    for await (const chunk of responseStream) {
      const text = chunk.text || '';
      if (text) {
        agentOutput += text;
        onEvent({
          type: 'agent_chunk',
          agentId: agent.id,
          text
        });
      }
    }

    accumulatedFindings += `\n\n--- OUTPUT FROM ${agent.name.toUpperCase()} ---\n${agentOutput}`;
    onEvent({
      type: 'agent_done',
      agentId: agent.id
    });
  }

  return accumulatedFindings;
}

module.exports = {
  streamAgentResponse,
  streamMultiAgentCollaboration
};
