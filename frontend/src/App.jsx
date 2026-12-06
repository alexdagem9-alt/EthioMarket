import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useParams, Link } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import Layout from './components/Layout';
import Home from './pages/Home';
import { ProductList, ProductDetail } from './pages/Products';
import { Cart, Wishlist, Checkout, Orders, OrderDetail } from './pages/Shop';
import { Login, Register } from './pages/Auth';
import Account from './pages/Account';
import { Spinner } from './components/ui';
import { useTranslation } from 'react-i18next';

function Guard({ roles, children }) {
  const { user, ready } = useApp();
  if (!ready) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children; // UX only — the API enforces access
}

function D({ name, ...props }) {
  const C = lazy(() => import('./pages/Dashboards').then((m) => ({ default: m[name] })));
  return <Suspense fallback={<Spinner />}><C {...props} /></Suspense>;
}

const OrderRoute = () => { const { id } = useParams(); return <OrderDetail id={id} />; };
const NotFound = () => {
  const { t } = useTranslation();
  return <div className="text-center p-16"><p className="stencil text-6xl text-forest-deep">404</p><Link className="btn-primary mt-6" to="/">{t('common.back')}</Link></div>;
};

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="products" element={<ProductList />} />
            <Route path="products/:slug" element={<ProductDetail />} />
            <Route path="cart" element={<Cart />} />
            <Route path="wishlist" element={<Wishlist />} />
            <Route path="login" element={<Login />} />
            <Route path="register" element={<Register />} />
            <Route path="checkout" element={<Guard roles={['customer']}><Checkout /></Guard>} />
            <Route path="account" element={<Guard><Account /></Guard>} />
            <Route path="account/orders" element={<Guard roles={['customer']}><Orders /></Guard>} />
            <Route path="account/orders/:id" element={<Guard roles={['customer']}><OrderRoute /></Guard>} />
            <Route path="sell" element={<Guard roles={['customer']}><D name="SellerApply" /></Guard>} />
            <Route path="seller" element={<Guard roles={['seller']}><D name="Seller" tab="overview" /></Guard>} />
            <Route path="seller/products" element={<Guard roles={['seller']}><D name="Seller" tab="products" /></Guard>} />
            <Route path="seller/orders" element={<Guard roles={['seller']}><D name="Seller" tab="orders" /></Guard>} />
            <Route path="seller/store" element={<Guard roles={['seller']}><D name="Seller" tab="store" /></Guard>} />
            <Route path="admin" element={<Guard roles={['admin']}><D name="Admin" tab="overview" /></Guard>} />
            {['users', 'sellers', 'products', 'categories', 'orders', 'reviews', 'operations', 'settings'].map((k) => (
              <Route key={k} path={`admin/${k}`} element={<Guard roles={['admin']}><D name="Admin" tab={k} /></Guard>} />
            ))}
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </AppProvider>
    </BrowserRouter>
  );
}
