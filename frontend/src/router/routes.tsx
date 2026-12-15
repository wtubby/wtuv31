import { lazy } from 'react';
import {
  createBrowserRouter,
  Navigate,
  Outlet,
  useLocation,
} from 'react-router-dom';
import PageLoading from '@/components/PageLoading';
import MainLayout from '@/layouts/MainLayout';
import NotFoundPage from '@/pages/exception/404';
import LoginPage from '@/pages/login';
import { useAuth } from '@/stores/authStore';

const MainContractPage = lazy(() => import('@/pages/main-contracts'));
const SubContractPage = lazy(() => import('@/pages/sub-contracts'));
const ReceiptPage = lazy(() => import('@/pages/receipts'));
const PaymentPage = lazy(() => import('@/pages/payments'));
const InvoiceInPage = lazy(() => import('@/pages/invoices/InvoiceInPage'));
const InvoiceOutPage = lazy(() => import('@/pages/invoices/InvoiceOutPage'));
const BondPage = lazy(() => import('@/pages/bonds'));
const CompanyPage = lazy(() => import('@/pages/companies'));
const OrgPage = lazy(() => import('@/pages/orgs'));
const UsersPage = lazy(() => import('@/pages/users'));
const SystemPage = lazy(() => import('@/pages/settings'));
const FilePage = lazy(() => import('@/pages/files'));
const LogPage = lazy(() => import('@/pages/logs'));

const RequireAuth = () => {
  const { user, loading, initialized } = useAuth();
  const location = useLocation();

  if (loading || !initialized) {
    return <PageLoading fullscreen />;
  }

  if (!user) {
    const redirect = `${location.pathname}${location.search}${location.hash}`;
    return (
      <Navigate
        to={`/login?redirect=${encodeURIComponent(redirect)}`}
        replace
      />
    );
  }

  return <Outlet />;
};

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <MainLayout />,
        children: [
          { path: '/', element: <Navigate to="/main" replace /> },
          { path: '/main', element: <MainContractPage /> },
          { path: '/sub', element: <SubContractPage /> },
          { path: '/receive', element: <ReceiptPage /> },
          { path: '/pay', element: <PaymentPage /> },
          { path: '/in', element: <InvoiceInPage /> },
          { path: '/out', element: <InvoiceOutPage /> },
          { path: '/bond', element: <BondPage /> },
          { path: '/company', element: <CompanyPage /> },
          { path: '/org', element: <OrgPage /> },
          { path: '/users', element: <UsersPage /> },
          { path: '/system', element: <SystemPage /> },
          { path: '/file', element: <FilePage /> },
          { path: '/log', element: <LogPage /> },
        ],
      },
    ],
  },
  { path: '/404', element: <NotFoundPage /> },
  { path: '*', element: <NotFoundPage /> },
]);

export default router;
