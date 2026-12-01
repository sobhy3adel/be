import { createRoot } from 'react-dom/client';
import '../src/index.css';
import AdminDashboardApp from './admin/AdminDashboardApp';

createRoot(document.getElementById('admin-root')!).render(<AdminDashboardApp />);
