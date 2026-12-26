import api from "./api.js";

export async function listMatches(status) {
  const params = status ? { status } : undefined;
  const response = await api.get("/matches", { params });
  return response.data;
}

export async function getMatchById(matchId) {
  const response = await api.get(`/matches/${matchId}`);
  return response.data;
}

export async function getMatchBallsSince(matchId, since = 0) {
  const response = await api.get(`/matches/${matchId}/balls`, {
    params: { since },
  });
  return response.data;
}

export async function createMatch(payload) {
  const response = await api.post("/matches", payload);
  return response.data;
}

export async function createDemoMatch(oversPerInnings = 5) {
  return createMatch({ oversPerInnings });
}

export async function updateMatch(matchId, payload) {
  const response = await api.put(`/matches/${matchId}`, payload);
  return response.data;
}

export async function deleteMatch(matchId) {
  const response = await api.delete(`/matches/${matchId}`);
  return response.data;
}

export async function updateMatchStatus(matchId, status) {
  const response = await api.patch(`/matches/${matchId}/status`, { status });
  return response.data;
}

export async function simulateMatch(matchId, action = "start") {
  const response = await api.post(`/matches/${matchId}/simulate`, { action });
  return response.data;
}

export async function recordDelivery(matchId, payload) {
  const response = await api.post(`/matches/${matchId}/deliveries`, payload);
  return response.data;
}

export async function undoLastDelivery(matchId) {
  const response = await api.post(`/matches/${matchId}/undo`);
  return response.data;
}
