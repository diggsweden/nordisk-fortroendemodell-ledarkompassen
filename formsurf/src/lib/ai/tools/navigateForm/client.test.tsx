import { describe, expect, it, vi } from "vitest";

import type { ClientToolContext, WizardToolApi } from "../types";
import { executor } from "./client";

function makeCtx(wizard: Partial<WizardToolApi> | null): ClientToolContext {
  return {
    getHandler: vi.fn(),
    getAllFieldIds: vi.fn(() => []),
    wizard: wizard
      ? {
          getCurrentPage: vi.fn(() => 2),
          getPageCount: vi.fn(() => 9),
          goToPage: vi.fn(async (page: number) => ({
            ok: true as const,
            page,
          })),
          getFieldPage: vi.fn(),
          ...wizard,
        }
      : null,
  };
}

describe("navigateForm executor", () => {
  it("errors on single-page forms", async () => {
    const result = await executor(makeCtx(null))({ direction: "next" });
    expect(result).toMatchObject({
      status: "error",
      error: expect.stringMatching(/single page/),
    });
  });

  it("next navigates to currentPage + 1", async () => {
    const ctx = makeCtx({});
    const result = await executor(ctx)({ direction: "next" });
    expect(ctx.wizard?.goToPage).toHaveBeenCalledWith(3);
    expect(result).toEqual({ status: "success", step: 3 });
  });

  it("previous navigates to currentPage - 1", async () => {
    const ctx = makeCtx({});
    const result = await executor(ctx)({ direction: "previous" });
    expect(ctx.wizard?.goToPage).toHaveBeenCalledWith(1);
    expect(result).toEqual({ status: "success", step: 1 });
  });

  it("goto requires a step", async () => {
    const result = await executor(makeCtx({}))({ direction: "goto" });
    expect(result).toMatchObject({
      status: "error",
      error: expect.stringMatching(/step/),
    });
  });

  it("goto navigates to the given step", async () => {
    const ctx = makeCtx({});
    const result = await executor(ctx)({ direction: "goto", step: 5 });
    expect(ctx.wizard?.goToPage).toHaveBeenCalledWith(5);
    expect(result).toEqual({ status: "success", step: 5 });
  });

  it("returns the landed page, not the requested step", async () => {
    const ctx = makeCtx({
      goToPage: vi.fn(async () => ({ ok: true as const, page: 4 })),
    });
    const result = await executor(ctx)({ direction: "goto", step: 5 });
    expect(result).toEqual({ status: "success", step: 4 });
  });

  it("errors when already on the last page for 'next'", async () => {
    const ctx = makeCtx({
      getCurrentPage: vi.fn(() => 9),
      getPageCount: vi.fn(() => 9),
    });
    const result = await executor(ctx)({ direction: "next" });
    expect(result).toEqual({
      status: "error",
      error: "Already on the last page (9 of 9).",
    });
    expect(ctx.wizard?.goToPage).not.toHaveBeenCalled();
  });

  it("errors when already on the first page for 'previous'", async () => {
    const ctx = makeCtx({
      getCurrentPage: vi.fn(() => 1),
    });
    const result = await executor(ctx)({ direction: "previous" });
    expect(result).toEqual({
      status: "error",
      error: "Already on the first page.",
    });
    expect(ctx.wizard?.goToPage).not.toHaveBeenCalled();
  });

  it("propagates navigation errors (validation gate)", async () => {
    const ctx = makeCtx({
      goToPage: vi.fn(async () => ({
        ok: false as const,
        error: "Current page has validation errors",
      })),
    });
    const result = await executor(ctx)({ direction: "next" });
    expect(result).toEqual({
      status: "error",
      error: "Current page has validation errors",
    });
  });
});
