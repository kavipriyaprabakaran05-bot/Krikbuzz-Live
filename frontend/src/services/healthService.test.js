import { describe, expect, it, vi } from "vitest";
import api from "./api.js";
import { checkHealth } from "./healthService.js";

describe("healthService", () => {
  it("calls GET /health via Axios and returns { status: 'ok' }", async () => {
    const getSpy = vi.spyOn(api, "get").mockResolvedValueOnce({
      data: { status: "ok" },
    });

    const result = await checkHealth();

    expect(getSpy).toHaveBeenCalledWith("/health");
    expect(result).toEqual({ status: "ok" });

    getSpy.mockRestore();
  });
});
