import { useState, useRef, useEffect } from 'react';
import { Socket } from 'socket.io-client';
import { useChatStore } from '../store/chat.store';
import { useAuthStore } from '../store/auth.store';
import { api } from '../lib/api';

interface SearchUser {
  id: string;
  username: string;
  displayName: string;
}

export default function ConversationList({ socket }: { socket: Socket }) {
  const { conversations, activeConversationId, setActiveConversation, setConversations } = useChatStore();
  const { user } = useAuthStore();
  const [showNew, setShowNew]       = useState(false);
  const [query, setQuery]           = useState('');
  const [results, setResults]       = useState<SearchUser[]>([]);
  const [searching, setSearching]   = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout>>();

  // Debounce search
  useEffect(() => {
    if (!query.trim() || query.length < 2) { setResults([]); return; }
    setSearching(true);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(async () => {
      try {
        const { data } = await api.get('/auth/users/search', { params: { q: query } });
        setResults(data.filter((u: SearchUser) => u.id !== user?.id));
      } catch {}
      finally { setSearching(false); }
    }, 350);
  }, [query]);

  const startConversation = async (targetUser: SearchUser) => {
    try {
      await api.post('/conversations', {
        type: 'direct',
        memberIds: [targetUser.id],
      });
      const { data } = await api.get('/conversations');
      setConversations(data);
      // Set active conversation với user vừa chọn
      const conv = data.find((c: any) =>
        c.type === 'direct' && c.members.some((m: any) => m.userId === targetUser.id)
      );
      if (conv) setActiveConversation(conv.id);
    } catch (err: any) {
      alert(err.response?.data?.message ?? 'Lỗi');
    } finally {
      setShowNew(false);
      setQuery('');
      setResults([]);
    }
  };

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

      {/* Header */}
      <div style={{ padding: '16px', borderBottom: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{
            fontFamily: "'JetBrains Mono', monospace", fontSize: 10,
            color: 'var(--text-muted)', letterSpacing: 2, textTransform: 'uppercase',
          }}>
            Conversations
          </span>
          <button onClick={() => { setShowNew(!showNew); setQuery(''); setResults([]); }} style={{
            background: showNew ? 'var(--cipher-glow)' : 'transparent',
            border: `1px solid ${showNew ? 'var(--border-accent)' : 'var(--border)'}`,
            borderRadius: 8, width: 28, height: 28, cursor: 'pointer',
            color: showNew ? 'var(--cipher)' : 'var(--text-muted)',
            fontSize: 18, display: 'flex', alignItems: 'center', justifyContent: 'center',
            transition: 'all 0.15s',
          }}>
            {showNew ? '×' : '+'}
          </button>
        </div>

        {/* Search box */}
        {showNew && (
          <div style={{ marginTop: 12, position: 'relative' }}>
            <input
              autoFocus
              placeholder="Tìm username..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{
                width: '100%', background: 'var(--surface2)',
                border: '1px solid var(--border-accent)', borderRadius: 8,
                padding: '8px 12px', color: 'var(--text-primary)',
                fontFamily: "'DM Sans', sans-serif", fontSize: 13, outline: 'none',
              }}
            />

            {/* Dropdown results */}
            {(results.length > 0 || searching || query.length >= 2) && (
              <div style={{
                position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 50,
                background: 'var(--surface2)', border: '1px solid var(--border)',
                borderRadius: 8, marginTop: 4, overflow: 'hidden',
                boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
              }}>
                {searching && (
                  <div style={{ padding: '10px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: 'var(--text-muted)' }}>
                    // searching...
                  </div>
                )}

                {!searching && query.length >= 2 && results.length === 0 && (
                  <div style={{ padding: '10px 12px', fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: 'var(--text-muted)' }}>
                    // no users found
                  </div>
                )}

                {results.map((u) => (
                  <div key={u.id} onClick={() => startConversation(u)} style={{
                    padding: '10px 12px', cursor: 'pointer',
                    display: 'flex', alignItems: 'center', gap: 10,
                    borderBottom: '1px solid var(--border)',
                    transition: 'background 0.1s',
                  }}
                    onMouseEnter={(e) => (e.currentTarget as HTMLDivElement).style.background = 'var(--surface3)'}
                    onMouseLeave={(e) => (e.currentTarget as HTMLDivElement).style.background = 'transparent'}
                  >
                    <div style={{
                      width: 32, height: 32, borderRadius: 8, flexShrink: 0,
                      background: 'var(--cipher-glow)', border: '1px solid var(--border-accent)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontFamily: "'Syne', sans-serif", fontWeight: 700, fontSize: 13, color: 'var(--cipher)',
                    }}>
                      {u.displayName?.[0]?.toUpperCase()}
                    </div>
                    <div>
                      <p style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 500 }}>
                        {u.displayName}
                      </p>
                      <p style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: 'var(--text-muted)' }}>
                        @{u.username}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Conversation list */}
      <div style={{ flex: 1, overflowY: 'auto' }}>
        {conversations.length === 0 && (
          <div style={{ padding: 24, textAlign: 'center' }}>
            <p style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: 'var(--text-muted)', lineHeight: 2 }}>
              // no conversations yet<br/>
              // click + to start chatting
            </p>
          </div>
        )}

        {conversations.map((conv) => {
          const other = conv.members.find((m) => m.userId !== user?.id);
          const name  = conv.type === 'direct' ? (other?.displayName || other?.username) : conv.name;
          const isActive = conv.id === activeConversationId;

          return (
            <div key={conv.id} onClick={() => setActiveConversation(conv.id)} style={{
              padding: '12px 16px', cursor: 'pointer',
              borderBottom: '1px solid var(--border)',
              background: isActive ? 'var(--surface2)' : 'transparent',
              borderLeft: isActive ? '2px solid var(--cipher)' : '2px solid transparent',
              transition: 'all 0.15s',
              display: 'flex', alignItems: 'center', gap: 12,
            }}
              onMouseEnter={(e) => { if (!isActive) (e.currentTarget as HTMLDivElement).style.background = 'var(--surface1)'; }}
              onMouseLeave={(e) => { if (!isActive) (e.currentTarget as HTMLDivElement).style.background = 'transparent'; }}
            >
              <div style={{
                width: 38, height: 38, borderRadius: 12, flexShrink: 0,
                background: isActive ? 'rgba(0,201,167,0.2)' : 'var(--surface3)',
                border: `1px solid ${isActive ? 'var(--border-accent)' : 'var(--border)'}`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontFamily: "'Syne', sans-serif", fontWeight: 700, fontSize: 15,
                color: isActive ? 'var(--cipher)' : 'var(--text-secondary)',
              }}>
                {name?.[0]?.toUpperCase() ?? '?'}
              </div>

              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{
                  fontSize: 13, fontWeight: 500,
                  color: isActive ? 'var(--cipher)' : 'var(--text-primary)',
                  marginBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                }}>
                  {name}
                </p>
                <p style={{
                  fontFamily: "'JetBrains Mono', monospace", fontSize: 10,
                  color: 'var(--text-muted)', whiteSpace: 'nowrap',
                  overflow: 'hidden', textOverflow: 'ellipsis',
                }}>
                  {conv.lastMessage ? '🔒 encrypted' : '// new conversation'}
                </p>
              </div>

              {conv.unreadCount > 0 && (
                <div style={{
                  background: 'var(--cipher)', color: '#07090D',
                  borderRadius: 99, minWidth: 18, height: 18,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 10, fontWeight: 700, padding: '0 5px',
                }}>
                  {conv.unreadCount}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}