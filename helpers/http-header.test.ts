import { describe, expect, it } from "vitest";
import { HttpHeader } from "./http-header";

describe("HttpHeader", () => {
  it("exposes the common HTTP header names", () => {
    expect(Object.values(HttpHeader)).toEqual(["Cache-Control", "Authorization", "Content-Type", "Accept"]);
  });
});
