import { create } from 'zustand';

interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;       // ciphertext — decrypt trước khi hiển thị
  iv: string;
  messageType: string;
  createdAt: string;
  plaintext?: string; // sau khi decrypt
}

interface Conversation {
  id: string;
  type: string;
  name: string | null;
  members: { userId: string; username: string; displayName: string }[];
  lastMessage: any;
  unreadCount: number;
}

interface ChatState {
  conversations: Conversation[];
  activeConversationId: string | null;
  messages: Record<string, Message[]>;
  setConversations: (convs: Conversation[]) => void;
  setActiveConversation: (id: string) => void;
  addMessage: (msg: Message) => void;
  setMessages: (conversationId: string, msgs: Message[]) => void;
}

export const useChatStore = create<ChatState>((set) => ({
  conversations: [],
  activeConversationId: null,
  messages: {},

  setConversations: (conversations) => set({ conversations }),
  setActiveConversation: (id) => set({ activeConversationId: id }),

  addMessage: (msg) =>
    set((state) => ({
      messages: {
        ...state.messages,
        [msg.conversationId]: [
          ...(state.messages[msg.conversationId] ?? []),
          msg,
        ],
      },
    })),

  setMessages: (conversationId, msgs) =>
    set((state) => ({
      messages: { ...state.messages, [conversationId]: msgs },
    })),
}));