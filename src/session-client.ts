// opencode-roundtable — Session client contract shared by OpenCode 1.x and 2.x

export interface SessionTokenUsage {
  input?: number;
  output?: number;
}

export interface SessionError {
  name: string;
  message: string;
}

export interface SessionPromptResult {
  text: string;
  tokens?: SessionTokenUsage;
  error: SessionError | null;
}

export interface SessionClient {
  createSession(): Promise<string>;
  deleteSession(sessionId: string): Promise<void>;
  abortSession(sessionId: string): Promise<void>;
  promptAgent(input: {
    sessionId: string;
    agent: string;
    prompt: string;
  }): Promise<SessionPromptResult>;
}

export function sessionError(name: string, message: string): SessionError {
  return { name: name || "error", message };
}

export function formatSessionError(error: SessionError): string {
  return error.message ? `${error.name}: ${error.message}` : error.name;
}

export function isAbortError(message: string): boolean {
  return /abort|cancel|interrupt/i.test(message);
}

export function isContextOverflowError(error: SessionError): boolean {
  return error.name === "context_overflow" || /context[_ ]overflow/i.test(error.message);
}

/**
 * Delete a session robustly. On abort the session store may still be flushing
 * the interrupted generation — the first delete can fail with the session
 * still listed. Retry a few times with backoff and log the final failure so
 * broken leftover sessions stop happening silently.
 */
export async function deleteSessionSafely(
  client: SessionClient,
  sessionId: string,
  logPrefix = "roundtable",
): Promise<void> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await client.deleteSession(sessionId);
      return;
    } catch (e) {
      if (attempt === 3) {
        console.error(
          `[${logPrefix}] FAILED to delete session ${sessionId} after 3 attempts: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
  }
}
