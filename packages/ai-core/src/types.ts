/** Provider and transport adapters meet here; no SDK/provider types escape this boundary. */
export interface ReadTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}
export interface ToolCall {
  id?: string;
  name: string;
  args: Record<string, unknown>;
}
export interface ToolReply extends ToolCall {
  result: unknown;
}
export interface ModelTurn {
  text: string;
  calls: ToolCall[];
}
export interface LlmSession {
  next(
    replies: ToolReply[],
    signal: AbortSignal,
    onText?: (delta: string) => Promise<void>,
  ): Promise<ModelTurn>;
}
export interface HistoryMessage {
  role: 'user' | 'model';
  text: string;
}
export interface LlmProvider {
  createSession(input: {
    message: string;
    system: string;
    tools: ReadTool[];
    history?: readonly HistoryMessage[];
  }): LlmSession;
}
export interface ReadTools {
  list(signal: AbortSignal): Promise<ReadTool[]>;
  call(call: ToolCall, signal: AbortSignal): Promise<unknown>;
}

/** Safe codes only: raw HTTP/SDK errors can contain credentials or user data. */
export class AssistantError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'AssistantError';
  }
}
