import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { useFocusTrap } from "./use-focus-trap";

function Trap({
  onEscape,
  active = true,
}: {
  onEscape: () => void;
  active?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, active, onEscape);
  return (
    <div ref={ref} tabIndex={-1} data-testid="trap">
      <button type="button">First</button>
      <button type="button">Last</button>
    </div>
  );
}

describe("useFocusTrap", () => {
  it("focuses the container when it is tabbable", () => {
    render(<Trap onEscape={vi.fn()} />);
    expect(screen.getByTestId("trap")).toHaveFocus();
  });

  it("cycles Tab between the first and last control", async () => {
    const user = userEvent.setup();
    render(<Trap onEscape={vi.fn()} />);

    await user.tab();
    expect(screen.getByRole("button", { name: "First" })).toHaveFocus();

    await user.tab();
    expect(screen.getByRole("button", { name: "Last" })).toHaveFocus();

    await user.tab();
    expect(screen.getByRole("button", { name: "First" })).toHaveFocus();
  });

  it("calls onEscape when Escape is pressed", async () => {
    const user = userEvent.setup();
    const onEscape = vi.fn();
    render(<Trap onEscape={onEscape} />);

    await user.keyboard("{Escape}");
    expect(onEscape).toHaveBeenCalledOnce();
  });
});
