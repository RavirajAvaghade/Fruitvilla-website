
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';

import { KEYS, SERVICEABLE_PINCODES } from '../data/config';
import { seedFruits } from '../data/seedFruits';
import { load, save } from '../services/storage';
import { makeOrderId, uid } from '../services/helpers';
import { db } from '../firebase';

import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';

const StoreCtx = createContext(null);
export const useStore = () => useContext(StoreCtx);

const initialProducts = () => {
  const saved = load(KEYS.products, null);
  return Array.isArray(saved) && saved.length
    ? saved
    : seedFruits();
};

export function StoreProvider({ children }) {
  const [products, setProducts] = useState(initialProducts);
  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(true);

  // Products remain in localStorage
  useEffect(() => {
    save(KEYS.products, products);
  }, [products]);

  // Listen to Firebase orders in real time
  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'orders'),
      (snapshot) => {
        const firebaseOrders = snapshot.docs
          .map((item) => ({
            ...item.data(),
            id: item.id,
          }))
          .filter((order) => order.customer && Array.isArray(order.items))
          .sort(
            (a, b) =>
              new Date(b.createdAt).getTime() -
              new Date(a.createdAt).getTime()
          );

        setOrders(firebaseOrders);
        setOrdersLoading(false);
      },
      (error) => {
        console.error('Firebase orders error:', error);
        setOrdersLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const addProduct = useCallback((p) => {
    setProducts((list) => [...list, { ...p, id: uid() }]);
  }, []);

  const updateProduct = useCallback((id, patch) => {
    setProducts((list) =>
      list.map((p) => (p.id === id ? { ...p, ...patch } : p))
    );
  }, []);

  const deleteProduct = useCallback((id) => {
    setProducts((list) => list.filter((p) => p.id !== id));
  }, []);

  const isServiceable = (pin) =>
    SERVICEABLE_PINCODES.includes(String(pin).trim());

  // Save order to Firebase
  const placeOrder = useCallback(
    async ({ lines, customer, address, payment }) => {
      try {
        const detailed = [];

        for (const l of lines) {
          const p = products.find((x) => x.id === l.id);

          if (!p || !p.available) {
            return {
              ok: false,
              error: `${p ? p.name : 'An item'} is no longer available.`,
            };
          }

          detailed.push({
            id: p.id,
            name: p.name,
            unit: p.unit,
            price: p.price,
            qty: l.qty,
          });
        }

        const subtotal = detailed.reduce(
          (s, l) => s + l.price * l.qty,
          0
        );

        const orderId = makeOrderId(orders);

        const order = {
          id: orderId,
          createdAt: new Date().toISOString(),
          customer,
          address,
          items: detailed,
          subtotal,
          delivery: payment.delivery,
          total: subtotal + payment.delivery,
          paymentMethod: payment.method,
          paymentStatus:
            payment.method === 'COD'
              ? 'Pay on Delivery'
              : 'Pending',
          status: 'Placed',
        };

        await setDoc(doc(db, 'orders', orderId), order);

        return { ok: true, order };
      } catch (error) {
        console.error('Place order error:', error);

        return {
          ok: false,
          error: 'Order could not be saved. Please try again.',
        };
      }
    },
    [products, orders]
  );

  // Update order in Firebase
  const updateOrder = useCallback(async (id, patch) => {
    try {
      await updateDoc(doc(db, 'orders', id), patch);
    } catch (error) {
      console.error('Update order error:', error);
      alert('Could not update order. Please try again.');
    }
  }, []);

  return (
    <StoreCtx.Provider
      value={{
        products,
        orders,
        ordersLoading,
        addProduct,
        updateProduct,
        deleteProduct,
        placeOrder,
        updateOrder,
        isServiceable,
      }}
    >
      {children}
    </StoreCtx.Provider>
  );
}
