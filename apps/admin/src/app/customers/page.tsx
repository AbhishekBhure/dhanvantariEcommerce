"use client";

import { useEffect, useState } from "react";
import AdminLayout from "@/components/AdminLayout";
import ListLoadingIndicator from "@/components/ListLoadingIndicator";
import TypeToConfirmDeleteDialog from "@/components/TypeToConfirmDeleteDialog";
import { deleteCustomer, loadCustomers, toggleCustomer, type Customer } from "@/store/adminSlice";
import { useAppDispatch, useAppSelector } from "@/store/hooks";

export default function CustomersPage() {
  const dispatch = useAppDispatch();
  const { items: customers, isLoading, error: loadError } = useAppSelector((state) => state.admin.customers);
  const [error, setError] = useState("");
  const [updatingId, setUpdatingId] = useState("");
  const [deletingId, setDeletingId] = useState("");
  const [deleteTargetCustomer, setDeleteTargetCustomer] = useState<Customer | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => { const timer = window.setTimeout(() => void dispatch(loadCustomers({ page, pageSize: 20, search: search.trim() || undefined })), 250); return () => window.clearTimeout(timer); }, [dispatch, page, search]);

  async function handleToggleCustomer(customer: Customer) {
    setUpdatingId(customer.id);
    const result = await dispatch(toggleCustomer(customer));
    if (toggleCustomer.rejected.match(result)) setError(result.payload as string ?? "Could not update customer.");
    setUpdatingId("");
  }

  function handleDeleteCustomer(customer: Customer) {
    setError("");
    setDeleteTargetCustomer(customer);
  }

  async function confirmDeleteCustomer() {
    if (!deleteTargetCustomer) return;

    const customer = deleteTargetCustomer;
    setDeletingId(customer.id);
    setError("");
    try {
      const result = await dispatch(deleteCustomer(customer));
      if (deleteCustomer.rejected.match(result)) {
        setError(result.payload as string ?? "Could not permanently delete customer.");
      } else {
        const reloadResult = await dispatch(loadCustomers({
          page,
          pageSize: 20,
          search: search.trim() || undefined,
        }));
        if (loadCustomers.rejected.match(reloadResult)) {
          setError(reloadResult.payload as string ?? "Customer was deleted, but the list could not be refreshed.");
        }
      }
    } finally {
      setDeleteTargetCustomer(null);
      setDeletingId("");
    }
  }

  return (
    <AdminLayout title="Registered Customers" subtitle="User Directory & Accounts">
      {(error || loadError) && <p role="alert" className="mb-4 text-xs font-semibold text-red-600">{error || loadError}</p>}
      <div className="mb-4 flex gap-3"><input aria-label="Search customers" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search name or email" className="h-10 w-full max-w-md border bg-white px-3 text-sm"/><span className="self-center text-xs text-slate-500">Page {page} · {customers.length} results</span></div>
      <div className="overflow-x-auto border bg-white rounded-2xl shadow-xs">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b">
            <tr>
              <th className="px-6 py-3.5">Customer Name & Email</th>
              <th className="px-6 py-3.5">Phone</th>
              <th className="px-6 py-3.5">Total Orders</th>
              <th className="px-6 py-3.5">Joined On</th>
              <th className="px-6 py-3.5">Status</th>
              <th className="px-6 py-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {isLoading && (
              <tr>
                <td colSpan={6}>
                  <ListLoadingIndicator
                    label={customers.length ? "Refreshing customers..." : "Loading customers..."}
                    compact={customers.length > 0}
                  />
                </td>
              </tr>
            )}
            {customers.map((customer) => (
              <tr key={customer.id} className="hover:bg-slate-50/80 transition-colors">
                <td className="px-6 py-4">
                  <strong className="block text-slate-900">{customer.name.replace("[DEMO] ", "")}</strong>
                  <span className="text-xs text-slate-500">{customer.email ?? "No email provided"}</span>
                </td>
                <td className="px-6 py-4 text-xs text-slate-600">{customer.phone ?? "—"}</td>
                <td className="px-6 py-4 text-xs font-semibold text-slate-700">{customer._count.orders}</td>
                <td className="px-6 py-4 text-xs text-slate-500">{new Date(customer.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</td>
                <td className="px-6 py-4">
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${customer.isActive ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-slate-100 text-slate-600 border"}`}>
                    {customer.isActive ? "Active" : "Disabled"}
                  </span>
                </td>
                <td className="px-6 py-4 text-right">
                  <div className="flex items-center justify-end gap-3">
                    <button
                      type="button"
                      disabled={updatingId === customer.id || deletingId === customer.id}
                      onClick={() => void handleToggleCustomer(customer)}
                      className="whitespace-nowrap text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      {customer.isActive ? "Deactivate" : "Activate"}
                    </button>
                    <button
                      type="button"
                      disabled={updatingId === customer.id || deletingId === customer.id}
                      onClick={() => void handleDeleteCustomer(customer)}
                      className="whitespace-nowrap text-xs font-semibold text-red-700 hover:underline disabled:opacity-50"
                    >
                      {deletingId === customer.id ? "Deleting..." : "Delete permanently"}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {!isLoading && !loadError && !customers.length && (
              <tr>
                <td colSpan={6} className="py-16 text-center text-sm text-slate-400">
                  No customers registered yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex justify-end gap-2"><button type="button" disabled={page === 1} onClick={() => setPage((current) => Math.max(1, current - 1))} className="h-9 border bg-white px-3 text-sm disabled:opacity-40">Previous</button><button type="button" disabled={customers.length < 20} onClick={() => setPage((current) => current + 1)} className="h-9 border bg-white px-3 text-sm disabled:opacity-40">Next</button></div>
      {deleteTargetCustomer && (
        <TypeToConfirmDeleteDialog
          title={`Permanently delete ${deleteTargetCustomer.name}?`}
          description="All orders must be deleted first. This permanently removes the customer profile and related saved data and cannot be undone."
          isDeleting={deletingId === deleteTargetCustomer.id}
          onCancel={() => setDeleteTargetCustomer(null)}
          onConfirm={() => void confirmDeleteCustomer()}
        />
      )}
    </AdminLayout>
  );
}
