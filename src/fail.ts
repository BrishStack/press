/** Something in a guide or the settings that must be put right. */
export interface Problem {
  /** As seen from the folder of the settings. */
  file: string;
  line?: number;
  message: string;
}

/** What every message starts with. */
export const OURS = '@brishstack/press: ';

export function fail(message: string, cause?: unknown): never {
  throw new Error(OURS + message, { cause });
}
