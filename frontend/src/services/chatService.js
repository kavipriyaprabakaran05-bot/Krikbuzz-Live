import api from "./api.js";

export async function getChatHistory(matchId) {
  const response = await api.get(`/matches/${matchId}/chat`);
  return response.data;
}

export async function sendChatMessage(matchId, text) {
  const response = await api.post(`/matches/${matchId}/chat`, { text });
  return response.data;
}
