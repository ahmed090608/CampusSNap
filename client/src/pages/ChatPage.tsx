import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, Message } from '../api';
import { toast } from '../components/Toast';

export default function ChatPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [otherName, setOtherName] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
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

  useEffect(() => () => { if (photoPreview) URL.revokeObjectURL(photoPreview); }, [photoPreview]);

  function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!f.type.startsWith('image/') && !f.type.startsWith('video/')) { toast('Pick an image or video', 'error'); return; }
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhoto(f);
    setPhotoPreview(URL.createObjectURL(f));
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if ((!t && !photo) || sending) return;
    setSending(true);
    const prevText = text;
    setText('');
    const prevPhoto = photo, prevPreview = photoPreview;
    setPhoto(null); setPhotoPreview('');
    try {
      const r = prevPhoto ? await api.sendPhoto(+id!, prevPhoto, t) : await api.sendMessage(+id!, t);
      setMessages(m => [...m, r.message]);
    } catch (err: any) {
      toast(err.message, 'error');
      setText(prevText); setPhoto(prevPhoto); setPhotoPreview(prevPreview);
    }
    setSending(false);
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
            {m.imageUrl && (m.imageUrl.match(/\.(mp4|webm|mov)$/) ? (
              <video src={m.imageUrl} controls playsInline preload="metadata" style={{ maxWidth: 240, borderRadius: 12, display: 'block', marginBottom: 4 }} />
            ) : (
              <img src={m.imageUrl} alt="" loading="lazy" />
            ))}
            {m.text}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
      {photoPreview && (
        <div className="comment-box" style={{ borderTop: 'none' }}>
          {photoPreview.match(/\.(mp4|webm|mov|data:video)/) || (photo && photo.type.startsWith('video')) ? (
            <video src={photoPreview} controls playsInline className="photo-preview" style={{ maxWidth: 200 }} />
          ) : (
            <img src={photoPreview} alt="preview" className="photo-preview" />
          )}
          <button className="ghost small-btn" onClick={() => { URL.revokeObjectURL(photoPreview); setPhoto(null); setPhotoPreview(''); }}>✕</button>
        </div>
      )}
      <form className="comment-box" onSubmit={send}>
        <input type="file" accept="image/*,video/*" ref={fileRef} hidden onChange={pickPhoto} />
        <button type="button" className="attach-btn" onClick={() => fileRef.current?.click()} aria-label="Send photo">📎</button>
        <input placeholder={photo ? 'Add a caption (optional)…' : 'Message…'} value={text}
          onChange={e => setText(e.target.value)} maxLength={1000} />
        <button className="primary" type="submit" disabled={(!text.trim() && !photo) || sending}>
          {sending ? '…' : 'Send'}
        </button>
      </form>
    </div>
  );
}
