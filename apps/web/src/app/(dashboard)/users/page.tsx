'use client';
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { UserPlus, UserX, UserCheck } from 'lucide-react';
import { useAuthStore } from '@/stores/auth.store';
import { toast } from 'sonner';
import { usersApi } from '@/services/api.service';
import { User } from '@/types';
import { PageHeader } from '@/components/shared/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DataTable, Column } from '@/components/ui/DataTable';
import { Badge, Avatar } from '@/components/ui/Card';
import { formatDate } from '@/lib/utils';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Input, Label, Select } from '@/components/ui/Input';

const inviteSchema = z.object({
  firstName: z.string().min(1, 'Required'),
  lastName: z.string().min(1, 'Required'),
  email: z.string().email('Invalid email'),
  role: z.enum(['travel_consultant', 'visa_officer', 'finance_officer', 'customer_support', 'system_admin'], {
    errorMap: () => ({ message: 'Choose a role' }),
  }),
  phone: z.string().optional(),
});
type InviteData = z.infer<typeof inviteSchema>;

export default function UsersPage() {
  const qc = useQueryClient();
  const [showInvite, setShowInvite] = useState(false);
  const [deactivateTarget, setDeactivateTarget] = useState<User | null>(null);
  const me = useAuthStore((s) => s.user);

  const { data, isLoading } = useQuery({
    queryKey: ['users', 'staff'],
    queryFn: () => usersApi.listStaff().then((r) => r.data.data),
  });

  const deactivateMutation = useMutation({
    mutationFn: (id: string) => usersApi.deactivate(id),
    onSuccess: () => {
      toast.success('User deactivated');
      qc.invalidateQueries({ queryKey: ['users'] });
      setDeactivateTarget(null);
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to deactivate user'),
  });

  const reactivateMutation = useMutation({
    mutationFn: (id: string) => usersApi.update(id, { isActive: true }),
    onSuccess: () => {
      toast.success('User reactivated — they can sign in again');
      qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to reactivate user'),
  });

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<InviteData>({
    resolver: zodResolver(inviteSchema),
  });

  async function onInvite(data: InviteData) {
    try {
      await usersApi.invite(data);
      toast.success('User invited successfully');
      qc.invalidateQueries({ queryKey: ['users'] });
      reset();
      setShowInvite(false);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to invite user');
    }
  }

  const roleColors: Record<string, string> = {
    agency_owner: 'purple',
    system_admin: 'red',
    travel_consultant: 'blue',
    visa_officer: 'green',
    finance_officer: 'orange',
    customer_support: 'default',
  };

  const columns: Column<User>[] = [
    {
      key: 'name',
      header: 'Team Member',
      render: (row) => (
        <div className="flex items-center gap-3">
          <Avatar name={row.fullName} src={row.avatar} size="sm" />
          <div>
            <p className="font-medium text-neutral-900">{row.fullName}</p>
            <p className="text-xs text-neutral-500">{row.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (row) => (
        <Badge variant={roleColors[row.role] || 'default'} className="capitalize">
          {row.role.replace(/_/g, ' ')}
        </Badge>
      ),
    },
    { key: 'phone', header: 'Phone', render: (row) => row.phone || '—' },
    {
      key: 'isActive',
      header: 'Status',
      render: (row) => <Badge variant={row.isActive ? 'green' : 'default'}>{row.isActive ? 'Active' : 'Inactive'}</Badge>,
    },
    { key: 'lastLogin', header: 'Last Login', render: (row) => row.lastLogin ? formatDate(row.lastLogin) : 'Never' },
    {
      key: 'actions',
      header: '',
      render: (row) => {
        // The owner's access and your own can't be changed from here.
        if (row.role === 'agency_owner' || row._id === me?._id) return null;
        return row.isActive ? (
          <button
            onClick={(e) => { e.stopPropagation(); setDeactivateTarget(row); }}
            className="rounded p-1 text-neutral-400 hover:text-red-500"
            title="Deactivate"
            aria-label={`Deactivate ${row.fullName}`}
          >
            <UserX className="h-4 w-4" />
          </button>
        ) : (
          <button
            onClick={(e) => { e.stopPropagation(); reactivateMutation.mutate(row._id); }}
            disabled={reactivateMutation.isPending}
            className="rounded p-1 text-neutral-400 hover:text-blue-600 disabled:opacity-40"
            title="Reactivate"
            aria-label={`Reactivate ${row.fullName}`}
          >
            <UserCheck className="h-4 w-4" />
          </button>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team"
        description="Manage your agency staff and their roles"
        actions={<Button onClick={() => setShowInvite(true)}><UserPlus className="h-4 w-4" /> Invite Member</Button>}
      />

      <Card>
        <DataTable
          columns={columns}
          data={data?.data || []}
          loading={isLoading}
          total={data?.total}
          keyExtractor={(row) => row._id}
          emptyMessage="No team members found."
        />
      </Card>

      {/* Invite Modal */}
      <Modal open={showInvite} onClose={() => setShowInvite(false)} title="Invite Team Member" size="md">
        <form onSubmit={handleSubmit(onInvite)} className="space-y-4 p-6">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label>First Name *</Label>
              <Input error={errors.firstName?.message} {...register('firstName')} />
            </div>
            <div>
              <Label>Last Name *</Label>
              <Input error={errors.lastName?.message} {...register('lastName')} />
            </div>
            <div className="col-span-2">
              <Label>Email *</Label>
              <Input type="email" error={errors.email?.message} {...register('email')} />
            </div>
            <div>
              <Label>Role *</Label>
              <Select error={errors.role?.message} {...register('role')}>
                <option value="">Select role</option>
                <option value="travel_consultant">Travel Consultant</option>
                <option value="visa_officer">Visa Officer</option>
                <option value="finance_officer">Finance Officer</option>
                <option value="customer_support">Customer Support</option>
                <option value="system_admin">System Admin</option>
              </Select>
            </div>
            <div>
              <Label>Phone</Label>
              <Input {...register('phone')} />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => setShowInvite(false)}>Cancel</Button>
            <Button type="submit" loading={isSubmitting}>Send Invite</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deactivateTarget}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={() => deactivateTarget && deactivateMutation.mutate(deactivateTarget._id)}
        title="Deactivate User"
        description={`Deactivate ${deactivateTarget?.fullName}? They will lose access to TourOps.`}
        confirmLabel="Deactivate"
        loading={deactivateMutation.isPending}
      />
    </div>
  );
}
