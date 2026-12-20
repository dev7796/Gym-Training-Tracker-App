// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeExercise } from "../../helpers/fixtures";
import type { GeneratedPlan } from "@/lib/ai/plan-utils";

const saveGeneratedPlanAction = vi.fn();
vi.mock("@/actions/plans", () => ({ saveGeneratedPlanAction: (input: unknown) => saveGeneratedPlanAction(input) }));
vi.mock("@/actions/exercises", () => ({
  createExerciseAction: vi.fn(),
  updateExerciseAction: vi.fn(),
  deleteExerciseAction: vi.fn(),
}));
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
vi.mock("sonner", () => ({ toast }));
const router = { push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/components/captcha", () => ({
  Captcha: ({ onToken }: { onToken: (t: string | undefined) => void }) => (
    <button type="button" onClick={() => onToken("test-token")}>
      solve captcha
    </button>
  ),
}));

const { AiPlanGenerator } = await import("@/components/builder/ai-plan-generator");

const bench = makeExercise({ id: "bench", name: "Bench", category: "chest" });
const squat = makeExercise({ id: "squat", name: "Back Squat", category: "legs" });

const draftPlan: GeneratedPlan = {
  title: "AI Strength",
  summary: "Three day split.",
  skipped: ["Ghost Lift"],
  days: [
    {
      dayNumber: 1,
      title: "Day 1 / Push",
      focus: "Push",
      exercises: [
        { exerciseId: "bench", exerciseName: "Bench", category: "chest", targetSets: 3, targetReps: "10", restSeconds: 60, notes: "controlled" },
      ],
    },
  ],
};

const fullFacts = { heightCm: 180, weightKg: 80, bodyFatPct: 20, goals: "Lose fat", injuries: null, equipment: "   " };

function setup(props: Partial<Parameters<typeof AiPlanGenerator>[0]> = {}) {
  return render(
    <AiPlanGenerator
      traineeId={IDS.trainee}
      traineeName="Ana"
      facts={fullFacts}
      unitSystem="metric"
      exercises={[bench, squat]}
      {...props}
    />,
  );
}

function fetchResolving(body: unknown, ok = true) {
  return vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: ok ? 200 : 500 }));
}

beforeEach(() => {
  saveGeneratedPlanAction.mockReset().mockResolvedValue({ ok: true, data: { id: "newplan" } });
  router.push.mockReset();
  toast.error.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("AiPlanGenerator facts panel", () => {
  it("shows the facts and 'Not provided' for missing data, with no generic note when there is context", () => {
    setup();
    expect(screen.getByText("180 cm")).toBeInTheDocument();
    expect(screen.getByText("80 kg")).toBeInTheDocument();
    expect(screen.getByText("20%")).toBeInTheDocument();
    expect(screen.getByText("Lose fat")).toBeInTheDocument();
    // injuries null and equipment whitespace both render "Not provided"
    expect(screen.getAllByText("Not provided")).toHaveLength(2);
    expect(screen.queryByText(/the plan will be generic/)).not.toBeInTheDocument();
  });

  it("shows a dash for missing body fat and the generic-plan note with no context", () => {
    setup({ facts: { heightCm: null, weightKg: null, bodyFatPct: null, goals: null, injuries: null, equipment: null } });
    // height, weight and body fat all render as a dash
    expect(screen.getAllByText("–")).toHaveLength(3);
    expect(screen.getByText(/the plan will be generic/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Fill in Ana/ })).toHaveAttribute("href", `/trainer/trainees/${IDS.trainee}`);
  });
});

describe("AiPlanGenerator generate", () => {
  it("refuses to generate without a captcha token", () => {
    setup();
    expect(screen.getByRole("button", { name: /Generate AI Plan/ })).toBeDisabled();
    // submitting the form directly (guard path) toasts and does not call the API
    const fetchMock = fetchResolving({ data: draftPlan });
    vi.stubGlobal("fetch", fetchMock);
    fireEvent.submit(screen.getByRole("button", { name: /Generate AI Plan/ }).closest("form") as HTMLElement);
    expect(toast.error).toHaveBeenCalledWith("Complete the security check first.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts the options and captcha token, then opens the editor", async () => {
    const fetchMock = fetchResolving({ data: draftPlan });
    vi.stubGlobal("fetch", fetchMock);
    setup();

    await userEvent.click(screen.getByLabelText("Days per week"));
    await userEvent.click(await screen.findByRole("option", { name: "4" }));
    await userEvent.clear(screen.getByLabelText("Session length (min)"));
    await userEvent.type(screen.getByLabelText("Session length (min)"), "45");
    await userEvent.click(screen.getByLabelText("Experience"));
    await userEvent.click(await screen.findByRole("option", { name: "Advanced" }));
    await userEvent.type(screen.getByLabelText("Focus (optional)"), "Posterior chain");
    await userEvent.click(screen.getByRole("button", { name: "solve captcha" }));
    await userEvent.click(screen.getByRole("button", { name: /Generate AI Plan/ }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/ai/generate-plan");
    expect(JSON.parse(init.body)).toEqual({
      traineeId: IDS.trainee,
      daysPerWeek: 4,
      sessionMinutes: 45,
      experience: "advanced",
      focus: "Posterior chain",
      captchaToken: "test-token",
    });

    // editor is now shown with the title, summary and skipped names
    expect(await screen.findByDisplayValue("AI Strength")).toBeInTheDocument();
    expect(screen.getByText(/Not added \(not in your library\): Ghost Lift/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Generate AI Plan/ })).not.toBeInTheDocument();
  });

  it("shows a loading state and disables the form while waiting", async () => {
    let release: (value: Response) => void = () => {};
    const fetchMock = vi.fn().mockReturnValue(new Promise<Response>((resolve) => (release = resolve)));
    vi.stubGlobal("fetch", fetchMock);
    setup();
    await userEvent.click(screen.getByRole("button", { name: "solve captcha" }));
    await userEvent.click(screen.getByRole("button", { name: /Generate AI Plan/ }));

    expect(await screen.findByText(/Drafting the plan/)).toBeInTheDocument();
    expect(screen.getByLabelText("Session length (min)")).toBeDisabled();
    release(new Response(JSON.stringify({ data: draftPlan }), { status: 200 }));
    expect(await screen.findByDisplayValue("AI Strength")).toBeInTheDocument();
  });

  it("shows the API error message and resets the captcha", async () => {
    const fetchMock = fetchResolving({ error: { message: "Model is busy." } }, false);
    vi.stubGlobal("fetch", fetchMock);
    setup();
    await userEvent.click(screen.getByRole("button", { name: "solve captcha" }));
    await userEvent.click(screen.getByRole("button", { name: /Generate AI Plan/ }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Model is busy."));
    // token was consumed so the button is disabled again
    expect(screen.getByRole("button", { name: /Generate AI Plan/ })).toBeDisabled();
  });

  it("uses a default message when the response has no data", async () => {
    const fetchMock = fetchResolving({});
    vi.stubGlobal("fetch", fetchMock);
    setup();
    await userEvent.click(screen.getByRole("button", { name: "solve captcha" }));
    await userEvent.click(screen.getByRole("button", { name: /Generate AI Plan/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Could not generate a plan. Try again."));
  });

  it("shows a network-failure message when the fetch rejects", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", fetchMock);
    setup();
    await userEvent.click(screen.getByRole("button", { name: "solve captcha" }));
    await userEvent.click(screen.getByRole("button", { name: /Generate AI Plan/ }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Could not reach the AI service. Check your connection."),
    );
  });
});

describe("AiPlanGenerator save / regenerate / discard", () => {
  async function generate(plan: GeneratedPlan = draftPlan) {
    const fetchMock = fetchResolving({ data: plan });
    vi.stubGlobal("fetch", fetchMock);
    setup();
    await userEvent.click(screen.getByRole("button", { name: "solve captcha" }));
    await userEvent.click(screen.getByRole("button", { name: /Generate AI Plan/ }));
    await screen.findByDisplayValue(plan.title);
  }

  it("saves the draft as an AI plan and navigates to the builder", async () => {
    await generate();
    await userEvent.click(screen.getByRole("button", { name: "Save to draft plan" }));

    await waitFor(() =>
      expect(saveGeneratedPlanAction).toHaveBeenCalledWith({
        traineeId: IDS.trainee,
        title: "AI Strength",
        notes: "Three day split.",
        source: "ai",
        days: [
          {
            dayNumber: 1,
            title: "Day 1 / Push",
            focus: "Push",
            exercises: [
              { exerciseId: "bench", targetSets: 3, targetReps: "10", restSeconds: 60, notes: "controlled" },
            ],
          },
        ],
      }),
    );
    expect(router.push).toHaveBeenCalledWith(`/trainer/trainees/${IDS.trainee}/plans/newplan`);
  });

  it("omits empty summary, focus and notes when saving", async () => {
    const bare: GeneratedPlan = {
      title: "Minimal",
      summary: "",
      skipped: [],
      days: [
        {
          dayNumber: 1,
          title: "Day 1",
          focus: "",
          exercises: [{ exerciseId: "bench", exerciseName: "Bench", category: "chest", targetSets: 3, targetReps: "8", restSeconds: 60, notes: "" }],
        },
      ],
    };
    await generate(bare);
    await userEvent.click(screen.getByRole("button", { name: "Save to draft plan" }));

    await waitFor(() =>
      expect(saveGeneratedPlanAction).toHaveBeenCalledWith({
        traineeId: IDS.trainee,
        title: "Minimal",
        notes: undefined,
        source: "ai",
        days: [
          { dayNumber: 1, title: "Day 1", focus: undefined, exercises: [{ exerciseId: "bench", targetSets: 3, targetReps: "8", restSeconds: 60, notes: undefined }] },
        ],
      }),
    );
  });

  it("does not navigate when the save fails", async () => {
    saveGeneratedPlanAction.mockResolvedValue({ ok: false, error: "nope" });
    await generate();
    await userEvent.click(screen.getByRole("button", { name: "Save to draft plan" }));
    await waitFor(() => expect(saveGeneratedPlanAction).toHaveBeenCalled());
    expect(router.push).not.toHaveBeenCalled();
  });

  it("disables Save when the draft has zero days", async () => {
    await generate({ ...draftPlan, days: [] });
    expect(screen.getByRole("button", { name: "Save to draft plan" })).toBeDisabled();
    expect(screen.getByText(/Every day was removed/)).toBeInTheDocument();
  });

  it("regenerate returns to the form and needs a fresh token", async () => {
    await generate();
    await userEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(screen.getByRole("button", { name: /Generate AI Plan/ })).toBeDisabled();
  });

  it("discard returns to the form", async () => {
    await generate();
    await userEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getByRole("button", { name: /Generate AI Plan/ })).toBeInTheDocument();
  });
});
