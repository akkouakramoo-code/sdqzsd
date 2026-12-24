export type ThinkingMode = 'fast' | 'balanced' | 'deep';

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  /** Base64 encoded raw data without data: URL prefix */
  data: string;
  /** Byte size of original file */
  size: number;
  /** Kind of attachment for UI rendering */
  kind: 'image' | 'document' | 'text';
}

export interface CitationSource {
  url: string;
  title?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  attachments?: Attachment[];
  sources?: CitationSource[];
  thoughtSummary?: string;
  error?: string;
  thinkingMode?: ThinkingMode;
  usedWebSearch?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface ChatSettings {
  thinkingMode: ThinkingMode;
  webSearch: boolean;
  systemInstruction: string;
}
