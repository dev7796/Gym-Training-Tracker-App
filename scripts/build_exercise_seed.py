#!/usr/bin/env python3
"""Builds supabase/seed.sql (and the optional image file) from an open exercise dataset.

Source: https://github.com/yuhonas/free-exercise-db
  * Exercise DATA (names, muscles, instructions) is public domain (The Unlicense).
  * Exercise IMAGES have unverified rights. They are written to a SEPARATE,
    opt-in file (supabase/seed_exercise_images.sql). Check the rights before
    you use them on a public site.

Usage:  python3 scripts/build_exercise_seed.py [path/to/exercises.json]
With no argument the dataset is downloaded.
"""
import json
import sys
import urllib.request
from pathlib import Path

DATA_URL = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json"
IMAGE_BASE = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/"
ROOT = Path(__file__).resolve().parent.parent

# category -> dataset exercise names, in the order they should be listed
PICKS = {
    "chest": [
        "Barbell Bench Press - Medium Grip", "Dumbbell Bench Press", "Incline Dumbbell Press",
        "Barbell Incline Bench Press - Medium Grip", "Decline Barbell Bench Press",
        "Decline Dumbbell Bench Press", "Dumbbell Flyes", "Incline Dumbbell Flyes",
        "Cable Crossover", "Low Cable Crossover", "Pushups", "Incline Push-Up", "Decline Push-Up",
        "Dips - Chest Version", "Butterfly", "Machine Bench Press", "Smith Machine Bench Press",
        "Close-Grip Barbell Bench Press", "Wide-Grip Barbell Bench Press", "Bent-Arm Dumbbell Pullover",
    ],
    "arms": [
        "Barbell Curl", "Dumbbell Bicep Curl", "Hammer Curls", "Preacher Curl", "Concentration Curls",
        "Incline Dumbbell Curl", "EZ-Bar Curl", "Cable Hammer Curls - Rope Attachment",
        "Standing Biceps Cable Curl", "Zottman Curl", "Triceps Pushdown",
        "Triceps Pushdown - Rope Attachment", "Dips - Triceps Version", "Bench Dips",
        "EZ-Bar Skullcrusher", "Lying Triceps Press", "Standing Dumbbell Triceps Extension",
        "Tricep Dumbbell Kickback", "Cable Rope Overhead Triceps Extension", "Seated Triceps Press",
        "Close-Grip Push-Up off of a Dumbbell", "Palms-Up Barbell Wrist Curl Over A Bench",
    ],
    "legs": [
        "Barbell Squat", "Front Barbell Squat", "Goblet Squat", "Bodyweight Squat", "Hack Squat",
        "Smith Machine Squat", "Leg Press", "Leg Extensions", "Lying Leg Curls", "Seated Leg Curl",
        "Romanian Deadlift", "Stiff-Legged Barbell Deadlift", "Sumo Deadlift", "Dumbbell Lunges",
        "Barbell Lunge", "Barbell Walking Lunge", "Split Squat with Dumbbells", "Dumbbell Step Ups",
        "Step-up with Knee Raise", "Barbell Hip Thrust", "Barbell Glute Bridge", "Butt Lift (Bridge)",
        "Glute Kickback", "Thigh Adductor", "Thigh Abductor", "Standing Calf Raises",
        "Seated Calf Raise", "Calf Press On The Leg Press Machine",
    ],
    "back": [
        "Barbell Deadlift", "Pullups", "Chin-Up", "Wide-Grip Lat Pulldown",
        "Close-Grip Front Lat Pulldown", "V-Bar Pulldown", "Underhand Cable Pulldowns",
        "Straight-Arm Pulldown", "Bent Over Barbell Row", "Reverse Grip Bent-Over Rows",
        "One-Arm Dumbbell Row", "Bent Over Two-Dumbbell Row", "Seated Cable Rows",
        "T-Bar Row with Handle", "Leverage Iso Row", "Inverted Row", "Rack Pulls", "Barbell Shrug",
        "Dumbbell Shrug", "Hyperextensions (Back Extensions)", "Good Morning", "Superman",
    ],
    "shoulders": [
        "Standing Military Press", "Barbell Shoulder Press", "Seated Barbell Military Press",
        "Dumbbell Shoulder Press", "Seated Dumbbell Press", "Arnold Dumbbell Press",
        "Machine Shoulder (Military) Press", "Push Press", "Side Lateral Raise",
        "Cable Seated Lateral Raise", "Standing Low-Pulley Deltoid Raise", "Front Dumbbell Raise",
        "Front Plate Raise", "Front Cable Raise", "Seated Bent-Over Rear Delt Raise",
        "Bent Over Dumbbell Rear Delt Raise With Head On Bench", "Reverse Flyes",
        "Reverse Machine Flyes", "Face Pull", "Upright Barbell Row", "Standing Dumbbell Upright Row",
        "Handstand Push-Ups",
    ],
    "core": [
        "Plank", "Side Bridge", "Crunches", "Sit-Up", "Decline Crunch", "Reverse Crunch",
        "Cross-Body Crunch", "Oblique Crunches", "Tuck Crunch", "Exercise Ball Crunch", "Cable Crunch",
        "Air Bike", "Russian Twist", "Mountain Climbers", "Hanging Leg Raise", "Hanging Pike",
        "Knee/Hip Raise On Parallel Bars", "Flat Bench Lying Leg Raise", "Flutter Kicks", "Dead Bug",
        "Toe Touchers", "Jackknife Sit-Up", "Seated Leg Tucks", "Bottoms Up", "Ab Roller",
        "Barbell Ab Rollout", "Pallof Press", "Standing Cable Wood Chop",
    ],
    "cardio": [
        "Running, Treadmill", "Jogging, Treadmill", "Walking, Treadmill", "Running, Outdoor",
        "Bicycling, Stationary", "Recumbent Bike", "Fan Bike", "Elliptical Trainer",
        "Rowing, Stationary", "Stairmaster", "Step Mill", "Rope Jumping", "Jumping Jacks", "Burpees",
        "High Knees", "Butt Kicks", "Shuttle Runs", "Sprints", "Hill Sprints", "Shadow Boxing",
        "Swimming, Freestyle",
    ],
}

# dataset name -> the name a trainer would actually say
RENAME = {
    "Barbell Bench Press - Medium Grip": "Barbell Bench Press",
    "Barbell Incline Bench Press - Medium Grip": "Incline Barbell Bench Press",
    "Pushups": "Push-Up",
    "Pullups": "Pull-Up",
    "Butterfly": "Pec Deck Fly",
    "Dips - Chest Version": "Chest Dip",
    "Dips - Triceps Version": "Triceps Dip",
    "Triceps Pushdown - Rope Attachment": "Rope Triceps Pushdown",
    "Cable Hammer Curls - Rope Attachment": "Cable Rope Hammer Curl",
    "Close-Grip Push-Up off of a Dumbbell": "Close-Grip Push-Up",
    "Palms-Up Barbell Wrist Curl Over A Bench": "Barbell Wrist Curl",
    "Butt Lift (Bridge)": "Glute Bridge",
    "Split Squat with Dumbbells": "Dumbbell Split Squat",
    "Calf Press On The Leg Press Machine": "Leg Press Calf Raise",
    "T-Bar Row with Handle": "T-Bar Row",
    "Hyperextensions (Back Extensions)": "Back Extension",
    "Machine Shoulder (Military) Press": "Machine Shoulder Press",
    "Bent Over Dumbbell Rear Delt Raise With Head On Bench": "Bench-Supported Rear Delt Raise",
    "Standing Low-Pulley Deltoid Raise": "Cable Lateral Raise",
    "Side Bridge": "Side Plank",
    "Air Bike": "Bicycle Crunch",
    "Knee/Hip Raise On Parallel Bars": "Captain's Chair Knee Raise",
    "Running, Treadmill": "Treadmill Run",
    "Jogging, Treadmill": "Treadmill Jog",
    "Walking, Treadmill": "Treadmill Walk",
    "Running, Outdoor": "Outdoor Run",
    "Bicycling, Stationary": "Stationary Bike",
    "Rowing, Stationary": "Rowing Machine",
    "Rope Jumping": "Jump Rope",
    "Swimming, Freestyle": "Freestyle Swim",
}


def q(value: str) -> str:
    """SQL string literal."""
    return "'" + value.replace("'", "''") + "'"


def text_array(values) -> str:
    return "array[" + ", ".join(q(v) for v in values) + "]::text[]" if values else "'{}'::text[]"


def cue(step: str) -> str:
    step = " ".join(step.split())
    return step if len(step) <= 220 else step[:217].rsplit(" ", 1)[0] + "..."


def main() -> None:
    if len(sys.argv) > 1:
        data = json.loads(Path(sys.argv[1]).read_text())
    else:
        with urllib.request.urlopen(DATA_URL, timeout=60) as response:
            data = json.loads(response.read())
    by_name = {item["name"].lower(): item for item in data}

    rows, image_rows, seen = [], [], set()
    for category, names in PICKS.items():
        for source_name in names:
            item = by_name.get(source_name.lower())
            if item is None:
                raise SystemExit(f"not in dataset: {source_name}")
            name = RENAME.get(source_name, source_name)
            if name.lower() in seen:
                raise SystemExit(f"duplicate name: {name}")
            seen.add(name.lower())

            muscles = [m.title() for m in item["primaryMuscles"] + item["secondaryMuscles"]]
            cues = [cue(s) for s in item["instructions"][:4] if s.strip()]
            equipment = (item.get("equipment") or "body only").title()
            rows.append(
                f"  ({q(name)}, {q(category)}, {text_array(muscles)}, {q(equipment)}, {text_array(cues)}, true)"
            )
            if item.get("images"):
                image_rows.append(
                    f"update public.exercises set image_url = {q(IMAGE_BASE + item['images'][0])}\n"
                    f"  where is_global and lower(name) = lower({q(name)});"
                )

    seed = (
        "-- =====================================================================\n"
        "-- FitCoach — exercise library seed. Run AFTER schema.sql.\n"
        "-- Generated by scripts/build_exercise_seed.py. Do not edit by hand.\n"
        "-- Data: github.com/yuhonas/free-exercise-db (public domain, The Unlicense).\n"
        "-- Safe to run twice: existing names are skipped.\n"
        "-- =====================================================================\n\n"
        "insert into public.exercises (name, category, target_muscles, equipment, form_cues, is_global)\nvalues\n"
        + ",\n".join(rows)
        + "\non conflict do nothing;\n"
    )
    (ROOT / "supabase" / "seed.sql").write_text(seed)

    images = (
        "-- =====================================================================\n"
        "-- OPTIONAL — exercise pictures. Run after seed.sql only if you want them.\n"
        "--\n"
        "-- WARNING: the rights to these pictures are NOT verified. The dataset\n"
        "-- owner says: do not assume they are public domain; review copyright\n"
        "-- before using them in a commercial or public-facing project.\n"
        "-- Fine for local development. For a public launch, replace them with\n"
        "-- pictures you own or have a licence for.\n"
        "-- Generated by scripts/build_exercise_seed.py.\n"
        "-- =====================================================================\n\n"
        + "\n".join(image_rows)
        + "\n"
    )
    (ROOT / "supabase" / "seed_exercise_images.sql").write_text(images)
    print(f"wrote {len(rows)} exercises, {len(image_rows)} image updates")


if __name__ == "__main__":
    main()
