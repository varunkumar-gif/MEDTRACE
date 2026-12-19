import React, { useEffect, useState } from 'react';
import { PageTransition, SkeletonBlock } from '../../components/ui/MotionPrimitives';
import { apiRequest } from '../../lib/api';
import { User } from '../../lib/types';
import { formatDate } from '../../lib/utils';

export const AdminUsers: React.FC = () => {
  const [users, setUsers] = useState<User[]>([]);
  const [roleFilter, setRoleFilter] = useState<'all' | 'patient' | 'doctor' | 'admin'>('all');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    try {
      const data = await apiRequest<User[]>('/admin/users');
      setUsers(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const toggleActive = async (u: User) => {
    await apiRequest(`/admin/users/${u.id}/status`, {
      method: 'PATCH',
      body: { is_active: !u.is_active },
    });
    await load();
  };

  const filtered = roleFilter === 'all' ? users : users.filter((u) => u.role === roleFilter);

  return (
    <PageTransition className="space-y-6">
      <div>
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-teal-600">
          Directory Overview
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-[#0B1730]">
          Registered Patients & Users
        </h1>
      </div>

      <div className="flex flex-wrap gap-2">
        {(['all', 'patient', 'doctor', 'admin'] as const).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRoleFilter(r)}
            className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
              roleFilter === r
                ? 'border-[#0B1730] bg-[#0B1730] text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {r}
          </button>
        ))}
      </div>

      {loading ? (
        <SkeletonBlock className="h-64 w-full rounded-2xl" />
      ) : (
        <div className="clinical-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Joined</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-[#0B1730]">{u.full_name}</td>
                    <td className="px-4 py-3 text-slate-600">{u.email}</td>
                    <td className="px-4 py-3">
                      <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold capitalize text-slate-700">
                        {u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{formatDate(u.created_at)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                          u.is_active
                            ? 'border-teal-200 bg-teal-50 text-teal-800'
                            : 'border-rose-200 bg-rose-50 text-rose-700'
                        }`}
                      >
                        {u.is_active ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {u.role !== 'admin' && (
                        <button
                          type="button"
                          onClick={() => toggleActive(u)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-teal-300"
                        >
                          {u.is_active ? 'Disable' : 'Enable'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </PageTransition>
  );
};
