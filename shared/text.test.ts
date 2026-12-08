import { describe, expect, test } from "vitest";
import { cleanDescription, cleanName, firstName, sanitizeWorkflowMessage } from "./text";

describe("text limits", () => {
  test("trims names and rejects control characters", () => {
    expect(cleanName("  Cordless   drill ")).toBe("Cordless drill");
    expect(cleanName("A")).toBeNull();
    expect(cleanName("Saw\u0000")).toBeNull();
  });

  test("keeps a useful description and drops the rest", () => {
    expect(cleanDescription("  Works\r\nfine  ")).toBe("Works\nfine");
    expect(cleanDescription("Hi")).toBeNull();
  });

  test("shares a first name only and redacts long hex blobs", () => {
    expect(firstName("Ada Berhanu")).toBe("Ada");
    expect(firstName("   ")).toBe("Neighbor");
    const secret = "a".repeat(40);
    expect(sanitizeWorkflowMessage(`failed ${secret} now`)).toBe("failed [redacted] now");
  });
});
