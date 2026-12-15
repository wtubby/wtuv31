import type { ReactNode } from 'react';
import { lazy } from 'react';
import {
  createBrowserRouter,
  Navigate,
  Outlet,
  useLocation,
} from 'react-router-dom';
import { HomeRedirect, ModuleGuard } from '@/components/ModuleGuard';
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

const guarded = (moduleKey: string, element: ReactNode) => (
  <ModuleGuard moduleKey={moduleKey}>{element}</ModuleGuard>
);

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <MainLayout />,
        children: [
          { path: '/', element: <HomeRedirect /> },
          { path: '/main', element: guarded('main', <MainContractPage />) },
          { path: '/sub', element: guarded('sub', <SubContractPage />) },
          { path: '/receive', element: guarded('receive', <ReceiptPage />) },
          { path: '/pay', element: guarded('pay', <PaymentPage />) },
          { path: '/in', element: guarded('in', <InvoiceInPage />) },
          { path: '/out', element: guarded('out', <InvoiceOutPage />) },
          { path: '/bond', element: guarded('bond', <BondPage />) },
          { path: '/company', element: guarded('company', <CompanyPage />) },
          { path: '/org', element: guarded('org', <OrgPage />) },
          { path: '/users', element: guarded('user', <UsersPage />) },
          { path: '/system', element: guarded('system', <SystemPage />) },
          { path: '/file', element: guarded('file', <FilePage />) },
          { path: '/log', element: guarded('log', <LogPage />) },
        ],
      },
    ],
  },
  { path: '/404', element: <NotFoundPage /> },
  { path: '*', element: <NotFoundPage /> },
]);

export default router;
