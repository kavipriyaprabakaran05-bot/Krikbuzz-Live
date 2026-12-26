import api from "./api.js";

export async function askMatchQuestion(matchId, question) {
  const response = await api.post(`/matches/${matchId}/ask`, { question });
  return response.data;
}
