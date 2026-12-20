// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDS, makeExercise } from "../../helpers/fixtures";

const createExerciseAction = vi.fn();
const updateExerciseAction = vi.fn();
const deleteExerciseAction = vi.fn();
vi.mock("@/actions/exercises", () => ({
  createExerciseAction: (input: unknown) => createExerciseAction(input),
  updateExerciseAction: (input: unknown) => updateExerciseAction(input),
  deleteExerciseAction: (input: unknown) => deleteExerciseAction(input),
}));
const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() });
vi.mock("sonner", () => ({ toast }));

const { ExerciseFormDialog } = await import("@/components/builder/exercise-form-dialog");

beforeEach(() => {
  createExerciseAction.mockReset().mockResolvedValue({ ok: true, data: makeExercise({ id: "new" }) });
  updateExerciseAction.mockReset().mockResolvedValue({ ok: true, data: makeExercise() });
  deleteExerciseAction.mockReset().mockResolvedValue({ ok: true, data: undefined });
});

describe("ExerciseFormDialog create", () => {
  it("parses muscles and cues and sends the full payload, then closes and reports", async () => {
    const onSaved = vi.fn();
    render(<ExerciseFormDialog mode="create" onSaved={onSaved} trigger={<button>New</button>} />);
    await userEvent.click(screen.getByRole("button", { name: "New" }));
    const dialog = await screen.findByRole("dialog");

    await userEvent.type(within(dialog).getByLabelText("Name"), "Incline Curl");
    await userEvent.click(within(dialog).getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: "Arms (Biceps/Triceps)" }));
    await userEvent.type(within(dialog).getByLabelText("Target muscles"), "Biceps ,  Forearms ");
    await userEvent.type(within(dialog).getByLabelText("Equipment"), "Dumbbell");
    await userEvent.type(within(dialog).getByLabelText("Form cues"), "Brace{enter}{enter}Curl slow");
    await userEvent.type(within(dialog).getByLabelText("Picture link"), "https://img.test/a.png");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add exercise" }));

    await waitFor(() =>
      expect(createExerciseAction).toHaveBeenCalledWith({
        name: "Incline Curl",
        category: "arms",
        targetMuscles: ["Biceps", "Forearms"],
        equipment: "Dumbbell",
        formCues: ["Brace", "Curl slow"],
        imageUrl: "https://img.test/a.png",
      }),
    );
    expect(onSaved).toHaveBeenCalledWith(makeExercise({ id: "new" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("omits empty optional fields", async () => {
    render(<ExerciseFormDialog mode="create" trigger={<button>New</button>} />);
    await userEvent.click(screen.getByRole("button", { name: "New" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Name"), "Plank");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add exercise" }));

    await waitFor(() =>
      expect(createExerciseAction).toHaveBeenCalledWith({
        name: "Plank",
        category: "chest",
        targetMuscles: [],
        equipment: undefined,
        formCues: [],
        imageUrl: undefined,
      }),
    );
  });

  it("shows server field errors and keeps the dialog open", async () => {
    createExerciseAction.mockResolvedValue({ ok: false, error: "bad", fieldErrors: { name: ["Name is required."] } });
    render(<ExerciseFormDialog mode="create" trigger={<button>New</button>} />);
    await userEvent.click(screen.getByRole("button", { name: "New" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Name"), "x");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add exercise" }));

    expect(await screen.findByText("Name is required.")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("renders no delete control in create mode", async () => {
    render(<ExerciseFormDialog mode="create" allowDelete trigger={<button>New</button>} />);
    await userEvent.click(screen.getByRole("button", { name: "New" }));
    await screen.findByRole("dialog");
    expect(screen.queryByRole("button", { name: /Delete/ })).not.toBeInTheDocument();
  });
});

describe("ExerciseFormDialog edit", () => {
  const exercise = makeExercise({
    id: IDS.exercise,
    name: "Barbell Bench Press",
    category: "chest",
    target_muscles: ["Chest", "Triceps"],
    equipment: "Barbell",
    form_cues: ["Feet flat", "Bar to mid chest"],
    image_url: null,
  });

  it("prefills from the exercise and sends the id on save", async () => {
    const onSaved = vi.fn();
    render(
      <ExerciseFormDialog mode="edit" exercise={exercise} allowDelete onSaved={onSaved} trigger={<button>Edit</button>} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog");

    expect(within(dialog).getByLabelText("Name")).toHaveValue("Barbell Bench Press");
    expect(within(dialog).getByLabelText("Target muscles")).toHaveValue("Chest, Triceps");
    expect(within(dialog).getByLabelText("Equipment")).toHaveValue("Barbell");

    await userEvent.clear(within(dialog).getByLabelText("Name"));
    await userEvent.type(within(dialog).getByLabelText("Name"), "Flat Bench");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(updateExerciseAction).toHaveBeenCalledWith({
        id: IDS.exercise,
        name: "Flat Bench",
        category: "chest",
        targetMuscles: ["Chest", "Triceps"],
        equipment: "Barbell",
        formCues: ["Feet flat", "Bar to mid chest"],
        imageUrl: undefined,
      }),
    );
    expect(onSaved).toHaveBeenCalled();
  });

  it("deletes after confirming", async () => {
    render(<ExerciseFormDialog mode="edit" exercise={exercise} allowDelete trigger={<button>Edit</button>} />);
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: /Delete/ }));
    const alert = await screen.findByRole("alertdialog");
    await userEvent.click(within(alert).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(deleteExerciseAction).toHaveBeenCalledWith({ id: IDS.exercise }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("keeps the dialog open and shows errors when the save fails", async () => {
    updateExerciseAction.mockResolvedValue({ ok: false, error: "bad", fieldErrors: { name: ["Taken."] } });
    const onSaved = vi.fn();
    render(<ExerciseFormDialog mode="edit" exercise={exercise} onSaved={onSaved} trigger={<button>Edit</button>} />);
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Name"), "!");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Taken.")).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("keeps the dialog open when the delete fails", async () => {
    deleteExerciseAction.mockResolvedValue({ ok: false, error: "In use" });
    render(<ExerciseFormDialog mode="edit" exercise={exercise} allowDelete trigger={<button>Edit</button>} />);
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: /Delete/ }));
    const alert = await screen.findByRole("alertdialog");
    await userEvent.click(within(alert).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(deleteExerciseAction).toHaveBeenCalled());
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("hides delete when allowDelete is false", async () => {
    render(<ExerciseFormDialog mode="edit" exercise={exercise} trigger={<button>Edit</button>} />);
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    await screen.findByRole("dialog");
    expect(screen.queryByRole("button", { name: /Delete/ })).not.toBeInTheDocument();
  });
});
