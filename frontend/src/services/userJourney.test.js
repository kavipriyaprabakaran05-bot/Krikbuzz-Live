import { describe, expect, it, vi } from "vitest";
import api from "./api.js";
import { askMatchQuestion } from "./aiService.js";
import { login, signup } from "./authService.js";
import { getChatHistory, sendChatMessage } from "./chatService.js";
import {
  createMatch,
  getMatchById,
  listMatches,
  simulateMatch,
  updateMatchStatus,
} from "./matchService.js";
import {
  getLeaderboard,
  getMyPredictions,
  submitPrediction,
} from "./predictionService.js";

describe("Complete Fan and Admin User Journeys", () => {
  it("completes the Fan journey: signup -> login -> view match -> predict -> chat -> leaderboard -> ask AI", async () => {
    const postSpy = vi
      .spyOn(api, "post")
      .mockResolvedValueOnce({
        data: { user: { id: "u1", name: "Priya", role: "Fan" } },
      })
      .mockResolvedValueOnce({
        data: { token: "fan-jwt", user: { id: "u1", name: "Priya", role: "Fan" } },
      })
      .mockResolvedValueOnce({
        data: { prediction: { _id: "p1", over: 0, bucket: "6-10" } },
      })
      .mockResolvedValueOnce({
        data: { chatMessage: { _id: "c1", text: "Go India!" } },
      })
      .mockResolvedValueOnce({
        data: { answer: "IND is 12/0 after 1.0 over." },
      });

    const getSpy = vi
      .spyOn(api, "get")
      .mockResolvedValueOnce({ data: { matches: [{ _id: "m1", status: "live" }] } })
      .mockResolvedValueOnce({ data: { match: { _id: "m1" }, balls: [] } })
      .mockResolvedValueOnce({ data: { state: { nextOpenOver: 0 }, predictions: [] } })
      .mockResolvedValueOnce({ data: { messages: [] } })
      .mockResolvedValueOnce({ data: { leaderboard: [{ rank: 1, name: "Priya", totalPoints: 10 }] } });

    const signedUp = await signup({
      name: "Priya",
      email: "priya@example.com",
      password: "password123",
    });
    expect(signedUp.user.role).toBe("Fan");

    const loggedIn = await login({
      email: "priya@example.com",
      password: "password123",
    });
    expect(loggedIn.token).toBe("fan-jwt");

    const matches = await listMatches("live");
    expect(matches.matches[0]._id).toBe("m1");

    const detail = await getMatchById("m1");
    expect(detail.match._id).toBe("m1");

    await getMyPredictions("m1");
    const pred = await submitPrediction("m1", { bucket: "6-10", over: 0 });
    expect(pred.prediction.bucket).toBe("6-10");

    await getChatHistory("m1");
    const chat = await sendChatMessage("m1", "Go India!");
    expect(chat.chatMessage.text).toBe("Go India!");

    const lb = await getLeaderboard("m1");
    expect(lb.leaderboard[0].totalPoints).toBe(10);

    const ai = await askMatchQuestion("m1", "What is the score?");
    expect(ai.answer).toContain("12/0");

    postSpy.mockRestore();
    getSpy.mockRestore();
  });

  it("completes the Admin journey: login -> create match -> start sim -> step -> stop -> complete", async () => {
    const postSpy = vi
      .spyOn(api, "post")
      .mockResolvedValueOnce({
        data: { token: "admin-jwt", user: { id: "a1", role: "Admin" } },
      })
      .mockResolvedValueOnce({
        data: { match: { _id: "m2", title: "Demo Match", status: "upcoming" } },
      })
      .mockResolvedValueOnce({
        data: { message: "Simulation started", match: { _id: "m2", status: "live" } },
      })
      .mockResolvedValueOnce({
        data: { ball: { seq: 1 }, match: { _id: "m2", status: "live" } },
      })
      .mockResolvedValueOnce({
        data: { message: "Simulation stopped", match: { _id: "m2", simulationActive: false } },
      });

    const patchSpy = vi.spyOn(api, "patch").mockResolvedValueOnce({
      data: { match: { _id: "m2", status: "completed" } },
    });

    const loggedIn = await login({
      email: "admin@example.com",
      password: "adminPassword",
    });
    expect(loggedIn.user.role).toBe("Admin");

    const created = await createMatch({
      title: "Demo Match",
      format: "T20",
      oversPerInnings: 5,
    });
    expect(created.match._id).toBe("m2");

    const started = await simulateMatch("m2", "start");
    expect(started.match.status).toBe("live");

    const stepped = await simulateMatch("m2", "step");
    expect(stepped.ball.seq).toBe(1);

    const stopped = await simulateMatch("m2", "stop");
    expect(stopped.match.simulationActive).toBe(false);

    const completed = await updateMatchStatus("m2", "completed");
    expect(completed.match.status).toBe("completed");

    postSpy.mockRestore();
    patchSpy.mockRestore();
  });
});
