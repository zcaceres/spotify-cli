import type { Session } from "./session.ts";

/**
 * A parsed line or command step from a scenario transcript.
 */
export type Step =
  | { readonly kind: "text"; readonly line: string }
  | { readonly kind: "command"; readonly command: string; readonly expected: readonly string[] };

/**
 * The result of replaying a single {@link Step}.
 */
export type Ran =
  | { readonly kind: "text"; readonly line: string }
  | {
      readonly kind: "command";
      readonly command: string;
      readonly expected: readonly string[];
      readonly actual: readonly string[];
    };

const isOutput = (line: string): boolean => line.trim() !== "" && !line.startsWith("#") && !line.startsWith(">");

/**
 * Parse a scenario transcript string into executable {@link Step}s.
 *
 * @param text - Raw scenario file contents.
 * @returns Ordered list of parsed steps.
 */
export const parse = (text: string): Step[] => {
  const lines = text.split("\n");
  const steps: Step[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    i++;
    if (!line.startsWith("> ")) {
      steps.push({ kind: "text", line });
      continue;
    }
    const expected: string[] = [];
    while (i < lines.length && isOutput(lines[i] ?? "")) expected.push(lines[i++] ?? "");
    steps.push({ kind: "command", command: line.slice(2), expected });
  }
  return steps;
};

/**
 * Execute parsed scenario steps sequentially against a {@link Session}.
 *
 * @param steps - Parsed scenario steps.
 * @param session - Fresh harness session.
 * @returns Replayed steps including actual output.
 * @throws When a command prints a blank line or a line starting with `#` or `>`.
 */
export const run = async (steps: readonly Step[], session: Session): Promise<Ran[]> => {
  const ran: Ran[] = [];
  for (const step of steps) {
    if (step.kind === "text") {
      ran.push(step);
      continue;
    }
    const actual = await session.exec(step.command);
    const unreadable = actual.find((line) => !isOutput(line));
    if (unreadable !== undefined) {
      throw new Error(
        `"${step.command}" printed a line a scenario can't hold (blank, or starting # or >): "${unreadable}"`,
      );
    }
    ran.push({ ...step, actual });
  }
  return ran;
};

const matches = (step: Ran): boolean =>
  step.kind === "text" ||
  (step.expected.length === step.actual.length && step.expected.every((line, i) => line === step.actual[i]));

/**
 * Check whether every command step matched its expected output.
 *
 * @param ran - Replayed steps from {@link run}.
 * @returns `true` if every command matched.
 */
export const passed = (ran: readonly Ran[]): boolean => ran.every(matches);

/**
 * Render the scenario as it ran (what every command prints now).
 *
 * @param ran - Replayed steps from {@link run}.
 * @returns Formatted scenario transcript.
 */
export const render = (ran: readonly Ran[]): string =>
  ran.flatMap((step) => (step.kind === "text" ? [step.line] : [`> ${step.command}`, ...step.actual])).join("\n");

/**
 * Render a diff-style report showing `- expected` / `+ actual` for any mismatched command.
 *
 * @param ran - Replayed steps from {@link run}.
 * @returns Human-readable diff report.
 */
export const report = (ran: readonly Ran[]): string =>
  ran
    .flatMap((step) => {
      if (step.kind === "text") return [step.line];
      if (matches(step)) return [`> ${step.command}`, ...step.actual];
      return [
        `> ${step.command}`,
        ...step.expected.map((line) => `- ${line}`),
        ...step.actual.map((line) => `+ ${line}`),
      ];
    })
    .join("\n");
