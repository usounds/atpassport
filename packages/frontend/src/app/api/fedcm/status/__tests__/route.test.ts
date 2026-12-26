import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "../route";
import { getFedCmSessionUuid, getSessionUuid } from "@/lib/session";

vi.mock("@/lib/session");

const request = (site: string) => new Request(
  "https://atpassport.net/api/fedcm/status",
  { headers: { "sec-fetch-site": site } },
);

describe("FedCM session status endpoint", () => {
  beforeEach(() => vi.clearAllMocks());

  it("rejects cross-site status checks", async () => {
    const response = await GET(request("cross-site"));

    expect(response.status).toBe(403);
    expect(getFedCmSessionUuid).not.toHaveBeenCalled();
  });

  it("reports only whether a valid dedicated session exists", async () => {
    vi.mocked(getFedCmSessionUuid).mockResolvedValueOnce(null).mockResolvedValueOnce("uuid");

    expect(await (await GET(request("same-origin"))).json()).toEqual({ ready: false });
    expect(await (await GET(request("same-origin"))).json()).toEqual({ ready: true });
  });

  it("requires migration when the dedicated session belongs to a different user", async () => {
    vi.mocked(getSessionUuid).mockResolvedValueOnce("new");
    vi.mocked(getFedCmSessionUuid).mockResolvedValueOnce("old");
    expect(await (await GET(request("same-origin"))).json()).toEqual({ ready: false });
  });
});
