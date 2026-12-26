import api from "./api.js";

export async function submitPrediction(matchId, { bucket, over }) {
  const response = await api.post(`/matches/${matchId}/predictions`, {
    bucket,
    over,
  });
  return response.data;
}

export async function getMyPredictions(matchId) {
  const response = await api.get(`/matches/${matchId}/predictions/me`);
  return response.data;
}

export async function getLeaderboard(matchId) {
  const response = await api.get(`/matches/${matchId}/leaderboard`);
  return response.data;
}
