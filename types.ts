export enum MessageRole {
  USER = 'user',
  ASSISTANT = 'assistant',
  SYSTEM = 'system'
}

export interface Attachment {
  mimeType: string;
  data: string; // base64
}

export interface ActionLog {
  type: 'file' | 'task' | 'image' | 'error' | 'browser';
  content: string;
  status: 'pending' | 'completed' | 'failed';
}

export interface FileChange {
  path: string;
  status: 'created' | 'modified';
  added: number;
  removed: number;
}

export interface SessionSummary {
  checkpointId: string;
  timestamp: number;
  changes: FileChange[];
}

export type MessageBlock = 
  | { type: 'text'; content: string }
  | { type: 'image'; attachment: Attachment }
  | { type: 'action'; action: ActionLog }
  | { type: 'summary'; summary: SessionSummary };

export interface Message {
  id: string;
  role: MessageRole;
  content: string; // Raw content for API history context
  uiBlocks?: MessageBlock[]; // Processed blocks for UI rendering (Text, Action, Text, Action...)
  attachments?: Attachment[];
  timestamp: number;
  isError?: boolean; // Flag for runtime errors
}

export interface File {
  name: string; // full path e.g., index.html
  content: string;
  language: string;
}

export interface Checkpoint {
  id: string;
  timestamp: number;
  description: string;
  files: Record<string, File>;
}

export interface PlanItem {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  inProgress?: boolean;
}

export interface ChatSession {
  id: string;
  title: string;
  timestamp: number;
  messages: Message[];
  files: Record<string, File>;
  plan: PlanItem[];
}

export enum TabOption {
  PREVIEW = 'Preview',
  CODE = 'Code'
}

export interface AppState {
  files: Record<string, File>;
  messages: Message[];
  plan: PlanItem[];
  isPlanMode: boolean;
  isThinkMode: boolean;
  isNanoBananaEnabled: boolean;
  isGoogleSearchEnabled: boolean;
  activeTab: TabOption;
  selectedFile: string | null;
  checkpoints: Checkpoint[];
}