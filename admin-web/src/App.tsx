import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Login from './pages/Login';
import AppLayout from './layout/AppLayout';
import Users from './pages/Users';
import Roles from './pages/Roles';
import Contractors from './pages/Contractors';
import Contracts from './pages/Contracts';
import Projects from './pages/Projects';
import GroupMembers from './pages/GroupMembers';
import Configs from './pages/Configs';
import Tasks from './pages/Tasks';
import TaskDetail from './pages/TaskDetail';
import ScheduledTemplates from './pages/ScheduledTemplates';
import ChatSearch from './pages/ChatSearch';
import { getToken } from './api/client';

function RequireAuth({ children }: { children: JSX.Element }) {
  const token = getToken();
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          path="/"
          element={
            <RequireAuth>
              <AppLayout />
            </RequireAuth>
          }
        >
          <Route index element={<Navigate to="/tasks" replace />} />
          <Route path="tasks" element={<Tasks />} />
          <Route path="tasks/:id" element={<TaskDetail />} />
          <Route path="users" element={<Users />} />
          <Route path="roles" element={<Roles />} />
          <Route path="contractors" element={<Contractors />} />
          <Route path="contracts" element={<Contracts />} />
          <Route path="projects" element={<Projects />} />
          <Route path="group-members" element={<GroupMembers />} />
          <Route path="configs" element={<Configs />} />
          <Route path="templates" element={<ScheduledTemplates />} />
          <Route path="chat-search" element={<ChatSearch />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
