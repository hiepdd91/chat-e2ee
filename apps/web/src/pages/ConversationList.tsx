import { useState } from 'react';
import { Socket } from 'socket.io-client';
import { useChatStore } from '../store/chat.store';
import { useAuthStore } from '../store/auth.store';
import { api } from '../lib/api';

export default function ConversationList({ socket }: { socket: Socket }) {
  const { conversations, activeConversationId, setActiveConversation, setConversations } = useChatStore();
  const { user } = useAuthStore();
  const [showNew, setShowNew] = useState(false);
  const [targetUserId, setTargetUserId] = useState('');

  const createConversation = async () => {
    if (!targetUserId.trim()) return;
    try {
      await api.post('/conversations', { type: 'direct', memberIds: [targetUserId.trim()] });
      const { data } = await api.get('/conversations');
      setConversations(data);
      setShowNew(false);
      setTargetUserId('');
    } catch (err: any) {
      alert(err.response?.data?.message ?? 'Lỗi tạo conversation');
    }
  };

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

      {/* Header */}
      <div style={{ padding: '16px', borderBottom: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: showNew ? 12 : 0 }}>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: 'var(--text-muted)', letterSpacing: 2, textTransform: 'uppercase' }}>
            Conversations
          </span>
          <button onClick={() => setShowNew(!showNew)} style={{
            background: showNew ? 'var(--cipher-glow)' : 'transparent',
            border: `1px solid ${showNew ? 'var(--border-accent)' : 'var(--border)'}`,
            borderRadius: 8, width: 28, height: 28, cursor: 'pointer',
            color: showNew ? 'var(--cipher)' : 'var(--text-muted)',
            fontSize: 18, display: 'flex', alignItems: 'center', justifyContent: 'center',
            transition: 'all 0.15s',
          }}>+</button>
        </div>

        {showNew && (
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <input
              placeholder="User ID..."
              value={targetUserId}
              onChange={(e) => setTargetUserId(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && createConversation()}
              style={{
                flex: 1, background: 'var(--surface2)', border: '1px solid var(--border)',
                borderRadius: 8, padding: '7px 10px', color: 'var(--text-primary)',
                fontFamily: "'JetBrains Mono', monospace", fontSize: 11, outline: 'none',
              }}
              onFocus={(e) => e.target.style.borderColor = 'var(--border-accent)'}
              onBlur={(e) => e.target.style.borderColor = 'var(--border)'}
            />
            <button onClick={createConversation} style={{
              background: 'var(--cipher)', border: 'none', borderRadius: 8,
              padding: '7px 12px', color: '#07090D', fontWeight: 700,
              fontSize: 12, cursor: 'pointer',
            }}>Go</button>
          </div>
        )}
      </div>

      {/* List */}
      <div style={{ flex: 1, overflowY: 'auto' }}>
        {conversations.length === 0 && (
          <div style={{ padding: 24, textAlign: 'center' }}>
            <p style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: 'var(--text-muted)' }}>
              // no conversations yet
            </p>
          </div>
        )}

        {conversations.map((conv) => {
          const other = conv.members.find((m) => m.userId !== user?.id);
          const name = con