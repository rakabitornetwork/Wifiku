import { Head, useForm } from '@inertiajs/react';
import { KeyRound } from 'lucide-react';
import { type FormEvent } from 'react';

import { MitraShell } from '@/Components/MitraShell';
import { Button } from '@/Components/ui/Button';
import { Card, CardHeader } from '@/Components/ui/Card';
import { Field, Input } from '@/Components/ui/Field';

type Props = { account: { name: string; email: string; phone: string | null } };

/** Akun mitra: data singkat dan ganti password. Tetap bisa dibuka walau masa akses habis. */
export default function Account({ account }: Props) {
    const form = useForm({ current_password: '', password: '', password_confirmation: '' });

    const submit = (event: FormEvent) => {
        event.preventDefault();
        form.put('/mitra/akun/password', { preserveScroll: true, onSuccess: () => form.reset(), onError: () => form.reset('password', 'password_confirmation') });
    };

    return (
        <MitraShell>
            <Head title="Akun" />

            <h1 className="text-lg font-semibold">Akun saya</h1>

            <Card>
                <CardHeader title={account.name} description="Data akun diatur oleh Owner. Hubungi Owner bila nama, email, atau nomor WhatsApp perlu diubah." />
                <dl className="grid gap-3 p-5 text-sm sm:grid-cols-2">
                    <div>
                        <dt className="text-xs text-muted-foreground">Email</dt>
                        <dd className="break-all font-medium">{account.email}</dd>
                    </div>
                    <div>
                        <dt className="text-xs text-muted-foreground">Nomor WhatsApp</dt>
                        <dd className="num font-medium">{account.phone ?? '-'}</dd>
                    </div>
                </dl>
            </Card>

            <Card>
                <CardHeader title="Ganti password" description="Setelah diganti, sesi login Anda di perangkat lain diakhiri." />
                <form onSubmit={submit} className="space-y-4 p-5">
                    <Field label="Password saat ini" error={form.errors.current_password}>
                        <Input type="password" autoComplete="current-password" value={form.data.current_password} onChange={(event) => form.setData('current_password', event.target.value)} required />
                    </Field>
                    <Field label="Password baru" error={form.errors.password} hint="Minimal 8 karakter dan berbeda dari password saat ini.">
                        <Input type="password" autoComplete="new-password" value={form.data.password} onChange={(event) => form.setData('password', event.target.value)} required />
                    </Field>
                    <Field label="Ulangi password baru" error={form.errors.password_confirmation}>
                        <Input type="password" autoComplete="new-password" value={form.data.password_confirmation} onChange={(event) => form.setData('password_confirmation', event.target.value)} required />
                    </Field>
                    <Button type="submit" disabled={form.processing}>
                        <KeyRound className="size-4" /> {form.processing ? 'Menyimpan...' : 'Ganti password'}
                    </Button>
                </form>
            </Card>
        </MitraShell>
    );
}
