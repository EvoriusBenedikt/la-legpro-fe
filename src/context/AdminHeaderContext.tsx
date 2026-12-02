import React, { createContext, useContext, useState } from 'react';

interface AdminHeaderContextValue {
  headerAction: React.ReactNode;
  setHeaderAction: (node: React.ReactNode) => void;
}

const AdminHeaderContext = createContext<AdminHeaderContextValue>({
  headerAction: null,
  setHeaderAction: () => {},
});

export function AdminHeaderProvider({ children }: { children: React.ReactNode }) {
  const [headerAction, setHeaderAction] = useState<React.ReactNode>(null);
  return (
    <AdminHeaderContext.Provider value={{ headerAction, setHeaderAction }}>
      {children}
    </AdminHeaderContext.Provider>
  );
}

export function useAdminHeaderAction() {
  return useContext(AdminHeaderContext);
}
