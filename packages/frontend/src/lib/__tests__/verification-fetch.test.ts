import { describe, expect, it, vi, beforeEach } from "vitest";
import dns from "node:dns/promises";
import type { LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { EventEmitter } from "node:events";
import { fetchPinnedJson, fetchVerificationFile, isUnsafeIp, safeFetch } from "../verification-fetch";

vi.mock("node:dns/promises", () => ({
  default: {
    lookup: vi.fn(),
  },
}));

vi.mock("node:http", () => ({
  default: {
    request: vi.fn(),
  },
}));

vi.mock("node:https", () => ({
  default: {
    request: vi.fn(),
  },
}));

describe("verification-fetch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks private and reserved IPv4 ranges", () => {
    expect(isUnsafeIp("10.0.0.1")).toBe(true);
    expect(isUnsafeIp("127.0.0.1")).toBe(true);
    expect(isUnsafeIp("169.254.169.254")).toBe(true);
    expect(isUnsafeIp("172.16.0.1")).toBe(true);
    expect(isUnsafeIp("192.168.0.1")).toBe(true);
    expect(isUnsafeIp("100.64.0.1")).toBe(true);
    expect(isUnsafeIp("198.18.0.1")).toBe(true);
    expect(isUnsafeIp("224.0.0.1")).toBe(true);
    expect(isUnsafeIp("93.184.216.34")).toBe(false);
  });

  it("blocks private and reserved IPv6 ranges", () => {
    expect(isUnsafeIp("::1")).toBe(true);
    expect(isUnsafeIp("0:0:0:0:0:0:0:1")).toBe(true);
    expect(isUnsafeIp("::")).toBe(true);
    expect(isUnsafeIp("::ffff:127.0.0.1")).toBe(true);
    expect(isUnsafeIp("::ffff:169.254.169.254")).toBe(true);
    expect(isUnsafeIp("::ffff:10.0.0.1")).toBe(true);
    expect(isUnsafeIp("::ffff:8.8.8.8")).toBe(false);
    expect(isUnsafeIp("64:ff9b::127.0.0.1")).toBe(true);
    expect(isUnsafeIp("64:ff9b::8.8.8.8")).toBe(false);
    expect(isUnsafeIp("64:ff9b:1::1")).toBe(true);
    expect(isUnsafeIp("2002:7f00:0001::")).toBe(true);
    expect(isUnsafeIp("fe80::1")).toBe(true);
    expect(isUnsafeIp("fe90::1")).toBe(true);
    expect(isUnsafeIp("fc00::1")).toBe(true);
    expect(isUnsafeIp("fd00::1")).toBe(true);
    expect(isUnsafeIp("ff02::1")).toBe(true);
    expect(isUnsafeIp("2001:db8::1")).toBe(true);
    expect(isUnsafeIp("2606:2800:220:1:248:1893:25c8:1946")).toBe(false);
    expect(isUnsafeIp("::ffff:999.0.0.1")).toBe(true);
    expect(isUnsafeIp("::ffff:1.2.3")).toBe(true);
    expect(isUnsafeIp("zzzz::1")).toBe(true);
    expect(isUnsafeIp("1::zzzz")).toBe(true);
    expect(isUnsafeIp("1:2:3:4:5:6:7:zzzz")).toBe(true);
    expect(isUnsafeIp("not-an-ip")).toBe(true);
  });

  it("does not connect when DNS resolves to an unsafe address", async () => {
    const lookupMock = vi.mocked(dns.lookup) as unknown as {
      mockResolvedValue: (value: LookupAddress[]) => void;
    };
    lookupMock.mockResolvedValue([{ address: "169.254.169.254", family: 4 }]);

    const result = await fetchVerificationFile("example.com", "http");

    expect(result).toEqual(expect.objectContaining({ ok: false, error: "private_ip" }));
    expect(http.request).not.toHaveBeenCalled();
  });

  it("returns dns_failed when DNS lookup throws", async () => {
    vi.mocked(dns.lookup).mockRejectedValueOnce(new Error("ENOTFOUND"));
    const result = await fetchVerificationFile("missing.example");
    expect(result).toEqual(expect.objectContaining({ ok: false, error: "dns_failed" }));
  });

  it("handles HTTP 200, redirects, HTTP errors, oversized responses, timeouts, and socket errors", async () => {
    const lookupMock = vi.mocked(dns.lookup) as unknown as {
      mockResolvedValue: (value: LookupAddress[]) => void;
    };
    lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);

    const makeReq = (behavior: (req: EventEmitter & { destroy: ReturnType<typeof vi.fn>; end: ReturnType<typeof vi.fn> }, cb: (res: EventEmitter & { statusCode: number; resume: ReturnType<typeof vi.fn> }) => void) => void) => {
      vi.mocked(https.request).mockImplementationOnce(((_opts: unknown, cb: any) => {
        const req = Object.assign(new EventEmitter(), {
          destroy: vi.fn((err?: Error) => {
            if (err) req.emit("error", err);
          }),
          end: vi.fn(() => {
            const res = Object.assign(new EventEmitter(), { statusCode: 200, resume: vi.fn() });
            behavior(req, (customRes) => cb(customRes));
            if (res.listenerCount("data") === 0 && !req.listenerCount("error")) {
              // handled in behavior
            }
          }),
        });
        return req as any;
      }) as any);
    };

    // 200 OK
    makeReq((_req, cb) => {
      const res = Object.assign(new EventEmitter(), { statusCode: 200, resume: vi.fn() });
      cb(res);
      res.emit("data", Buffer.from("did:plc:verified"));
      res.emit("end");
    });
    await expect(fetchVerificationFile("example.com")).resolves.toEqual({ ok: true, content: "did:plc:verified" });

    // 302 Redirect
    makeReq((_req, cb) => {
      const res = Object.assign(new EventEmitter(), { statusCode: 302, resume: vi.fn() });
      cb(res);
    });
    await expect(fetchVerificationFile("example.com")).resolves.toEqual(
      expect.objectContaining({ ok: false, error: "redirect_not_allowed" }),
    );

    // 404 Not Found
    makeReq((_req, cb) => {
      const res = Object.assign(new EventEmitter(), { statusCode: 404, resume: vi.fn() });
      cb(res);
    });
    await expect(fetchVerificationFile("example.com")).resolves.toEqual(
      expect.objectContaining({ ok: false, error: "unreachable_url" }),
    );

    // Oversized > 64KB
    makeReq((_req, cb) => {
      const res = Object.assign(new EventEmitter(), { statusCode: 200, resume: vi.fn() });
      cb(res);
      res.emit("data", "x".repeat(65 * 1024));
    });
    await expect(fetchVerificationFile("example.com")).resolves.toEqual(
      expect.objectContaining({ ok: false, error: "response_too_large" }),
    );

    // Timeout
    makeReq((req) => {
      req.emit("timeout");
    });
    await expect(fetchVerificationFile("example.com")).resolves.toEqual(
      expect.objectContaining({ ok: false, error: "connection_failed", message: "Request timed out" }),
    );
  });

  it("enforces SSRF checks in safeFetch", async () => {
    const fetchSpy = vi.fn().mockResolvedValue(new Response("ok"));
    vi.stubGlobal("fetch", fetchSpy);
    const lookupMock = vi.mocked(dns.lookup) as unknown as {
      mockResolvedValue: (value: LookupAddress[]) => void;
    };

    await expect(safeFetch("http://example.com/file")).rejects.toThrow("Insecure protocol");
    await expect(safeFetch("https://127.0.0.1/file")).rejects.toThrow("Private/unsafe IP blocked");

    lookupMock.mockResolvedValue([{ address: "10.0.0.1", family: 4 }]);
    await expect(safeFetch("https://internal.example/file")).rejects.toThrow("resolves to private/unsafe IP");

    lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    await expect(safeFetch(new URL("https://example.com/ok"))).resolves.toBeInstanceOf(Response);
    expect(fetchSpy).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({ redirect: "error" }));

    vi.stubEnv("NODE_ENV", "development");
    await expect(safeFetch("http://localhost:3001/test")).resolves.toBeInstanceOf(Response);
    vi.unstubAllEnvs();
  });

  it("validates URLs and handles JSON responses in fetchPinnedJson", async () => {
    await expect(fetchPinnedJson("http://example.com/client.json")).resolves.toEqual(
      expect.objectContaining({ ok: false, error: "invalid_url" }),
    );
    await expect(fetchPinnedJson("https://example.com:8443/client.json")).resolves.toEqual(
      expect.objectContaining({ ok: false, error: "invalid_url" }),
    );
    await expect(fetchPinnedJson("https://user:pass@example.com/client.json")).resolves.toEqual(
      expect.objectContaining({ ok: false, error: "invalid_url" }),
    );
    await expect(fetchPinnedJson("https://example.com/client.json#frag")).resolves.toEqual(
      expect.objectContaining({ ok: false, error: "invalid_url" }),
    );
    await expect(fetchPinnedJson("https://93.184.216.34/client.json")).resolves.toEqual(
      expect.objectContaining({ ok: false, error: "invalid_url" }),
    );

    const lookupMock = vi.mocked(dns.lookup) as unknown as {
      mockResolvedValue: (value: LookupAddress[]) => void;
    };
    lookupMock.mockResolvedValue([{ address: "10.0.0.1", family: 4 }]);
    await expect(fetchPinnedJson("https://internal.example/client.json")).resolves.toEqual(
      expect.objectContaining({ ok: false, error: "private_ip" }),
    );
    expect(https.request).not.toHaveBeenCalled();

    lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    const mockHttpsJson = (statusCode: number, contentType: string, body: string) => {
      vi.mocked(https.request).mockImplementationOnce(((_opts: unknown, cb: any) => {
        const req = Object.assign(new EventEmitter(), {
          destroy: vi.fn((err?: Error) => {
            if (err) req.emit("error", err);
          }),
          end: vi.fn(() => {
            const res = Object.assign(new EventEmitter(), {
              statusCode,
              headers: { "content-type": contentType },
              resume: vi.fn(),
            });
            cb(res);
            if (body) {
              res.emit("data", Buffer.from(body));
            }
            res.emit("end");
          }),
        });
        return req as any;
      }) as any);
    };

    mockHttpsJson(200, "application/json; charset=utf-8", '{"ok":true}');
    await expect(fetchPinnedJson("https://example.com/client.json")).resolves.toEqual({
      ok: true,
      data: { ok: true },
    });

    mockHttpsJson(200, "text/html", "<html></html>");
    await expect(fetchPinnedJson("https://example.com/client.json")).resolves.toEqual(
      expect.objectContaining({ ok: false, error: "invalid_content_type" }),
    );

    mockHttpsJson(200, "application/json", "{not-json");
    await expect(fetchPinnedJson("https://example.com/client.json")).resolves.toEqual(
      expect.objectContaining({ ok: false, error: "invalid_json" }),
    );

    mockHttpsJson(302, "application/json", "");
    await expect(fetchPinnedJson("https://example.com/client.json")).resolves.toEqual(
      expect.objectContaining({ ok: false, error: "redirect_not_allowed" }),
    );

    mockHttpsJson(200, "application/json", "a".repeat(65 * 1024));
    await expect(fetchPinnedJson("https://example.com/client.json")).resolves.toEqual(
      expect.objectContaining({ ok: false, error: "response_too_large" }),
    );
  });
});
