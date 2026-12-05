import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, Message } from '../api';

export default function ChatPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [otherName, setOtherName] = useState('');
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.chats().then(r => {
      const c = r.chats.find(x => x.id === +id!);
      if (c?.other) setOtherName(c.other.displayName);
    }).catch(() => {});
  }, [id]);

  useEffect(() => {
    let alive = true;
    const load = () => api.messages(+id!).then(r => {
      if (!alive) return;
      setMessages(r.messages);
    }).catch(e => setError(e.message));
    load();
    const t = setInterval(load, 4000);
    return () => { alive = false; clearInterval(t); };
  }, [id]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText('');
    try {
      const r = await api.sendMessage(+id!, t);
      setMessages(m => [...m, r.message]);
    } catch (err: any) { setError(err.message); setText(t); }
  }

  return (
    <div className="chat-page">
      <header className="subbar">
        <button className="ghost" onClick={() => nav('/messages')}>← Back</button>
        <b>{otherName || 'Chat'}</b>
        <span />
      </header>
      {error && <div className="error center">{error}</div>}
      <div className="chat-scroll">
        {messages.map(m => (
          <div key={m.id} className={m.mine ? 'bubble mine' : 'bubble'}>
            {!m.mine && <div className="bubble-sender">{m.sender.displayName}</div>}
            {m.text}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
      <form className="comment-box" onSubmit={send}>
        <input placeholder="Message…" value={text} onChange={e => setText(e.target.value)} maxLength={1000} />
        <button className="primary" type="submit" disabled={!text.trim()}>Send</button>
      </form>
    </div>
  );
}
