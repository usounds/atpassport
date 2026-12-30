import { describe, expect, it } from "vitest";
import { hasReservedBoardingParam, isValidBoardingInput } from "../boarding-url";

describe("boarding-url", () => {
  it("allows exact and subdomain boarding hosts regardless of verification method", () => {
    expect(isValidBoardingInput("example.com/callback", "example.com")).toBe(true);
    expect(isValidBoardingInput("api.example.com/callback", "example.com")).toBe(true);
    expect(isValidBoardingInput("api.example.com/callback", "Example.COM")).toBe(true);
  });

  it("rejects suffix-confused boarding hosts", () => {
    expect(isValidBoardingInput("evilexample.com/callback", "example.com")).toBe(false);
    expect(isValidBoardingInput("example.com.evil/callback", "example.com")).toBe(false);
    expect(isValidBoardingInput("evil-example.com/callback", "example.com")).toBe(false);
  });

  it("rejects empty, explicit-scheme, credential, fragment, and reserved-parameter inputs", () => {
    expect(isValidBoardingInput("", "example.com")).toBe(false);
    expect(isValidBoardingInput("   ", "example.com")).toBe(false);
    expect(isValidBoardingInput("https://api.example.com/callback", "example.com")).toBe(false);
    expect(isValidBoardingInput("http://api.example.com/callback", "example.com")).toBe(false);
    expect(isValidBoardingInput("user@api.example.com/callback", "example.com")).toBe(false);
    expect(isValidBoardingInput("api.example.com/callback#frag", "example.com")).toBe(false);
    expect(isValidBoardingInput("api.example.com/callback?boarding_token=x", "example.com")).toBe(false);
  });

  it("detects reserved boarding query parameters", () => {
    expect(hasReservedBoardingParam(new URL("https://example.com/cb?iss=x"))).toBe(true);
    expect(hasReservedBoardingParam(new URL("https://example.com/cb?from=dir"))).toBe(false);
  });
});
