import { useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, Outlet } from 'react-router-dom';
import { api, User } from './api';
import AuthPage from './pages/AuthPage';
import FeedPage from './pages/FeedPage';
import CameraPage from './pages/CameraPage';
import EditorPage from './pages/EditorPage';
import PostPage from './pages/PostPage';
import MessagesPage from './pages/MessagesPage';
import ChatPage from './pages/ChatPage';
import SearchPage from './pages/SearchPage';
import ProfilePage from './pages/ProfilePage';
import NotificationsPage from './pages/NotificationsPage';
import AboutPage from './pages/AboutPage';
import BottomNav from './components/BottomNav';
import Toaster from './components/Toast';

export interface Session { user: User | null; setUser: (u: User | null) => void }

function Shell({ children }: { children: ReactNode }) {
  const loc = useLocation();
  const hideNav = loc.pathname === '/camera' || loc.pathname === '/edit' || loc.pathname === '/auth';
  return (
    <div className="app-shell">
      <div className="app-main">{children}</div>
      {!hideNav && <BottomNav />}
      <Toaster />
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!localStorage.getItem('cs_token')) { setLoading(false); return; }
    api.me().then(r => setUser(r.user)).catch(() => localStorage.removeItem('cs_token')).finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="center"><div className="spinner" /></div>;

  return (
    <SessionCtx.Provider value={{ user, setUser }}>
      <BrowserRouter>
        <Routes>
          <Route path="/auth" element={user ? <Navigate to="/" /> : <AuthPage />} />
          <Route element={<Shell><Outlet /></Shell>}>
            <Route path="/" element={user ? <FeedPage /> : <Navigate to="/auth" />} />
            <Route path="/post/:id" element={user ? <PostPage /> : <Navigate to="/auth" />} />
            <Route path="/messages" element={user ? <MessagesPage /> : <Navigate to="/auth" />} />
            <Route path="/chat/:id" element={user ? <ChatPage /> : <Navigate to="/auth" />} />
            <Route path="/search" element={user ? <SearchPage /> : <Navigate to="/auth" />} />
            <Route path="/profile" element={user ? <ProfilePage /> : <Navigate to="/auth" />} />
            <Route path="/notifications" element={user ? <NotificationsPage /> : <Navigate to="/auth" />} />
            <Route path="/about" element={user ? <AboutPage /> : <Navigate to="/auth" />} />
            <Route path="/user/:id" element={user ? <ProfilePage /> : <Navigate to="/auth" />} />
            <Route path="/camera" element={user ? <CameraPage /> : <Navigate to="/auth" />} />
            <Route path="/edit" element={user ? <EditorPage /> : <Navigate to="/auth" />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </SessionCtx.Provider>
  );
}

import { createContext, useContext } from 'react';
export const SessionCtx = createContext<Session>({ user: null, setUser: () => {} });
export const useSession = () => useContext(SessionCtx);
